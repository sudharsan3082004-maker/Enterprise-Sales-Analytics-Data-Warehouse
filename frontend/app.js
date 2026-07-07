// Configuration
const API_BASE = window.location.origin;

// Application State
let state = {
    currentView: 'trends',
    kpis: {},
    trends: [],
    products: [],
    salespeople: [],
    segments: [],
    loyalty: [],
    dbSchema: {},
    selectedTable: null,
    lastConsoleResults: null
};

// SQL query previews to display in UI for educational/architectural transparency
const SQL_PREVIEWS = {
    trends: `SELECT 
    d.year, d.month,
    SUM(f.total_amount) as sales,
    SUM(f.profit) as profit,
    SUM(f.quantity) as units,
    LAG(SUM(f.total_amount), 1) OVER (ORDER BY d.year, d.month) as prev_sales
FROM sales_fact f
JOIN dim_dates d ON f.date_id = d.date_id
GROUP BY d.year, d.month
ORDER BY d.year, d.month;`,

    products: `SELECT 
    p.category, p.sub_category,
    SUM(f.quantity) as units_sold,
    SUM(f.total_amount) as total_revenue,
    SUM(f.profit) as total_profit,
    (SUM(f.profit) / SUM(f.total_amount)) * 100 as margin_pct
FROM sales_fact f
JOIN dim_products p ON f.product_id = p.product_id
GROUP BY p.category, p.sub_category
ORDER BY total_revenue DESC;`,

    salespeople: `SELECT 
    s.name, s.region,
    SUM(f.total_amount) as total_sales, s.target,
    (SUM(f.total_amount) / s.target) * 100 as achievement_pct,
    RANK() OVER (PARTITION BY s.region ORDER BY SUM(f.total_amount) DESC) as regional_rank
FROM sales_fact f
JOIN dim_salespeople s ON f.salesperson_id = s.salesperson_id
GROUP BY s.salesperson_id, s.name, s.region, s.target
ORDER BY s.region, total_sales DESC;`,

    loyalty: `SELECT 
    c.customer_id,
    c.first_name || ' ' || c.last_name as customer_name,
    COUNT(f.sale_id) as purchase_frequency,
    SUM(f.total_amount) as monetary_value,
    RANK() OVER (ORDER BY SUM(f.total_amount) DESC) as customer_rank
FROM sales_fact f
JOIN dim_customers c ON f.customer_id = c.customer_id
GROUP BY c.customer_id
ORDER BY monetary_value DESC LIMIT 20;`
};

// Document Ready
document.addEventListener('DOMContentLoaded', () => {
    setupViewRouter();
    setupSqlConsole();
    setupDbBrowser();
    
    // Set up static SQL code previews
    document.getElementById('query-preview-trends').textContent = SQL_PREVIEWS.trends;
    document.getElementById('query-preview-products').textContent = SQL_PREVIEWS.products;
    document.getElementById('query-preview-salespeople').textContent = SQL_PREVIEWS.salespeople;
    document.getElementById('query-preview-loyalty').textContent = SQL_PREVIEWS.loyalty;
    
    // Initial fetch
    loadDashboardTrends();
});

// --- View Router ---
function setupViewRouter() {
    const menuItems = document.querySelectorAll('.menu-item');
    const viewPanes = document.querySelectorAll('.view-pane');
    const viewTitle = document.getElementById('current-view-title');
    const viewSubtitle = document.getElementById('current-view-subtitle');

    menuItems.forEach(item => {
        item.addEventListener('click', () => {
            const targetView = item.getAttribute('data-view');
            
            menuItems.forEach(mi => mi.classList.remove('active'));
            item.classList.add('active');
            
            viewPanes.forEach(pane => {
                if (pane.id === `${targetView}-view`) {
                    pane.classList.add('active');
                } else {
                    pane.classList.remove('active');
                }
            });
            
            state.currentView = targetView;
            
            // Switch headers & fetch data
            if (targetView === 'trends') {
                viewTitle.textContent = "Sales Trends Timeline";
                viewSubtitle.textContent = "Month-over-Month Growth Ledger & Dynamic Seasonality Charts";
                loadDashboardTrends();
            } else if (targetView === 'products') {
                viewTitle.textContent = "Product Categories Analytics";
                viewSubtitle.textContent = "Subcategory performance, margins, and sales volume share";
                loadProductPerformance();
            } else if (targetView === 'salespeople') {
                viewTitle.textContent = "Sales Team Performance Rankings";
                viewSubtitle.textContent = "Window partition ranking lists based on revenue targets";
                loadSalespersonPerformance();
            } else if (targetView === 'loyalty') {
                viewTitle.textContent = "Customer Cohorts & Lifetime Value";
                viewSubtitle.textContent = "Customer segments and monetary analysis (RFM rankings)";
                loadCustomerLoyalty();
            } else if (targetView === 'console') {
                viewTitle.textContent = "SQL Query Sandbox Console";
                viewSubtitle.textContent = "Write custom read-only SQL queries to inspect the schema";
            } else if (targetView === 'db-browser') {
                viewTitle.textContent = "SQLite Relational Schema Inspector";
                viewSubtitle.textContent = "Explore raw tables, fields, columns, and rows directly";
                loadDbSchema();
            }
        });
    });
}

// --- Sales Trends API & Charting ---
function loadDashboardTrends() {
    // 1. Fetch KPIs
    fetch(`${API_BASE}/api/analytics/kpis`)
        .then(res => res.json())
        .then(data => {
            state.kpis = data;
            document.getElementById('kpi-sales').textContent = formatCurrency(data.total_sales);
            document.getElementById('kpi-profit').textContent = formatCurrency(data.total_profit);
            document.getElementById('kpi-margin').textContent = `${data.profit_margin}%`;
            document.getElementById('kpi-aov').textContent = formatCurrency(data.avg_order_value);
        })
        .catch(err => console.error("Error loading KPIs:", err));

    // 2. Fetch monthly trend rows
    fetch(`${API_BASE}/api/analytics/trends`)
        .then(res => res.json())
        .then(trends => {
            state.trends = trends;
            renderTrendsTable(trends);
            drawTrendsLineChart(trends);
        })
        .catch(err => console.error("Error loading trends:", err));
}

function renderTrendsTable(trends) {
    const tbody = document.getElementById('trends-tbody');
    tbody.innerHTML = trends.map(t => {
        const growth = t.mom_growth_pct;
        let growthClass = "";
        let growthText = "N/A";
        
        if (growth !== null) {
            growthClass = growth >= 0 ? "kpi-trend up" : "kpi-trend" ;
            growthText = growth >= 0 ? `▲ ${growth}%` : `▼ ${growth}%`;
        }
        
        const monthName = new Date(2025, t.month - 1, 1).toLocaleString('default', { month: 'long' });
        
        return `
            <tr>
                <td>${t.year}</td>
                <td style="font-weight: 600;">${monthName}</td>
                <td>${formatCurrency(t.sales)}</td>
                <td style="color:#818cf8; font-weight:500;">${formatCurrency(t.profit)}</td>
                <td>${t.units.toLocaleString()}</td>
                <td style="color:var(--text-muted);">${t.prev_month_sales ? formatCurrency(t.prev_month_sales) : '-'}</td>
                <td class="${growthClass}" style="font-weight: 700;">${growthText}</td>
            </tr>
        `;
    }).join('');
}

// Draw a beautiful custom HTML canvas line chart
function drawTrendsLineChart(trends) {
    const canvas = document.getElementById('salesTrendCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // Reset canvas resolution
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    
    // Draw styles
    const paddingLeft = 60;
    const paddingRight = 30;
    const paddingTop = 40;
    const paddingBottom = 40;
    const graphWidth = width - paddingLeft - paddingRight;
    const graphHeight = height - paddingTop - paddingBottom;
    
    // Get max sales values for range scaling
    const maxVal = Math.max(...trends.map(t => t.sales)) * 1.1; // Add 10% spacing top
    
    // Draw Grid Lines & Y Axis Labels
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '9px Plus Jakarta Sans';
    ctx.textAlign = 'right';
    
    const gridCount = 5;
    for (let i = 0; i <= gridCount; i++) {
        const yVal = (maxVal / gridCount) * i;
        const y = height - paddingBottom - (yVal / maxVal) * graphHeight;
        
        // Draw grid horizontal line
        ctx.beginPath();
        ctx.moveTo(paddingLeft, y);
        ctx.lineTo(width - paddingRight, y);
        ctx.stroke();
        
        // Label
        ctx.fillText(formatCompactCurrency(yVal), paddingLeft - 10, y + 3);
    }
    
    // X Axis Labels (Months)
    ctx.textAlign = 'center';
    const monthShorts = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    
    const xCoords = [];
    trends.forEach((t, i) => {
        const x = paddingLeft + (i / (trends.length - 1)) * graphWidth;
        xCoords.push(x);
        
        ctx.fillText(monthShorts[t.month - 1], x, height - paddingBottom + 18);
    });
    
    // DRAW REVENUE GRADIENT FILL & LINE
    // Create fill path
    ctx.beginPath();
    ctx.moveTo(xCoords[0], height - paddingBottom);
    trends.forEach((t, i) => {
        const y = height - paddingBottom - (t.sales / maxVal) * graphHeight;
        ctx.lineTo(xCoords[i], y);
    });
    ctx.lineTo(xCoords[xCoords.length - 1], height - paddingBottom);
    ctx.closePath();
    
    // Gradient fill
    const fillGrad = ctx.createLinearGradient(0, paddingTop, 0, height - paddingBottom);
    fillGrad.addColorStop(0, 'rgba(99, 102, 241, 0.25)');
    fillGrad.addColorStop(1, 'rgba(99, 102, 241, 0.0)');
    ctx.fillStyle = fillGrad;
    ctx.fill();
    
    // Draw line
    ctx.beginPath();
    trends.forEach((t, i) => {
        const y = height - paddingBottom - (t.sales / maxVal) * graphHeight;
        if (i === 0) ctx.moveTo(xCoords[i], y);
        else ctx.lineTo(xCoords[i], y);
    });
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 3;
    ctx.stroke();
    
    // DRAW PROFIT LINE (Emerald color)
    ctx.beginPath();
    trends.forEach((t, i) => {
        const y = height - paddingBottom - (t.profit / maxVal) * graphHeight;
        if (i === 0) ctx.moveTo(xCoords[i], y);
        else ctx.lineTo(xCoords[i], y);
    });
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]); // Dashed line for profit
    ctx.stroke();
    ctx.setLineDash([]); // Reset
    
    // Dots on points
    trends.forEach((t, i) => {
        const ySales = height - paddingBottom - (t.sales / maxVal) * graphHeight;
        ctx.beginPath();
        ctx.arc(xCoords[i], ySales, 4, 0, 2 * Math.PI);
        ctx.fillStyle = '#818cf8';
        ctx.fill();
        ctx.strokeStyle = '#060913';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    });
    
    // Legend overlay
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6366f1';
    ctx.font = '10px Plus Jakarta Sans';
    ctx.fillText('● Monthly Revenue', paddingLeft + 10, paddingTop - 15);
    ctx.fillStyle = '#10b981';
    ctx.fillText('--- Monthly profit', paddingLeft + 130, paddingTop - 15);
}

// --- Product Performance ---
function loadProductPerformance() {
    fetch(`${API_BASE}/api/analytics/products`)
        .then(res => res.json())
        .then(data => {
            state.products = data;
            renderProductsTable(data);
            drawProductsBarChart(data);
        })
        .catch(err => console.error("Error loading products:", err));
}

function renderProductsTable(products) {
    const tbody = document.getElementById('products-tbody');
    tbody.innerHTML = products.map(p => `
        <tr>
            <td style="font-weight:600; color:var(--text-primary);">${escapeHtml(p.category)}</td>
            <td>${escapeHtml(p.sub_category)}</td>
            <td>${p.transaction_count.toLocaleString()}</td>
            <td>${p.units_sold.toLocaleString()}</td>
            <td>${formatCurrency(p.total_revenue)}</td>
            <td style="color:#34d399;">${formatCurrency(p.total_profit)}</td>
            <td>
                <span class="achievement-badge achieve-high">${p.margin_pct}%</span>
            </td>
        </tr>
    `).join('');
}

// Draw a beautiful custom HTML canvas bar chart
function drawProductsBarChart(products) {
    const canvas = document.getElementById('productCategoryCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    
    // Group by high level category: Technology, Furniture, Office Supplies
    const categories = {};
    products.forEach(p => {
        categories[p.category] = (categories[p.category] || 0) + p.total_revenue;
    });
    
    const keys = Object.keys(categories);
    const vals = Object.values(categories);
    
    const paddingLeft = 70;
    const paddingRight = 30;
    const paddingTop = 40;
    const paddingBottom = 50;
    const graphWidth = width - paddingLeft - paddingRight;
    const graphHeight = height - paddingTop - paddingBottom;
    
    const maxVal = Math.max(...vals) * 1.1;
    
    // Grid Lines & Y Axis Labels
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillStyle = '#64748b';
    ctx.font = '9px Plus Jakarta Sans';
    ctx.textAlign = 'right';
    
    const gridCount = 4;
    for (let i = 0; i <= gridCount; i++) {
        const yVal = (maxVal / gridCount) * i;
        const y = height - paddingBottom - (yVal / maxVal) * graphHeight;
        
        ctx.beginPath();
        ctx.moveTo(paddingLeft, y);
        ctx.lineTo(width - paddingRight, y);
        ctx.stroke();
        
        ctx.fillText(formatCompactCurrency(yVal), paddingLeft - 12, y + 3);
    }
    
    // Draw Bars
    const barWidth = 60;
    const gap = (graphWidth - (barWidth * keys.length)) / (keys.length + 1);
    
    keys.forEach((cat, i) => {
        const val = categories[cat];
        const x = paddingLeft + gap + i * (barWidth + gap);
        const barHeight = (val / maxVal) * graphHeight;
        const y = height - paddingBottom - barHeight;
        
        // Gradient color for bars
        const grad = ctx.createLinearGradient(0, y, 0, height - paddingBottom);
        if (cat === "Technology") {
            grad.addColorStop(0, '#6366f1');
            grad.addColorStop(1, '#3b82f6');
        } else if (cat === "Furniture") {
            grad.addColorStop(0, '#f43f5e');
            grad.addColorStop(1, '#be123c');
        } else {
            grad.addColorStop(0, '#10b981');
            grad.addColorStop(1, '#047857');
        }
        
        // Draw bar
        ctx.fillStyle = grad;
        // Rounded bar top
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, [8, 8, 0, 0]);
        ctx.fill();
        
        // Draw label
        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px Plus Jakarta Sans';
        ctx.textAlign = 'center';
        ctx.fillText(cat, x + barWidth/2, height - paddingBottom + 18);
        
        // Draw value on top of bar
        ctx.fillStyle = 'white';
        ctx.font = 'bold 9px Plus Jakarta Sans';
        ctx.fillText(formatCompactCurrency(val), x + barWidth/2, y - 8);
    });
}

// --- Salesperson rankings ---
function loadSalespersonPerformance() {
    fetch(`${API_BASE}/api/analytics/salespeople`)
        .then(res => res.json())
        .then(data => {
            state.salespeople = data;
            renderSalespersonTable(data);
        })
        .catch(err => console.error("Error loading salespeople:", err));
}

function renderSalespersonTable(salespeople) {
    const tbody = document.getElementById('salesperson-tbody');
    tbody.innerHTML = salespeople.map(s => {
        const rate = s.achievement_pct;
        const rateClass = rate >= 100 ? "achieve-high" : "achieve-low";
        
        return `
            <tr>
                <td style="font-weight: 800; color: #f59e0b;">#${s.regional_rank}</td>
                <td style="font-weight: 600;">${escapeHtml(s.salesperson_name)}</td>
                <td>
                    <span class="skill-tag" style="background:rgba(99,102,241,0.1); color:#818cf8; border:1px solid rgba(99,102,241,0.2); padding:0.2rem 0.5rem; border-radius:6px;">
                        ${escapeHtml(s.region)}
                    </span>
                </td>
                <td>${formatCurrency(s.total_sales)}</td>
                <td style="color:var(--text-muted);">${formatCurrency(s.target)}</td>
                <td>
                    <span class="achievement-badge ${rateClass}">${rate}%</span>
                </td>
            </tr>
        `;
    }).join('');
}

// --- Customer Loyalty ---
function loadCustomerLoyalty() {
    // 1. Load Segments
    fetch(`${API_BASE}/api/analytics/segments`)
        .then(res => res.json())
        .then(data => {
            state.segments = data;
            renderSegmentsTable(data);
        })
        .catch(err => console.error("Error segments:", err));

    // 2. Load Top Customers
    fetch(`${API_BASE}/api/analytics/loyalty`)
        .then(res => res.json())
        .then(data => {
            state.loyalty = data;
            renderLoyaltyTable(data);
        })
        .catch(err => console.error("Error loyalty:", err));
}

function renderSegmentsTable(segments) {
    const tbody = document.getElementById('segments-tbody');
    tbody.innerHTML = segments.map(s => `
        <tr>
            <td style="font-weight:600; color:var(--text-primary);">${escapeHtml(s.segment)}</td>
            <td>${s.customer_count}</td>
            <td>${s.orders_count.toLocaleString()}</td>
            <td>${formatCurrency(s.total_revenue)}</td>
            <td>${formatCurrency(s.avg_order_value)}</td>
            <td style="color:#10b981;">${formatCurrency(s.total_profit)}</td>
        </tr>
    `).join('');
}

function renderLoyaltyTable(loyalty) {
    const tbody = document.getElementById('loyalty-tbody');
    tbody.innerHTML = loyalty.map(l => `
        <tr>
            <td style="font-weight: 700; color: var(--text-muted);">#${l.customer_rank}</td>
            <td style="font-weight: 600; color: white;">${escapeHtml(l.customer_name)}</td>
            <td>${escapeHtml(l.segment)}</td>
            <td>${escapeHtml(l.city)}</td>
            <td>${l.purchase_frequency} orders</td>
            <td style="color:var(--text-muted); font-size: 0.8rem;">${l.last_purchase_date}</td>
            <td style="color:#10b981; font-weight:700;">${formatCurrency(l.monetary_value)}</td>
        </tr>
    `).join('');
}

// --- SQL Console sandbox ---
function setupSqlConsole() {
    const runBtn = document.getElementById('btn-run-query');
    const sqlTextarea = document.getElementById('sql-console-textarea');
    const tableResults = document.getElementById('console-results-table');
    const thead = document.getElementById('console-thead');
    const tbody = document.getElementById('console-tbody');
    const statusBox = document.getElementById('console-status');
    const errorBox = document.getElementById('console-error');
    const exportBtn = document.getElementById('btn-export-csv');

    runBtn.addEventListener('click', () => {
        const query = sqlTextarea.value.trim();
        if (!query) return;

        statusBox.textContent = "Executing query in warehouse...";
        statusBox.style.color = "var(--text-secondary)";
        tableResults.style.display = "none";
        errorBox.style.display = "none";
        exportBtn.style.display = "none";

        fetch(`${API_BASE}/api/analytics/custom`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: query })
        })
        .then(res => {
            if (!res.ok) return res.json().then(e => { throw new Error(e.detail || "Query failed") });
            return res.json();
        })
        .then(data => {
            state.lastConsoleResults = data;
            
            if (!data.columns || data.columns.length === 0) {
                statusBox.textContent = "Query executed successfully. 0 records returned.";
                return;
            }
            
            statusBox.textContent = `Query completed successfully. ${data.rows.length} rows returned.`;
            statusBox.style.color = "var(--accent-emerald)";
            
            // Render Headers
            thead.innerHTML = `
                <tr>
                    ${data.columns.map(col => `<th>${escapeHtml(col)}</th>`).join('')}
                </tr>
            `;
            
            // Render Rows
            if (data.rows.length === 0) {
                tbody.innerHTML = `<tr><td colspan="${data.columns.length}" style="text-align:center; color:var(--text-muted); padding: 2rem;">No rows returned.</td></tr>`;
            } else {
                tbody.innerHTML = data.rows.map(row => `
                    <tr>
                        ${data.columns.map(col => `<td>${row[col] !== null ? escapeHtml(String(row[col])) : '<span style="color:var(--text-muted);">NULL</span>'}</td>`).join('')}
                    </tr>
                `).join('');
            }
            
            tableResults.style.display = "table";
            exportBtn.style.display = "block";
        })
        .catch(err => {
            statusBox.textContent = "Query failed.";
            statusBox.style.color = "var(--accent-rose)";
            errorBox.textContent = err.message;
            errorBox.style.display = "block";
        });
    });
    
    // CSV Export
    exportBtn.addEventListener('click', () => {
        if (!state.lastConsoleResults) return;
        downloadCSV(state.lastConsoleResults);
    });
}

function downloadCSV(data) {
    const csvContent = [];
    // Headers
    csvContent.push(data.columns.join(','));
    
    // Rows
    data.rows.forEach(row => {
        const line = data.columns.map(col => {
            let val = row[col];
            if (val === null || val === undefined) return '';
            val = String(val).replace(/"/g, '""'); // escape quotes
            if (val.includes(',') || val.includes('\n') || val.includes('"')) {
                val = `"${val}"`;
            }
            return val;
        });
        csvContent.push(line.join(','));
    });
    
    const blob = new Blob([csvContent.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", "sales_report_export.csv");
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// --- SQLite Database Inspector ---
function setupDbBrowser() {
    // Schema Loader is triggered when routing tab clicks it
}

function loadDbSchema() {
    fetch(`${API_BASE}/api/database/schema`)
        .then(res => res.json())
        .then(schema => {
            state.dbSchema = schema;
            renderTablesList(schema);
            
            const tables = Object.keys(schema);
            if (tables.length > 0 && !state.selectedTable) {
                selectTable(tables[0]);
            } else if (state.selectedTable && tables.includes(state.selectedTable)) {
                selectTable(state.selectedTable);
            }
        })
        .catch(err => console.error("Error loading schema:", err));
}

function renderTablesList(schema) {
    const container = document.getElementById('db-tables-list');
    const tables = Object.keys(schema);
    
    container.innerHTML = `
        <span class="section-label" style="margin-bottom:0.5rem;">Tables (${tables.length})</span>
        ${tables.map(table => `
            <button class="db-table-btn ${state.selectedTable === table ? 'active' : ''}" onclick="selectTable('${table}')" style="text-align:left; background:transparent; border:1px solid transparent; color:var(--text-secondary); padding:0.6rem 1rem; border-radius:8px; cursor:pointer; font-size:0.85rem; font-weight:600; width:100%;">
                📁 ${table}
            </button>
        `).join('')}
    `;
}

function selectTable(tableName) {
    state.selectedTable = tableName;
    
    // Highlight table button
    const btns = document.querySelectorAll('.db-table-btn');
    btns.forEach(btn => {
        if (btn.textContent.includes(tableName)) {
            btn.classList.add('active');
            btn.style.background = 'rgba(99,102,241,0.1)';
            btn.style.color = '#818cf8';
            btn.style.borderColor = 'rgba(99,102,241,0.2)';
        } else {
            btn.classList.remove('active');
            btn.style.background = 'transparent';
            btn.style.color = 'var(--text-secondary)';
            btn.style.borderColor = 'transparent';
        }
    });
    
    document.getElementById('db-table-info').textContent = `Browsing SQLite table: ${tableName}`;
    
    // Fetch rows
    fetch(`${API_BASE}/api/database/tables/${tableName}?limit=50`)
        .then(res => res.json())
        .then(data => {
            renderTableRawData(data);
        })
        .catch(err => {
            console.error(err);
            document.getElementById('db-raw-tbody').innerHTML = `
                <tr>
                    <td class="empty-state" style="color:var(--accent-rose)">Failed to load data for ${tableName}</td>
                </tr>
            `;
        });
}

function renderTableRawData(data) {
    const thead = document.getElementById('db-raw-thead');
    const tbody = document.getElementById('db-raw-tbody');
    const countEl = document.getElementById('db-row-count');
    
    if (!data.columns || data.columns.length === 0) {
        thead.innerHTML = "";
        tbody.innerHTML = '<tr><td class="empty-state">Empty schema</td></tr>';
        countEl.textContent = "";
        return;
    }
    
    countEl.textContent = `${data.rows.length} rows (limit 50)`;
    
    // Header
    thead.innerHTML = `
        <tr>
            ${data.columns.map(col => `<th>${escapeHtml(col)}</th>`).join('')}
        </tr>
    `;
    
    // Rows
    if (data.rows.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="${data.columns.length}" class="empty-state" style="padding: 3rem 0; text-align:center;">
                    Table is empty
                </td>
            </tr>
        `;
        return;
    }
    
    tbody.innerHTML = data.rows.map(row => `
        <tr>
            ${data.columns.map(col => {
                let cellVal = row[col];
                if (cellVal === null || cellVal === undefined) {
                    return `<td style="color:var(--text-muted); font-style:italic;">NULL</td>`;
                }
                return `<td title="${escapeHtml(String(row[col]))}">${escapeHtml(String(cellVal))}</td>`;
            }).join('')}
        </tr>
    `).join('');
}

// --- Explain Query plan modal views ---
function viewExplainPlan(queryName) {
    fetch(`${API_BASE}/api/analytics/explain/${queryName}`)
        .then(res => res.json())
        .then(steps => {
            const body = document.getElementById('explain-modal-body');
            
            // Format explains
            const stepsHtml = steps.map(step => `
                <div style="border-bottom:1px solid rgba(255,255,255,0.05); padding:0.75rem 0; font-family:var(--font-mono); font-size:0.8rem;">
                    <div style="color:#38bdf8; font-weight:600; margin-bottom:0.25rem;">Detail: ${escapeHtml(step.detail)}</div>
                    <div style="color:var(--text-secondary); display:flex; gap:1.5rem;">
                        <span>Node ID: ${step.id}</span>
                        <span>Parent ID: ${step.parent}</span>
                    </div>
                </div>
            `).join('');
            
            body.innerHTML = `
                <p style="font-size:0.85rem; color:var(--text-secondary); margin-bottom:1rem; line-height:1.4;">
                    SQLite generated execution plan for query <code>${queryName}</code>:
                </p>
                <div style="background:#040713; border:1px solid var(--border-color); border-radius:10px; padding:1rem; max-height:400px; overflow-y:auto;">
                    ${stepsHtml || '<p style="color:var(--text-muted);">No execution steps returned.</p>'}
                </div>
            `;
            
            document.getElementById('explain-modal').style.display = 'flex';
        })
        .catch(err => alert("Explain error: " + err.message));
}

function closeExplainModal() {
    document.getElementById('explain-modal').style.display = 'none';
}

// --- Helpers ---
function formatCurrency(val) {
    if (val === null || val === undefined) return "$0.00";
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val);
}

function formatCompactCurrency(val) {
    if (val === null || val === undefined) return "$0";
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact' }).format(val);
}

function escapeHtml(str) {
    if (!str) return "";
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Global window attachments
window.selectTable = selectTable;
window.closeExplainModal = closeExplainModal;
window.viewExplainPlan = viewExplainPlan;
