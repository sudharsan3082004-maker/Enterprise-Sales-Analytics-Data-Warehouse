# Enterprise Sales Analytics Data Warehouse

A normalized relational database warehouse (Star/Snowflake schema) and business analytics reporting dashboard built with **FastAPI**, **SQLite**, and **Vanilla JS/CSS**.

## 📊 Features

- **Relational Data Warehouse Schema**: Star/Snowflake schema featuring a central `sales_fact` table and four dimension tables (`dim_customers`, `dim_products`, `dim_salespeople`, `dim_dates`).
- **Normalized Architecture**: Normalized layout (3NF) to minimize data redundancy and enforce relational integrity constraints.
- **SQL Analytics Console**: A sandbox SQL execution console where you can run custom read-only SQL queries directly against the database tables, view records in real time, and export reports to CSV.
- **Advanced SQL Query Analysis**:
  - Month-over-Month (MoM) growth using `LAG()` window functions.
  - Regional rankings of representatives using `RANK() OVER (PARTITION BY region ORDER BY total_sales DESC)`.
  - Customer lifetime value (LTV) and RFM analysis.
- **Query Optimization**: Database indexing built on fact table foreign keys to speed up joins. Includes an interactive `EXPLAIN QUERY PLAN` modal to audit SQLite execution search steps.
- **Interactive charts**: Native canvas rendering for monthly sales trends and product category distributions.

---

## 🛠️ Tech Stack

- **Backend**: FastAPI, Uvicorn, SQLite (`sqlite3`), Pandas, NumPy
- **Frontend**: HTML5, Vanilla CSS (Outfit/Inter Fonts, custom layout), Vanilla JS (2D Canvas charting, query plan explanations, CSV exporter)

---

## 💻 Getting Started

### 1. Install Dependencies
```bash
pip install fastapi uvicorn pandas numpy pydantic
```

### 2. Initialize Database & Populate Transactions
Run the database setup script to create the schema, define indexes, and load 2500 synthetic sales transactions:
```bash
python -m backend.db_setup
```

### 3. Launch the Server
Start the FastAPI server:
```bash
python -m backend.main
```

Open your browser and navigate to **[http://127.0.0.1:8001/](http://127.0.0.1:8001/)** to view the Sales Analytics Dashboard.

---

## 📂 Project Structure

```
├── backend/
│   ├── db_setup.py          # Relational tables creator & mock transactions generator
│   ├── analytics_queries.py # Predefined analytical SQL queries & explain plan runners
│   └── main.py              # FastAPI endpoints & database browser controllers
├── frontend/
│   ├── index.html           # Analytics panels & database schema view
│   ├── style.css            # Dashboard styling system
│   └── app.js               # Canvas timeline charting & custom SQL query sandbox
├── .gitignore
└── README.md
```
