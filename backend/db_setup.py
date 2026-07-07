import sqlite3
import random
import os
from datetime import datetime, timedelta
import pandas as pd
import numpy as np

DB_PATH = os.path.join(os.path.dirname(__file__), "sales_warehouse.db")

def init_db():
    print(f"Connecting to database at {DB_PATH}...")
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Drop existing tables to refresh data
    cursor.execute("DROP TABLE IF EXISTS sales_fact")
    cursor.execute("DROP TABLE IF EXISTS dim_customers")
    cursor.execute("DROP TABLE IF EXISTS dim_products")
    cursor.execute("DROP TABLE IF EXISTS dim_salespeople")
    cursor.execute("DROP TABLE IF EXISTS dim_dates")

    # Create dimension tables
    cursor.execute("""
        CREATE TABLE dim_customers (
            customer_id INTEGER PRIMARY KEY,
            first_name TEXT NOT NULL,
            last_name TEXT NOT NULL,
            email TEXT,
            city TEXT,
            country TEXT,
            segment TEXT NOT NULL
        )
    """)

    cursor.execute("""
        CREATE TABLE dim_products (
            product_id INTEGER PRIMARY KEY,
            product_name TEXT NOT NULL,
            category TEXT NOT NULL,
            sub_category TEXT NOT NULL,
            cost_price REAL NOT NULL
        )
    """)

    cursor.execute("""
        CREATE TABLE dim_salespeople (
            salesperson_id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            region TEXT NOT NULL,
            target REAL NOT NULL
        )
    """)

    cursor.execute("""
        CREATE TABLE dim_dates (
            date_id INTEGER PRIMARY KEY,
            date TEXT UNIQUE NOT NULL,
            day INTEGER NOT NULL,
            month INTEGER NOT NULL,
            quarter INTEGER NOT NULL,
            year INTEGER NOT NULL,
            is_weekend INTEGER NOT NULL
        )
    """)

    # Create fact table
    cursor.execute("""
        CREATE TABLE sales_fact (
            sale_id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL,
            product_id INTEGER NOT NULL,
            salesperson_id INTEGER NOT NULL,
            date_id INTEGER NOT NULL,
            quantity INTEGER NOT NULL,
            unit_price REAL NOT NULL,
            discount REAL DEFAULT 0.0,
            total_amount REAL NOT NULL,
            profit REAL NOT NULL,
            FOREIGN KEY (customer_id) REFERENCES dim_customers(customer_id),
            FOREIGN KEY (product_id) REFERENCES dim_products(product_id),
            FOREIGN KEY (salesperson_id) REFERENCES dim_salespeople(salesperson_id),
            FOREIGN KEY (date_id) REFERENCES dim_dates(date_id)
        )
    """)

    # Add indexes for query optimization
    cursor.execute("CREATE INDEX idx_sales_customer ON sales_fact(customer_id)")
    cursor.execute("CREATE INDEX idx_sales_product ON sales_fact(product_id)")
    cursor.execute("CREATE INDEX idx_sales_salesperson ON sales_fact(salesperson_id)")
    cursor.execute("CREATE INDEX idx_sales_date ON sales_fact(date_id)")

    conn.commit()
    conn.close()
    print("Database structure initialized successfully with indexes.")

def populate_dimensions():
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # 1. Populate Customers
    first_names = ["James", "Mary", "John", "Patricia", "Robert", "Jennifer", "Michael", "Linda", "William", "Elizabeth", "David", "Barbara", "Richard", "Susan", "Joseph", "Jessica", "Thomas", "Sarah", "Charles", "Karen"]
    last_names = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez", "Martinez", "Hernandez", "Lopez", "Gonzalez", "Wilson", "Anderson", "Thomas", "Taylor", "Moore", "Jackson", "Martin"]
    cities = ["New York", "Los Angeles", "Chicago", "Houston", "Phoenix", "Philadelphia", "San Antonio", "San Diego", "Dallas", "San Jose"]
    segments = ["Consumer", "Corporate", "Home Office"]

    customers = []
    for i in range(1, 101): # 100 customers
        fname = random.choice(first_names)
        lname = random.choice(last_names)
        email = f"{fname.lower()}.{lname.lower()}{i}@example.com"
        city = random.choice(cities)
        segment = random.choice(segments)
        customers.append((i, fname, lname, email, city, "United States", segment))
    
    cursor.executemany("INSERT INTO dim_customers VALUES (?, ?, ?, ?, ?, ?, ?)", customers)

    # 2. Populate Products
    products_pool = [
        # Technology
        ("TechPro Laptop 15", "Technology", "Computers", 800.0, 1199.99),
        ("SmartMonitor 27", "Technology", "Monitors", 150.0, 249.99),
        ("Wireless Keyboard", "Technology", "Accessories", 25.0, 49.99),
        ("NoiseCancelling Headphones", "Technology", "Audio", 90.0, 179.99),
        ("LaserJet Printer Pro", "Technology", "Printers", 180.0, 299.99),
        # Furniture
        ("Ergonomic Office Chair", "Furniture", "Chairs", 120.0, 199.99),
        ("Standing Desk Pro", "Furniture", "Desks", 200.0, 399.99),
        ("Steel Filing Cabinet", "Furniture", "Cabinets", 60.0, 99.99),
        ("LED Desk Lamp", "Furniture", "Lighting", 15.0, 29.99),
        ("Bookshelf 5-Tier", "Furniture", "Storage", 50.0, 89.99),
        # Office Supplies
        ("Recycled Copy Paper", "Office Supplies", "Paper", 4.0, 8.99),
        ("Premium Gel Pens 12-Pack", "Office Supplies", "Writing", 3.0, 7.99),
        ("Heavy Duty Stapler", "Office Supplies", "Binding", 10.0, 19.99),
        ("Dry Erase Whiteboard", "Office Supplies", "Boards", 30.0, 59.99),
        ("Bubble Wrap 100ft", "Office Supplies", "Packaging", 8.0, 15.99)
    ]
    
    products = []
    for pid, p in enumerate(products_pool, 1):
        # p is (name, category, sub_category, cost_price, sale_price)
        # We store cost_price in dim_products, sale_price is unit_price inside sales_fact (representing actual selling list price at purchase)
        products.append((pid, p[0], p[1], p[2], p[3]))
        
    cursor.executemany("INSERT INTO dim_products VALUES (?, ?, ?, ?, ?)", products)

    # 3. Populate Salespeople
    salespeople_pool = [
        (1, "David Miller", "East", 150000.0),
        (2, "Sarah Connor", "West", 180000.0),
        (3, "John Carter", "Central", 120000.0),
        (4, "Elena Rostova", "South", 130000.0),
        (5, "Marcus Aurelius", "East", 140000.0),
        (6, "Selene Corvinus", "West", 160000.0)
    ]
    cursor.executemany("INSERT INTO dim_salespeople VALUES (?, ?, ?, ?)", salespeople_pool)

    # 4. Populate Dates (calendar for the year 2025)
    start_date = datetime(2025, 1, 1)
    dates = []
    for day_offset in range(365):
        curr = start_date + timedelta(days=day_offset)
        date_str = curr.strftime("%Y-%m-%d")
        date_id = int(curr.strftime("%Y%m%d"))
        day = curr.day
        month = curr.month
        quarter = (month - 1) // 3 + 1
        year = curr.year
        is_weekend = 1 if curr.weekday() in [5, 6] else 0
        dates.append((date_id, date_str, day, month, quarter, year, is_weekend))
        
    cursor.executemany("INSERT INTO dim_dates VALUES (?, ?, ?, ?, ?, ?, ?)", dates)

    conn.commit()
    conn.close()
    print("Dimension tables populated.")

def populate_facts():
    """Populates transactional sales fact table with simulated trends and seasonality."""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    # Retrieve products and cost prices to calculate pricing
    cursor.execute("SELECT product_id, cost_price FROM dim_products")
    products = {row[0]: row[1] for row in cursor.fetchall()}
    
    # We will generate ~2000 sales transactions throughout 2025
    random.seed(42)
    np.random.seed(42)
    
    start_date = datetime(2025, 1, 1)
    sales = []
    
    # Generate list prices: margin is generally 40% - 100% markup
    product_sale_prices = {
        # pid: cost_price * markup
        1: 1199.99, 2: 249.99, 3: 49.99, 4: 179.99, 5: 299.99,
        6: 199.99, 7: 399.99, 8: 99.99, 9: 29.99, 10: 89.99,
        11: 8.99, 12: 7.99, 13: 19.99, 14: 59.99, 15: 15.99
    }

    # Simulation parameters
    total_transactions = 2500
    
    # Pre-select date distributions to simulate monthly seasonality (high sales in Q4: Nov, Dec; lower in Jan, Feb)
    months_weights = [0.06, 0.05, 0.07, 0.08, 0.08, 0.09, 0.08, 0.08, 0.09, 0.10, 0.11, 0.11]
    
    for i in range(total_transactions):
        # Select Month based on weights
        month_idx = np.random.choice(range(12), p=months_weights)
        month = month_idx + 1
        
        # Pick a random day in that month
        if month in [4, 6, 9, 11]:
            days_in_month = 30
        elif month == 2:
            days_in_month = 28
        else:
            days_in_month = 31
            
        day = random.randint(1, days_in_month)
        sale_date = datetime(2025, month, day)
        date_id = int(sale_date.strftime("%Y%m%d"))
        
        customer_id = random.randint(1, 100)
        product_id = random.randint(1, len(products))
        salesperson_id = random.randint(1, 6)
        
        # Quantity logic: higher quantities for cheaper office supplies
        cat_cost = products[product_id]
        if cat_cost < 15.0: # Paper, Pens, Staples
            quantity = random.randint(2, 20)
        elif cat_cost < 100.0: # Chairs, Headphone, lighting
            quantity = random.randint(1, 5)
        else: # Laptops, Desks, Printers
            quantity = random.choice([1, 1, 1, 2]) # Mostly 1, rarely 2
            
        unit_price = product_sale_prices[product_id]
        cost_price = products[product_id]
        
        # Discount logic: 0%, 5%, 10%, 15%, 20%
        # High discount probabilities
        discount = np.random.choice([0.0, 0.0, 0.0, 0.05, 0.1, 0.15, 0.2], p=[0.5, 0.2, 0.1, 0.1, 0.05, 0.03, 0.02])
        
        total_amount = round((unit_price * quantity) * (1.0 - discount), 2)
        total_cost = round(cost_price * quantity, 2)
        profit = round(total_amount - total_cost, 2)
        
        sales.append((customer_id, product_id, salesperson_id, date_id, quantity, unit_price, discount, total_amount, profit))

    # Insert into database
    cursor.executemany("""
        INSERT INTO sales_fact (customer_id, product_id, salesperson_id, date_id, quantity, unit_price, discount, total_amount, profit)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, sales)
    
    conn.commit()
    conn.close()
    print(f"Fact table populated with {total_transactions} sales transactions.")

if __name__ == "__main__":
    init_db()
    populate_dimensions()
    populate_facts()
    print("Database populate script completed.")
