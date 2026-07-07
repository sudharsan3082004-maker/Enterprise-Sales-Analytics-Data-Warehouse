from fastapi import FastAPI, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Optional, Dict, Any
import os
import uvicorn
import sqlite3

from backend import db_setup
from backend import analytics_queries

app = FastAPI(title="Enterprise Sales Analytics Data Warehouse API")

# CORS middleware for local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class CustomQueryRequest(BaseModel):
    query: str

@app.on_event("startup")
def startup_event():
    # If DB file doesn't exist, initialize and populate it automatically
    db_file = db_setup.DB_PATH
    if not os.path.exists(db_file):
        print("Database not found! Initializing data warehouse...")
        db_setup.init_db()
        db_setup.populate_dimensions()
        db_setup.populate_facts()
    else:
        print("Database file found.")

# --- Analytics Endpoints ---

@app.get("/api/analytics/kpis")
def get_kpis():
    try:
        results = analytics_queries.run_query("kpi_metrics")
        return results[0] if results else {}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/analytics/trends")
def get_monthly_trends():
    try:
        return analytics_queries.run_query("monthly_trends")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/analytics/products")
def get_product_performance():
    try:
        return analytics_queries.run_query("product_performance")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/analytics/salespeople")
def get_salesperson_performance():
    try:
        return analytics_queries.run_query("salesperson_performance")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/analytics/segments")
def get_customer_segments():
    try:
        return analytics_queries.run_query("customer_segments")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/analytics/loyalty")
def get_customer_loyalty():
    try:
        return analytics_queries.run_query("customer_loyalty")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/analytics/custom")
def run_custom_sql(req: CustomQueryRequest):
    try:
        return analytics_queries.run_custom_query(req.query)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SQL execution error: {str(e)}")

@app.get("/api/analytics/explain/{query_name}")
def get_query_explain(query_name: str):
    try:
        return analytics_queries.get_explain_plan(query_name)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# --- SQLite Inspector Endpoints ---

def get_db_connection():
    conn = sqlite3.connect(db_setup.DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

@app.get("/api/database/schema")
def get_db_schema():
    schema = {}
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
            tables = [row["name"] for row in cursor.fetchall()]
            
            for table in tables:
                cursor.execute(f"PRAGMA table_info({table})")
                columns = [{"name": col["name"], "type": col["type"]} for col in cursor.fetchall()]
                schema[table] = columns
        return schema
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/database/tables/{table_name}")
def get_table_records(table_name: str, limit: Optional[int] = 50):
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            # Safety check
            cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name = ?", (table_name,))
            if not cursor.fetchone():
                raise HTTPException(status_code=400, detail="Invalid table name")
                
            cursor.execute(f"SELECT * FROM {table_name} LIMIT ?", (limit,))
            rows = cursor.fetchall()
            
            if not rows:
                cursor.execute(f"PRAGMA table_info({table_name})")
                columns = [col["name"] for col in cursor.fetchall()]
                return {"columns": columns, "rows": []}
                
            columns = list(rows[0].keys())
            data_rows = [dict(row) for row in rows]
            return {"columns": columns, "rows": data_rows}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Static assets serving (Frontend)
frontend_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend"))
os.makedirs(frontend_path, exist_ok=True)
app.mount("/", StaticFiles(directory=frontend_path, html=True), name="frontend")

if __name__ == "__main__":
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8001, reload=True)
