const PARTS = ["목", "어깨", "허리", "허벅지", "무릎", "발목", "종아리", "손목", "등"];
const TABS = {
  coach: [["home", "tab.home"], ["players", "tab.players"], ["staff", "tab.staff"], ["stats", "tab.stats"], ["guide", "tab.guide"]],
  manager: [["today", "tab.mtoday"], ["review", "tab.review"], ["roster", "tab.roster"], ["stats", "tab.stats"], ["report", "tab.report"], ["guide", "tab.guide"]],
  player: [["today", "tab.ptoday"], ["feedback", "tab.feedback"], ["record", "tab.record"], ["stats", "tab.stats"], ["profile", "tab.profile"]],
};

const state = {
  screen: "needserver",
  me: null,
  db: null,
  tab: "",
  error: "",
  lastName: "",
  banner: null,
  selectedId: "",
  step: "",
  draft: null,
  parts: {},
  partsKey: "",
  busy: false,
  photoBust: 0,
  statSport: "",
  statPlayer: "",
  statMetric: "",
  phone: null,
};

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function roleName(role) {
  return t("role." + role) || role;
}

function scoreName(n) {
  const key = "score." + Number(n);
  const name = t(key);
  return name === key ? "" : name;
}

function statusText(s) {
  if (s === "approved") return t("st.approved");
  if (s === "rejected") return t("st.rejected");
  return t("st.pending");
}

function toast(msg) {
  const n = document.getElementById("toast");
  n.textContent = msg;
  n.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => n.classList.remove("show"), 2600);
}

async function api(path, body) {
  if (typeof harmonyCall === "function") return harmonyCall(path, body);
  const headers = {};
  const token = sessionStorage.getItem("th_token");
  if (token) headers.Authorization = "Bearer " + token;
  headers["X-Lang"] = lang;
  const opt = { headers };
  if (body !== undefined) {
    opt.method = "POST";
    headers["Content-Type"] = "application/json";
    opt.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, opt);
  } catch (e) {
    const err = new Error(t("offline"));
    err.code = "offline";
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || t("reqfail"));
    err.code = res.status;
    throw err;
  }
  return data;
}

function field(label, name, value, opt = {}) {
  const max = opt.max || 80;
  const v = esc(value || "");
  const ph = esc(opt.ph || "");
  if (opt.area) {
    return `<label class="field"><span>${label}</span><textarea name="${name}" maxlength="${max}" rows="${opt.rows || 2}" placeholder="${ph}">${v}</textarea></label>`;
  }
  return `<label class="field"><span>${label}</span><input name="${name}" type="${opt.type || "text"}" maxlength="${max}" value="${v}" placeholder="${ph}" ${opt.extra || ""}></label>`;
}

function playerById(id) {
  return (state.db.players || []).find((p) => p.id === id);
}

function posName(code) {
  const key = "pos." + code;
  const name = t(key);
  return name === key ? (code || "") : name;
}

function face(person, size) {
  let photo = person && person.photo;
  const label = person ? (person.number || (person.name || "?").slice(0, 1)) : "?";
  if (photo) {
    if (state.photoBust) photo += (photo.indexOf("?") >= 0 ? "&" : "?") + "v=" + state.photoBust;
    return `<img class="face ${size || ""}" src="${esc(photo)}" alt="">`;
  }
  return `<span class="face ${size || ""} ph">${esc(label)}</span>`;
}

function photoForm(person, id, title) {
  return `<form class="card noprint" data-photo="${esc(id)}">
    <h3>${esc(title || t("photo.me"))}</h3>
    <div class="hero" style="margin:0 0 12px">${face(person, "lg")}<p class="hint">${t("photo.hint")}</p></div>
    <label class="field"><span>${t("photo.file")}</span><input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" data-photo-file></label>
    <div class="actions">
      <button type="button" class="btn" data-act="upload-photo" data-id="${esc(id)}">${t("photo.save")}</button>
      <button type="button" class="btn secondary" data-act="clear-photo" data-id="${esc(id)}">${t("photo.clear")}</button>
    </div>
  </form>`;
}

function readiness(p) {
  const today = (state.db.checkins || []).find((c) => c.playerId === p.id && c.date === state.db.today);
  if (!today) return { key: "none", label: t("ready.none") };
  const pain = (today.body || []).some((b) => b.level === "pain");
  const stiff = (today.body || []).filter((b) => b.level === "stiff").length;
  const past = (state.db.checkins || []).filter((c) => c.playerId === p.id && c.date !== state.db.today);
  const avg = past.length ? past.reduce((s, c) => s + Number(c.condition), 0) / past.length : Number(today.condition);
  const drop = avg - Number(today.condition);
  if (pain || Number(today.condition) <= 2) return { key: "out", label: t("ready.out"), drop };
  if (stiff >= 1 || drop >= 1.5) return { key: "limit", label: t("ready.limit"), drop };
  return { key: "go", label: t("ready.go"), drop };
}

function activePlayers() {
  return (state.db.players || []).filter((p) => p.active !== false)
    .slice()
    .sort((a, b) => (parseInt(a.number, 10) || 99) - (parseInt(b.number, 10) || 99));
}

function ensureParts() {
  const key = state.db.today + ":" + state.me.playerId;
  if (state.partsKey === key) return;
  state.partsKey = key;
  state.parts = {};
  PARTS.forEach((p) => { state.parts[p] = "ok"; });
  const c = (state.db.checkins || []).find((x) => x.playerId === state.me.playerId && x.date === state.db.today);
  (c && c.body || []).forEach((b) => { state.parts[b.part] = b.level; });
}

function teamSeries() {
  const map = {};
  (state.db.checkins || []).forEach((c) => {
    if (!map[c.date]) map[c.date] = [];
    map[c.date].push(c);
  });
  return Object.keys(map).sort().slice(-14).map((date) => {
    const list = map[date];
    const avg = (k) => list.reduce((s, c) => s + Number(c[k]), 0) / list.length;
    return { date, condition: avg("condition"), satisfaction: avg("satisfaction") };
  });
}

function playerSeries(id) {
  return (state.db.checkins || [])
    .filter((c) => c.playerId === id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map((c) => ({ date: c.date, condition: Number(c.condition), satisfaction: Number(c.satisfaction) }));
}

function fitCanvas(canvas, h) {
  const parent = canvas.parentElement;
  canvas.style.width = "100%";
  canvas.style.maxWidth = "100%";
  let inner = 0;
  if (parent) {
    const style = getComputedStyle(parent);
    const pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    inner = parent.clientWidth - pad;
  }
  const w = Math.max(140, Math.floor(inner || 320));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = "100%";
  canvas.style.maxWidth = "100%";
  canvas.style.height = h + "px";
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.font = "12px sans-serif";
  return { g, w, h };
}

function drawChart(canvas, rows) {
  const h = 200;
  const { g, w } = fitCanvas(canvas, h);
  const pad = { l: 28, r: 12, t: 16, b: 28 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  g.strokeStyle = "#d5e0d8";
  g.fillStyle = "#5d6b66";
  g.font = "12px Malgun Gothic, sans-serif";
  g.lineWidth = 1;
  [1, 3, 5].forEach((v) => {
    const y = pad.t + ((5 - v) / 4) * ih;
    g.beginPath();
    g.moveTo(pad.l, y);
    g.lineTo(w - pad.r, y);
    g.stroke();
    g.fillText(String(v), 4, y + 4);
  });
  const line = (key, color) => {
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = 2.5;
    g.beginPath();
    rows.forEach((r, i) => {
      const x = pad.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
      const y = pad.t + ((5 - r[key]) / 4) * ih;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.stroke();
    rows.forEach((r, i) => {
      const x = pad.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
      const y = pad.t + ((5 - r[key]) / 4) * ih;
      g.beginPath();
      g.arc(x, y, 3.5, 0, Math.PI * 2);
      g.fill();
    });
  };
  line("condition", "#0f6a4c");
  line("satisfaction", "#24344d");
  g.fillStyle = "#5d6b66";
  g.textAlign = "center";
  const step = Math.ceil(rows.length / 6);
  rows.forEach((r, i) => {
    if (i % step !== 0 && i !== rows.length - 1) return;
    const x = pad.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
    g.fillText(String(r.date).slice(5), Math.min(w - 18, Math.max(18, x)), h - 8);
  });
  g.textAlign = "start";
}

function paintCharts() {
  document.querySelectorAll("canvas[data-chart]").forEach((c) => {
    const key = c.dataset.chart;
    const rows = key === "team" ? teamSeries() : playerSeries(key);
    if (rows.length) drawChart(c, rows);
  });
  document.querySelectorAll("canvas[data-viz]").forEach((c) => {
    if (c.dataset.viz === "line") drawStatLine(c, lineSeries());
    if (c.dataset.viz === "pie") drawStatPie(c, pieSeries());
    if (c.dataset.viz === "bar") drawStatBar(c, barSeries());
  });
}

function chartBlock(key) {
  const rows = key === "team" ? teamSeries() : playerSeries(key);
  if (!rows.length) return `<p class="hint">${t("noChart")}</p>`;
  return `<div class="card"><div class="legend"><span><i class="a"></i>${t("leg.cond")}</span><span><i class="b"></i>${t("leg.sat")}</span></div><canvas data-chart="${esc(key)}"></canvas></div>`;
}

const SPORTS = [
  { id: "volleyball", name: "배구", fields: [
    ["receive", "리시브"], ["attack", "공격 성공"], ["block", "블로킹"], ["serve", "서브 득점"], ["dig", "디그"], ["toss", "토스"], ["fault", "실책"],
  ]},
  { id: "baseball", name: "야구", fields: [
    ["ab", "타수"], ["hit", "안타"], ["bb", "포볼"], ["so", "삼진"], ["rbi", "타점"], ["run", "득점"], ["error", "에러"], ["sb", "도루"], ["hr", "홈런"],
  ]},
  { id: "soccer", name: "축구", fields: [
    ["shot", "슈팅"], ["goal", "득점"], ["assist", "도움"], ["pass", "패스"], ["tackle", "태클"], ["foul", "파울"],
  ]},
  { id: "basketball", name: "농구", fields: [
    ["pts", "득점"], ["reb", "리바운드"], ["ast", "어시스트"], ["stl", "스틸"], ["blk", "블록"], ["tov", "턴오버"],
  ]},
];
const PALETTE = ["#1d4e89", "#c6a15a", "#1f7a4d", "#b42318", "#6b4c9a", "#0f766e", "#c2410c", "#365314", "#9a6708"];

function sportById(id) {
  const spec = SPORTS.find((s) => s.id === id) || SPORTS[0];
  return { id: spec.id, name: t("sport." + spec.id), fields: spec.fields.map(([key]) => ({ key, label: t("sf." + key) })) };
}

function guessSport() {
  const s = state.db.sport || "";
  if (/야구|野球/.test(s)) return "baseball";
  if (/축구|サッカー/.test(s)) return "soccer";
  if (/농구|バスケ/.test(s)) return "basketball";
  return "volleyball";
}

function syncStatView() {
  if (!sportById(state.statSport) || !SPORTS.some((s) => s.id === state.statSport)) state.statSport = guessSport();
  const spec = sportById(state.statSport);
  if (!spec.fields.some((f) => f.key === state.statMetric)) state.statMetric = spec.fields[0].key;
}

function filteredStats() {
  return (state.db.stats || []).filter((s) => s.sport === state.statSport && (!state.statPlayer || s.playerId === state.statPlayer));
}

function lineSeries() {
  const map = {};
  filteredStats().forEach((s) => {
    map[s.date] = (map[s.date] || 0) + Number((s.counts || {})[state.statMetric] || 0);
  });
  return Object.keys(map).sort().map((date) => ({ date, value: map[date] }));
}

function pieSeries() {
  const spec = sportById(state.statSport);
  const totals = {};
  spec.fields.forEach((f) => { totals[f.key] = 0; });
  filteredStats().forEach((s) => spec.fields.forEach((f) => { totals[f.key] += Number((s.counts || {})[f.key] || 0); }));
  return spec.fields.map((f, i) => ({ label: f.label, value: totals[f.key], color: PALETTE[i % PALETTE.length] })).filter((x) => x.value > 0);
}

function barSeries() {
  const spec = sportById(state.statSport);
  if (state.statPlayer) {
    const totals = {};
    spec.fields.forEach((f) => { totals[f.key] = 0; });
    filteredStats().forEach((s) => spec.fields.forEach((f) => { totals[f.key] += Number((s.counts || {})[f.key] || 0); }));
    return spec.fields.map((f) => ({ label: f.label, value: totals[f.key] }));
  }
  const map = {};
  filteredStats().forEach((s) => { map[s.playerId] = (map[s.playerId] || 0) + Number((s.counts || {})[state.statMetric] || 0); });
  return Object.keys(map).map((id) => {
    const p = playerById(id) || {};
    return { label: `${p.number || ""} ${p.name || ""}`.trim(), value: map[id] };
  }).sort((a, b) => b.value - a.value);
}

function chartCanvas(canvas, h) {
  return fitCanvas(canvas, h);
}

function drawStatLine(canvas, rows) {
  const { g, w, h } = chartCanvas(canvas, 220);
  if (!rows.length) return;
  const pad = { l: 36, r: 12, t: 16, b: 28 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const max = Math.max(1, ...rows.map((r) => r.value));
  g.strokeStyle = "#d5deea";
  g.fillStyle = "#5c6b7a";
  [0, 0.5, 1].forEach((t) => {
    const y = pad.t + (1 - t) * ih;
    g.beginPath();
    g.moveTo(pad.l, y);
    g.lineTo(w - pad.r, y);
    g.stroke();
    g.fillText(String(Math.round(max * t)), 2, y + 4);
  });
  g.strokeStyle = "#1d4e89";
  g.fillStyle = "#1d4e89";
  g.lineWidth = 2.5;
  g.beginPath();
  rows.forEach((r, i) => {
    const x = pad.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
    const y = pad.t + (1 - r.value / max) * ih;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.stroke();
  rows.forEach((r, i) => {
    const x = pad.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
    const y = pad.t + (1 - r.value / max) * ih;
    g.beginPath();
    g.arc(x, y, 3.5, 0, Math.PI * 2);
    g.fill();
  });
  g.fillStyle = "#5c6b7a";
  g.textAlign = "center";
  const step = Math.ceil(rows.length / 6);
  rows.forEach((r, i) => {
    if (i % step !== 0 && i !== rows.length - 1) return;
    const x = pad.l + (rows.length === 1 ? iw / 2 : (i / (rows.length - 1)) * iw);
    g.fillText(String(r.date).slice(5), Math.min(w - 18, Math.max(18, x)), h - 8);
  });
  g.textAlign = "start";
}

function drawStatPie(canvas, slices) {
  const { g, w, h } = chartCanvas(canvas, 220);
  if (!slices.length) return;
  const total = slices.reduce((s, x) => s + x.value, 0);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.max(28, Math.min(86, w / 2 - 16, h / 2 - 16));
  let ang = -Math.PI / 2;
  slices.forEach((s) => {
    const sweep = (s.value / total) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, r, ang, ang + sweep);
    g.closePath();
    g.fillStyle = s.color;
    g.fill();
    ang += sweep;
  });
  g.beginPath();
  g.arc(cx, cy, r * 0.52, 0, Math.PI * 2);
  g.fillStyle = "#ffffff";
  g.fill();
  g.fillStyle = "#172033";
  g.font = "700 16px Malgun Gothic, sans-serif";
  g.textAlign = "center";
  g.fillText(String(total), cx, cy + 6);
  g.textAlign = "start";
}

function drawStatBar(canvas, rows) {
  const { g, w, h } = chartCanvas(canvas, 220);
  const list = rows.filter((r) => r.value > 0).slice(0, 8);
  if (!list.length) return;
  const pad = { l: 8, r: 12, t: 12, b: 36 };
  const max = Math.max(...list.map((r) => r.value));
  const gap = Math.min(10, Math.max(4, w * 0.02));
  const bw = Math.max(4, (w - pad.l - pad.r - gap * (list.length - 1)) / list.length);
  g.textAlign = "center";
  list.forEach((r, i) => {
    const bh = ((h - pad.t - pad.b) * r.value) / max;
    const x = pad.l + i * (bw + gap);
    const y = h - pad.b - bh;
    const mid = x + bw / 2;
    g.fillStyle = PALETTE[i % PALETTE.length];
    g.fillRect(x, y, bw, bh);
    g.font = "12px sans-serif";
    if (y >= 16) {
      g.fillStyle = "#172033";
      g.fillText(String(r.value), mid, y - 4);
    }
    g.fillStyle = "#5c6b7a";
    g.font = bw < 36 ? "10px sans-serif" : "12px sans-serif";
    const chars = Math.max(1, Math.floor(bw / (bw < 36 ? 8 : 10)));
    g.fillText(String(r.label).slice(0, chars), mid, h - 14);
  });
  g.textAlign = "start";
}

function statKey(row) {
  const spec = sportById(row.sport);
  return spec.fields.map((f) => Number((row.counts || {})[f.key] || 0)).join(",");
}

function isPinnedStat(row) {
  const pin = state.statPin;
  if (!pin) return false;
  return row.playerId === pin.playerId && row.date === pin.date && row.sport === pin.sport && (row.note || "") === pin.note && statKey(row) === pin.key;
}

function statSummary(row) {
  const spec = sportById(row.sport);
  return spec.fields.filter((f) => Number((row.counts || {})[f.key]) > 0).map((f) => `${f.label} ${row.counts[f.key]}`).join(" · ");
}

function renderStats() {
  syncStatView();
  const edit = state.me.role === "manager";
  const spec = sportById(state.statSport);
  const metric = spec.fields.find((f) => f.key === state.statMetric) || spec.fields[0];
  const players = activePlayers();
  const playerOptions = [`<option value="">${t("st.all")}</option>`].concat(players.map((p) => `<option value="${esc(p.id)}"${p.id === state.statPlayer ? " selected" : ""}>${esc(p.number)} ${esc(p.name)}</option>`)).join("");
  const sportOptions = SPORTS.map((s) => `<option value="${s.id}"${s.id === spec.id ? " selected" : ""}>${t("sport." + s.id)}</option>`).join("");
  const metricOptions = spec.fields.map((f) => `<option value="${f.key}"${f.key === metric.key ? " selected" : ""}>${f.label}</option>`).join("");
  const rows = filteredStats().slice().sort((a, b) => {
    const pin = (isPinnedStat(b) ? 1 : 0) - (isPinnedStat(a) ? 1 : 0);
    return pin || b.date.localeCompare(a.date) || String(b.createdAt).localeCompare(String(a.createdAt));
  });
  const has = rows.length > 0;
  const pie = pieSeries();
  const pieLegend = pie.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)} ${s.value}</span>`).join("");
  const entry = edit ? `<form id="statForm" class="card noprint">
      <h3>${tf("st.form", { n: spec.name })}</h3>
      <div class="row2">
        <label class="field"><span>${t("f.player")}</span><select name="playerId">${players.map((p) => `<option value="${esc(p.id)}">${esc(p.number)} ${esc(p.name)}</option>`).join("")}</select></label>
        ${field(t("f.date"), "date", state.db.today, { type: "date", max: 10, extra: `max="${esc(state.db.today)}"` })}
      </div>
      ${field(t("f.note2"), "note", "", { max: 40, ph: t("ph.note") })}
      <div class="row3">${spec.fields.map((f) => `<label class="field"><span>${esc(f.label)}</span><input name="${esc(f.key)}" type="number" min="0" max="999" step="1" value="0"></label>`).join("")}</div>
      <button type="button" class="btn" data-act="save-stat">${t("st.save")}</button>
      ${state.statMsg ? `<p class="${state.statBad ? "error" : "okmsg"}">${esc(state.statMsg)}</p>` : ""}
    </form>` : "";
  return `<section>
    <div class="pagehead"><div><h2>${t("st.h")}</h2><p class="hint">${edit ? t("st.hint") : t("st.viewOnly")}</p>${edit ? `<p class="hint">${t("st.where")}</p>` : ""}</div></div>
    <form id="statView" class="card">
      <div class="row3">
        <label class="field"><span>${t("st.sport")}</span><select name="sport" data-act="stat-view">${sportOptions}</select></label>
        <label class="field"><span>${t("st.player")}</span><select name="playerId" data-act="stat-view">${playerOptions}</select></label>
        <label class="field"><span>${t("st.metric")}</span><select name="metric" data-act="stat-view">${metricOptions}</select></label>
      </div>
    </form>
    ${has ? `<div class="viz">
      <article class="card"><h3>${tf("st.trend", { n: metric.label })}</h3><canvas data-viz="line"></canvas></article>
      <article class="card"><h3>${t("st.pie")}</h3><canvas data-viz="pie"></canvas><div class="legend">${pieLegend}</div></article>
    </div>
    <article class="card"><h3>${state.statPlayer ? t("st.cmp") : tf("st.pcmp", { n: metric.label })}</h3><canvas data-viz="bar"></canvas></article>` : `<article class="card"><p class="hint">${t("st.empty")}</p></article>`}
    ${entry}
    <div class="section"><h3>${t("st.saved")}</h3>
      <div class="card tablewrap"><table><tr><th>${t("th.date")}</th><th>${t("th.player")}</th><th>${t("th.body")}</th>${edit ? "<th></th>" : ""}</tr>
      ${rows.map((r) => {
        const p = playerById(r.playerId) || {};
        return `<tr class="${isPinnedStat(r) ? "just" : ""}"><td>${esc(r.date)}</td><td>${esc(p.number || "")} ${esc(p.name || "")}</td><td>${esc(r.note ? r.note + " · " : "")}${esc(statSummary(r))}</td>${edit ? `<td><button type="button" class="btn ghost" data-act="delete-stat" data-id="${esc(r.id)}">${t("del")}</button></td>` : ""}</tr>`;
      }).join("") || `<tr><td colspan="4">${t("st.none")}</td></tr>`}
      </table></div>
    </div>
  </section>`;
}

function bodyChips(body) {
  const items = body || [];
  if (!items.length) return `<span class="chip mute">${t("noPain")}</span>`;
  const lv = (level) => level === "pain" ? t("lv.pain") : t("lv.stiff");
  return items.map((b) => `<span class="chip ${b.level === "pain" ? "" : "stiff"}">${esc(t("part." + b.part)) } ${lv(b.level)}</span>`).join("");
}

function phoneCard() {
  const here = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if (!here) {
    const url = location.origin + location.pathname.replace(/index\.html$/, "");
    return `<article class="card phonebox noprint"><h3>${t("phone.h")}</h3><p>${t("phone.web")}</p><p class="phoneurl">${esc(url)}</p><button type="button" class="btn secondary" data-act="copy-phone" data-url="${esc(url)}">${t("phone.copy")}</button><p class="hint">${t("phone.home")}</p></article>`;
  }
  const info = state.phone;
  if (!info) return "";
  const urls = Array.isArray(info.urls) ? info.urls : (info.urls ? [info.urls] : []);
  if (!info.lan || !urls.length) {
    return `<article class="card phonebox noprint"><h3>${t("phone.h")}</h3><p>${t("phone.need")}</p></article>`;
  }
  const rows = urls.map((u) => `<p class="phoneurl">${esc(u)}</p><button type="button" class="btn secondary" data-act="copy-phone" data-url="${esc(u)}">${t("phone.copy")}</button>`).join("");
  return `<article class="card phonebox noprint"><h3>${t("phone.h")}</h3><p>${t("phone.body")}</p>${rows}<p class="hint">${t("phone.home")}</p></article>`;
}

function bannerHtml() {
  if (!state.banner) return "";
  const rows = (state.banner.accounts || []).map((a) => `<li>${esc(a.role)} ${esc(a.name)} · ${t("banner.pw")} ${esc(a.pin)}</li>`).join("");
  return `<div class="banner noprint"><b>${esc(state.banner.text)}</b><ul>${rows}</ul><button type="button" class="btn secondary" data-act="close-banner">${t("banner.ok")}</button></div>`;
}

function renderNeed() {
  return `<div class="center"><section class="card auth">${langSwitch()}<div class="mark">TEAM HARMONY</div><h1>${t("need.title")}</h1><p class="sub">${t("need.body")}</p><p class="error">${esc(state.error || "")}</p></section></div>`;
}

function renderSetup() {
  return `<div class="center"><section class="card auth">
    ${langSwitch()}
    <div class="mark">TEAM HARMONY</div>
    <h1>${t("setup.title")}</h1>
    <p class="sub">${t("setup.sub")}</p>
    <form id="setupForm">
      ${field(t("f.team"), "teamName", "", { ph: t("ph.team"), max: 40 })}
      ${field(t("f.sport"), "sport", "", { ph: t("ph.sport"), max: 20 })}
      <div class="row2">${field(t("f.coach"), "coachName", "", { max: 30 })}${field(t("f.coachPin"), "coachPin", "", { type: "password", max: 20, extra: 'autocomplete="new-password"' })}</div>
      ${field(t("f.coachPin2"), "coachPin2", "", { type: "password", max: 20, extra: 'autocomplete="new-password"' })}
      <div class="row2">${field(t("f.mgr"), "managerName", "", { max: 30 })}${field(t("f.mgrPin"), "managerPin", "", { type: "password", max: 20, extra: 'autocomplete="new-password"' })}</div>
      ${field(t("f.mgrPin2"), "managerPin2", "", { type: "password", max: 20, extra: 'autocomplete="new-password"' })}
      <p class="error">${esc(state.error || "")}</p>
      <div class="actions"><button class="btn" type="submit">${t("setup.go")}</button><button class="btn secondary" type="button" data-act="demo">${t("setup.demo")}</button></div>
    </form>
    <p class="hint">${t("setup.hint")}</p>
  </section></div>`;
}

function renderLogin() {
  return `<div class="center"><section class="card auth">
    ${langSwitch()}
    <div class="mark">TEAM HARMONY</div>
    <h1>${esc(state.teamName || t("login.fallback"))}</h1>
    <p class="sub">${esc(state.sport || t("login.tag"))}</p>
    <form id="loginForm">
      ${field(t("f.name"), "name", state.lastName, { max: 30 })}
      ${field(t("f.pin"), "pin", "", { type: "password", max: 20, extra: 'autocomplete="current-password"' })}
      <p class="error">${esc(state.error || "")}</p>
      <button class="btn" type="submit">${t("login.go")}</button>
    </form>
    <div class="actions"><button type="button" class="btn secondary" data-act="newteam">${t("newteam.btn")}</button></div>
    <p class="hint">${t("newteam.login")}</p>
    ${phoneCard()}
    <div class="principles">
      <div><b>${t("p1")}</b><span>${t("p1s")}</span></div>
      <div><b>${t("p2")}</b><span>${t("p2s")}</span></div>
      <div><b>${t("p3")}</b><span>${t("p3s")}</span></div>
      <div><b>${t("p4")}</b><span>${t("p4s")}</span></div>
    </div>
  </section></div>`;
}

function renderShell() {
  const me = state.me;
  const pending = me.role === "manager" ? (state.db.feedbacks || []).filter((f) => f.status === "pending").length : 0;
  const nav = TABS[me.role].map(([id, key]) => {
    const badge = id === "review" && pending ? `<i class="badge">${pending}</i>` : "";
    return `<button type="button" class="tab${id === state.tab ? " on" : ""}" data-act="tab" data-tab="${id}">${t(key)}${badge}</button>`;
  }).join("");
  return `<div class="shell">
    <aside class="side noprint">
      <div class="brandblock"><button type="button" class="mark" data-act="home">TEAM HARMONY</button><strong>${esc(state.db.teamName)}</strong><span>${esc(state.db.sport || "")}</span></div>
      ${langSwitch()}
      <nav class="sidenav">${nav}</nav>
      <div class="sideuser">${face(me, "")}<div><b>${esc(me.name)}</b><small>${roleName(me.role)}</small></div><button type="button" data-act="lock">${t("lock")}</button></div>
    </aside>
    <div class="main">
      <div class="mainbar noprint">${langSwitch()}</div>
      ${bannerHtml()}
      ${renderMain()}
    </div>
    <nav class="tabs noprint">${nav}</nav>
  </div>`;
}

function renderMain() {
  if (state.selectedId && (state.tab === "players" || state.tab === "roster")) return renderDetail();
  const tab = state.tab;
  const role = state.me.role;
  if (tab === "guide") return renderGuide();
  if (role === "coach" && tab === "home") return renderCoachHome();
  if (role === "coach" && tab === "players") return renderRoster(true);
  if (role === "coach" && tab === "staff") return renderStaff();
  if (tab === "stats") return renderStats();
  if (role === "manager" && tab === "today") return renderManagerToday();
  if (role === "manager" && tab === "review") return renderReview();
  if (role === "manager" && tab === "roster") return renderRoster(false);
  if (role === "manager" && tab === "report") return renderReport();
  if (role === "player" && tab === "today") return renderCheckin();
  if (role === "player" && tab === "feedback") return renderFeedback();
  if (role === "player" && tab === "record") return renderMyRecord();
  if (role === "player" && tab === "profile") return renderProfile();
  return renderGuide();
}

function todayCheckins() {
  return (state.db.checkins || [])
    .filter((c) => c.date === state.db.today)
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
}

function renderCoachHome() {
  const db = state.db;
  const today = todayCheckins();
  const active = activePlayers();
  const doneIds = new Set(today.map((c) => c.playerId));
  const missing = active.filter((p) => !doneIds.has(p.id));
  const avg = (k) => today.length ? (today.reduce((s, c) => s + Number(c[k]), 0) / today.length) : null;
  const fmt = (n) => n == null ? "-" : n.toFixed(1);
  const alerts = today.map((c) => {
    const pains = (c.body || []).filter((b) => b.level === "pain");
    const stiffs = (c.body || []).filter((b) => b.level === "stiff");
    if (pains.length) return { c, kind: "pain", pains, stiffs };
    if (Number(c.condition) <= 2 || stiffs.length >= 1) return { c, kind: "fatigue", pains, stiffs };
    return null;
  }).filter(Boolean);
  const alertHtml = alerts.length ? alerts.map((a) => {
    const p = playerById(a.c.playerId) || {};
    const title = a.kind === "pain" ? t("painTitle") : t("fatigueTitle");
    return `<article class="card alert${a.kind === "fatigue" ? " warn" : ""}">
      ${face(p, "lg")}
      <div><b>${esc(p.number || "")} ${esc(p.name || "")} · ${title}</b><div class="hint">${tf("alert.meta", { c: a.c.condition, s: a.c.satisfaction })}</div><div class="chips">${bodyChips(a.c.body)}</div></div>
      <button type="button" class="btn secondary" data-act="open-player" data-id="${esc(p.id)}">${t("openRec")}</button>
    </article>`;
  }).join("") : `<article class="card"><p class="sub">${t("noAlert")}</p></article>`;
  const lines = today.map((c) => {
    const p = playerById(c.playerId) || {};
    return `<article class="card"><b>${esc(p.number || "")} ${esc(p.name || "")}</b>
      <div class="split" style="margin-top:8px"><div class="note"><span class="k">${t("k.highlight")}</span><p>${esc(c.highlight || t("none"))}</p></div><div class="note"><span class="k">${t("k.lack")}</span><p>${esc(c.lacking || t("none"))}</p></div></div></article>`;
  }).join("") || `<article class="card"><p class="hint">${t("noLines")}</p></article>`;
  const reports = (db.reports || []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const reportHtml = reports.length ? reports.map((r) => `<article class="note"><span class="k">${esc(r.date)} · ${esc(r.authorName || t("mgr"))}</span><p>${esc(r.body)}</p></article>`).join("") : `<p class="hint">${t("noReport")}</p>`;
  const missingHtml = missing.length ? `<div class="chips">${missing.map((p) => `<span class="chip mute">${esc(p.number)} ${esc(p.name)}</span>`).join("")}</div>` : `<p class="hint">${t("allIn")}</p>`;
  const board = active.map((p) => {
    const r = readiness(p);
    return `<button type="button" class="tile ${r.key}" data-act="open-player" data-id="${esc(p.id)}">${face(p, "lg")}<b>${esc(p.number)}</b><span>${esc(p.name)}</span><em>${r.label}</em></button>`;
  }).join("");
  return `<section>
    <div class="pagehead"><div><h2>${esc(db.today)} ${t("home.h")}</h2><p class="hint">${t("home.hint")}</p></div><button type="button" class="btn noprint" data-act="print">${t("pdf")}</button></div>
    <div class="board">${board}</div>
    <div class="stats">
      <article class="card stat"><b>${today.length}/${active.length}</b><span>${t("submitted")}</span></article>
      <article class="card stat"><b>${fmt(avg("condition"))}</b><span>${t("avgC")}</span></article>
      <article class="card stat"><b>${fmt(avg("satisfaction"))}</b><span>${t("avgS")}</span></article>
    </div>
    <div class="section"><h3>${t("alert.h")}</h3><div class="stack">${alertHtml}</div></div>
    <div class="section"><h3>${t("miss.h")}</h3>${missingHtml}</div>
    <div class="section"><h3>${t("feed.h")}</h3><div class="stack">${lines}</div></div>
    <div class="section"><h3>${t("chart.h")}</h3>${chartBlock("team")}</div>
    <div class="section"><h3>${t("rep.h")}</h3><div class="stack">${reportHtml}</div></div>
  </section>`;
}

function renderManagerToday() {
  const db = state.db;
  const today = todayCheckins();
  const active = activePlayers();
  const doneIds = new Set(today.map((c) => c.playerId));
  const missing = active.filter((p) => !doneIds.has(p.id));
  const pending = (db.feedbacks || []).filter((f) => f.status === "pending").length;
  const notes = today.filter((c) => c.teamNote);
  const noteHtml = notes.length ? notes.map((c) => {
    const p = playerById(c.playerId) || {};
    return `<article class="note"><span class="k">${esc(p.name)} · ${t("mood.k")}</span><p>${esc(c.teamNote)}</p></article>`;
  }).join("") : `<p class="hint">${t("noMood")}</p>`;
  const rows = today.map((c) => {
    const p = playerById(c.playerId) || {};
    return `<article class="card"><b>${esc(p.number || "")} ${esc(p.name || "")}</b> · ${t("condWord")} ${c.condition} / ${t("satWord")} ${c.satisfaction}
      <div class="chips" style="margin-top:8px">${bodyChips(c.body)}</div>
      <p class="hint">${esc(c.highlight || "")} ${esc(c.lacking || "")}</p></article>`;
  }).join("") || `<article class="card"><p class="hint">${t("noToday")}</p></article>`;
  const board = active.map((p) => {
    const r = readiness(p);
    return `<button type="button" class="tile ${r.key}" data-act="open-player" data-id="${esc(p.id)}">${face(p, "lg")}<b>${esc(p.number)}</b><span>${esc(p.name)}</span><em>${r.label}</em></button>`;
  }).join("");
  return `<section>
    <h2>${t("today.h")}</h2>
    <div class="board">${board}</div>
    <div class="stats">
      <article class="card stat"><b>${today.length}/${active.length}</b><span>${t("stat.sub")}</span></article>
      <article class="card stat"><b>${pending}</b><span>${t("stat.pend")}</span></article>
      <article class="card stat"><b>${missing.length}</b><span>${t("stat.miss")}</span></article>
    </div>
    <div class="section"><h3>${t("miss.h2")}</h3>${missing.length ? `<div class="chips">${missing.map((p) => `<span class="chip mute">${esc(p.number)} ${esc(p.name)}</span>`).join("")}</div>` : `<p class="hint">${t("allDone")}</p>`}</div>
    <div class="section"><h3>${t("cond.h")}</h3><div class="stack">${rows}</div></div>
    <div class="section"><h3>${t("mood.h")}</h3><div class="stack">${noteHtml}</div></div>
  </section>`;
}

function renderReview() {
  const list = (state.db.feedbacks || []).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const pending = list.filter((f) => f.status === "pending");
  const done = list.filter((f) => f.status !== "pending").slice(0, 12);
  const card = (f, open) => {
    const anon = f.anonymous ? t("anon") : t("named");
    const edit = `<div class="editbox" ${open ? "" : "hidden"}>
      <p class="hint">${t("edit.hint")}</p>
      ${field(t("f.msg"), "message", f.message, { max: 80, area: true, rows: 2 })}
      ${field(t("f.sit"), "situation", f.situation, { max: 200, area: true })}
      ${field(t("f.pos"), "positive", f.positive, { max: 200, area: true })}
      ${field(t("f.imp"), "improve", f.improve, { max: 200, area: true })}
      ${field(t("f.next"), "nextGoal", f.nextGoal, { max: 200, area: true })}
      ${field(t("f.mnote"), "managerNote", "", { max: 200, area: true })}
      <div class="actions"><button type="button" class="btn" data-act="approve">${t("approve")}</button><button type="button" class="btn danger" data-act="reject">${t("reject")}</button></div>
    </div>`;
    return `<article class="card" data-fid="${esc(f.id)}">
      <b>${esc(f.fromName)} → ${esc(f.toName)}</b>
      <div class="hint">${esc(f.date)} · ${f.kind === "thanks" ? t("kind.thanks") : t("kind.play")} · ${anon} · ${statusText(f.status)}</div>
      <div class="stack" style="margin-top:8px">
        ${f.message ? `<div class="note"><span class="k">${t("k.orig")}</span><p>${esc(f.message)}</p></div>` : ""}
        ${f.situation ? `<div class="note"><span class="k">${t("f.sit")}</span><p>${esc(f.situation)}</p></div>` : ""}
        ${f.positive ? `<div class="note"><span class="k">${t("f.pos")}</span><p>${esc(f.positive)}</p></div>` : ""}
        ${f.improve ? `<div class="note"><span class="k">${t("f.imp")}</span><p>${esc(f.improve)}</p></div>` : ""}
        ${f.nextGoal ? `<div class="note"><span class="k">${t("f.next")}</span><p>${esc(f.nextGoal)}</p></div>` : ""}
      </div>
      ${f.status === "pending" ? `<div class="actions"><button type="button" class="btn secondary" data-act="open-edit">${t("openEdit")}</button></div>${edit}` : ""}
    </article>`;
  };
  return `<section>
    <h2>${t("review.h")}</h2>
    <p class="sub">${t("review.sub")}</p>
    <div class="stack">${pending.length ? pending.map((f) => card(f, false)).join("") : `<article class="card"><p class="hint">${t("noPending")}</p></article>`}</div>
    <div class="section"><h3>${t("done.h")}</h3><div class="stack">${done.length ? done.map((f) => card(f, false)).join("") : `<p class="hint">${t("empty")}</p>`}</div></div>
  </section>`;
}

function personButton(p) {
  const off = p.active === false ? " · " + t("off") : "";
  return `<button type="button" class="person" data-act="open-player" data-id="${esc(p.id)}"><span><b>${esc(p.number)} ${esc(p.name)}</b><br><small>${esc(p.position || "")}${off}</small></span><span>${t("open")}</span></button>`;
}

function addPlayerForm() {
  return `<form id="newPlayer" class="card"><h3>${t("add.h")}</h3>
    <div class="row2">${field(t("f.name"), "name", "", { max: 30 })}${field(t("f.num"), "number", "", { max: 4 })}</div>
    <div class="row2">${field(t("f.posi"), "position", "", { ph: "OH", max: 20 })}${field(t("f.firstPin"), "pin", "", { type: "password", max: 20, extra: 'autocomplete="new-password"' })}</div>
    <button class="btn" type="button" data-act="add-player">${t("add")}</button>
  </form>`;
}

function renderRoster() {
  const list = (state.db.players || []).slice().sort((a, b) => (parseInt(a.number, 10) || 99) - (parseInt(b.number, 10) || 99));
  const cards = list.map((p) => {
    const r = readiness(p);
    return `<button type="button" class="rcard" data-act="open-player" data-id="${esc(p.id)}">${face(p, "xl")}<div class="rnum">${esc(p.number)} · ${esc(posName(p.position))}</div><b>${esc(p.name)}</b><small>${esc(p.height || "")}</small><em class="pill ${r.key}">${r.label}</em></button>`;
  }).join("");
  return `<section><div class="pagehead"><div><h2>${t("roster.h")}</h2><p class="hint">${t("roster.hint")}</p></div></div><div class="roster">${cards || `<p class="hint">${t("noPlayers")}</p>`}</div><div class="section">${addPlayerForm()}</div></section>`;
}

function growthBlock(m) {
  return `<article class="card"><b>${esc(m.date)} · ${esc(m.opponent)}</b><p class="hint">${esc(m.minutes ? m.minutes + t("min") : "")} ${esc(m.role || "")}</p>
    ${m.changes ? `<div class="note"><span class="k">${t("k.chg")}</span><p>${esc(m.changes)}</p></div>` : ""}
    <div class="stack" style="margin-top:8px">
      <div class="note"><span class="k">${t("k.before")}</span><p>${esc(m.before || t("noRec"))}</p></div>
      <div class="note"><span class="k">${t("k.recent")}</span><p>${esc(m.recent || t("noRec"))}</p></div>
      <div class="note"><span class="k">${t("k.goal")}</span><p>${esc(m.nextGoal || t("noRec"))}</p></div>
    </div></article>`;
}

function renderDetail() {
  const p = playerById(state.selectedId);
  if (!p) return `<section><button type="button" class="btn ghost" data-act="back-player">${t("back")}</button><p>${t("noPlayer")}</p></section>`;
  const user = (state.db.users || []).find((u) => u.playerId === p.id);
  const matches = (state.db.matches || []).filter((m) => m.playerId === p.id).sort((a, b) => b.date.localeCompare(a.date));
  const trains = (state.db.trainings || []).filter((t) => t.playerId === p.id).sort((a, b) => b.date.localeCompare(a.date));
  const checks = (state.db.checkins || []).filter((c) => c.playerId === p.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const feedbacks = state.me.role === "manager" ? (state.db.feedbacks || []).filter((f) => f.toId === p.id || f.fromId === p.id).slice(0, 8) : [];
  return `<section>
    <button type="button" class="btn ghost noprint" data-act="back-player">${t("backRoster")}</button>
    <div class="hero card">
      ${face(p, "hero")}
      <div>
        <div class="mark">${esc(p.number)} · ${esc(posName(p.position))} · ${esc(p.height || "")}</div>
        <h2>${esc(p.name)}</h2>
        <em class="pill ${readiness(p).key}">${readiness(p).label}</em>
        <p>${esc(p.goal || t("noGoal"))}</p>
        <p class="hint">${t("str")} · ${esc(p.strengths || t("none"))}</p>
        <p class="hint">${t("imp")} · ${esc(p.improve || t("none"))}</p>
      </div>
    </div>
    <div class="stack">
      ${photoForm(p, p.id, t("photo.player"))}
      <div><h3>${t("condChg")}</h3>${chartBlock(p.id)}</div>
      <form id="staffForm" class="card noprint"><h3>${t("basic")}</h3>
        <div class="row2">${field(t("f.name"), "name", p.name, { max: 30 })}${field(t("f.num"), "number", p.number, { max: 4 })}</div>
        <div class="row2">${field(t("f.posi"), "position", p.position, { max: 20, ph: "OH" })}${field(t("f.height"), "height", p.height || "", { max: 12, ph: "192cm" })}</div>
        <label class="checkline"><input type="checkbox" name="active" ${p.active === false ? "" : "checked"}> ${t("onRoster")}</label>
        <button type="button" class="btn" data-act="save-staff">${t("saveBasic")}</button>
      </form>
      ${user ? `<form id="resetForm" class="card noprint"><h3>${t("resetPin")}</h3>${field(t("f.newPin"), "pin", "", { type: "password", max: 20, extra: 'autocomplete="new-password"' })}<button type="button" class="btn secondary" data-act="reset-pin" data-id="${esc(user.id)}">${t("changePinBtn")}</button></form>` : ""}
      <div><h3>${t("recentCond")}</h3><div class="stack">${checks.map((c) => `<article class="card"><b>${esc(c.date)}</b> · ${t("condWord")} ${c.condition} / ${t("satWord")} ${c.satisfaction}<div class="chips">${bodyChips(c.body)}</div><p>${esc(c.highlight || "")}</p><p class="hint">${esc(c.lacking || "")}</p>${c.teamNote ? `<p class="hint">${t("moodInline")} · ${esc(c.teamNote)}</p>` : ""}</article>`).join("") || `<p class="hint">${t("noLog")}</p>`}</div></div>
      <div><h3>${t("growth.h")}</h3><div class="stack">${matches.map(growthBlock).join("") || `<p class="hint">${t("noMatch")}</p>`}</div></div>
      <div><h3>${t("train.h")}</h3><div class="stack">${trains.map((tr) => `<article class="note"><span class="k">${esc(tr.date)} · ${tr.attended ? t("join") : t("absent")}</span><p>${esc(tr.observation)}</p></article>`).join("") || `<p class="hint">${t("noTrain")}</p>`}</div></div>
      ${feedbacks.length ? `<div><h3>${t("fbRaw")}</h3><div class="stack">${feedbacks.map((f) => `<article class="note"><span class="k">${esc(f.date)} · ${esc(f.fromName)} → ${esc(f.toName)} · ${statusText(f.status)}</span><p>${esc(f.message || f.improve || f.positive || f.situation || "")}</p></article>`).join("")}</div></div>` : ""}
    </div>
  </section>`;
}

function renderStaff() {
  const matches = (state.db.matches || []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const trains = (state.db.trainings || []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const options = activePlayers().map((p) => `<option value="${esc(p.id)}">${esc(p.number)} ${esc(p.name)}</option>`).join("");
  return `<section>
    <h2>${t("staff.h")}</h2>
    <p class="sub">${t("staff.sub")}</p>
    <form id="matchForm" class="card">
      <h3>${t("match.h")}</h3>
      <label class="field"><span>${t("f.player")}</span><select name="playerId">${options}</select></label>
      <div class="row2">${field(t("f.date"), "date", state.db.today, { type: "date", max: 10, extra: `max="${esc(state.db.today)}"` })}${field(t("f.opp"), "opponent", "", { ph: t("ph.opp"), max: 40 })}</div>
      <div class="row2">${field(t("f.min"), "minutes", "", { max: 4 })}${field(t("f.role"), "role", "", { ph: t("ph.role"), max: 40 })}</div>
      ${field(t("f.changes"), "changes", "", { area: true, max: 300 })}
      ${field(t("k.before"), "before", "", { area: true, max: 300, ph: t("ph.before") })}
      ${field(t("k.recent"), "recent", "", { area: true, max: 300, ph: t("ph.recent") })}
      ${field(t("k.goal"), "nextGoal", "", { area: true, max: 300, ph: t("ph.next") })}
      <button type="button" class="btn" data-act="save-match">${t("saveMatch")}</button>
    </form>
    <form id="trainForm" class="card">
      <h3>${t("trainForm")}</h3>
      <label class="field"><span>${t("f.player")}</span><select name="playerId">${options}</select></label>
      ${field(t("f.date"), "date", state.db.today, { type: "date", max: 10, extra: `max="${esc(state.db.today)}"` })}
      <label class="checkline"><input type="checkbox" name="attended" checked> ${t("attended")}</label>
      ${field(t("f.obs"), "observation", "", { area: true, max: 300 })}
      <button type="button" class="btn" data-act="save-training">${t("saveTrain")}</button>
    </form>
    <div class="section"><h3>${t("recentMatch")}</h3><div class="stack">${matches.map((m) => { const p = playerById(m.playerId) || {}; return growthBlock({ ...m, opponent: (p.name || "") + " · " + m.opponent }); }).join("") || `<p class="hint">${t("empty")}</p>`}</div></div>
    <div class="section"><h3>${t("recentTrain")}</h3><div class="stack">${trains.map((tr) => { const p = playerById(tr.playerId) || {}; return `<article class="note"><span class="k">${esc(tr.date)} · ${esc(p.name || "")} · ${tr.attended ? t("join") : t("absent")}</span><p>${esc(tr.observation)}</p></article>`; }).join("") || `<p class="hint">${t("empty")}</p>`}</div></div>
  </section>`;
}

function renderReport() {
  const today = (state.db.reports || []).find((r) => r.date === state.db.today);
  const older = (state.db.reports || []).filter((r) => r.date !== state.db.today).sort((a, b) => b.date.localeCompare(a.date));
  return `<section>
    <h2>${t("report.h")}</h2>
    <p class="sub">${t("report.sub")}</p>
    <form id="reportForm" class="card">
      ${field(t("f.report"), "body", today ? today.body : "", { area: true, rows: 6, max: 1000, ph: t("ph.report") })}
      <button type="button" class="btn" data-act="save-report">${t("saveReport")}</button>
    </form>
    <div class="section"><h3>${t("oldReport")}</h3><div class="stack">${older.map((r) => `<article class="note"><span class="k">${esc(r.date)}</span><p>${esc(r.body)}</p></article>`).join("") || `<p class="hint">${t("noOldReport")}</p>`}</div></div>
  </section>`;
}

function renderCheckin() {
  ensureParts();
  const c = (state.db.checkins || []).find((x) => x.playerId === state.me.playerId && x.date === state.db.today) || {};
  const cond = c.condition || 3;
  const sat = c.satisfaction || 3;
  const parts = PARTS.map((name) => {
    const level = state.parts[name] || "ok";
    const label = level === "pain" ? t("lv.pain") : level === "stiff" ? t("lv.stiff") : t("lv.ok");
    return `<button type="button" class="part ${level}" data-act="cycle-part" data-part="${esc(name)}">${esc(t("part." + name))}<small>${label}</small></button>`;
  }).join("");
  return `<section>
    <h2>${t("check.h")}</h2>
    <p class="sub">${c.id ? t("check.edit") : t("check.new")}</p>
    <form id="checkForm" class="card">
      <div class="scoreline"><div class="score" id="condBig">${cond}</div><div><b>${t("todayCond")}</b><div id="condOut">${scoreName(cond)}</div></div></div>
      <input type="range" name="condition" min="1" max="5" value="${cond}" data-out="condOut" data-big="condBig">
      <div class="section"><h3>${t("body.h")}</h3><p class="hint">${t("body.hint")}</p><div class="parts">${parts}</div></div>
      <div class="scoreline"><div class="score" id="satBig">${sat}</div><div><b>${t("todaySat")}</b><div id="satOut">${scoreName(sat)}</div></div></div>
      <input type="range" name="satisfaction" min="1" max="5" value="${sat}" data-out="satOut" data-big="satBig">
      ${field(t("f.hi"), "highlight", c.highlight || "", { area: true, max: 80 })}
      ${field(t("f.lack1"), "lacking", c.lacking || "", { area: true, max: 80 })}
      ${field(t("f.note"), "teamNote", c.teamNote || "", { area: true, max: 80 })}
      <button class="btn" type="submit">${t("save")}</button>
    </form>
  </section>`;
}

function renderFeedback() {
  if (state.step === "confirm" && state.draft) return renderFeedbackConfirm();
  const d = state.draft || {};
  const mates = activePlayers().filter((p) => p.id !== state.me.playerId);
  const options = [`<option value="">${t("pick")}</option>`].concat(mates.map((p) => `<option value="${esc(p.id)}"${p.id === d.toId ? " selected" : ""}>${esc(p.number)} ${esc(p.name)}</option>`)).join("");
  const received = (state.db.feedbacks || []).filter((f) => f.direction === "received");
  const sent = (state.db.feedbacks || []).filter((f) => f.direction === "sent");
  const show = (f) => `<article class="card"><div class="note"><span class="k">${f.anonymous || !f.fromName ? t("mateFb") : esc(f.fromName) + " " + t("playerFb")} · ${esc(f.date)}</span><p></p></div>
    <div class="stack" style="margin-top:8px">
      ${f.situation ? `<div class="note"><span class="k">${t("f.sit")}</span><p>${esc(f.situation)}</p></div>` : ""}
      ${f.positive ? `<div class="note"><span class="k">${t("f.pos")}</span><p>${esc(f.positive)}</p></div>` : ""}
      ${f.improve ? `<div class="note"><span class="k">${t("f.imp")}</span><p>${esc(f.improve)}</p></div>` : ""}
      ${f.nextGoal ? `<div class="note"><span class="k">${t("k.nextGame")}</span><p>${esc(f.nextGoal)}</p></div>` : ""}
      ${f.message ? `<div class="note"><span class="k">${t("k.one")}</span><p>${esc(f.message)}</p></div>` : ""}
    </div></article>`;
  return `<section>
    <h2>${t("fb.h")}</h2>
    <p class="sub">${t("fb.sub")}</p>
    <form id="feedForm" class="card">
      <label class="field"><span>${t("f.to")}</span><select name="toId">${options}</select></label>
      <div class="choice">
        <label><input type="radio" name="kind" value="thanks" ${d.kind === "play" ? "" : "checked"}> ${t("thanksOpt")}</label>
        <label><input type="radio" name="kind" value="play" ${d.kind === "play" ? "checked" : ""}> ${t("playOpt")}</label>
      </div>
      <div id="thanksFields" ${d.kind === "play" ? "hidden" : ""}>${field(t("f.one"), "message", d.message || "", { area: true, max: 80 })}</div>
      <div id="playFields" ${d.kind === "play" ? "" : "hidden"}>
        ${field(t("f.sit"), "situation", d.situation || "", { area: true, max: 200 })}
        ${field(t("f.pos"), "positive", d.positive || "", { area: true, max: 200 })}
        ${field(t("f.imp"), "improve", d.improve || "", { area: true, max: 200 })}
        ${field(t("f.next"), "nextGoal", d.nextGoal || "", { area: true, max: 200 })}
      </div>
      <label class="checkline"><input type="checkbox" name="anonymous" ${d.anonymous ? "checked" : ""}> ${t("anonCheck")}</label>
      <p class="hint">${t("fb.hint")}</p>
      <button type="button" class="btn" data-act="feedback-next">${t("fb.next")}</button>
    </form>
    <div class="section"><h3>${t("got.h")}</h3><div class="stack">${received.map(show).join("") || `<p class="hint">${t("noGot")}</p>`}</div></div>
    <div class="section"><h3>${t("sent.h")}</h3><div class="stack">${sent.map((f) => `<article class="note"><span class="k">${esc(f.date)} · ${esc(f.toName)} · ${statusText(f.status)}</span><p>${esc(f.message || f.improve || f.situation || "")}</p></article>`).join("") || `<p class="hint">${t("noSent")}</p>`}</div></div>
  </section>`;
}

function renderFeedbackConfirm() {
  const d = state.draft;
  const target = playerById(d.toId) || {};
  const blocks = [
    [t("thanksOpt"), d.kind === "thanks" ? d.message : ""],
    [t("f.sit"), d.situation],
    [t("f.pos"), d.positive],
    [t("f.imp"), d.improve],
    [t("f.next"), d.nextGoal],
  ].filter(([, v]) => v).map(([k, v]) => `<div class="note"><span class="k">${k}</span><p>${esc(v)}</p></div>`).join("");
  return `<section>
    <h2>${t("confirm.h")}</h2>
    <p class="sub">${t("confirm.sub")}</p>
    <article class="card stack">
      <div><b>${t("author")}</b><div>${esc(state.me.name)}</div></div>
      <div><b>${t("target")}</b><div>${esc(target.number || "")} ${esc(target.name || "")}</div></div>
      <div><b>${t("how")}</b><div>${d.anonymous ? t("howAnon") : t("howNamed")}</div></div>
      <div><b>${t("date")}</b><div>${esc(state.db.today)}</div></div>
      ${blocks}
    </article>
    <div class="actions"><button type="button" class="btn" data-act="feedback-send">${t("send")}</button><button type="button" class="btn secondary" data-act="feedback-back">${t("edit")}</button></div>
  </section>`;
}

function renderMyRecord() {
  const me = playerById(state.me.playerId) || {};
  const matches = (state.db.matches || []).slice().sort((a, b) => b.date.localeCompare(a.date));
  const trains = (state.db.trainings || []).slice().sort((a, b) => b.date.localeCompare(a.date));
  const checks = (state.db.checkins || []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);
  return `<section>
    <h2>${t("my.h")}</h2>
    <article class="card"><div class="hero" style="margin:0">${face(me, "hero")}<div>
      <p><b>${esc(me.number || "")} ${esc(me.name || state.me.name)}</b> ${esc(posName(me.position))}</p>
      <p>${t("goalLine")} · ${esc(me.goal || t("goalPh"))}</p>
      <p class="hint">${t("str")} · ${esc(me.strengths || t("none"))}</p>
      <p class="hint">${t("imp")} · ${esc(me.improve || t("none"))}</p>
    </div></div></article>
    <div class="section"><h3>${t("condChg")}</h3>${chartBlock(state.me.playerId)}</div>
    <div class="section"><h3>${t("growth.h2")}</h3><div class="stack">${matches.map(growthBlock).join("") || `<p class="hint">${t("noGrowth")}</p>`}</div></div>
    <div class="section"><h3>${t("train2")}</h3><div class="stack">${trains.map((tr) => `<article class="note"><span class="k">${esc(tr.date)} · ${tr.attended ? t("join") : t("absent")}</span><p>${esc(tr.observation)}</p></article>`).join("") || `<p class="hint">${t("noTrain2")}</p>`}</div></div>
    <div class="section"><h3>${t("past")}</h3><div class="stack">${checks.map((c) => `<article class="card"><b>${esc(c.date)}</b> · ${c.condition} / ${c.satisfaction}<div class="chips">${bodyChips(c.body)}</div><p>${esc(c.highlight || "")}</p><p class="hint">${esc(c.lacking || "")}</p></article>`).join("") || `<p class="hint">${t("noLog")}</p>`}</div></div>
  </section>`;
}

function renderProfile() {
  const me = playerById(state.me.playerId) || {};
  return `<section>
    <h2>${t("prof.h")}</h2>
    <p class="sub">${t("prof.sub")}</p>
    ${photoForm(me, me.id || state.me.playerId, t("photo.me"))}
    <form id="profileForm" class="card">
      ${face(me, "hero")}
      <p class="hint">${esc(me.number || "-")}${t("numSuf")} · ${esc(posName(me.position) || t("noPos"))}</p>
      ${field(t("f.goal"), "goal", me.goal || "", { area: true, max: 200 })}
      ${field(t("f.str"), "strengths", me.strengths || "", { area: true, max: 200 })}
      ${field(t("f.impSelf"), "improve", me.improve || "", { area: true, max: 200 })}
      <button type="button" class="btn" data-act="save-profile">${t("save")}</button>
    </form>
    ${pinForm()}
  </section>`;
}

function pinForm() {
  return `<form id="pinForm" class="card"><h3>${t("pin.h")}</h3>
    ${field(t("f.old"), "oldPin", "", { type: "password", max: 20, extra: 'autocomplete="current-password"' })}
    ${field(t("f.new"), "newPin", "", { type: "password", max: 20, extra: 'autocomplete="new-password"' })}
    <button type="button" class="btn secondary" data-act="change-pin">${t("pinBtn")}</button>
  </form>`;
}

function renderGuide() {
  const role = state.me.role;
  const staff = role !== "player";
  const users = (state.db.users || []).filter((u) => role === "coach" || u.role === "player");
  const reset = staff ? `<form id="resetAny" class="card"><h3>${t("reset.h")}</h3>
      <label class="field"><span>${t("f.account")}</span><select name="id">${users.map((u) => `<option value="${esc(u.id)}">${esc(roleName(u.role))} ${esc(u.name)}</option>`).join("")}</select></label>
      ${field(t("f.newPin"), "pin", "", { type: "password", max: 20, extra: 'autocomplete="new-password"' })}
      <button type="button" class="btn secondary" data-act="reset-any">${t("reset")}</button>
    </form>` : "";
  return `<section>
    <h2>${t("guide.h")}</h2>
    ${phoneCard()}
    ${role !== "player" ? photoForm(state.me, state.me.id, t("photo.me")) : ""}
    <div class="principles">
      <div><b>${t("g1")}</b><span>${t("g1s")}</span></div>
      <div><b>${t("g2")}</b><span>${t("g2s")}</span></div>
      <div><b>${t("g3")}</b><span>${t("g3s")}</span></div>
      <div><b>${t("g4")}</b><span>${t("g4s")}</span></div>
    </div>
    <article class="card">
      <h3>${t("perm.h")}</h3>
      <table><tr><th>${t("col.screen")}</th><th>${t("col.see")}</th></tr>
      <tr><td>${t("role.player")}</td><td>${t("perm.p")}</td></tr>
      <tr><td>${t("role.manager")}</td><td>${t("perm.m")}</td></tr>
      <tr><td>${t("role.coach")}</td><td>${t("perm.c")}</td></tr></table>
    </article>
    <article class="card">
      <h3>${t("flow.h")}</h3>
      <p>${t("flow.1")}</p>
      <p>${t("flow.2")}</p>
      <p>${t("flow.3")}</p>
    </article>
    <article class="card">
      <h3>${t("keep.h")}</h3>
      <table><tr><th>${t("col.rec")}</th><th>${t("col.span")}</th><th>${t("col.do")}</th></tr>
      <tr><td>${t("keep.1")}</td><td>${t("mo3")}</td><td>${t("del")}</td></tr>
      <tr><td>${t("keep.2")}</td><td>${t("mo3")}</td><td>${t("del")}</td></tr>
      <tr><td>${t("keep.3")}</td><td>${t("mo1")}</td><td>${t("delInj")}</td></tr></table>
      <p class="hint">${t("keep.hint")}</p>
      ${staff ? `<button type="button" class="btn secondary" data-act="purge">${t("purge")}</button>` : ""}
    </article>
    <article class="card">
      <h3>${t("photo.h")}</h3>
      <p>${t("photo.credit")}</p>
    </article>
    <article class="card">
      <h3>${t("newteam.h")}</h3>
      <p class="hint">${t("newteam.hint")}</p>
      <button type="button" class="btn danger" data-act="newteam">${t("newteam.btn")}</button>
    </article>
    <article class="card">
      <h3>${t("move.h")}</h3>
      <p>${t("move.1")}</p>
      <p>${t("move.2")}</p>
    </article>
    ${pinForm()}
    ${reset}
    ${role === "coach" ? `<article class="card"><h3>${t("demo.h")}</h3><p class="hint">${t("demo.hint")}</p><button type="button" class="btn secondary" data-act="demo">${t("demo.btn")}</button></article>` : ""}
  </section>`;
}

function render() {
  const app = document.getElementById("app");
  if (state.screen === "setup") app.innerHTML = renderSetup();
  else if (state.screen === "login") app.innerHTML = renderLogin();
  else if (state.screen === "app") app.innerHTML = renderShell();
  else app.innerHTML = renderNeed();
  requestAnimationFrame(() => {
    paintCharts();
    const row = document.querySelector("tr.just");
    if (row) row.scrollIntoView({ block: "center" });
  });
}

function setTab(tab) {
  state.tab = tab;
  state.step = "";
  state.selectedId = "";
  state.partsKey = "";
  location.hash = tab;
  if (state.screen === "app") reload();
  else render();
}

function asList(v) {
  if (Array.isArray(v)) return v;
  if (v == null || v === "") return [];
  return [v];
}

async function reload() {
  let boot;
  try {
    boot = await api("/api/bootstrap");
  } catch (e) {
    if (e.code === 401) {
      sessionStorage.removeItem("th_token");
      state.me = null;
      state.screen = "login";
      render();
      return;
    }
    throw e;
  }
  state.db = boot;
  ["players", "checkins", "feedbacks", "matches", "trainings", "reports", "users", "stats"].forEach((k) => {
    state.db[k] = asList(state.db[k]);
  });
  state.db.stats.forEach((s) => { if (!s.counts || typeof s.counts !== "object") s.counts = {}; });
  state.db.checkins.forEach((c) => { c.body = asList(c.body); });
  state.me = state.db.me;
  state.photoBust = Date.now();
  state.screen = "app";
  const allowed = TABS[state.me.role].map((t) => t[0]);
  if (!allowed.includes(state.tab)) {
    const hash = location.hash.replace("#", "");
    state.tab = allowed.includes(hash) ? hash : allowed[0];
  }
  if (state.db.purged > 0 && !state.purgeTold) {
    state.purgeTold = true;
    toast(tf("toast.purged", { n: state.db.purged }));
  }
  render();
}

async function loadPhone() {
  try {
    const res = await fetch("/api/phone", { cache: "no-store" });
    if (res.ok) state.phone = await res.json();
  } catch (e) { /* 주소 안내가 없어도 로그인은 된다 */ }
}

async function boot() {
  await loadPhone();
  try {
    const s = await api("/api/session");
    state.teamName = s.teamName || "";
    state.sport = s.sport || "";
    if (!s.setupDone) {
      state.screen = "setup";
      render();
      return;
    }
    if (!s.me) {
      state.screen = "login";
      render();
      return;
    }
    await reload();
  } catch (e) {
    state.screen = "needserver";
    state.error = e.message === t("svc.need") ? "" : e.message;
    render();
  }
}

function cyclePart(btn) {
  const name = btn.dataset.part;
  const order = ["ok", "stiff", "pain"];
  const next = order[(order.indexOf(state.parts[name] || "ok") + 1) % 3];
  state.parts[name] = next;
  btn.classList.remove("ok", "stiff", "pain");
  btn.classList.add(next);
  btn.querySelector("small").textContent = { ok: t("lv.ok"), stiff: t("lv.stiff"), pain: t("lv.pain") }[next];
}

function fileToJpeg(file) {
  const url = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 900;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(t("err.img")));
    };
    img.src = url;
  });
}

function vals(id) {
  const form = document.getElementById(id);
  const data = {};
  if (!form) return data;
  new FormData(form).forEach((v, k) => { data[k] = String(v).trim(); });
  return data;
}

async function run(fn) {
  if (state.busy) return;
  state.busy = true;
  try { await fn(); }
  catch (e) {
    if (e.code === 401) {
      sessionStorage.removeItem("th_token");
      state.me = null;
      state.db = null;
      state.screen = "login";
      state.error = e.message;
      render();
    } else if (e.code === "offline") {
      state.screen = "needserver";
      state.error = e.message;
      render();
    } else toast(e.message || t("fail"));
  } finally { state.busy = false; }
}

async function doLogin(form) {
  state.lastName = form.name.value.trim();
  state.error = "";
  const res = await api("/api/login", { name: state.lastName, pin: form.pin.value });
  sessionStorage.setItem("th_token", res.token);
  state.tab = "";
  location.hash = "";
  await reload();
}

async function doSetup(form) {
  const data = vals("setupForm");
  if (data.coachPin !== form.coachPin2.value) throw new Error(t("err.pinC"));
  if (data.managerPin !== form.managerPin2.value) throw new Error(t("err.pinM"));
  const res = await api("/api/setup", {
    teamName: data.teamName, sport: data.sport,
    coachName: data.coachName, coachPin: data.coachPin,
    managerName: data.managerName, managerPin: data.managerPin,
  });
  sessionStorage.setItem("th_token", res.token);
  state.tab = "";
  await reload();
  toast(t("toast.team"));
}

async function startNewTeam() {
  if (!confirm(t("confirm.newteam"))) return;
  await api("/api/newteam", {});
  sessionStorage.removeItem("th_token");
  state.me = null;
  state.db = null;
  state.banner = null;
  state.teamName = "";
  state.sport = "";
  state.error = "";
  state.tab = "";
  state.screen = "setup";
  location.hash = "";
  render();
  toast(t("toast.newteam"));
}

async function loadDemo() {
  if (state.me && !confirm(t("confirm.demo"))) return;
  const res = await api("/api/demo", {});
  sessionStorage.setItem("th_token", res.token);
  state.banner = { text: res.notice, accounts: res.accounts };
  state.tab = "home";
  state.selectedId = "";
  location.hash = "home";
  await reload();
}

async function saveCheckin() {
  const data = vals("checkForm");
  const body = PARTS.filter((p) => state.parts[p] && state.parts[p] !== "ok").map((part) => ({ part, level: state.parts[part] }));
  await api("/api/checkin", {
    condition: Number(data.condition),
    satisfaction: Number(data.satisfaction),
    body, highlight: data.highlight, lacking: data.lacking, teamNote: data.teamNote,
  });
  state.partsKey = "";
  toast(t("toast.check"));
  await reload();
}

function readDraft() {
  const data = vals("feedForm");
  const form = document.getElementById("feedForm");
  return {
    toId: data.toId,
    kind: data.kind,
    anonymous: !!(form && form.anonymous.checked),
    message: data.message || "",
    situation: data.situation || "",
    positive: data.positive || "",
    improve: data.improve || "",
    nextGoal: data.nextGoal || "",
  };
}

async function saveFeedback() {
  await api("/api/feedback", state.draft);
  state.draft = null;
  state.step = "";
  toast(t("toast.sent"));
  await reload();
}

async function review(btn, action) {
  const card = btn.closest("[data-fid]");
  const box = card.querySelector(".editbox");
  const pick = (name) => (box && box.querySelector(`[name=${name}]`) ? box.querySelector(`[name=${name}]`).value.trim() : "");
  await api("/api/feedback/review", {
    id: card.dataset.fid,
    action,
    message: pick("message"),
    situation: pick("situation"),
    positive: pick("positive"),
    improve: pick("improve"),
    nextGoal: pick("nextGoal"),
    managerNote: pick("managerNote"),
  });
  toast(action === "approve" ? t("toast.approved") : t("toast.rejected"));
  await reload();
}

document.addEventListener("change", (e) => {
  if (!e.target.closest("[data-act='stat-view']")) return;
  const form = document.getElementById("statView");
  if (!form) return;
  state.statSport = form.sport.value;
  state.statPlayer = form.playerId.value;
  state.statMetric = form.metric.value;
  render();
});

document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === "lang") {
    lang = btn.dataset.lang === "ja" ? "ja" : "ko";
    localStorage.setItem("th_lang", lang);
    document.documentElement.lang = lang;
    render();
    return;
  }
  if (act === "copy-phone") {
    const url = btn.dataset.url || "";
    const done = () => toast(t("phone.copied"));
    if (url && navigator.clipboard) navigator.clipboard.writeText(url).then(done).catch(done);
    else done();
    return;
  }
  if (act === "cycle-part") { cyclePart(btn); return; }
  if (act === "print") { window.print(); return; }
  if (act === "tab" || act === "home") { setTab(act === "home" ? TABS[state.me.role][0][0] : btn.dataset.tab); return; }
  if (act === "close-banner") { state.banner = null; render(); return; }
  if (act === "feedback-back") { state.step = ""; render(); return; }
  if (act === "back-player") { state.selectedId = ""; render(); return; }
  if (act === "open-edit") { btn.closest("[data-fid]").querySelector(".editbox").hidden = false; btn.hidden = true; return; }
  if (act === "open-player") {
    state.selectedId = btn.dataset.id;
    if (state.me.role === "coach") state.tab = "players";
    if (state.me.role === "manager") state.tab = "roster";
    render();
    return;
  }
  if (act === "feedback-next") {
    const draft = readDraft();
    if (!draft.toId) { toast(t("err.pick")); return; }
    if (draft.kind === "thanks" && !draft.message) { toast(t("err.one")); return; }
    if (draft.kind === "play" && !draft.situation && !draft.positive && !draft.improve && !draft.nextGoal) {
      toast(t("err.play"));
      return;
    }
    state.draft = draft;
    state.step = "confirm";
    render();
    return;
  }
  run(async () => {
    if (act === "demo") return loadDemo();
    if (act === "newteam") return startNewTeam();
    if (act === "lock") {
      try { await api("/api/logout", {}); } catch (e) { /* 잠금은 로컬에서도 끝낸다 */ }
      sessionStorage.removeItem("th_token");
      state.me = null;
      state.db = null;
      state.banner = null;
      state.tab = "";
      state.screen = "login";
      location.hash = "";
      render();
      return;
    }
    if (act === "add-player") {
      const data = vals("newPlayer");
      await api("/api/player", data);
      toast(t("toast.add"));
      await reload();
      return;
    }
    if (act === "save-staff") {
      const form = document.getElementById("staffForm");
      const data = vals("staffForm");
      await api("/api/player/update", { id: state.selectedId, name: data.name, number: data.number, position: data.position, height: data.height, active: form.active.checked });
      toast(t("toast.basic"));
      await reload();
      return;
    }
    if (act === "save-profile") {
      await api("/api/profile", vals("profileForm"));
      toast(t("toast.profile"));
      await reload();
      return;
    }
    if (act === "upload-photo" || act === "clear-photo") {
      const id = btn.dataset.id;
      if (act === "clear-photo") {
        await api("/api/photo", { id, clear: true });
        toast(t("toast.photoOff"));
      } else {
        const input = btn.closest("[data-photo]").querySelector("[data-photo-file]");
        const file = input && input.files && input.files[0];
        if (!file) throw new Error(t("err.photo"));
        if (file.size > 12 * 1024 * 1024) throw new Error(t("err.big"));
        const data = await fileToJpeg(file);
        await api("/api/photo", { id, data });
        toast(t("toast.photo"));
      }
      await reload();
      return;
    }
    if (act === "save-match") {
      await api("/api/match", vals("matchForm"));
      toast(t("toast.match"));
      await reload();
      return;
    }
    if (act === "save-training") {
      const form = document.getElementById("trainForm");
      const data = vals("trainForm");
      await api("/api/training", { ...data, attended: form.attended.checked });
      toast(t("toast.train"));
      await reload();
      return;
    }
    if (act === "save-stat") {
      const data = vals("statForm");
      const spec = sportById(state.statSport);
      const counts = {};
      spec.fields.forEach((f) => { counts[f.key] = data[f.key] || "0"; });
      const key = spec.fields.map((f) => Number(counts[f.key] || 0)).join(",");
      if (!key.split(",").some((n) => Number(n) > 0)) {
        state.statBad = true;
        state.statMsg = t("st.needNum");
        render();
        return;
      }
      await api("/api/stat", { playerId: data.playerId, date: data.date, sport: spec.id, note: data.note, counts });
      const who = playerById(data.playerId);
      state.statBad = false;
      state.statPin = { playerId: data.playerId, date: data.date, sport: spec.id, note: data.note || "", key };
      state.statMsg = tf("st.ok", { name: who ? `${who.number} ${who.name}` : "" });
      toast(t("toast.stat"));
      await reload();
      return;
    }
    if (act === "delete-stat") {
      await api("/api/stat/delete", { id: btn.dataset.id });
      toast(t("toast.statDel"));
      await reload();
      return;
    }
    if (act === "save-report") {
      await api("/api/report", vals("reportForm"));
      toast(t("toast.report"));
      await reload();
      return;
    }
    if (act === "change-pin") {
      await api("/api/pin", vals("pinForm"));
      document.getElementById("pinForm").reset();
      toast(t("toast.pin"));
      return;
    }
    if (act === "reset-pin" || act === "reset-any") {
      const form = act === "reset-pin" ? document.getElementById("resetForm") : document.getElementById("resetAny");
      const data = vals(form.id);
      await api("/api/reset-pin", { id: act === "reset-pin" ? btn.dataset.id : data.id, pin: data.pin });
      form.reset();
      toast(t("toast.reset"));
      return;
    }
    if (act === "approve" || act === "reject") return review(btn, act);
    if (act === "feedback-send") return saveFeedback();
    if (act === "purge") {
      const res = await api("/api/purge", {});
      toast(res.removed ? tf("toast.purgeN", { n: res.removed }) : t("toast.purge0"));
      await reload();
    }
  });
});

document.addEventListener("submit", (e) => {
  if (e.target.id === "loginForm") { e.preventDefault(); run(() => doLogin(e.target)); }
  if (e.target.id === "setupForm") { e.preventDefault(); run(() => doSetup(e.target)); }
  if (e.target.id === "checkForm") { e.preventDefault(); run(() => saveCheckin()); }
});

document.addEventListener("change", (e) => {
  if (e.target.name !== "kind") return;
  const play = e.target.value === "play";
  const t = document.getElementById("thanksFields");
  const p = document.getElementById("playFields");
  if (t) t.hidden = play;
  if (p) p.hidden = !play;
});

document.addEventListener("input", (e) => {
  const t = e.target;
  if (!t.dataset || !t.dataset.out) return;
  const out = document.getElementById(t.dataset.out);
  const big = document.getElementById(t.dataset.big);
  if (out) out.textContent = scoreName(t.value);
  if (big) big.textContent = t.value;
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.screen === "app" && !state.busy) reload();
});

window.addEventListener("hashchange", () => {
  if (state.screen !== "app" || !state.me) return;
  const tab = location.hash.replace("#", "");
  const allowed = TABS[state.me.role].map((t) => t[0]);
  if (allowed.includes(tab) && tab !== state.tab) setTab(tab);
});

let chartResize;
window.addEventListener("resize", () => {
  if (state.screen !== "app") return;
  clearTimeout(chartResize);
  chartResize = setTimeout(paintCharts, 120);
});

boot();
