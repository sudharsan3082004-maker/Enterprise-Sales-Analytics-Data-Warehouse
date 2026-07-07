import sqlite3
import pandas as pd
import json
import os
from typing import Dict, Any, List

DB_PATH = os.path.join(os.path.dirname(__file__), "sales_warehouse.db")

QUERIES = {
    # 1. Global KPI metrics
    "kpi_metrics": """
        SELECT 
            ROUND(SUM(total_amount), 2) as total_sales,
            ROUND(SUM(profit), 2) as total_profit,
            SUM(quantity) as total_units,
            ROUND((SUM(profit) / SUM(total_amount)) * 100, 2) as profit_margin,
            ROUND(AVG(total_amount), 2) as avg_order_value
        FROM sales_fact;
    """,

    # 2. Monthly sales trend with Month-over-Month (MoM) growth using LAG window function
    "monthly_trends": """
        WITH MonthlySales AS (
            SELECT 
                d.year,
                d.month,
                ROUND(SUM(f.total_amount), 2) as sales,
                ROUND(SUM(f.profit), 2) as profit,
                SUM(f.quantity) as units
            FROM sales_fact f
            JOIN dim_dates d ON f.date_id = d.date_id
            GROUP BY d.year, d.month
        )
        SELECT 
            year,
            month,
            sales,
            profit,
            units,
            LAG(sales, 1) OVER (ORDER BY year, month) as prev_month_sales,
            ROUND(((sales - LAG(sales, 1) OVER (ORDER BY year, month)) / LAG(sales, 1) OVER (ORDER BY year, month)) * 100, 1) as mom_growth_pct
        FROM MonthlySales
        ORDER BY year, month;
    """,

    # 3. Product category and subcategory analysis sorted by highest revenue
    "product_performance": """
        SELECT 
            p.category,
            p.sub_category,
            COUNT(f.sale_id) as transaction_count,
            SUM(f.quantity) as units_sold,
            ROUND(SUM(f.total_amount), 2) as total_revenue,
            ROUND(SUM(f.profit), 2) as total_profit,
            ROUND((SUM(f.profit) / SUM(f.total_amount)) * 100, 2) as margin_pct
        FROM sales_fact f
        JOIN dim_products p ON f.product_id = p.product_id
        GROUP BY p.category, p.sub_category
        ORDER BY total_revenue DESC;
    """,

    # 4. Salesperson rankings within their regions using RANK window function and achievement rate
    "salesperson_performance": """
        SELECT 
            s.name as salesperson_name,
            s.region,
            ROUND(SUM(f.total_amount), 2) as total_sales,
            s.target,
            ROUND((SUM(f.total_amount) / s.target) * 100, 1) as achievement_pct,
            RANK() OVER (PARTITION BY s.region ORDER BY SUM(f.total_amount) DESC) as regional_rank
        FROM sales_fact f
        JOIN dim_salespeople s ON f.salesperson_id = s.salesperson_id
        GROUP BY s.salesperson_id, s.name, s.region, s.target
        ORDER BY s.region, total_sales DESC;
    """,

    # 5. Customer segments profiles, count, revenue, and AOV
    "customer_segments": """
        SELECT 
            c.segment,
            COUNT(DISTINCT c.customer_id) as customer_count,
            COUNT(f.sale_id) as orders_count,
            ROUND(SUM(f.total_amount), 2) as total_revenue,
            ROUND(AVG(f.total_amount), 2) as avg_order_value,
            ROUND(SUM(f.profit), 2) as total_profit
        FROM sales_fact f
        JOIN dim_customers c ON f.customer_id = c.customer_id
        GROUP BY c.segment
        ORDER BY total_revenue DESC;
    """,

    # 6. Customer RFM ranking (Top 20 loyal / high-value customers)
    "customer_loyalty": """
        SELECT 
            c.customer_id,
            c.first_name || ' ' || c.last_name as customer_name,
            c.segment,
            c.city,
            COUNT(f.sale_id) as purchase_frequency,
            MAX(d.date) as last_purchase_date,
            ROUND(SUM(f.total_amount), 2) as monetary_value,
            RANK() OVER (ORDER BY SUM(f.total_amount) DESC) as customer_rank
        FROM sales_fact f
        JOIN dim_customers c ON f.customer_id = c.customer_id
        JOIN dim_dates d ON f.date_id = d.date_id
        GROUP BY c.customer_id, customer_name, c.segment, c.city
        ORDER BY monetary_value DESC
        LIMIT 20;
    """,
    
    # 7. Heavy join demonstrating index usage
    "optimized_join": """
        SELECT 
            f.sale_id,
            d.date,
            c.first_name || ' ' || c.last_name as customer,
            p.product_name,
            s.name as salesperson,
            f.total_amount
        FROM sales_fact f
        JOIN dim_dates d ON f.date_id = d.date_id
        JOIN dim_customers c ON f.customer_id = c.customer_id
        JOIN dim_products p ON f.product_id = p.product_id
        JOIN dim_salespeople s ON f.salesperson_id = s.salesperson_id
        ORDER BY d.date DESC
        LIMIT 50;
    """
}

def run_query(query_name: str) -> List[Dict[str, Any]]:
    """Runs a predefined SQL query and returns list of dict records."""
    if query_name not in QUERIES:
        raise ValueError(f"Query '{query_name}' not found.")
        
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    cursor.execute(QUERIES[query_name])
    rows = cursor.fetchall()
    conn.close()
    
    return [dict(row) for row in rows]

def run_custom_query(sql_query: str) -> Dict[str, Any]:
    """Executes a custom query safely (read-only enforcement) and returns columns and row dictionary."""
    # Check for non-read queries
    sql_upper = sql_query.upper().strip()
    forbidden = ["INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "CREATE", "REPLACE", "TRUNCATE"]
    if any(cmd in sql_upper for cmd in forbidden):
        raise ValueError("Only read-only SELECT queries are permitted for analytics.")
        
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    try:
        cursor.execute(sql_query)
        rows = cursor.fetchall()
        if not rows:
            # Query succeeded but returned no rows
            # Get columns from description
            columns = [col[0] for col in cursor.description] if cursor.description else []
            return {"columns": columns, "rows": []}
            
        columns = list(rows[0].keys())
        data_rows = [dict(row) for row in rows]
        return {"columns": columns, "rows": data_rows}
    finally:
        conn.close()

def get_explain_plan(query_name: str) -> List[Dict[str, Any]]:
    """Gets SQLite EXPLAIN QUERY PLAN details for optimization reporting."""
    if query_name not in QUERIES:
        raise ValueError(f"Query '{query_name}' not found.")
        
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    cursor.execute(f"EXPLAIN QUERY PLAN {QUERIES[query_name]}")
    rows = cursor.fetchall()
    conn.close()
    
    return [dict(row) for row in rows]
