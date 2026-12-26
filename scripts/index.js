import { parseRecordsToRows, onOpenDialog, onCloseDialog, onDialogClose,
         onDownloadReport, parseDashboardData, renderTrendChart,
         aggregateByPeriod, parseBestRecords, CONFIG } from "./utils.js";


const toPascal = s => s.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('');

function renderDashboard(allStats) {
    const dashboard = document.getElementById("dashboard");
    for (const [type, data] of Object.entries(allStats)) {
        if (type === "Others" && data.count === 0)
            continue;  // 若類型為其他且數量為0，則不顯示
        const { label, emoji, color } = CONFIG[type];
        const t = data.totalTime;
        const timeStr = t.h > 0 ? `${t.h}h ${t.m}m` : `${t.m}m`;
        const distStr = data.distUnit !== null
            ? (type === "Swim" ? `${Math.round(data.totalDist)}m` : `${data.totalDist.toFixed(1)}km`)
            : "—";
        dashboard.insertAdjacentHTML("beforeend", `
            <div class="dashboard-card" style="--card-color: ${color}">
                <div class="card-title">
                    ${emoji}<a href="${type}.html"> ${label}</a>
                </div>
                <div class="card-count">${data.count} 次</div>
                <div class="card-time">${data.count > 0 ? timeStr : "—"}</div>
                <div class="card-dist">${data.count > 0 ? distStr : "—"}</div>
            </div>
        `);
    }
}

function renderBestRecords(allBest, stravaRecords) {
    const container = document.getElementById("best-records");
    const items = [
        { emoji: "🏊", label: "游泳最長",   data: allBest.Swim?.bestDist, fmt: v => `${Math.round(v)}m` },
        { emoji: "🚴", label: "騎行最長",   data: allBest.Ride?.bestDist, fmt: v => `${v.toFixed(1)}km` },
        { emoji: "🚴", label: "騎行最大爬升", data: allBest.Ride?.bestElev, fmt: v => `${Math.round(v)}m` },
        { emoji: "🏃", label: "跑步最長",   data: allBest.Run?.bestDist,  fmt: v => `${v.toFixed(1)}km` },
        { emoji: "🏃", label: "跑步最大爬升", data: allBest.Run?.bestElev,  fmt: v => `${Math.round(v)}m` },
    ];

    items.forEach(({ emoji, label, data, fmt }) => {
        if (!data) return;
        container.insertAdjacentHTML("beforeend", `
            <div class="best-record-row">
                <span class="best-label">${emoji} ${label}</span>
                <a href="${data.url}" target="_blank" class="best-value">${fmt(data.value)}</a>
                <span class="best-date">${data.date}</span>
            </div>
        `);
    });

    Object.entries(stravaRecords).forEach(([dist, data]) => {
        const url = `https://www.strava.com/activities/${data.ID}`;
        container.insertAdjacentHTML("beforeend", `
            <div class="best-record-row">
                <span class="best-label">🏃 ${dist}</span>
                <a href="${url}" target="_blank" class="best-value">${data.time}</a>
                <span class="best-date">${data.date}</span>
            </div>
        `);
    });
}

function updateChart() {
    const records = cachedRecords[trend.type];
    const data = aggregateByPeriod(trend.type, records, trend.period);
    const color = CONFIG[trend.type].color;
    document.getElementById("trend-chart").style.setProperty("--chart-color", color);
    renderTrendChart(data);
}


const dialog = document.getElementById('reportDialog');
const openBtn = document.getElementById('openReportBtn');
const cancelBtn = document.getElementById('cancelBtn');
const downloadBtn = document.getElementById("downloadBtn");

const rows = [];
const cachedRecords = {};
const dashboardStats = {};
const allBest = {};
const types = ["swim", "ride", "run", "weight_training", "others"];
for (const type of types) {
    const capitalizedType = toPascal(type);
    const res = await fetch(`./python/data/${type}.json`);
    const records = await res.json();
    cachedRecords[capitalizedType] = records;
    const _rows = parseRecordsToRows(capitalizedType, records);
    rows.push(..._rows);
    dashboardStats[capitalizedType] = parseDashboardData(capitalizedType, records);
    allBest[capitalizedType] = parseBestRecords(capitalizedType, records);
}
// Strava上的各距離跑步最佳紀錄，並加上日期
const res = await fetch('./python/data/strava_run_best_efforts.json');
const stravaRecords = await res.json();
Object.entries(stravaRecords).forEach(([dist, data]) => {
    const filterRow = rows.find(row => row.url.match(/[0-9]+$/)[0] === data.ID);
    if (filterRow !== undefined) {
        stravaRecords[dist].date = [
            filterRow.start.getFullYear(),
            String(filterRow.start.getMonth() + 1).padStart(2, "0"),
            String(filterRow.start.getDate() + 1).padStart(2, "0"),
        ].join("-");
    }
});


renderDashboard(dashboardStats);
renderBestRecords(allBest, stravaRecords);

let trend = {
    type: document.querySelector(".type-btn.active").dataset.type,
    period: document.querySelector(".period-btn.active").dataset.period,
};

updateChart();

openBtn.addEventListener("click", onOpenDialog);
cancelBtn.addEventListener('click', onCloseDialog);
dialog.addEventListener('close', () => {
    onDialogClose(rows);
});
document.getElementById('confirmBtn').addEventListener('click', (e) => {
    dialog.close('confirm');
});
downloadBtn.addEventListener("click", onDownloadReport);
document.querySelectorAll(".toggle-btn").forEach(btn => {
    btn.addEventListener("click", (e) => {
        document.querySelector(".toggle-btn.active").classList.remove("active");
        e.target.classList.add("active");

        document.getElementById('recentDays').innerHTML = e.target.dataset.range;
        const days = parseInt(e.target.dataset.range);
        const newStats = {};
        for (const [type, records] of Object.entries(cachedRecords)) {
            newStats[type] = parseDashboardData(type, records, days);
        }
        document.getElementById("dashboard").innerHTML = "";
        renderDashboard(newStats);
    });
});


document.querySelectorAll(".type-btn").forEach(btn => {
    btn.addEventListener("click", e => {
        document.querySelector(".type-btn.active").classList.remove("active");
        e.target.classList.add("active");
        trend.type = e.target.dataset.type;
        updateChart();
    });
});

// 切換到最多的活動類型
const sortedStats = Object.entries(dashboardStats)
    .sort(([, a], [, b]) => b.count - a.count);
document.querySelector(`button[data-type="${sortedStats[0][0]}"]`).click();

document.querySelectorAll(".period-btn").forEach(btn => {
    btn.addEventListener("click", e => {
        document.querySelector(".period-btn.active").classList.remove("active");
        e.target.classList.add("active");
        trend.period = e.target.dataset.period;
        document.getElementById('trend-period').innerText = ` ${e.target.innerText}`;
        updateChart();
    });
});

const tooltip = document.getElementById("rowTooltip");