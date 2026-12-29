"use strict";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog");
const paths = {
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  moon: "M20 15A9 9 0 0 1 9 3a9.5 9.5 0 1 0 11 12Z",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  add: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12h10M12 7v10",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2",
  settings:
    "M4 7h6m4 0h6M4 17h10m4 0h2M14 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  plus: "M4 12h16M12 4v16",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  calendar: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16",
  income: "M19 5 5 19M5 7v12h12",
  spending: "M5 19 19 5M7 5h12v12",
  saved: "M5 7h15v13H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2l13-2v5M20 11h-6v5h6",
  example: "M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5",
  spark: "M10 3Q10 12 2 13Q10 13 10 22Q11 13 19 13Q10 12 10 3ZM19 2v6M16 5h6",
  close: "M6 6l12 12M6 18 18 6",
};
const icon = (k) =>
  `<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const money = (n) =>
  (n / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: n % 100 ? 2 : 0,
  });
const validMonth = (m) => /^[1-9]\d{3}-(0[1-9]|1[012])$/.test(m);
const key = (d) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
function shift(m, n) {
  const [y, b] = m.split("-").map(Number);
  return key(new Date(y, b - 1 + n, 1));
}
const label = (m, short = false) =>
  new Date(m + "-01T12:00:00").toLocaleDateString(
    "en-US",
    short ? { month: "short" } : { month: "long", year: "numeric" },
  );
const groups = [
  "Income",
  "Expenses",
  "Savings contributions",
  "Accounts",
  "Debts",
];
const categories = [
  "Housing",
  "Utilities",
  "Groceries",
  "Gas/transport",
  "Insurance",
  "Phone/internet",
  "Subscriptions",
  "Dining",
  "Medical",
  "Debt payments",
  "Other",
];
const titles = ["Income", "Spending", "Saved"],
  symbols = ["income", "spending", "saved"];
const tabs = ["Dashboard", "Add/Month", "History", "Settings"];
const colors = [
  "#50dca6",
  "#77afff",
  "#b9a1ff",
  "#f3b86d",
  "#ff8c9b",
  "#57cfdc",
  "#e895ce",
  "#97cd70",
  "#ed9367",
  "#8b9bff",
  "#cad5df",
];
const today = key(new Date()),
  storageKey = "evergreen.v1";
let month = today,
  tab = 0,
  real = {},
  sample = null,
  light = false,
  draft,
  blocked = false,
  lastRead = null;
function validate(obj) {
  if (
    obj?.version !== 1 ||
    !obj.months ||
    typeof obj.months !== "object" ||
    Array.isArray(obj.months)
  )
    throw Error();
  for (const [m, rows] of Object.entries(obj.months)) {
    if (
      !validMonth(m) ||
      !Array.isArray(rows) ||
      !rows.every(
        (r) =>
          r &&
          Number.isInteger(r.g) &&
          r.g >= 0 &&
          r.g < 5 &&
          typeof r.name === "string" &&
          r.name.trim() &&
          r.name.length <= 80 &&
          Number.isSafeInteger(r.amount) &&
          (r.g === 2 || r.amount >= 0) &&
          Math.abs(r.amount) <= 99999999999 &&
          typeof r.repeat === "boolean" &&
          (r.series === undefined ||
            (typeof r.series === "string" && r.series.length > 0 && r.series.length <= 100)) &&
          (r.stop === undefined || (r.stop === true && r.series && r.repeat && r.g < 2)),
      )
    )
      throw Error();
  }
  if (obj.source) return validate({ version: 1, months: obj.source });
  return obj.months;
}
try {
  const raw = lastRead = localStorage.getItem(storageKey);
  if (raw) real = validate(JSON.parse(raw));
  light = localStorage.getItem("theme") === "light";
} catch {
  blocked = true;
  $("#warning").textContent =
    "Cannot read saved data. Saving is paused to protect existing records. Check browser storage or restore a backup.";
}
const source = () => sample || real;
const recurring = (r) => r.g < 2 && r.repeat === true;

// Legacy copies have no ID. Match each recurring name once per occurrence,
// keeping duplicate categories independent. Never modify the stored arrays.
function timeline(records = source()) {
  const events = {}, active = new Map();
  for (const m of Object.keys(records).sort()) {
    const available = new Map(active);
    events[m] = [];
    for (const [i, row] of records[m].entries()) {
      if (!recurring(row)) {
        events[m].push(row);
        continue;
      }
      let id = row.series;
      if (!id) {
        id = [...available].find(([, r]) =>
          r.g === row.g && r.name === row.name)?.[0] || m + ":" + i;
      }
      available.delete(id);
      const previous = active.get(id);
      if (row.stop) active.delete(id);
      else {
        active.set(id, { ...row, series: id });
        if (previous && previous.name === row.name &&
            previous.amount === row.amount) continue;
      }
      events[m].push({ ...row, series: id });
    }
  }
  return events;
}

// Expand only for display and export. A saved month contains only its own
// rows, changes to recurring amounts and explicit ends of series.
function data() {
  const events = timeline(), result = {}, active = new Map();
  const keys = Object.keys(events);
  const end = [today, month, ...keys].sort().pop();
  for (let i = 0; i < keys.length; i++) {
    let m = keys[i];
    const local = [];
    for (const row of events[m]) {
      if (!recurring(row)) local.push(row);
      else if (row.stop) active.delete(row.series);
      else active.set(row.series, row);
    }
    result[m] = [...local, ...active.values()];
    const until = keys[i + 1];
    while (active.size && m < end) {
      m = shift(m, 1);
      if (m === until) break;
      result[m] = [...active.values()];
    }
  }
  return result;
}

function withEdits(rows) {
  const events = timeline();
  const before = data()[month] || [];
  const current = new Set(rows.filter(recurring).map((r) => r.series));
  const ended = new Set(before.filter((r) => recurring(r) && !current.has(r.series))
    .map((r) => r.series));
  const updates = (events[month] || []).filter((r) => r.stop);
  for (const row of before) {
    if (ended.has(row.series)) updates.push({ ...row, stop: true });
  }
  // A later scheduled amount change must not restart a deleted series.
  for (const m of Object.keys(events)) {
    if (m > month && ended.size)
      events[m] = events[m].filter((r) => !ended.has(r.series));
  }
  for (const row of rows) {
    if (!recurring(row)) updates.push(row);
    else {
      const series = row.series || crypto.randomUUID();
      const old = before.find((r) => r.series === series);
      if (old && old.name === row.name && old.amount === row.amount &&
          !events[month]?.some((r) => r.series === series)) continue;
      updates.push({ ...row, series });
    }
  }
  return { ...events, [month]: updates };
}

function refresh() {
  if (sample || blocked) return;
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw !== lastRead && raw !== null) {
      real = validate(JSON.parse(raw));
      lastRead = raw;
    }
  } catch {
    blocked = true;
    $("#warning").textContent = "Cannot read saved data. Saving is paused.";
  }
}
function commit(next, restore = false) {
  if (sample) {
    sample = next;
    return true;
  }
  if (blocked && !restore) return false;
  try {
    if (!restore && localStorage.getItem(storageKey) !== lastRead) {
      alert("Saved data changed in another window. Reopen this month before saving.");
      return false;
    }
    const raw = JSON.stringify({ version: 1, months: next });
    localStorage.setItem(storageKey, raw);
    lastRead = raw;
    real = next;
    blocked = false;
    $("#warning").textContent = "";
    return true;
  } catch {
    alert(
      "Unable to save. Check available space and browser storage permissions.",
    );
    return false;
  }
}
function totals(rows = []) {
  const sums = [0, 0, 0, 0, 0];
  rows.forEach((r) => (sums[r.g] += r.amount));
  const [income, spent, saved, a, d] = sums;
  return {
    values: sums.slice(0, 3),
    left: income - spent - saved,
    rate: income
      ? ((100 * saved) / income).toFixed(1).replace(/\.0$/, "") + "%"
      : "—",
    worth: rows.some((r) => r.g >= 3) ? a - d : null,
  };
}
function example() {
  const result = {};
  for (let i = 0; i < 12; i++) {
    const rows = [],
      put = (g, name, n, repeat = true) =>
        rows.push({ g, name, amount: n * 100, repeat });
    put(0, "Paycheck", 4800);
    put(
      0,
      "Other income",
      [320, 750, 400, 150, 500, 850, 460, 210, 510, 930, 540, 650][i],
      false,
    );
    [
      1550,
      185 + i * 4,
      430 + (i % 4) * 56,
      145,
      220,
      110,
      45,
      180 + (i % 3) * 65,
      85,
      130,
      55 + (i % 5) * 81,
    ].forEach((v, j) =>
      put(1, categories[j], v, ![2, 3, 7, 8, 10].includes(j)),
    );
    put(2, "Savings account", 600 + (i % 4) * 100);
    put(3, "Bank accounts", 10300 + i * 745, false);
    put(4, "Car loan", 5500 - i * 130, false);
    result[shift(today, i - 11)] = rows;
  }
  return result;
}
const range = () => Array.from({ length: 12 }, (_, i) => shift(month, i - 11));
const months = (view = data()) => Object.keys(view).sort().reverse();
const running = (view = data()) =>
  months(view)
    .filter((m) => m <= month)
    .reduce((n, m) => n + totals(view[m]).values[2], 0);
function changes(view = data()) {
  const prev = shift(month, -1);
  if (!view[month] || !view[prev])
    return "Save two consecutive months to see what changed.";
  return totals(view[month])
    .values.map((v, i) => {
      const diff = v - totals(view[prev]).values[i];
      return (
        ["Income", "Spending", "Savings"][i] +
        (diff
          ? " went " +
            (diff > 0 ? "up" : "down") +
            " by " +
            money(Math.abs(diff))
          : " stayed the same") +
        "."
      );
    })
    .join(" ");
}
function chart(worth = false, view = data()) {
  const points = range().map((m) =>
    !view[m]
      ? []
      : worth
        ? [totals(view[m]).worth]
        : totals(view[m]).values,
  );
  const nums = points.flat().filter((v) => v != null);
  const hi = Math.max(0, ...nums),
    low = Math.min(0, ...nums);
  const raw = (hi - low || 400000) / 4;
  const unit = 10 ** Math.floor(Math.log10(raw));
  let step = Math.max(1, Math.ceil(raw / unit) * unit);
  while (Math.ceil(hi / step) - Math.floor(low / step) > 4)
    step += Math.max(1, unit);
  const lo = Math.floor(low / step) * step;
  const x = (i) => (100 * i) / 11,
    y = (v) => 100 - ((v - lo) * 100) / (4 * step);
  let lines = "";
  for (let j = 0; j < (worth ? 1 : 3); j++) {
    let path = "",
      dots = "",
      connected = false;
    points.forEach((p, i) => {
      if (p[j] == null) {
        connected = false;
        return;
      }
      path += (connected ? "L" : "M") + x(i) + " " + y(p[j]);
      connected = true;
      dots += `<i style="left:${x(i)}%;top:${y(p[j])}%"></i>`;
    });
    lines += `<div class="series c${j}"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${path}" stroke="currentColor" stroke-width="3" vector-effect="non-scaling-stroke" fill="none"/></svg>${dots}</div>`;
  }
  const tick = (v) =>
    (v / 100).toLocaleString("en-US", {
      notation: "compact",
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2,
    });
  return `<div class="chart" role="img" aria-label="${worth ? "Net worth" : "Income, spending and savings"} over twelve months. ${nums.length ? "See History for monthly amounts." : "No entries yet."}">${[0, 1, 2, 3, 4].map((i) => `<div class="gridline" style="bottom:${25 * i}%"><span>${tick(lo + i * step)}</span></div>`).join("")}${lines}${!nums.length ? '<span class="emptyPlot">No entries yet</span>' : ""}${range()
    .map(
      (m, i) =>
        `<span class="tick" style="left:${x(i)}%">${label(m, true)}</span>`,
    )
    .join("")}</div>`;
}
function categoriesFor(rows) {
  const map = new Map();
  rows
    .filter((r) => r.g === 1 && r.amount)
    .forEach((r) => map.set(r.name, (map.get(r.name) || 0) + r.amount));
  return [...map].sort((a, b) => b[1] - a[1]);
}
function donut(rows, total) {
  const cats = categoriesFor(rows);
  let offset = 0;
  const arcs = cats
    .map(([, v], i) => {
      const frac = (v * 100) / total;
      const arc = `<circle cx="100" cy="100" r="83" pathLength="100" stroke="${colors[i % colors.length]}" stroke-dasharray="${Math.max(frac - 0.65, frac * 0.8)} 100" stroke-dashoffset="-${offset}"/>`;
      offset += frac;
      return arc;
    })
    .join("");
  const legend = cats.map(
    ([name, v], i) =>
      `<div class="row"><span><b style="background:${colors[i % colors.length]}"></b>${esc(name)}</span><strong>${money(v)}</strong></div>`,
  );
  return `<div class="split"><div class="ring"><svg viewBox="0 0 200 200" fill="none" stroke-width="25"><circle cx="100" cy="100" r="83" stroke="var(--line)"/>${arcs}</svg><div><strong>${money(total)}</strong>Total</div></div><div class="categories">${legend.slice(0, 4).join("") || "<strong>No spending yet</strong><p>Add expenses to see where your money goes.</p>"}${legend.length > 4 ? `<details><summary>${legend.length - 4} more categories</summary>${legend.slice(4).join("")}</details>` : ""}</div></div>`;
}
const btn = (action, content, cls = "") =>
  `<button type="button" data-action="${action}" class="${cls}">${content}</button>`;
function dashboard() {
  const view = data();
  const rows = view[month],
    t = totals(rows),
    empty = !months(view).length;
  const balance =
    t.worth !== null || range().some((m) => totals(view[m]).worth !== null);
  return `<section class="hero"><div>${rows ? `<div class="eyebrow">Left after spending and saving</div><h2>${money(t.left)}</h2><p>Savings rate <strong>${t.rate}</strong> &nbsp; · &nbsp; Net savings to date <strong>${money(running(view))}</strong></p>` : `<h2>${empty ? "Start your first month" : "Start " + label(month)}</h2><p>${empty ? "Add your income, expenses, and savings to get started." : "Add this month’s amounts."}</p>`}<div class="actions">${btn("edit", icon(rows ? "calendar" : "plus") + (rows ? "Edit month" : "Add month"), "primary")}${empty ? btn("sample", icon("example") + "Load sample data") : btn("ask", icon("spark") + "Ask ChatGPT")}</div></div></section>
 <div class="metrics">${titles.map((s, i) => `<section class="metric c${i}"><div class="tile">${icon(symbols[i])}</div><div><span>${s}</span><strong>${money(t.values[i])}</strong></div></section>`).join("")}</div>
 <div class="panels"><section><h2>Spending by category</h2>${donut(rows || [], t.values[1])}</section>
 <section><h2>12-month trend</h2><div class="legend">${titles.map((s, i) => `<span><b class="c${i}"></b>${s}</span>`).join("")}</div>${chart(false, view)}</section></div>
 <section><h2>Compared with last month</h2><p>${changes(view)}</p>${empty ? btn("ask", icon("spark") + "Ask ChatGPT") : ""}</section>
 <section><h2>Net worth${t.worth != null ? " · " + money(t.worth) : ""}</h2>${balance ? chart(true, view) : "<p>Optionally track your accounts and debts to see net worth over time.</p>"}${btn("balances", "Manage balances")}</section>`;
}
function entryRow(g, r = {}) {
  return `<div class="entry" data-series="${esc(r.series || "")}"><label>${["Source", "Category", "Savings goal", "Account", "Debt"][g]}<input class="name" maxlength="80" placeholder="Name" value="${esc(r.name || "")}"></label><label>Amount ($)<input class="amount" inputmode="decimal" placeholder="0.00" value="${r.amount == null ? "" : Math.abs(r.amount) / 100}" pattern="[0-9]{1,9}([.][0-9]{1,2})?" title="Use dollars and up to two decimal places"></label>${g < 3 ? `<label class="check"><input type="checkbox" class="repeat" ${r.repeat ? "checked" : ""}>Repeat</label>` : ""}<button type="button" data-action="remove" aria-label="Remove row">${icon("close")}</button>${g === 2 ? `<label class="check withdrawal"><input type="checkbox" class="withdraw" ${r.amount < 0 ? "checked" : ""}>Withdrawal from savings</label>` : ""}</div>`;
}
function editor() {
  const view = data();
  const prev = view[shift(month, -1)],
    saved = view[month];
  const savings = !source()[month] && source()[shift(month, -1)]
    ? prev.filter((r) => r.repeat && r.g === 2)
    : [];
  const rows = [...(saved || []), ...savings];
  return `<form><p>${savings.length ? "Savings copied from last month. " : ""}Check Repeat to carry an item into the next month. Leave unused amounts blank.</p>
 ${groups
   .map((s, g) => {
     let list = rows.filter((r) => r.g === g);
     if (g === 1) {
       const prior =
         !source()[month] && prev ? prev.filter((r) => r.g === 1).map((r) => r.name) : [];
       list = [...new Set([...prior, ...categories, ...list.map((r) => r.name)])]
         .map((name) => list.find((r) => r.name === name) || { name })
         .concat(
           list.filter(
             (r, i) => list.findIndex((a) => a.name === r.name) !== i,
           ),
         );
     }
     if (!list.length && g < 3) list = [{}];
     return `<section id="group${g}"><h2>${s}${g >= 3 ? " (optional)" : ""}</h2><div>${list.map((r) => entryRow(g, r)).join("")}</div>${btn("new" + g, icon("plus") + "Add " + ["income", "category", "savings", "account", "debt"][g])}</section>`;
   })
   .join(
     "",
   )}<div class="save actions"><button class="primary">Save month</button>${btn("cancel", "Cancel")}</div></form>`;
}
function save(e) {
  e.preventDefault();
  const rows = [];
  for (const el of document.querySelectorAll(".entry")) {
    const field = el.querySelector(".amount"),
      name = el.querySelector(".name");
    if (!field.value) {
      if (
        el.querySelector(":checked") ||
        (name.value.trim() && el.parentNode.parentNode.id !== "group1")
      ) {
        alert("Enter an amount or clear this row.");
        field.focus();
        return;
      }
      continue;
    }
    if (!name.value.trim()) {
      alert("Please enter a name for this amount.");
      name.focus();
      return;
    }
    rows.push({
      ...(el.dataset.series && el.querySelector(".repeat:checked")
        ? { series: el.dataset.series } : {}),
      g: Number(el.closest("section").id.slice(-1)),
      name: name.value.trim(),
      amount:
        Math.round(Number(field.value) * 100) *
        (el.querySelector(".withdraw:checked") ? -1 : 1),
      repeat: !!el.querySelector(".repeat:checked"),
    });
  }
  if (!rows.length && !data()[month]?.length) {
    alert("Enter at least one amount to save this month.");
    return;
  }
  if (commit(withEdits(rows))) {
    draft = false;
    go(0);
  }
}
function historyPage() {
  const view = data();
  return (
    months(view)
      .map((m) => {
        const t = totals(view[m]);
        return `<section><div class="row"><h2>${label(m)}</h2>${btn(m, "View month " + icon("right"))}</div><div class="history">${[...titles, "Leftover", "Net worth"].map((s, i) => `<div>${s}<strong>${[...t.values, t.left, t.worth][i] == null ? "—" : money([...t.values, t.left, t.worth][i])}</strong></div>`).join("")}</div></section>`;
      })
      .join("") ||
    `<section><h2>No saved months yet</h2><p>Save your first month to see it here.</p>${btn("edit", "Add month", "primary")}</section>`
  );
}
function settings() {
  return `<section><h2>Appearance</h2>${btn("theme", icon(light ? "moon" : "sun") + "Use " + (light ? "dark" : "light") + " theme")}</section>
 <section><h2>Backup and export</h2><p>Your data stays on this phone. Clearing website data or removing the app can erase it. Save a backup regularly. Exported files contain readable financial details.</p>
 <div class="actions">${btn("json", "Export JSON backup", "primary")}${btn("csv", "Export CSV")}${sample ? "" : btn("import", "Import JSON backup")}</div><input type="file" hidden accept=".json,application/json" id="backup"></section>
 <section><h2>Sample data</h2><p>Explore a separate example. Your personal records stay untouched.</p>${btn(sample ? "exit" : "sample", sample ? "Exit example" : "Load sample data")}</section>
 <section><h2>Offline access</h2><p id="offline">Checking offline access…</p><p>In iPhone Safari, tap Share, then Add to Home Screen. Open the installed app online once before going offline.</p></section>`;
}
function setTheme() {
  document.documentElement.classList.toggle("light", light);
  $('meta[name="theme-color"]').content = light ? "#f2f6f8" : "#0c131e";
  $("#theme").innerHTML = icon(light ? "moon" : "sun");
  $("#theme").setAttribute(
    "aria-label",
    "Use " + (light ? "dark" : "light") + " theme",
  );
}
function render() {
  setTheme();
  $("nav div").innerHTML = tabs
    .map(
      (s, i) =>
        `<button data-action="tab${i}" ${i === tab ? 'aria-current="page"' : ""}>${icon(["grid", "add", "history", "settings"][i])}${s}</button>`,
    )
    .join("");
  main.innerHTML =
    (sample
      ? `<div class="example row">Example data${btn("exit", "Exit example")}</div>`
      : "") +
    `<div class="heading row"><h1>${tabs[tab]}</h1>${tab < 2 ? `<div class="picker"><button data-action="prev" aria-label="Previous month">${icon("left")}</button><label>${icon("calendar")}${label(month)}<input type="month" min="1000-01" max="9999-12" value="${month}" aria-label="Choose month"></label><button data-action="next" aria-label="Next month">${icon("right")}</button></div>` : ""}</div>` +
    [dashboard, editor, historyPage, settings][tab]() +
    `<footer>${icon("lock")}Your data stays on this phone.</footer>`;
  if (tab < 2)
    $(".picker input").onchange = (e) => {
      const m = e.target.value;
      e.target.value = month;
      if (validMonth(m)) go(tab, m);
    };
  if (tab === 1) {
    $("form").onsubmit = save;
    $("form").oninput = () => (draft = true);
  }
  if (tab === 3) {
    $("#backup").onchange = restore;
    const status = $("#offline");
    status.textContent = "Offline access needs an online visit over HTTPS.";
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.ready.then(
        () => (status.textContent = "Ready to use offline on this device."),
      );
  }
}
function leave() {
  return !draft || confirm("Leave without saving your changes?");
}
function go(t, m = month) {
  if (!validMonth(m) || !leave()) return false;
  draft = false;
  refresh();
  tab = t;
  month = m;
  render();
  window.scrollTo(0, 0);
  return true;
}
function summary() {
  const view = data();
  const rows = view[month] || [],
    t = totals(rows);
  return [
    sample ? "EXAMPLE DATA" : "My monthly summary",
    label(month),
    ...titles.map((s, i) => s + " " + money(t.values[i])),
    "Leftover " + money(t.left),
    "Savings rate " + t.rate,
    "Net savings through this month " + money(running(view)),
    ...categoriesFor(rows).map(([s, v]) => s + " " + money(v)),
    changes(view),
    "Recent months (income / spending / saved)",
    ...range()
      .slice(-6)
      .filter((m) => view[m])
      .map(
        (m) => label(m) + " " + totals(view[m]).values.map(money).join(" / "),
      ),
    "What stands out in my spending, and what is one practical way I could save more next month?",
  ].join("\n");
}
async function ask() {
  const message = summary();
  let copied = false;
  try {
    await navigator.clipboard.writeText(message);
    copied = true;
  } catch {}
  modal.innerHTML = `<h2 id="dialogTitle">${copied ? "Summary copied" : "Copy your summary"}</h2><p>${copied ? "Review the details below." : "Select and copy the text below."} Open ChatGPT and paste it into a new chat. Nothing is sent automatically. ChatGPT requires internet.</p><textarea readonly aria-label="Monthly summary">${esc(message)}</textarea><div class="actions"><a class="primary" href="https://chatgpt.com" target="_blank" rel="noopener noreferrer">Open ChatGPT</a>${btn("close", "Close")}</div>`;
  modal.showModal();
  if (!copied) $("textarea").select();
}
function download(type) {
  const view = data();
  const cell = (s) =>
    '"' +
    (/^[\s]*[=+@-]/.test(s) ? "'" : "") +
    String(s).replaceAll('"', '""') +
    '"';
  const content =
    type === "json"
      ? JSON.stringify(
          { version: 1, example: !!sample, months: view, source: source() },
          null,
          2,
        )
      : [
          "Month,Group,Name,Amount USD,Recurring",
          ...months(view).flatMap((m) =>
            view[m].map((r) =>
              [
                m,
                groups[r.g],
                cell(r.name),
                (r.amount / 100).toFixed(2),
                r.repeat,
              ].join(","),
            ),
          ),
        ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([content], {
      type: type === "json" ? "application/json" : "text/csv",
    }),
  );
  a.download = "Evergreen-" + (sample ? "example-" : "") + today + "." + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function restore(e) {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    const obj = JSON.parse(await f.text()),
      next = validate(obj);
    if (obj.example) {
      sample = next;
      go(0, Object.keys(next).sort().pop() || today);
      return;
    }
    if (
      !sample &&
      confirm(
        "Replace all personal records with " +
          Object.keys(next).length +
          " months from this backup? Export your current backup first if you want to keep it.",
      ) &&
      commit(next, true)
    )
      go(0, months()[0] || today);
  } catch {
    alert(
      "This file is not a valid Evergreen JSON backup. Your records are unchanged.",
    );
  }
}
$("#privacy").innerHTML = icon("lock") + "Stored on this device";
$("#theme").onclick = () => {
  light = !light;
  try {
    localStorage.setItem("theme", light ? "light" : "dark");
  } catch {
    alert("Cannot remember this theme on this device.");
  }
  setTheme();
  if (tab === 3) render();
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (!b) return;
  const a = b.dataset.action;
  if (a.startsWith("tab")) {
    if (+a[3] !== tab) go(+a[3]);
    return;
  }
  if (validMonth(a)) return go(0, a);
  if (a.startsWith("new")) {
    const block = b.previousElementSibling;
    block.insertAdjacentHTML("beforeend", entryRow(+a[3]));
    block.lastElementChild.querySelector("input").focus();
    return;
  }
  switch (a) {
    case "prev":
    case "next":
      go(tab, shift(month, a === "next" ? 1 : -1));
      break;
    case "edit":
      go(1);
      break;
    case "balances":
      if (go(1)) $("#group3").scrollIntoView();
      break;
    case "cancel":
      go(0);
      break;
    case "remove":
      b.closest(".entry").remove();
      draft = true;
      break;
    case "sample":
    case "exit":
      if (leave()) {
        draft = false;
        sample = a === "sample" ? example() : null;
        go(0, today);
      }
      break;
    case "theme":
      $("#theme").click();
      break;
    case "ask":
      ask();
      break;
    case "close":
      modal.close();
      break;
    case "json":
    case "csv":
      download(a);
      break;
    case "import":
      $("#backup").click();
      break;
  }
});
window.addEventListener("beforeunload", (e) => {
  if (draft) {
    e.preventDefault();
    e.returnValue = "";
  }
});
render();
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("./sw.js").catch(() => {
    $("#warning").textContent =
      "Offline setup failed. Reopen online over HTTPS to retry.";
  });
