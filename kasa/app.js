/* «Небесна Комора» - каса для телефонів (iPhone і Android).
   Та сама хмарна база й ті самі операції, що й у касі на ноутбуці. */
"use strict";

const SUPABASE_URL = "https://hfolprejqbqwmfyhaete.supabase.co";
const SUPABASE_KEY = "sb_publishable_YecO1wjNpYdKZ4FQUIv2rg_ZIt8zVH9";
const WORKER_EMAIL = "kasa@nebesnakomora.app";
const ADMIN_EMAIL = "admin@nebesnakomora.app";
const MENU_BOT_LINK = "https://t.me/nebesnakomora_bot?startapp";
const APP_VERSION = "телефон 3.25";
const POLL_MS = 3000;

/* ============================================================ дрібниці */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = v => Number(v) || 0;
function short(v) {
  v = Math.round(num(v) * 100) / 100;
  const neg = v < 0; v = Math.abs(v);
  const int = Math.floor(v), frac = Math.round((v - int) * 100);
  const s = String(int).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (neg ? "−" : "") + s + (frac ? "," + String(frac).padStart(2, "0") : "");
}
const money = v => short(v) + " ₴";

/* ---------- плавні анімації: поява по черзі, цифри набігають ---------- */
const MOTION = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;
const STAGGER_SEL = ".tile,.cat,.kpi,.card,.menu-list button,.receipt,.list .it,.line";
function stagger(root, sel = STAGGER_SEL) {
  if (!root || !MOTION()) return;
  let i = 0;
  root.querySelectorAll(sel).forEach(el => {
    if (i > 18) return;
    el.classList.remove("nk-in"); void el.offsetWidth;
    el.style.setProperty("--d", (i++ * 40) + "ms");
    el.classList.add("nk-in");
  });
  let k = 0;
  root.querySelectorAll(".bars i,.bar").forEach(el => el.style.setProperty("--d", (120 + k++ * 45) + "ms"));
}
const NUM_RE = /^([+−-]?)(\d[\d   ]*(?:,\d+)?)(\s?(?:₴|%|шт|тов\.)?)$/;
function tween(ms, step) {
  const t0 = performance.now();
  return new Promise(res => {
    const f = now => { const k = Math.min(1, (now - t0) / ms); step(1 - Math.pow(1 - k, 4)); if (k < 1) requestAnimationFrame(f); else res(); };
    requestAnimationFrame(f);
  });
}
function countUp(root, sel = ".kpi b,[data-cnt]") {
  if (!root || !MOTION()) return;
  root.querySelectorAll(sel).forEach((el, n) => {
    const txt = el.textContent.trim(), m = txt.match(NUM_RE);
    if (!m || !(Number(m[2].replace(/[   ]/g, "").replace(",", ".")) > 0)) return;
    odometer(el, txt, n * 60);
  });
}
/* «барабан»: кожна цифра плавно прокручується до свого значення */
function odometer(el, txt, delay = 0) {
  let pos = 0;
  const digits = [...txt].filter(c => /\d/.test(c)).length;
  el.innerHTML = [...txt].map(c => {
    if (!/\d/.test(c)) return `<span class="odl">${esc(c)}</span>`;
    const k = pos++;
    return `<span class="od"><span class="odc" data-d="${c}" style="transition-delay:${delay + k * 70}ms">${"0123456789".split("").map(x => `<i>${x}</i>`).join("")}</span></span>`;
  }).join("");
  el.setAttribute("aria-label", txt);
  void el.offsetWidth;
  requestAnimationFrame(() => requestAnimationFrame(() => el.querySelectorAll(".odc").forEach(c => c.style.transform = `translateY(${-c.dataset.d * 10}%)`)));
  clearTimeout(el._odo);
  el._odo = setTimeout(() => { if (el.querySelector(".odc")) el.textContent = txt; }, 1700 + delay + digits * 70);
}
function animIn(root) { stagger(root); countUp(root); }
const disc = p => Math.floor(num(p) * 0.85 + 0.5);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));
const nowIso = () => new Date().toISOString();
const load = (k, d = null) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
const norm = s => String(s || "").toLowerCase().replace(/[’'ʼ`]/g, "'");
const pad2 = n => String(n).padStart(2, "0");
const fmtDate = d => `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
const fmtTime = d => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const ymKey = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
const MONTHS = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];

class Offline extends Error { }
class ServerError extends Error {
  constructor(raw) {
    super(raw);
    const m = /^(NK_[A-Z]+):\s*(.*)$/s.exec(raw || "");
    this.code = m ? m[1] : "";
    this.text = m ? m[2] : (raw || "помилка бази");
  }
}

/* ============================================================ теми (ті самі, що в касі) */
const THEMES = {
  warm: { label: "Шоколад і карамель", bg: "#15100d", panel: "#1b1511", card: "#221a15", hi: "#2a211a", line: "#382c23", text: "#f2e9df", muted: "#a89584", accent: "#d4a373", onaccent: "#23150a", primary: "#d4a373", onprimary: "#23150a", glow: "#15100d" },
  bordo: { label: "Бордо і беж", bg: "#140b0e", panel: "#1a0f13", card: "#211418", hi: "#29191f", line: "#3a242b", text: "#f3e8df", muted: "#ad979a", accent: "#d8c3a5", onaccent: "#2a1510", primary: "#d8c3a5", onprimary: "#2a1510", glow: "#140b0e" },
  christmas: { label: "Зимова", bg: "#121012", panel: "#181518", card: "#201c1e", hi: "#282325", line: "#372f2f", text: "#f4ece3", muted: "#a89c95", accent: "#f2c27b", onaccent: "#2b1a06", primary: "#f2c27b", onprimary: "#2b1a06", glow: "#121012" },
  green: { label: "Оливка і мідь", bg: "#10110c", panel: "#151711", card: "#1b1d16", hi: "#22251c", line: "#2f3226", text: "#eeebe0", muted: "#9d9c88", accent: "#c8834f", onaccent: "#1f1006", primary: "#c8834f", onprimary: "#1f1006", glow: "#10110c" },
};
let themeKey = null;
const FEST = new Set();          // святкових тем більше немає
const SNOWY = new Set(["christmas"]);       // зимова тема: легкий сніг і тепла гірлянда
function applyTheme(key) {
  if (!THEMES[key]) key = "warm";
  if (key === themeKey) return;
  themeKey = key;
  document.documentElement.classList.toggle("nk-nicholas", key === "nicholas");
  document.documentElement.classList.toggle("nk-winter", key === "christmas");
  setTimeout(() => winterGarland(document.querySelector("#app header"), key === "christmas"), 0);
  const lg = document.getElementById("hdr-logo");
  if (lg) lg.innerHTML = FEST.has(key) ? `<img src="fest/${key}_logo.png" alt="">` : `<svg><use href="#nklogo"/></svg>`;
  setTimeout(() => { renderHero(); FX.sync(); }, 0);
  const t = THEMES[key];
  for (const [k, v] of Object.entries(t)) if (k !== "label") document.documentElement.style.setProperty("--" + k, v);
  document.querySelector('meta[name=theme-color]').content = t.bg;
  document.documentElement.style.colorScheme = key === "light" ? "light" : "dark";
}

/* ============================================================ вхід і запити до бази */
const S = {
  session: load("nk_session"),          // вхід працівника (зберігається)
  admin: null,                          // вхід адміна (5 хвилин, лише в пам'яті)
  workerOkUntil: 0,                     // пароль працівника підтверджено (5 хвилин)
};

async function auth(body, grant) {
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${grant}`, {
      method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  } catch (e) { throw new Offline(e.message); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = d.msg || d.error_description || d.message || "";
    throw new ServerError("NK_LOGIN: " + (/invalid/i.test(msg) ? "неправильний пароль" : (msg || "не вдалося увійти")));
  }
  return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (num(d.expires_in) || 3600) * 1000 - 60000 };
}
async function login(password) {
  S.session = await auth({ email: WORKER_EMAIL, password }, "password");
  save("nk_session", S.session);
}
async function loginAdmin(password) {
  S.admin = await auth({ email: ADMIN_EMAIL, password }, "password");
  S.admin.until = Date.now() + 5 * 60000;
}
const adminActive = () => !!(S.admin && S.admin.until > Date.now());
function logout() {
  S.session = null; S.admin = null; save("nk_session", null);
}
let refreshing = null;
async function token(admin = false) {
  const s = admin ? S.admin : S.session;
  if (!s) throw new ServerError("NK_LOGIN: потрібно увійти");
  if (s.expires_at < Date.now()) {
    if (!refreshing) refreshing = auth({ refresh_token: s.refresh_token }, "refresh_token").finally(() => setTimeout(() => refreshing = null, 0));
    const fresh = await refreshing;
    if (admin) { fresh.until = S.admin.until; S.admin = fresh; }
    else { S.session = fresh; save("nk_session", fresh); }
    return fresh.access_token;
  }
  return s.access_token;
}
async function request(method, path, { body, admin = false, headers = {} } = {}) {
  const tok = await token(admin);
  let r;
  try {
    r = await fetch(SUPABASE_URL + path, {
      method, cache: "no-store",
      headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + tok, "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (e) { throw new Offline(e.message); }
  const text = await r.text();
  if (!r.ok) {
    let msg = text;
    try { const j = JSON.parse(text); msg = j.message || j.msg || j.error || text; } catch (e) { }
    if (r.status === 401 || /JWT expired/i.test(msg)) msg = "NK_LOGIN: потрібно увійти знову";
    throw new ServerError(msg);
  }
  return text ? JSON.parse(text) : null;
}
const rpc = (fn, params = {}, opts = {}) => request("POST", `/rest/v1/rpc/${fn}`, { body: params, ...opts });
const select = (table, query, opts = {}) => request("GET", `/rest/v1/${table}?${query}`, opts);

/* ============================================================ дані + офлайн-черга */
const QUEUEABLE = new Set(["nk_checkout", "nk_pay_debt", "nk_receive"]);
const D = Object.assign({ items: [], categories: [], workers: [], dash: {}, version: -1, theme: "warm" }, load("nk_cache", {}));
let outbox = load("nk_outbox", []);
let online = navigator.onLine, lastSync = 0, lastError = "";

function saveCache() { save("nk_cache", { items: D.items, categories: D.categories, workers: D.workers, dash: D.dash, version: D.version, theme: D.theme, duty: D.duty }); }
function saveOutbox() { save("nk_outbox", outbox); }

/* картина «з урахуванням того, що ще не дійшло до бази» */
function view() {
  const items = D.items.map(x => ({ ...x })), workers = D.workers.map(x => ({ ...x })), dash = { ...D.dash };
  const byName = Object.fromEntries(items.map(x => [x.name, x]));
  const wByName = Object.fromEntries(workers.map(x => [x.name, x]));
  for (const op of outbox) {
    const e = op.effect || {};
    for (const [n, d] of Object.entries(e.stock || {})) if (byName[n]) byName[n].stock = num(byName[n].stock) + d;
    for (const [n, d] of Object.entries(e.debt || {})) if (wByName[n]) wByName[n].debt = Math.max(0, num(wByName[n].debt) + d);
    for (const k of ["balance", "today_revenue", "today_profit", "month_profit", "today_receipts"]) if (e[k]) dash[k] = num(dash[k]) + e[k];
  }
  return { items, workers, dash, byName, wByName };
}

async function pull(force = false) {
  const st = await select("shop_state", "select=version");
  const ver = st && st[0] ? st[0].version : 0;
  if (!force && ver === D.version) return false;
  const [items, cats, workers, dash, sets] = await Promise.all([
    select("items", "select=id,name,category,buy_price,price,stock,unlimited,sort_order,min_stock,image_ver,cut_ver,menu_ver,barcode&order=sort_order.asc,id.asc")
      .catch(e => select("items", "select=id,name,category,buy_price,price,stock,unlimited,sort_order,min_stock,image_ver,barcode&order=sort_order.asc,id.asc")),
    select("categories", "select=id,name,sort_order,color_idx,image_ver&order=sort_order.asc,id.asc"),
    select("workers", "select=id,name,debt&order=name.asc"),
    rpc("nk_dashboard", {}),
    select("settings", "select=key,value&key=in.(menu_theme,debt_limit,menu_duty)"),
  ]);
  for (const it of items) { it.price = num(it.price); it.buy_price = num(it.buy_price); }
  for (const w of workers) w.debt = num(w.debt);
  Object.assign(D, { items, categories: cats, workers, dash, version: ver });
  const du = (sets || []).find(s => s.key === "menu_duty");
  try { D.duty = du && du.value ? JSON.parse(du.value) : []; } catch (e) { D.duty = []; }
  const th = (sets || []).find(s => s.key === "menu_theme");
  if (th && th.value) { D.theme = th.value; applyTheme(th.value); }
  saveCache();
  return true;
}

async function sendOne(op) {
  const params = { ...op.params, p_op: op.op_id };
  if (op.offline && (op.fn === "nk_checkout" || op.fn === "nk_pay_debt")) params.p_offline = true;
  return rpc(op.fn, params);
}

let syncing = false;
async function syncOnce(force = false) {
  if (syncing || !S.session) return;
  syncing = true;
  try {
    for (const op of [...outbox]) {
      if (op.error) continue;
      if (!op.offline && Date.now() - op.created < 20000) continue;
      try {
        await sendOne(op);
        outbox = outbox.filter(x => x.op_id !== op.op_id);
      } catch (e) {
        if (e instanceof ServerError) {
          op.error = e.text;
          toast(`Операцію не прийнято: ${e.text}`, "dan");
        } else throw e;
      } finally { saveOutbox(); }
    }
    const changed = await pull(force);
    const was = online;
    online = true; lastError = ""; lastSync = Date.now();
    if (changed || !was) renderAll();
    else renderHeader();
  } catch (e) {
    online = false;
    lastError = e instanceof Offline ? "немає зв'язку" : (e.text || e.message);
    if (e instanceof ServerError && e.code === "NK_LOGIN") { logout(); showLogin(); }
    renderHeader();
  } finally { syncing = false; }
}

/* одна операція: з інтернетом - одразу в базу; без - у чергу (лише продаж, погашення боргу, прихід) */
async function run(fn, params, effect = {}, { admin = false } = {}) {
  const op = { op_id: uuid(), fn, params, effect, created: Date.now(), offline: false };
  if (admin) return rpc(fn, { ...params, p_op: op.op_id }, { admin: true });
  const canQueue = QUEUEABLE.has(fn);
  if (canQueue) { outbox.push(op); saveOutbox(); }
  try {
    const res = await rpc(fn, { ...params, p_op: op.op_id });
    outbox = outbox.filter(x => x.op_id !== op.op_id); saveOutbox();
    syncOnce();
    return res || {};
  } catch (e) {
    if (e instanceof Offline && canQueue) {
      op.offline = true; saveOutbox(); online = false; renderHeader();
      return { queued: true, op_id: op.op_id };
    }
    outbox = outbox.filter(x => x.op_id !== op.op_id); saveOutbox();
    if (e instanceof Offline) throw new ServerError("NK_OFFLINE: для цієї дії потрібен інтернет");
    throw e;
  }
}

/* ============================================================ фото товарів (маленькі, з кешем у телефоні) */
const imgMem = new Map();      // "kind/id/ver" -> objectURL
let imgQueue = new Set(), imgBusy = false;
function picFor(it) {
  if (it.menu_ver) return ["menu", it.id, it.menu_ver];
  if (it.cut_ver) return ["item_cut", it.id, it.cut_ver];
  if (it.image_ver) return ["item", it.id, it.image_ver];
  return null;
}
function imgKey(k) { return k ? k.join("/") : ""; }
function imgSrc(k) {
  if (!k) return "";
  const key = imgKey(k);
  if (imgMem.has(key)) return imgMem.get(key);
  imgQueue.add(key);
  clearTimeout(imgSrc.t); imgSrc.t = setTimeout(loadImages, 30);
  return "";
}
function hexToBlob(hex) {
  if (!hex || !hex.startsWith("\\x")) return null;
  const n = (hex.length - 2) / 2, a = new Uint8Array(n);
  for (let i = 0; i < n; i++) a[i] = parseInt(hex.substr(2 + i * 2, 2), 16);
  return new Blob([a]);
}
function setImg(key, blob) {
  const url = URL.createObjectURL(blob);
  imgMem.set(key, url);
  $$(`img[data-k="${CSS.escape(key)}"]`).forEach(el => { el.src = url; const p = el.closest(".none"); if (p) p.classList.remove("none", "loading"); });
}
async function loadImages() {
  if (imgBusy || !imgQueue.size) return;
  imgBusy = true;
  try {
    const keys = [...imgQueue]; imgQueue.clear();
    let cache = null; try { cache = await caches.open("nk-img"); } catch (e) { }
    const miss = [];
    for (const key of keys) {
      const r = cache ? await cache.match("/img/" + key) : null;
      if (r) setImg(key, await r.blob()); else miss.push(key);
    }
    const byKind = {};
    for (const key of miss) { const [kind, id, ver] = key.split("/"); (byKind[kind] = byKind[kind] || []).push({ id, ver, key }); }
    for (const [kind, arr] of Object.entries(byKind)) {
      for (let i = 0; i < arr.length; i += (kind === "menu" ? 40 : 8)) {
        const part = arr.slice(i, i + (kind === "menu" ? 40 : 8));
        const rows = await select("images", `select=ref_id,data&kind=eq.${kind}&ref_id=in.(${part.map(p => p.id).join(",")})`);
        for (const row of rows || []) {
          const p = part.find(x => String(x.id) === String(row.ref_id));
          const blob = hexToBlob(row.data);
          if (!p || !blob) continue;
          setImg(p.key, blob);
          if (cache) cache.put("/img/" + p.key, new Response(blob)).catch(() => { });
        }
      }
    }
  } catch (e) { console.warn("фото:", e); }
  imgBusy = false;
  if (imgQueue.size) loadImages();
}
function picHTML(it, cls = "pic") {
  const k = picFor(it);
  const src = k ? imgSrc(k) : "";
  const letter = esc((it.name || "?").trim().charAt(0).toUpperCase());
  if (!k) return `<div class="${cls} none">${letter}</div>`;
  return `<div class="${cls}${src ? "" : " none loading"}"><img data-k="${esc(imgKey(k))}" ${src ? `src="${src}"` : ""} alt="" onerror="this.parentNode.classList.add('none')"><span class="lt">${letter}</span></div>`;
}

/* ============================================================ інтерфейс: базове */
const TOAST_IC = {
  ok: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.6 2.6L16 9.5"/></svg>`,
  wrn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>`,
  dan: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16h.01"/></svg>`,
};
const ICON_CHECK = TOAST_IC.ok;
const ICON_SEARCH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
function emptyState(icon, title, hint = "") {
  return `<div class="empty2"><i>${icon}</i><b>${esc(title)}</b>${hint ? `<span>${esc(hint)}</span>` : ""}</div>`;
}
function toast(text, kind = "", action = null, onAction = null, ms = 3200) {
  const el = $("#toast");
  el.className = "toast on" + (kind === "dan" ? " dan" : kind === "wrn" ? " wrn" : "");
  const ic = kind === "dan" ? TOAST_IC.dan : kind === "wrn" ? TOAST_IC.wrn : TOAST_IC.ok;
  el.innerHTML = `<i class="tic">${ic}</i><span>${esc(text)}</span>` + (action ? `<button>${esc(action)}</button>` : "");
  if (action) el.querySelector("button").onclick = () => { el.classList.remove("on"); onAction && onAction(); };
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("on"), action ? Math.max(ms, 6000) : ms);
}
function sheet(html, { onClose } = {}) {
  const scrim = document.createElement("div");
  scrim.className = "scrim";
  scrim.innerHTML = `<div class="sheet"><div class="grab"></div><button class="x" aria-label="Закрити">✕</button>${html}</div>`;
  document.body.appendChild(scrim);
  requestAnimationFrame(() => scrim.classList.add("on"));
  const close = () => {
    if (!scrim.isConnected) return;
    scrim.classList.remove("on");
    setTimeout(() => scrim.remove(), 280);
    onClose && onClose();
  };
  scrim.addEventListener("click", e => { if (e.target === scrim) close(); });
  const sh = scrim.querySelector(".sheet");
  sh.querySelector(".x").onclick = close;
  // потягнути аркуш донизу - закрити
  let y0 = null;
  sh.addEventListener("touchstart", e => { y0 = sh.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  sh.addEventListener("touchmove", e => { if (y0 !== null && e.touches[0].clientY - y0 > 0) sh.style.transform = `translateY(${e.touches[0].clientY - y0}px)`; }, { passive: true });
  sh.addEventListener("touchend", e => {
    if (y0 === null) return;
    const dy = (e.changedTouches[0].clientY - y0); sh.style.transform = ""; y0 = null;
    if (dy > 110) close();
  });
  return { el: sh, close, scrim };
}
function confirmBox(text, yes = "Так", danger = false) {
  return new Promise(res => {
    const s = sheet(`<h2>Підтвердіть</h2><p>${esc(text)}</p>
      <div class="acts"><button class="btn grow" data-n>Скасувати</button><button class="btn grow ${danger ? "dan" : "pri"}" data-y>${esc(yes)}</button></div>`,
      { onClose: () => res(false) });
    s.el.querySelector("[data-n]").onclick = () => s.close();
    s.el.querySelector("[data-y]").onclick = () => { res(true); s.close(); };
  });
}
function passwordBox(title, text, label, check) {
  return new Promise(res => {
    let done = false;
    const s = sheet(`<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>
      <form><input type="password" autocomplete="current-password" placeholder="${esc(label)}">
      <div class="danger" style="font-size:13px;min-height:18px;margin-top:6px" data-err></div>
      <div class="acts"><button type="button" class="btn grow" data-n>Скасувати</button><button class="btn pri grow">Підтвердити</button></div></form>`,
      { onClose: () => { if (!done) res(false); } });
    const inp = s.el.querySelector("input"), err = s.el.querySelector("[data-err]");
    setTimeout(() => inp.focus(), 250);
    s.el.querySelector("[data-n]").onclick = () => s.close();
    s.el.querySelector("form").onsubmit = async e => {
      e.preventDefault();
      err.innerHTML = '<span class="spin"></span>';
      try { await check(inp.value); done = true; res(true); s.close(); }
      catch (ex) { err.textContent = ex.text || "Немає інтернету"; }
    };
  });
}
async function askWorker(text = "Підтвердіть паролем працівника.") {
  if (Date.now() < S.workerOkUntil) return true;
  const ok = await passwordBox("Пароль працівника", text, "Пароль працівника", async p => { await login(p); });
  if (ok) S.workerOkUntil = Date.now() + 5 * 60000;
  return ok;
}
async function askAdmin(text) {
  if (adminActive()) return true;
  return passwordBox("Потрібен адмін", text, "Пароль адміністратора", loginAdmin);
}
async function workerCall(fn, params, why) {
  if (!online) { toast("Для цієї дії потрібен інтернет", "wrn"); return null; }
  if (!await askWorker(why)) return null;
  try { const r = await run(fn, params, {}); await syncOnce(true); return r; }
  catch (e) { toast(e.text || e.message, "dan"); return null; }
}
async function adminCall(fn, params, why) {
  if (!online) { toast("Для цієї дії потрібен інтернет", "wrn"); return null; }
  if (!await askAdmin(why)) return null;
  try { const r = await run(fn, params, {}, { admin: true }); await syncOnce(true); return r; }
  catch (e) { toast(e.text || e.message, "dan"); return null; }
}

/* ============================================================ шапка */
function renderHeader() {
  const v = view();
  const b = $("#hdr-bal");
  const bal = num(v.dash.balance), was = b.dataset.v;
  b.dataset.v = bal;
  if (was !== undefined && Number(was) !== bal && MOTION()) {
    const from = Number(was);
    tween(1100, k => { b.textContent = money(Math.round((from + (bal - from) * k) * 100) / 100); }).then(() => { if (Number(b.dataset.v) === bal) b.textContent = money(bal); });
  } else b.textContent = money(bal);
  const dot = $("#hdr-dot"), st = $("#hdr-st");
  const pend = outbox.filter(o => !o.error).length;
  if (online) { dot.className = "dot"; st.textContent = pend ? `онлайн · відправляю ${pend}` : "онлайн"; }
  else { dot.className = "dot off"; st.textContent = pend ? `офлайн · в черзі ${pend}` : "офлайн"; }
}
async function pulseBalance() {
  const b = $("#hdr-bal"); b.classList.add("pulse"); await sleep(380); b.classList.remove("pulse");
}

/* ============================================================ вкладки */
let tab = "pos";
let tabBusy = false;
function switchTab(key) {
  if (navigator.vibrate) navigator.vibrate(5);
  if (key === tab || !MOTION()) { switchTabNow(key); return; }
  if (tabBusy) return;
  tabBusy = true;
  moveInd(key);
  const cur = $("#scr-" + tab);
  cur.classList.add("out");
  setTimeout(() => { cur.classList.remove("out"); switchTabNow(key); tabBusy = false; }, 170);
}
function moveInd(key = tab) {
  const nav = $("nav.tabs"); if (!nav) return;
  let ind = $(".ind", nav);
  if (!ind) { ind = document.createElement("span"); ind.className = "ind"; nav.prepend(ind); }
  const b = $(`nav.tabs button[data-t="${key}"]`); if (!b) return;
  ind.style.transform = `translateX(${b.offsetLeft + b.offsetWidth / 2 - 28}px)`;
}
function switchTabNow(key) {
  if (key === "pos" && tab !== "pos") { POS.category = null; POS.query = ""; $("#pos-q").value = ""; $("#pos-x").classList.add("hidden"); }
  tab = key;
  $$("nav.tabs button").forEach(b => b.classList.toggle("on", b.dataset.t === key));
  $$(".screen").forEach(s => s.classList.toggle("on", s.id === "scr-" + key));
  window.scrollTo({ top: 0 });
  lastPosView = null;
  renderAll();
  moveInd(key);
  animIn($("#scr-" + key));
}
function renderAll() {
  renderHeader();
  if (tab === "pos") renderPos();
  else if (tab === "items") renderItems();
  else if (tab === "debts") renderDebts();
  else if (tab === "more") renderMore();
  renderCartBar();
}

/* ============================================================ КАСА */
const POS = { category: null, query: "", cart: load("nk_cart", {}), worker: load("nk_last_worker", ""), method: "Готівка", discount: false };
function saveCart() { save("nk_cart", POS.cart); }
const inStock = i => i.unlimited || num(i.stock) > 0;          // у касі показуємо лише те, що є в наявності
function catCount(v, name) { return v.items.filter(i => i.category === name && inStock(i)).length; }
let lastPosView = null;
function renderPos() {
  renderHero();
  const v = view();
  const viewKey = String(POS.category) + "|" + POS.query;
  const same = viewKey === lastPosView; lastPosView = viewKey;
  $("#pos-body").classList.toggle("noanim", same);
  renderPosBody(v);
  if (!same) stagger($("#pos-body"), ".tile,.cat");
}
function renderPosBody(v) {
  const chips = [`<button class="chip ${POS.category === null && !POS.query ? "on" : ""}" data-c="">⌂ Головна</button>`]
    .concat(D.categories.map(c => `<button class="chip ${POS.category === c.name ? "on" : ""}" data-c="${esc(c.name)}">${esc(c.name)}</button>`));
  $("#pos-chips").innerHTML = chips.join("");
  $$("#pos-chips .chip").forEach(b => b.onclick = () => { POS.category = b.dataset.c || null; POS.query = ""; $("#pos-q").value = ""; renderPos(); window.scrollTo({ top: 0 }); });
  const box = $("#pos-body");
  const q = norm(POS.query.trim());
  if (!q && POS.category === null) {
    box.innerHTML = `<div class="cats">${D.categories.map(c => {
      const src = c.image_ver ? imgSrc(["category", c.id, c.image_ver]) : "";
      return `<button class="cat" data-c="${esc(c.name)}">${c.image_ver ? `<img data-k="${esc(imgKey(["category", c.id, c.image_ver]))}" ${src ? `src="${src}"` : ""} alt="" onerror="this.remove()">` : ""}
        <div><b>${esc(c.name)}</b><small>${catCount(v, c.name)} тов.</small></div></button>`;
    }).join("")}<button class="cat all" data-c="__all"><div><b>Усі товари</b><small>${v.items.filter(inStock).length} тов.</small></div></button></div>`;
    $$(".cat", box).forEach(b => b.onclick = () => { POS.category = b.dataset.c; renderPos(); window.scrollTo({ top: 0 }); });
    return;
  }
  let list = v.items.filter(inStock);
  if (q) list = list.filter(i => norm(i.name).includes(q) || (i.barcode && i.barcode === POS.query.trim()));
  else if (POS.category !== "__all") list = list.filter(i => i.category === POS.category);
  if (!list.length) { box.innerHTML = emptyState(ICON_SEARCH, q ? "Нічого не знайдено" : "У цій категорії порожньо", q ? "Спробуйте іншу назву або штрихкод" : ""); return; }
  box.innerHTML = `<div class="grid">${list.map(it => {
    const inCart = POS.cart[it.name] ? POS.cart[it.name].qty : 0;
    const out = !it.unlimited && it.stock <= 0;
    const low = !it.unlimited && it.min_stock != null && it.stock <= it.min_stock;
    return `<button class="tile ${out ? "out" : ""}" data-n="${esc(it.name)}">${picHTML(it)}
      <div class="nm">${esc(it.name)}</div>
      <div class="bt"><span class="price">${money(it.price)}</span>
      <span class="stock ${out ? "out" : low ? "low" : ""}"><i></i>${it.unlimited ? "∞" : it.stock + " шт"}</span></div>
      ${inCart ? `<span class="qty">${inCart}</span>` : ""}</button>`;
  }).join("")}</div>`;
  $$(".tile", box).forEach(b => {
    b.addEventListener("contextmenu", e => e.preventDefault());
    b.onclick = () => { flyToCart(b); addToCart(b.dataset.n); };
  });
}
function addToCart(name, n = 1) {
  const v = view(), it = v.byName[name];
  if (!it) return;
  const cur = POS.cart[name] ? POS.cart[name].qty : 0;
  if (!it.unlimited && cur + n > it.stock) return toast(`«${name}»: на складі лише ${it.stock} шт`, "wrn");
  if (cur + n <= 0) delete POS.cart[name];
  else POS.cart[name] = { qty: cur + n, price: POS.cart[name] ? POS.cart[name].price : it.price };
  saveCart();
  if (navigator.vibrate) navigator.vibrate(8);
  if (tab === "pos") renderPos();
  renderCartBar();
  if (cartSheet) renderCartSheet();
}
function flyToCart(tile) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const pic = tile.querySelector(".pic"), img = pic && pic.querySelector("img");
  const r = pic.getBoundingClientRect(), bar = $("#cartbar");
  const tr = bar.classList.contains("hide") ? { left: innerWidth / 2 - 20, top: innerHeight - 140, width: 40, height: 40 } : bar.getBoundingClientRect();
  const el = document.createElement("div");
  const hasImg = img && img.src && !pic.classList.contains("none");
  el.className = "fly" + (hasImg ? "" : " lt");
  el.innerHTML = hasImg ? `<img src="${img.src}">` : esc(tile.dataset.n.charAt(0).toUpperCase());
  Object.assign(el.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  document.body.appendChild(el);
  const dx = tr.left + 24 - r.left - r.width / 2 + 10, dy = tr.top + tr.height / 2 - r.top - r.height / 2;
  el.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 },
    { transform: `translate(${dx * .55}px,${dy * .35 - 40}px) scale(.55)`, opacity: .95, offset: .55 },
    { transform: `translate(${dx}px,${dy}px) scale(.12)`, opacity: .2 }],
    { duration: 520, easing: "cubic-bezier(.45,.05,.4,1)" }).onfinish = () => {
      el.remove(); bar.classList.remove("bump"); void bar.offsetWidth; bar.classList.add("bump");
    };
}
function qtyPicker(name) {
  const it = view().byName[name]; if (!it) return;
  const cur = POS.cart[name] ? POS.cart[name].qty : 0;
  const max = it.unlimited ? 99 : it.stock;
  const s = sheet(`<h2>${esc(name)}</h2><p class="muted" style="margin-top:0">Скільки покласти в кошик?${it.unlimited ? "" : ` Є ${it.stock} шт.`}${cur ? ` Зараз у кошику: ${cur}.` : ""}</p>
    <div class="qgrid">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button data-q="${n}" ${n > max ? "disabled style=opacity:.3" : ""}>${n}</button>`).join("")}</div>
    <div class="row" style="margin-top:10px"><input data-own inputmode="numeric" placeholder="Інша кількість"><button class="btn pri" data-ok>OK</button></div>
    ${cur ? `<button class="btn dan full" style="margin-top:10px" data-rm>Прибрати з кошика</button>` : ""}`);
  const set = n => {
    n = Math.max(0, Math.min(max, n | 0)); s.close();
    if (n === 0) delete POS.cart[name]; else POS.cart[name] = { qty: n, price: POS.cart[name] ? POS.cart[name].price : it.price };
    saveCart(); renderPos(); renderCartBar(); const bar = $("#cartbar"); bar.classList.remove("bump"); void bar.offsetWidth; bar.classList.add("bump");
  };
  $$("[data-q]", s.el).forEach(b => b.onclick = () => set(+b.dataset.q));
  $("[data-ok]", s.el).onclick = () => { const v = parseInt($("[data-own]", s.el).value, 10); if (v > 0) set(v); };
  const rm = $("[data-rm]", s.el); if (rm) rm.onclick = () => set(0);
}
/* «Комбо дня»: акційний товар + товар-пара за однією ціною (товар-пара - за своєю ціною, акційний - за рештою) */
function comboNow(dash) {
  const c = (dash || {}).combo;
  if (!c || !c.a || !c.b) return null;
  const d = new Date(), today = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return String(c.until || "") >= today ? c : null;
}
function priceLines(cart, combo) {
  const a = combo && combo.a, b = combo && combo.b;
  const k = combo && cart[a] && cart[b] ? Math.min(cart[a].qty, cart[b].qty) : 0;
  const out = [];
  for (const [name, l] of Object.entries(cart)) {
    if (k && (name === a || name === b)) {
      const unit = name === b ? cart[b].price : Math.max(0, num(combo.price) - cart[b].price);
      out.push({ item: name, qty: k, price: Math.round(unit * 100) / 100, combo: true });
      if (l.qty > k) out.push({ item: name, qty: l.qty - k, price: l.price });
    } else out.push({ item: name, qty: l.qty, price: l.price });
  }
  return { lines: out, k };
}
const lineSum = (l, discount) => (l.combo || !discount ? l.price : disc(l.price)) * l.qty;
function cartTotal() {
  return priceLines(POS.cart, comboNow(view().dash)).lines.reduce((s, l) => s + lineSum(l, POS.discount), 0);
}
function renderCartBar() {
  const n = Object.values(POS.cart).reduce((s, l) => s + l.qty, 0);
  const bar = $("#cartbar");
  bar.classList.toggle("hide", !n || tab !== "pos" || !!cartSheet);
  bar.innerHTML = `<span class="n">${n}</span><span class="grow">Кошик</span><span class="sum">${money(cartTotal())}</span>`;
}
let cartSheet = null;
function openCart() {
  cartSheet = sheet(`<div id="cart-in"></div>`, { onClose: () => { cartSheet = null; renderCartBar(); } });
  renderCartBar();
  renderCartSheet();
}
function renderCartSheet() {
  if (!cartSheet) return;
  const v = view(), el = $("#cart-in", cartSheet.el);
  const lines = Object.entries(POS.cart);
  if (!lines.length) { cartSheet.close(); return; }
  const total = cartTotal();
  const workers = v.workers;
  el.innerHTML = `<div class="row"><h2 class="grow" style="margin:0">Кошик</h2><button class="btn sm ghost" data-clear>Очистити</button></div>
    <div>${lines.map(([n, l]) => {
      const it = v.byName[n] || { name: n };
      const pr = POS.discount ? disc(l.price) : l.price;
      return `<div class="line">${picHTML(it, "th")}<div class="grow"><div class="ell" style="font-weight:600">${esc(n)}</div>
        <div class="muted" style="font-size:12px">${money(pr)} × ${l.qty}</div></div>
        <div class="step"><button data-m="${esc(n)}">−</button><b>${l.qty}</b><button data-p="${esc(n)}">+</button></div>
        <b style="min-width:62px;text-align:right">${short(pr * l.qty)}</b></div>`;
    }).join("")}</div>
    ${comboNote(v)}
    <select data-w style="margin-top:12px"><option value="">Касир - оберіть</option>${workers.map(w => `<option ${w.name === POS.worker ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select>
    ${POS.worker && v.wByName[POS.worker] ? `<div class="debtinfo">${esc(POS.worker)}: борг <b>${money(v.wByName[POS.worker].debt)}</b> з ${money(num(v.dash.debt_limit) || 500)}</div>` : ""}
    <div class="row" style="margin-top:10px;gap:8px"><div class="seg grow">${["Готівка", "Картка"].map(m => `<button data-meth="${m}" class="${POS.method === m ? "on" : ""}">${m}</button>`).join("")}</div>
      <button class="dchip${POS.discount ? " on" : ""}" data-disc>−15%</button></div>
    <div class="total"><span class="muted">До сплати</span><b>${money(total)}</b></div>
    <button class="btn pri full" data-sell style="padding:15px;font-size:17px">Продати · ${money(total)}</button>
    <div class="acts"><button class="btn grow" data-debt>У борг</button><button class="btn grow" data-gift>Подарунок</button></div>`;
  $$("[data-m]", el).forEach(b => b.onclick = () => addToCart(b.dataset.m, -1));
  $$("[data-p]", el).forEach(b => b.onclick = () => addToCart(b.dataset.p, 1));
  $("[data-clear]", el).onclick = () => { POS.cart = {}; saveCart(); cartSheet.close(); renderPos(); };
  $("[data-w]", el).onchange = e => { POS.worker = e.target.value; save("nk_last_worker", POS.worker); renderCartSheet(); };
  $$("[data-b]", el).forEach(b => b.onclick = () => { POS.worker = b.dataset.b; save("nk_last_worker", POS.worker); renderCartSheet(); });
  $$("[data-meth]", el).forEach(b => b.onclick = () => { POS.method = b.dataset.meth; renderCartSheet(); });
  $("[data-disc]", el).onclick = () => { POS.discount = !POS.discount; renderCartSheet(); renderCartBar(); };
  $("[data-sell]", el).onclick = () => checkout("Продаж");
  $("[data-debt]", el).onclick = () => checkout("Борг");
  $("[data-gift]", el).onclick = () => checkout("Подарунок");
}
function comboNote(v) {
  const c = comboNow(v.dash);
  if (!c) return "";
  const { lines, k } = priceLines(POS.cart, c);
  if (k) {
    const plain = priceLines(POS.cart, null).lines.reduce((s, l) => s + lineSum(l, POS.discount), 0);
    const now = lines.reduce((s, l) => s + lineSum(l, POS.discount), 0);
    return `<div class="debtinfo" style="color:var(--accent)">🎁 Комбо дня: ${esc(c.a)} + ${esc(c.b)}${k > 1 ? " × " + k : ""} - економія ${short(plain - now)} ₴${POS.discount ? " (15% на пару не діє)" : ""}</div>`;
  }
  if (!!POS.cart[c.a] !== !!POS.cart[c.b]) {
    const other = POS.cart[c.a] ? c.b : c.a;
    return `<div class="debtinfo" style="color:var(--accent)">🎁 Комбо дня: додайте «${esc(other)}» - разом ${short(c.price)} ₴</div>`;
  }
  return "";
}
function recentBuyers(v) {
  return (load("nk_recent_buyers", []) || []).filter(n => v.wByName[n]).slice(0, 8);
}
function rememberBuyer(n) {
  const l = (load("nk_recent_buyers", []) || []).filter(x => x !== n); l.unshift(n); save("nk_recent_buyers", l.slice(0, 12));
}
function doneAnim(text) {
  const d = $("#done"); $("#done-t").textContent = text;
  d.classList.remove("hidden"); d.style.animation = "none"; void d.offsetWidth; d.style.animation = "";
  $$("circle,path,b", d).forEach(x => { x.style.animation = "none"; void x.getBoundingClientRect(); x.style.animation = ""; });
  clearTimeout(doneAnim.t); doneAnim.t = setTimeout(() => d.classList.add("hidden"), 1200);
  FX.burst();
  if (navigator.vibrate) navigator.vibrate([12, 40, 18]);
}
let busySell = false;
async function checkout(action) {
  if (busySell) return;
  const v = view();
  if (!Object.keys(POS.cart).length) return toast("Кошик порожній", "wrn");
  if (!POS.worker || !v.wByName[POS.worker]) return toast("Оберіть касира", "wrn");
  const gift = action === "Подарунок";
  const lines = priceLines(POS.cart, gift ? null : comboNow(v.dash)).lines;
  const total = gift ? 0 : lines.reduce((s, l) => s + lineSum(l, POS.discount), 0);
  const buy = lines.reduce((s, l) => s + num((v.byName[l.item] || {}).buy_price) * l.qty, 0);
  let admin = false;
  if (action === "Борг") {
    const limit = num(v.dash.debt_limit) || 500, debt = v.wByName[POS.worker].debt;
    if (debt + total > limit + 0.004) {
      if (!online) return toast("Борг понад ліміт без інтернету провести не можна", "dan");
      const ok = await askAdmin(`У ${POS.worker} борг ${money(debt)}. З цим чеком буде ${money(debt + total)} - більше за ліміт ${short(limit)} ₴. Дозволити як виняток?`);
      if (!ok) return;
      admin = true;
    }
  }
  const effect = {
    stock: lines.filter(l => !(v.byName[l.item] || {}).unlimited).reduce((o, l) => (o[l.item] = (o[l.item] || 0) - l.qty, o), {}),
    today_revenue: gift ? 0 : total, today_profit: total - buy, month_profit: total - buy, today_receipts: gift ? 0 : 1
  };
  if (action === "Продаж") effect.balance = total;
  if (action === "Борг") effect.debt = { [POS.worker]: total };
  const params = { p_at: nowIso(), p_action: action, p_method: POS.method, p_worker: POS.worker, p_discount: POS.discount,
    p_lines: lines, p_device: "телефон", p_offline: false };
  const worker = POS.worker, saved = JSON.parse(JSON.stringify(POS.cart));
  busySell = true;
  POS.cart = {}; saveCart();
  if (cartSheet) cartSheet.close();
  renderPos(); renderCartBar();
  let res;
  try { res = await run("nk_checkout", params, effect, { admin }); }
  catch (e) {
    POS.cart = saved; saveCart(); busySell = false; renderPos(); renderCartBar();
    return toast(e.text || e.message, "dan");
  }
  busySell = false;
  pulseBalance();
  renderAll();
  const verb = { "Продаж": "Продано", "Борг": `Записано в борг (${worker})`, "Подарунок": "Подаровано" }[action];
  toast(`${verb}: ${money(total)}${res.queued ? " · без інтернету, відправлю пізніше" : ""}`, "", "Скасувати", () => undo(res));
}
async function undo(res) {
  if (res.queued) {
    outbox = outbox.filter(o => o.op_id !== res.op_id); saveOutbox();
    renderAll(); return toast("Скасовано (ще не дійшло до бази)");
  }
  if (!res.receipt_id) return;
  try {
    await run("nk_cancel_receipt", { p_receipt: res.receipt_id, p_quick: true }, {});
    await syncOnce(true);
    toast("Чек скасовано");
  } catch (e) { toast(e.text || e.message, "dan"); }
}

/* ============================================================ ТОВАРИ */
const IT = { query: "", cat: "" };
function marginTxt(it) {
  if (!it.buy_price) return "";
  const m = (it.price - it.buy_price) / it.buy_price * 100;
  return `закуп ${short(it.buy_price)} · <span class="${m < 15 ? "warn" : "accent"}">+${Math.round(m)}%</span>`;
}
function renderItems() {
  const v = view();
  $("#it-chips").innerHTML = [`<button class="chip ${!IT.cat ? "on" : ""}" data-c="">Усі</button>`]
    .concat(D.categories.map(c => `<button class="chip ${IT.cat === c.name ? "on" : ""}" data-c="${esc(c.name)}">${esc(c.name)}</button>`)).join("");
  $$("#it-chips .chip").forEach(b => b.onclick = () => { IT.cat = b.dataset.c; renderItems(); });
  const q = norm(IT.query.trim());
  let list = v.items.filter(i => (!IT.cat || i.category === IT.cat) && (!q || norm(i.name).includes(q) || i.barcode === IT.query.trim()));
  const box = $("#it-list");
  if (!list.length) { box.innerHTML = emptyState(ICON_SEARCH, "Нічого не знайдено", "Змініть пошук або категорію"); return; }
  box.innerHTML = `<div class="card list" style="padding:4px 12px">${list.map(it => {
    const low = !it.unlimited && it.min_stock != null && it.stock <= it.min_stock;
    return `<div class="it" data-id="${it.id}">${picHTML(it, "th")}
      <div class="grow"><div class="ell" style="font-weight:600">${esc(it.name)}</div>
      <div class="muted" style="font-size:12px">${esc(it.category || "без категорії")}${it.buy_price ? " · " + marginTxt(it) : ""}</div></div>
      <div style="text-align:right"><b>${money(it.price)}</b><div class="${it.stock <= 0 && !it.unlimited ? "danger" : low ? "warn" : "muted"}" style="font-size:12px">${it.unlimited ? "∞" : it.stock + " шт"}</div></div></div>`;
  }).join("")}</div>`;
  $$(".it", box).forEach(r => r.onclick = () => editItem(+r.dataset.id));
}
function catOptions(sel) {
  return `<option value="">- без категорії -</option>` + D.categories.map(c => `<option ${c.name === sel ? "selected" : ""}>${esc(c.name)}</option>`).join("");
}
const PHOTO_SHOPS = [["Сільпо", "https://silpo.ua/search?find={q}"], ["АТБ", "https://www.atbmarket.com/sch?query={q}"],
["Metro", "https://metro.zakaz.ua/uk/search/?q={q}"], ["Google", "https://www.google.com/search?tbm=isch&q={q}"]];

async function photoFromFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1200 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    // прозорий фон зберігаємо (PNG), інакше JPEG
    let alpha = false;
    if (/png|webp/i.test(file.type)) {
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < d.length; i += 4 * 97) if (d[i] < 250) { alpha = true; break; }
    }
    const dataUrl = c.toDataURL(alpha ? "image/png" : "image/jpeg", 0.9);
    return dataUrl.split(",")[1];
  } finally { URL.revokeObjectURL(url); }
}
async function setItemPhoto(id, b64) {
  const r = await workerCall("nk_set_image", { p_kind: "item", p_ref_id: id, p_data: b64 }, "Щоб змінити фото товару, введіть пароль працівника.");
  if (r) toast(b64 ? "Фото оновлено" : "Фото прибрано");
  return r;
}
function editItem(id) {
  const it = id ? D.items.find(x => x.id === id) : null;
  if (id && !it) return;
  const s = sheet(`<h2>${it ? "Товар" : "Новий товар"}</h2>
    ${it ? `<div class="row" style="align-items:flex-start;gap:14px"><div style="width:110px;flex:none" class="tile">${picHTML(it)}</div>
      <div class="grow"><input type="file" accept="image/*" capture="environment" class="hidden" data-cam><input type="file" accept="image/*" class="hidden" data-gal>
      <button class="btn sm full" data-cambtn>📷 Сфотографувати</button>
      <button class="btn sm full" style="margin-top:6px" data-galbtn>🖼 З галереї</button>
      <button class="btn sm full" style="margin-top:6px" data-paste>📋 Вставити скопійоване</button>
      ${picFor(it) ? `<button class="btn sm dan full" style="margin-top:6px" data-rm>Прибрати фото</button>` : ""}
      </div></div>
      <div class="muted" style="font-size:12px;margin-top:8px">Знайти фото: ${PHOTO_SHOPS.map(([n]) => `<a href="#" data-shop="${n}" class="accent">${n}</a>`).join(" · ")}</div>` : ""}
    <label class="f">Назва</label><input data-f="name" value="${esc(it ? it.name : "")}">
    <label class="f">Категорія</label><select data-f="category">${catOptions(it ? it.category : (IT.cat || ""))}</select>
    <div class="row"><div class="grow"><label class="f">Ціна закупу, ₴</label><input data-f="buy_price" inputmode="decimal" value="${it ? short(it.buy_price).replace(/ /g, "") : ""}"></div>
    <div class="grow"><label class="f">Ціна продажу, ₴</label><input data-f="price" inputmode="decimal" value="${it ? short(it.price).replace(/ /g, "") : ""}"></div></div>
    <label class="switch"><span>Без обліку залишку (кава, чай)</span><input type="checkbox" data-f="unlimited" ${it && it.unlimited ? "checked" : ""}><span class="t"></span></label>
    <div class="row" data-stockrow><div class="grow"><label class="f">Залишок, шт</label><input data-f="stock" inputmode="numeric" value="${it ? it.stock : 0}"></div>
    <div class="grow"><label class="f">Мінімум (підсвітити)</label><input data-f="min_stock" inputmode="numeric" value="${it && it.min_stock != null ? it.min_stock : ""}"></div></div>
    <label class="f">Штрихкод</label><input data-f="barcode" inputmode="numeric" value="${esc(it ? it.barcode : "")}">
    <div class="danger" data-err style="font-size:13px;margin-top:8px"></div>
    <div class="acts">${it ? `<button class="btn dan" data-del>Видалити</button><button class="btn" data-wo>Списати</button>` : ""}
      <button class="btn pri grow" data-save>Зберегти</button></div>`);
  const f = k => $(`[data-f="${k}"]`, s.el);
  const upd = () => { $("[data-stockrow]", s.el).style.display = f("unlimited").checked ? "none" : ""; };
  f("unlimited").onchange = upd; upd();
  const err = $("[data-err]", s.el);
  $("[data-save]", s.el).onclick = async () => {
    const n = v => { const x = String(v).replace(",", ".").replace(/\s/g, ""); return x === "" ? NaN : Number(x); };
    const data = {
      name: f("name").value.trim(), category: f("category").value, buy_price: n(f("buy_price").value || 0), price: n(f("price").value),
      unlimited: f("unlimited").checked, stock: f("unlimited").checked ? 0 : Math.trunc(n(f("stock").value || 0)),
      min_stock: f("min_stock").value.trim() === "" || f("unlimited").checked ? null : Math.trunc(n(f("min_stock").value)),
      barcode: f("barcode").value.trim()
    };
    if (!data.name) return err.textContent = "Вкажіть назву";
    if ([data.buy_price, data.price, data.stock].some(x => isNaN(x) || x < 0) || (data.min_stock != null && isNaN(data.min_stock)))
      return err.textContent = "Перевірте числа: ціни й залишок мають бути додатними";
    const dup = D.items.find(x => data.barcode && x.barcode === data.barcode && x.id !== id);
    if (dup) return err.textContent = `Цей штрихкод уже має «${dup.name}»`;
    s.close();
    const r = await workerCall("nk_save_item", { p_id: id || null, p_item: data }, "Зміна товару - підтвердіть паролем працівника.");
    if (r) { toast(it ? "Збережено" : "Товар додано"); if (!it && r.id) setTimeout(() => editItem(r.id), 300); }
  };
  if (!it) return;
  $("[data-del]", s.el).onclick = async () => {
    if (!await confirmBox(`Видалити «${it.name}»? Історія продажів залишиться.`, "Видалити", true)) return;
    s.close();
    if (await workerCall("nk_delete_item", { p_id: id })) toast("Товар видалено");
  };
  $("[data-wo]", s.el).onclick = () => { s.close(); writeOff(it); };
  const pick = async inp => {
    const file = inp.files && inp.files[0]; if (!file) return;
    const b64 = await photoFromFile(file);
    if (b64.length > 2_000_000) return toast("Фото завелике", "wrn");
    s.close();
    if (await setItemPhoto(id, b64)) setTimeout(() => editItem(id), 400);
  };
  $("[data-cambtn]", s.el).onclick = () => $("[data-cam]", s.el).click();
  $("[data-galbtn]", s.el).onclick = () => $("[data-gal]", s.el).click();
  $("[data-cam]", s.el).onchange = e => pick(e.target);
  $("[data-gal]", s.el).onchange = e => pick(e.target);
  $("[data-paste]", s.el).onclick = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const ci of items) {
        const type = ci.types.find(t => t.startsWith("image/"));
        if (type) { const blob = await ci.getType(type); return pick({ files: [new File([blob], "x", { type })] }); }
      }
      toast("У буфері немає картинки. На сайті натисніть і потримайте фото → «Копіювати»", "wrn");
    } catch (e) { toast("Телефон не дав прочитати буфер. Збережіть фото і виберіть «З галереї»", "wrn"); }
  };
  const rm = $("[data-rm]", s.el);
  if (rm) rm.onclick = async () => { s.close(); await setItemPhoto(id, null); };
  const redo = $("[data-redo]", s.el);
  if (redo) redo.onclick = async () => {
    s.close();
    try { await run("nk_set_image", { p_kind: "item_cut", p_ref_id: id, p_data: null }, {}); await syncOnce(true);
      toast("Фото обробиться заново за хвилину-дві (на ноуті має бути відкрита каса)"); } catch (e) { toast(e.text || e.message, "dan"); }
  };
  $$("[data-shop]", s.el).forEach(a => a.onclick = e => {
    e.preventDefault();
    const tpl = PHOTO_SHOPS.find(x => x[0] === a.dataset.shop)[1];
    window.open(tpl.replace("{q}", encodeURIComponent(f("name").value || it.name)), "_blank");
  });
}
function writeOff(it) {
  const s = sheet(`<h2>Списати «${esc(it.name)}»</h2>
    <label class="f">Кількість${it.unlimited ? "" : ` (є ${it.stock})`}</label><input data-q inputmode="numeric" value="1">
    <label class="f">Причина</label><select data-r><option>Зіпсувався</option><option>Термін придатності</option><option>Розбився</option><option>Інше</option></select>
    <div class="acts"><button class="btn grow" data-n>Скасувати</button><button class="btn dan grow" data-y>Списати</button></div>`);
  $("[data-n]", s.el).onclick = () => s.close();
  $("[data-y]", s.el).onclick = async () => {
    const q = parseInt($("[data-q]", s.el).value, 10);
    if (!(q > 0)) return toast("Вкажіть кількість", "wrn");
    s.close();
    if (await workerCall("nk_write_off", { p_at: nowIso(), p_item: it.name, p_qty: q, p_reason: $("[data-r]", s.el).value }, "Списання - підтвердіть паролем працівника."))
      toast(`Списано: ${it.name} × ${q}`);
  };
}

/* ---------- прихід товару ---------- */
function receiveGoods() {
  const lines = [];
  const s = sheet(`<h2>Прихід товару</h2>
    <div class="search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input data-q placeholder="Знайти товар або штрихкод"></div><div data-found></div><div data-lines></div>
    <label class="f">Коментар (необов'язково)</label><input data-c placeholder="Напр.: Метро, чек №…">
    <div class="total"><span class="muted">Сума закупу</span><b data-sum>0 ₴</b></div>
    <button class="btn pri full" data-go>Провести прихід</button>`);
  const qEl = $("[data-q]", s.el), found = $("[data-found]", s.el), lb = $("[data-lines]", s.el);
  const draw = () => {
    lb.innerHTML = lines.map((l, i) => `<div class="line"><div class="grow"><div class="ell" style="font-weight:600">${esc(l.item)}</div>
      <div class="row" style="margin-top:6px"><input data-qty="${i}" inputmode="numeric" value="${l.qty}" style="width:80px;padding:8px">
      <span class="muted">шт по</span><input data-bp="${i}" inputmode="decimal" value="${short(l.buy_price).replace(/ /g, "")}" style="width:90px;padding:8px"><span class="muted">₴</span></div></div>
      <button class="btn sm dan" data-x="${i}">✕</button></div>`).join("");
    $$("[data-qty]", lb).forEach(e => e.oninput = () => { lines[+e.dataset.qty].qty = parseInt(e.value, 10) || 0; sum(); });
    $$("[data-bp]", lb).forEach(e => e.oninput = () => { lines[+e.dataset.bp].buy_price = Number(e.value.replace(",", ".")) || 0; sum(); });
    $$("[data-x]", lb).forEach(e => e.onclick = () => { lines.splice(+e.dataset.x, 1); draw(); });
    sum();
  };
  const sum = () => { $("[data-sum]", s.el).textContent = money(lines.reduce((a, l) => a + l.qty * l.buy_price, 0)); };
  qEl.oninput = () => {
    const q = norm(qEl.value.trim());
    if (!q) { found.innerHTML = ""; return; }
    const list = D.items.filter(i => norm(i.name).includes(q) || i.barcode === qEl.value.trim()).slice(0, 8);
    found.innerHTML = `<div class="card list" style="padding:2px 12px">${list.map(i => `<div class="it" data-n="${esc(i.name)}"><div class="grow ell">${esc(i.name)}</div><span class="muted">${i.unlimited ? "∞" : i.stock + " шт"}</span></div>`).join("") || '<div class="muted" style="padding:10px">Не знайдено - спершу додайте товар</div>'}</div>`;
    $$(".it", found).forEach(r => r.onclick = () => {
      const it = D.items.find(x => x.name === r.dataset.n);
      if (!lines.find(l => l.item === it.name)) lines.push({ item: it.name, qty: 1, buy_price: it.buy_price });
      qEl.value = ""; found.innerHTML = ""; draw();
    });
  };
  $("[data-go]", s.el).onclick = async () => {
    const ok = lines.filter(l => l.qty > 0);
    if (!ok.length) return toast("Додайте товари", "wrn");
    const effect = { stock: Object.fromEntries(ok.filter(l => !(D.items.find(x => x.name === l.item) || {}).unlimited).map(l => [l.item, l.qty])) };
    s.close();
    try {
      const r = await run("nk_receive", { p_at: nowIso(), p_lines: ok, p_comment: $("[data-c]", s.el).value.trim() }, effect);
      renderAll();
      toast(r.queued ? "Прихід записано - відправлю, щойно буде інтернет" : `Прихід проведено: ${money(ok.reduce((a, l) => a + l.qty * l.buy_price, 0))}`);
    } catch (e) { toast(e.text || e.message, "dan"); }
  };
  setTimeout(() => qEl.focus(), 250);
}

/* ---------- інші дії з товарами ---------- */
function itemsMenu() {
  const s = sheet(`<h2>Товари: ще</h2><div class="menu-list">
    <button data-a="cats">${ICON.tag}Категорії</button>
    <button data-a="inv">${ICON.clip}Інвентаризація</button>
    <button data-a="prices">${ICON.percent}Змінити ціни</button>
    <button data-a="combo">${ICON.tag}Комбо дня</button>
    <button data-a="order">${ICON.sort}Порядок товарів</button>
    <button data-a="post">${ICON.send}Надходження → у канал</button></div>`);
  $$("[data-a]", s.el).forEach(b => b.onclick = () => { s.close(); ({ cats: categoriesSheet, inv: inventorySheet, prices: pricesSheet, combo: comboSheet, order: orderSheet, post: postArrivals })[b.dataset.a](); });
}
function categoriesSheet() {
  const s = sheet(`<h2>Категорії</h2><div data-l></div><div class="row" style="margin-top:12px"><input data-new placeholder="Нова категорія"><button class="btn pri" data-add>Додати</button></div>`);
  const draw = () => {
    $("[data-l]", s.el).innerHTML = `<div class="card list" style="padding:2px 12px">${D.categories.map((c, i) => `<div class="it">
      <div class="grow ell" style="font-weight:600">${esc(c.name)}</div>
      <button class="btn sm" data-up="${i}" ${i ? "" : "disabled"}>↑</button><button class="btn sm" data-dn="${i}" ${i < D.categories.length - 1 ? "" : "disabled"}>↓</button>
      <button class="btn sm" data-ren="${c.id}">✎</button><button class="btn sm dan" data-del="${c.id}">✕</button></div>`).join("")}</div>`;
    const reorder = async (i, j) => {
      const ids = D.categories.map(c => c.id); [ids[i], ids[j]] = [ids[j], ids[i]];
      if (await workerCall("nk_reorder", { p_table: "categories", p_ids: ids })) draw();
    };
    $$("[data-up]", s.el).forEach(b => b.onclick = () => reorder(+b.dataset.up, +b.dataset.up - 1));
    $$("[data-dn]", s.el).forEach(b => b.onclick = () => reorder(+b.dataset.dn, +b.dataset.dn + 1));
    $$("[data-ren]", s.el).forEach(b => b.onclick = async () => {
      const c = D.categories.find(x => x.id === +b.dataset.ren);
      const nm = prompt("Нова назва категорії", c.name);
      if (!nm || nm.trim() === c.name) return;
      if (await workerCall("nk_save_category", { p_id: c.id, p_name: nm.trim(), p_color_idx: c.color_idx })) draw();
    });
    $$("[data-del]", s.el).forEach(b => b.onclick = async () => {
      const c = D.categories.find(x => x.id === +b.dataset.del);
      if (!await confirmBox(`Видалити категорію «${c.name}»? Товари залишаться без категорії.`, "Видалити", true)) return;
      if (await workerCall("nk_delete_category", { p_id: c.id })) draw();
    });
  };
  draw();
  $("[data-add]", s.el).onclick = async () => {
    const nm = $("[data-new]", s.el).value.trim(); if (!nm) return;
    if (await workerCall("nk_save_category", { p_id: null, p_name: nm, p_color_idx: null })) { $("[data-new]", s.el).value = ""; draw(); }
  };
}
function inventorySheet() {
  const list = view().items.filter(i => !i.unlimited);
  const s = sheet(`<h2>Інвентаризація</h2><p class="muted" style="margin-top:0">Впишіть, скільки є насправді. Змінювати треба лише те, що не збігається.</p>
    <div class="card list" style="padding:2px 12px">${list.map(i => `<div class="it"><div class="grow ell">${esc(i.name)}<div class="muted" style="font-size:12px">у програмі: ${i.stock}</div></div>
      <input data-n="${esc(i.name)}" data-was="${i.stock}" inputmode="numeric" value="${i.stock}" style="width:84px;padding:8px;text-align:center"></div>`).join("")}</div>
    <button class="btn pri full" style="margin-top:14px" data-go>Зберегти результат</button>`);
  $("[data-go]", s.el).onclick = async () => {
    const counts = $$("[data-n]", s.el).filter(e => e.value.trim() !== "" && +e.value !== +e.dataset.was).map(e => ({ item: e.dataset.n, actual: parseInt(e.value, 10) || 0 }));
    if (!counts.length) { s.close(); return toast("Усе збігається - нічого не змінено"); }
    if (!await confirmBox(`Змінити залишок у ${counts.length} товар(ах)? Нестача піде як списання.`, "Зберегти")) return;
    s.close();
    const r = await workerCall("nk_inventory", { p_at: nowIso(), p_counts: counts }, "Інвентаризацію проводить працівник - підтвердіть паролем.");
    if (r) toast(`Готово: нестача в ${r.short || 0}, надлишок у ${r.extra || 0}`);
  };
}
function pricesSheet() {
  const s = sheet(`<h2>Змінити ціни</h2>
    <label class="f">Які товари</label><select data-scope><option value="">Усі категорії</option>${D.categories.map(c => `<option>${esc(c.name)}</option>`).join("")}</select>
    <label class="f">Як змінити</label><div class="seg" data-mode><button data-m="pct" class="on">на %</button><button data-m="uah">на ₴</button></div>
    <label class="f">Скільки (мінус - знизити)</label><input data-v inputmode="decimal" placeholder="напр. 10 або -5">
    <label class="switch"><span>Округлити до 5 ₴</span><input type="checkbox" data-r5><span class="t"></span></label>
    <div data-prev class="muted" style="font-size:13px"></div>
    <button class="btn pri full" style="margin-top:12px" data-go>Застосувати</button>`);
  let mode = "pct";
  $$("[data-m]", s.el).forEach(b => b.onclick = () => { mode = b.dataset.m; $$("[data-m]", s.el).forEach(x => x.classList.toggle("on", x === b)); prev(); });
  const plan = () => {
    const v = Number(($("[data-v]", s.el).value || "").replace(",", ".")); if (!v) return {};
    const sc = $("[data-scope]", s.el).value, r5 = $("[data-r5]", s.el).checked, out = {};
    for (const it of D.items) {
      if (sc && it.category !== sc) continue;
      let p = mode === "pct" ? it.price * (1 + v / 100) : it.price + v;
      p = r5 ? Math.max(5, Math.round(p / 5) * 5) : Math.max(0, Math.round(p * 100) / 100);
      if (p !== it.price) out[it.id] = p;
    }
    return out;
  };
  const prev = () => { const p = plan(), n = Object.keys(p).length; $("[data-prev]", s.el).textContent = n ? `Зміниться ${n} товар(ів). Напр.: ` + Object.entries(p).slice(0, 3).map(([id, pr]) => { const it = D.items.find(x => x.id === +id); return `${it.name} ${short(it.price)}→${short(pr)}`; }).join(", ") : ""; };
  $("[data-v]", s.el).oninput = prev; $("[data-r5]", s.el).onchange = prev; $("[data-scope]", s.el).onchange = prev;
  $("[data-go]", s.el).onclick = async () => {
    const p = plan(); if (!Object.keys(p).length) return toast("Нічого не зміниться", "wrn");
    const v = $("[data-v]", s.el).value, sc = $("[data-scope]", s.el).value || "Усі категорії";
    s.close();
    const r = await workerCall("nk_set_prices", { p_changes: Object.entries(p).map(([id, price]) => ({ id: +id, price })), p_scope: sc,
      p_desc: (mode === "pct" ? `${v}%` : `${v} ₴`) + ($("[data-r5]", s.el).checked ? " · округлено до 5" : "") }, "Зміна цін - підтвердіть паролем працівника.");
    if (r) toast(`Ціни змінено: ${r.count || Object.keys(p).length}`);
  };
}
function orderSheet() {
  // порядок можна міняти в межах однієї категорії (як на ноутбуці) - не треба гортати весь список
  let order = D.items.map(i => i.id);
  const cats = [...new Set([...(D.categories || []).map(c => c.name), ...D.items.map(i => i.category || "")])].filter(c => order.some(id => (D.items.find(x => x.id === id) || {}).category === c));
  let cat = cats[0] || "";
  const byId = Object.fromEntries(D.items.map(i => [i.id, i]));
  const s = sheet(`<h2>Порядок товарів</h2><p class="muted" style="margin-top:0">Так товари йдуть у касі й меню. Виберіть категорію.</p>
    <div class="chips" data-c style="margin-top:4px"></div><div data-l></div>
    <div class="ord-save"><button class="btn pri full" data-go>Зберегти порядок</button></div>`);
  const swap = (a, b) => { const i = order.indexOf(a), j = order.indexOf(b); [order[i], order[j]] = [order[j], order[i]]; };
  const draw = () => {
    $("[data-c]", s.el).innerHTML = [["", "Усі"], ...cats.map(c => [c, c])].map(([k, l]) =>
      `<button class="chip${k === cat ? " on" : ""}" data-cat="${esc(k)}">${esc(l)}</button>`).join("");
    $$("[data-cat]", s.el).forEach(b => b.onclick = () => { cat = b.dataset.cat; draw(); });
    const sub = order.filter(id => !cat || (byId[id] || {}).category === cat);
    $("[data-l]", s.el).innerHTML = `<div class="card list" style="padding:2px 12px">${sub.map((id, i) => { const it = byId[id];
      return `<div class="it"><div class="grow ell">${esc(it.name)}${cat ? "" : `<div class="muted" style="font-size:11px">${esc(it.category)}</div>`}</div>
      <button class="btn sm" data-up="${i}" ${i ? "" : "disabled"}>↑</button><button class="btn sm" data-dn="${i}" ${i < sub.length - 1 ? "" : "disabled"}>↓</button></div>`; }).join("")}</div>`;
    $$("[data-up]", s.el).forEach(b => b.onclick = () => { const i = +b.dataset.up; swap(sub[i], sub[i - 1]); draw(); });
    $$("[data-dn]", s.el).forEach(b => b.onclick = () => { const i = +b.dataset.dn; swap(sub[i], sub[i + 1]); draw(); });
  };
  draw();
  $("[data-go]", s.el).onclick = async () => { s.close(); if (await workerCall("nk_reorder", { p_table: "items", p_ids: order })) toast("Порядок збережено"); };
}
async function postArrivals() {
  if (!online) return toast("Для цього потрібен інтернет", "wrn");
  if (!await askWorker("Пост про надходження - підтвердіть паролем працівника.")) return;
  let data;
  try { data = await rpc("nk_arrivals", {}); } catch (e) { return toast(e.text || e.message, "dan"); }
  if (!data.ready) return toast("Телеграм ще не підключено (05_telegram.sql)", "wrn");
  const items = data.items || [];
  if (!items.length) return toast("Після попереднього посту нових надходжень немає");
  const s = sheet(`<h2>Пост у канал</h2><label class="f">Заголовок</label><input data-t value="Нове надходження в Небесній Коморі">
    <div class="card list" style="padding:2px 12px">${items.map((it, i) => `<label class="it"><input type="checkbox" data-i="${i}" checked style="width:20px;height:20px">
      <span class="grow">${esc(it.name)}${it.new ? ' <span class="pill">новинка</span>' : ""}</span><b>${money(it.price)}</b></label>`).join("")}</div>
    <button class="btn pri full" style="margin-top:14px" data-go>Надіслати в канал</button>`);
  $("[data-go]", s.el).onclick = async () => {
    const chosen = items.filter((_, i) => $(`[data-i="${i}"]`, s.el).checked);
    if (!chosen.length) return toast("Нічого не обрано", "wrn");
    const H = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const out = [`🕊 <b>${H($("[data-t]", s.el).value.trim() || "Нове надходження")}</b>`, ""];
    let cat = null;
    for (const it of chosen) {
      const c = it.category || "Інше";
      if (c !== cat) { if (cat !== null) out.push(""); out.push(`<b>${H(c)}</b>`); cat = c; }
      out.push(`• ${H(it.name)} - ${short(it.price)} ₴` + (it.new ? "  🆕" : ""));
    }
    out.push("", "Подивитися, що є у наявності можна у меню 👇");
    s.close();
    try {
      const r = await rpc("nk_tg_post", { p_text: out.join("\n"), p_button: "📋 Відкрити меню", p_url: MENU_BOT_LINK });
      toast("Надсилаю в канал…");
      for (let k = 0; k < 15; k++) {
        await sleep(1500);
        const x = await rpc("nk_tg_result", { p_id: r.request_id });
        if (x.done) return toast(x.ok ? "Пост у каналі ✓" : `Телеграм не прийняв пост: ${x.error || ""}`, x.ok ? "" : "dan");
      }
      toast("Телеграм довго не відповідає - гляньте канал за хвилину", "wrn");
    } catch (e) { toast(e.text || e.message, "dan"); }
  };
}

/* ---------- пост «НК відчинилась / зачинилась» ---------- */
function statusText(opened, duty) {
  // кожен черговий - окремим рядком, щоб номер не ламався посередині
  const today = (new Date().getDay() + 6) % 7, by = {};
  (duty || []).forEach(d => { if (d && Number.isInteger(d.day)) by[d.day] = d; });
  const d = by[today] || {}, pp = dutyPeople(d).filter(p => p.name || p.phone);
  const rows = pp.map(p => [String(p.name || "").trim(), String(p.phone || "").trim()].filter(Boolean).join(" - "));
  const many = pp.length > 1;
  if (opened) {
    const out = ["🔓 Небесна Комора відчинена!", ""];
    if (d.time) out.push("🕖 " + d.time);
    if (rows.length) out.push(many ? "Сьогодні чергують:" : "Сьогодні чергує:", ...rows);
    if (out.length > 2) out.push("");
    out.push("Що є в наявності - дивіться в меню 👇");
    return out.join("\n");
  }
  const out = ["🔒 Небесна Комора зачинена!"];
  if (rows.length) out.push("", "Хочете, щоб відчинили? " + (many ? "Телефонуйте черговим:" : "Телефонуйте черговому:"), ...rows);
  return out.join("\n");
}
async function postStatus(opened) {
  if (!online) return toast("Для цього потрібен інтернет", "wrn");
  if (!await askWorker("Пост у канал - підтвердіть паролем працівника.")) return;
  try { await rpc("nk_set_open", { p_open: !!opened }); toast("У меню: зараз " + (opened ? "відчинено" : "зачинено")); }   // позначка в меню
  catch (e) { if (/nk_set_open|function/i.test(e.text || "")) toast("Щоб у меню було видно «відчинено», запустіть 14_menu_plus.sql", "wrn"); }
  postDialog(`Пост у канал: НК ${opened ? "відчинилась" : "зачинилась"}`, statusText(opened, D.duty));
}
function postDialog(title, text) {
  const s = sheet(`<h2>${esc(title)}</h2>
    <p class="muted" style="margin-top:0;font-size:13px">Перший рядок буде жирним. Під постом - кнопка «📋 Відкрити меню».</p>
    <textarea data-t rows="8">${esc(text)}</textarea>
    <button class="btn pri full" style="margin-top:14px" data-go>Надіслати в канал</button>`);
  $("[data-go]", s.el).onclick = async () => {
    const raw = $("textarea[data-t]", s.el).value.trim();
    if (!raw) return toast("Порожній пост", "wrn");
    s.close();
    const H = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const i = raw.indexOf("\n"), first = i < 0 ? raw : raw.slice(0, i), rest = i < 0 ? "" : raw.slice(i);
    try {
      const r = await rpc("nk_tg_say", { p_text: `<b>${H(first)}</b>${H(rest)}`, p_button: "📋 Відкрити меню", p_url: MENU_BOT_LINK });
      toast("Надсилаю в канал…");
      for (let k = 0; k < 15; k++) {
        await sleep(1500);
        const x = await rpc("nk_tg_result", { p_id: r.request_id });
        if (x.done) return toast(x.ok ? "Пост у каналі ✓" : `Телеграм не прийняв пост: ${x.error || ""}`, x.ok ? "" : "dan");
      }
      toast("Телеграм довго не відповідає - гляньте канал за хвилину", "wrn");
    } catch (e) {
      toast(/nk_tg_say/.test(e.text || "") ? "Спершу запустіть 12_vidchyneno.sql у Supabase" : (e.text || "Немає інтернету"), "dan");
    }
  };
}
function comboText(c) {
  return [`🎁 Комбо дня в Небесній Коморі!`, "", `${c.a} + ${c.b} = ${short(c.price)} ₴`, "", "Діє до кінця дня. Заходьте! 👇"].join("\n");
}
function comboSheet() {
  if (!online) return toast("Для цього потрібен інтернет", "wrn");
  const cur = comboNow(view().dash);
  const items = D.items.filter(i => i.price > 0 && (i.unlimited || num(i.stock) > 0));   // лише те, що є в наявності; у порядку, як на касі
  // спершу категорія, потім товар із неї - так не треба гортати весь список
  const cats = [...new Set([...(D.categories || []).map(c => c.name), ...items.map(i => i.category || "")])].filter(c => items.some(i => (i.category || "") === c));
  const ck = c => c || "__none";                                     // ключ категорії («без категорії» теж можна вибрати)
  const catOf = id => { const it = items.find(i => i.id === id); return it ? ck(it.category) : null; };
  const catOpts = sel => `<option value="">- категорія -</option>` + cats.map(c => `<option value="${esc(ck(c))}" ${sel === ck(c) ? "selected" : ""}>${esc(c || "Без категорії")}</option>`).join("");
  const opts = (sel, cat) => !cat
    ? `<option value="">спершу категорію</option>`
    : `<option value="">- товар -</option>` + items.filter(i => ck(i.category) === cat)
        .map(i => `<option value="${i.id}" ${sel === i.id ? "selected" : ""}>${esc(i.name)} · ${short(i.price)} ₴</option>`).join("");
  const pick = (key, id) => { const c = id != null ? catOf(id) : null;
    return `<div class="cpick"><select data-c${key}>${catOpts(c)}</select><select data-${key} ${c ? "" : "disabled"}>${opts(id, c)}</select></div>`; };
  const s = sheet(`<h2>Комбо дня</h2>
    <p class="muted" style="margin-top:0;font-size:13px">Акційний товар разом із товаром-парою коштують одну ціну. Діє до кінця дня. Зі знижкою 15% не поєднується.</p>
    <label class="f">Акційний товар</label>${pick("a", cur ? cur.a_id : null)}
    <label class="f">Разом із товаром</label>${pick("b", cur ? cur.b_id : null)}
    <label class="f">Ціна за пару, ₴</label><input data-p inputmode="decimal" value="${cur ? short(cur.price) : ""}">
    <div class="muted" data-info style="font-size:13px;margin-top:8px"></div>
    <button class="btn pri full" style="margin-top:14px" data-post>Зберегти і написати в канал</button>
    <div class="acts"><button class="btn grow" data-save>Лише зберегти</button>${cur ? `<button class="btn dan grow" data-off>Вимкнути комбо</button>` : ""}</div>`);
  const byId = Object.fromEntries(items.map(i => [String(i.id), i]));
  const val = () => Number(($("[data-p]", s.el).value || "").replace(",", ".").replace(/\s/g, ""));
  const upd = () => {
    const a = byId[$("[data-a]", s.el).value], b = byId[$("[data-b]", s.el).value];
    const info = $("[data-info]", s.el);
    if (!a || !b) { info.textContent = "Оберіть обидва товари."; return; }
    const full = a.price + b.price, p = val(), c = num(a.buy_price) + num(b.buy_price);
    if (!(p > 0)) { info.innerHTML = `Окремо: ${short(full)} ₴ · собівартість пари: <b>${short(c)} ₴</b><br>Впишіть ціну за пару - між ${short(c)} і ${short(full)} ₴.`; return; }
    const warn = p < c - 0.004 ? `<div class="danger" style="margin-top:4px">Нижче собівартості на ${short(c - p)} ₴ - буде мінус. Зберегти не вийде.</div>`
      : p - c < 0.5 ? `<div class="warn" style="margin-top:4px">Ціна дорівнює собівартості - прибутку не буде.</div>` : "";
    info.innerHTML = `Окремо: ${short(full)} ₴ · за комбо: ${short(p)} ₴ · економія покупця ${short(full - p)} ₴<br>
      Собівартість пари: <b>${short(c)} ₴</b> · ваш прибуток: <b class="${p < c ? "danger" : "accent"}">${short(p - c)} ₴</b>${warn}`;
  };
  for (const k of ["a", "b"]) {
    $(`[data-c${k}]`, s.el).onchange = e => {
      const sel = $(`[data-${k}]`, s.el), c = e.target.value;
      const chosen = !!c;
      sel.innerHTML = opts(null, c);
      sel.disabled = !chosen;
      upd();
      if (chosen) try { sel.showPicker ? sel.showPicker() : sel.focus(); } catch (_) { sel.focus(); }
    };
    $(`[data-${k}]`, s.el).onchange = upd;
  }
  $("[data-p]", s.el).oninput = upd; upd();
  const go = async what => {
    let params;
    if (what === "off") params = { p_a: null, p_b: null, p_price: null };
    else {
      const a = +$("[data-a]", s.el).value, b = +$("[data-b]", s.el).value, p = val();
      if (!a || !b) return toast("Оберіть обидва товари", "wrn");
      if (!(p > 0)) return toast("Впишіть ціну за пару", "wrn");
      const c = num(byId[String(a)].buy_price) + num(byId[String(b)].buy_price);
      if (p < c - 0.004) return toast(`Ціна нижча за собівартість (${short(c)} ₴) - буде мінус`, "dan");
      params = { p_a: a, p_b: b, p_price: p };
    }
    s.close();
    const r = await workerCall("nk_set_combo", params, "Комбо дня - підтвердіть паролем працівника.");
    if (!r) return;
    if (what === "off") return toast("Комбо вимкнено");
    toast("Комбо дня збережено - діє до кінця дня");
    if (what === "post" && r.combo) postDialog("Пост у канал: комбо дня", comboText(r.combo));
  };
  $("[data-post]", s.el).onclick = () => go("post");
  $("[data-save]", s.el).onclick = () => go("save");
  const off = $("[data-off]", s.el); if (off) off.onclick = () => go("off");
}

/* ============================================================ БОРГИ */
function renderDebts() {
  const v = view();
  const debtors = v.workers.filter(w => w.debt > 0).sort((a, b) => b.debt - a.debt);
  const sum = debtors.reduce((a, w) => a + w.debt, 0), limit = num(v.dash.debt_limit) || 500;
  $("#debts-body").innerHTML = `<div class="kpis"><div class="kpi"><small>УСЬОГО БОРГІВ</small><b>${money(sum)}</b><span>${debtors.length} людей</span></div>
    <div class="kpi"><small>ЛІМІТ</small><b>${money(limit)}</b><span>на людину</span></div></div>
    ${debtors.length ? `<div class="card list" style="padding:2px 12px">${debtors.map(w => `<div class="it" data-w="${esc(w.name)}">
      <div class="grow"><div style="font-weight:600">${esc(w.name)}</div><div style="margin-top:6px;background:var(--line);border-radius:4px;height:6px">
      <div class="bar" style="width:${Math.min(100, w.debt / limit * 100)}%;${w.debt > limit ? "background:var(--danger)" : ""}"></div></div></div>
      <b class="${w.debt > limit ? "danger" : ""}">${money(w.debt)}</b><button class="btn sm">Погасити</button></div>`).join("")}</div>`
      : emptyState(ICON_CHECK, "Боргів немає", "Усі розрахувались")}
    <div class="sec">Усі люди</div>
    <div class="card list" style="padding:2px 12px">${v.workers.map(w => `<div class="it"><div class="grow">${esc(w.name)}</div>
      <span class="muted">${w.debt > 0 ? money(w.debt) : "-"}</span><button class="icon-x" aria-label="Видалити" data-del="${esc(w.name)}">✕</button></div>`).join("")}</div>
    <div class="acts"><button class="btn grow" data-add>+ Додати людину</button><button class="btn grow" data-limit>Ліміт боргу</button></div>`;
  $$("[data-w]").forEach(r => r.onclick = () => payDebt(r.dataset.w));
  $$("[data-del]").forEach(b => b.onclick = async e => {
    e.stopPropagation();
    if (!await confirmBox(`Прибрати «${b.dataset.del}» зі списку?`, "Прибрати", true)) return;
    if (await adminCall("nk_delete_worker", { p_name: b.dataset.del }, "Видаляти людей може лише адміністратор.")) toast("Прибрано");
  });
  $("[data-add]").onclick = async () => {
    const n = prompt("Ім'я та прізвище"); if (!n || !n.trim()) return;
    if (await adminCall("nk_add_worker", { p_name: n.trim() }, "Додавати людей може лише адміністратор.")) toast("Додано");
  };
  $("[data-limit]").onclick = async () => {
    const n = prompt("Ліміт боргу на людину, ₴", short(limit).replace(/ /g, "")); if (!n) return;
    const x = Number(n.replace(",", ".")); if (!(x >= 0)) return toast("Неправильне число", "wrn");
    if (await adminCall("nk_set_setting", { p_key: "debt_limit", p_value: String(x) }, "Змінювати ліміт може лише адміністратор.")) toast("Ліміт змінено");
  };
}
function payDebt(name) {
  const w = view().wByName[name];
  let method = "Готівка";
  const s = sheet(`<h2>Погашення боргу</h2><p class="muted" style="margin-top:0">${esc(name)} · борг ${money(w.debt)}</p>
    <label class="f">Сума, ₴</label><div class="row"><input data-a inputmode="decimal" value="${short(w.debt).replace(/ /g, "")}"><button class="btn sm" data-all>Увесь</button></div>
    <div class="seg" style="margin-top:12px">${["Готівка", "Картка"].map(m => `<button data-m="${m}" class="${m === method ? "on" : ""}">${m}</button>`).join("")}</div>
    <button class="btn pri full" style="margin-top:14px" data-go>Погасити</button>`);
  $$("[data-m]", s.el).forEach(b => b.onclick = () => { method = b.dataset.m; $$("[data-m]", s.el).forEach(x => x.classList.toggle("on", x === b)); });
  $("[data-all]", s.el).onclick = () => $("[data-a]", s.el).value = short(w.debt).replace(/ /g, "");
  $("[data-go]", s.el).onclick = async () => {
    const amt = Math.round(Number($("[data-a]", s.el).value.replace(",", ".")) * 100) / 100;
    if (!(amt > 0)) return toast("Вкажіть суму", "wrn");
    if (amt > w.debt + 0.004) return toast(`Сума більша за борг (${money(w.debt)})`, "wrn");
    s.close();
    try {
      const r = await run("nk_pay_debt", { p_at: nowIso(), p_worker: name, p_amount: amt, p_method: method, p_offline: false },
        { debt: { [name]: -amt }, balance: amt });
      pulseBalance(); renderAll();
      toast(`${name}: погашено ${money(amt)}${r.queued ? " · відправлю, щойно буде інтернет" : ""}`);
    } catch (e) { toast(e.text || e.message, "dan"); }
  };
}

/* ============================================================ ЩЕ: архів, звіти, гроші, топ, налаштування */
function renderMore() {
  $("#more-body").innerHTML = `<div class="menu-list">
    <button data-a="money">${ICON.cash}Гроші<span class="lock">🔒 адмін</span></button>
    <button data-a="reports">${ICON.chart}Звіти<span class="lock">🔒 адмін</span></button>
    <button data-a="logs">${ICON.list}Архів<span class="lock">🔒 адмін</span></button>
    <button data-a="top">${ICON.trophy}Топ продавців</button>
    <button data-a="settings">${ICON.gear}Налаштування</button></div>
    <p class="muted" style="text-align:center;font-size:12px;margin-top:24px">${APP_VERSION}${lastError ? " · " + esc(lastError) : ""}</p>`;
  $$("[data-a]", $("#more-body")).forEach(b => b.onclick = () => ({ money: moneySheet, reports: reportsSheet, logs: logsSheet, top: topSheet, settings: settingsSheet })[b.dataset.a]());
}
function periods() {
  const now = new Date(), d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const wd = (d0.getDay() + 6) % 7;
  const out = [["Сьогодні", d0, null], ["Вчора", new Date(d0 - 864e5), d0], ["Цей тиждень", new Date(d0 - wd * 864e5), null],
  ["Цей місяць", new Date(now.getFullYear(), now.getMonth(), 1), null],
  ["Минулий місяць", new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 1)]];
  for (let k = 2; k < 24; k++) {
    const a = new Date(now.getFullYear(), now.getMonth() - k, 1), b = new Date(now.getFullYear(), now.getMonth() - k + 1, 1);
    out.push([`${MONTHS[a.getMonth()]} ${a.getFullYear()}`, a, b]);
  }
  out.push(["Увесь час", null, null]);
  return out;
}
async function fetchLogs(start, end, cols = "id,at,action,payment_method,item,qty,buy_total,total,profit,worker,category,comment,receipt_id,cancelled,is_closed") {
  let q = `select=${cols}&order=id.desc&limit=5000`;
  if (start) q += `&at=gte.${encodeURIComponent(start.toISOString())}`;
  if (end) q += `&at=lt.${encodeURIComponent(end.toISOString())}`;
  return select("logs", q, { admin: true });
}
function periodSelect(def = "Цей місяць") {
  return `<select data-per>${periods().map(([n]) => `<option ${n === def ? "selected" : ""}>${n}</option>`).join("")}</select>`;
}
const perBounds = name => { const p = periods().find(x => x[0] === name); return p ? [p[1], p[2]] : [null, null]; };

async function moneySheet() {
  if (!await askAdmin("Гроші каси - лише для адміністратора.")) return;
  const d = view().dash;
  let sm = null;
  try { sm = await rpc("nk_money_summary", {}, { admin: true }); } catch (e) { }
  const f = k => num(sm && sm[k]);
  const s = sheet(`<h2>Гроші</h2><div class="kpis">
    <div class="kpi"><small>У КАСІ</small><b>${money(d.balance)}</b><span>${sm && sm.checked_at ? `звірка ${fmtDate(new Date(sm.checked_at))}: ${Math.abs(f("check_diff")) < 0.005 ? "збіглося" : (f("check_diff") > 0 ? "більше на " : "менше на ") + money(Math.abs(f("check_diff")))}` : "готівка + картка"}</span></div>
    <div class="kpi" data-mp style="cursor:pointer"><small>ПРИБУТОК МІСЯЦЯ</small><b>•••</b><span>натисніть, щоб побачити</span></div>
    <div class="kpi"><small>ТОВАР НА СКЛАДІ</small><b>${sm ? money(f("goods_cost")) : "-"}</b><span>${sm ? `за закупом · ${f("goods_count")} шт` : "запустіть 10_odyn_rakhunok.sql"}</span></div>
    <div class="kpi"><small>БОРГИ</small><b>${sm ? money(f("debts")) : "-"}</b><span>${sm ? f("debtors") + " людей" : ""}</span></div></div>
    ${sm ? (() => { const cash = f("total"), gc = f("goods_cost"), gp = f("goods_price"), db = f("debts"), mk = gp - gc;
      const ln = (a, b, cls = "") => `<div class="mrow ${cls}"><span>${a}</span><b>${b}</b></div>`;
      return `<div class="card" style="text-align:center"><div class="muted" style="font-size:12px;letter-spacing:.06em">РАЗОМ: КАСА + ТОВАР</div>
      <div style="font-size:30px;font-weight:800;color:var(--accent)">${money(cash + gc)}</div>
      <div class="muted" style="font-size:12px">товар тут - за закупом, тобто скільки за нього заплатили</div></div>
      <div class="card mdet">
        ${ln("У касі (готівка + картка)", money(cash))}
        ${ln("Товар за закупом", money(gc))}
        ${ln("Товар за ціною продажу", money(gp))}
        ${ln(`Закладена націнка${gc > 0 ? ` (+${Math.round(mk / gc * 100)}%)` : ""}`, "+" + money(mk), "acc")}
        <div class="mhint">Стільки зароблять, коли весь товар продадуть за нинішніми цінами.</div>
        ${ln("Каса + товар за ціною продажу", money(cash + gp), "tot")}
        ${ln("Борги, які мають повернути", money(db))}
        ${ln("Усе разом із боргами", money(cash + gp + db), "tot")}
      </div>`; })() : ""}
    <div class="kpis" style="margin-top:10px"><div class="kpi"><small>СЬОГОДНІ ВИТОРГ</small><b>${money(d.today_revenue)}</b><span>${d.today_receipts || 0} чеків</span></div>
    <div class="kpi"><small>СЬОГОДНІ ПРИБУТОК</small><b>${money(d.today_profit)}</b><span>&nbsp;</span></div></div>
    <div class="menu-list"><button data-a="check">${ICON.clip}Звірити касу</button><button data-a="exp">${ICON.out}Взяти на закупи</button><button data-a="ret">${ICON.in}Повернути решту</button></div>
    <div class="gt">Рідкісні дії</div>
    <div class="menu-list rare"><button data-a="annul">${ICON.x}Анулювати прибуток місяця</button><button data-a="close">${ICON.lock}Закрити місяць</button></div>`);
  animIn(s.el);
  $("[data-mp]", s.el).onclick = e => { e.currentTarget.querySelector("b").textContent = money(d.month_profit); e.currentTarget.querySelector("span").textContent = monthLabel(d.month); };
  const cashOp = (kind) => {
    const c = sheet(`<h2>${kind === "expense" ? "Взяти на закупи" : "Повернути решту"}</h2>
      <label class="f">Сума, ₴</label><input data-a inputmode="decimal">
      <label class="f">Коментар</label><input data-c placeholder="${kind === "expense" ? "Закупи" : "Залишок"}">
      <button class="btn pri full" style="margin-top:14px" data-go>Провести</button>`);
    $("[data-go]", c.el).onclick = async () => {
      const x = Number($("[data-a]", c.el).value.replace(",", ".")); if (!(x > 0)) return toast("Вкажіть суму", "wrn");
      c.close(); s.close();
      if (await adminCall("nk_cash", { p_at: nowIso(), p_kind: kind, p_amount: x, p_comment: $("[data-c]", c.el).value.trim() }, "Лише адміністратор.")) { pulseBalance(); toast("Записано"); }
    };
  };
  const check = () => {
    const c = sheet(`<h2>Звірка каси</h2><p class="muted" style="margin-top:0;font-size:13px">Порахуйте готівку і додайте залишок на картці - одна загальна сума.</p>
      <label class="f">Усього грошей зараз, ₴</label><input data-sum inputmode="decimal">
      <div class="muted" data-info style="font-size:13px;margin-top:8px">За програмою: ${money(d.balance)}</div>
      <button class="btn pri full" style="margin-top:14px" data-go>Зберегти звірку</button>`);
    const val = () => Number(($("[data-sum]", c.el).value || "").replace(",", "."));
    $("[data-sum]", c.el).oninput = () => { const df = (val() || 0) - num(d.balance);
      $("[data-info]", c.el).textContent = `За програмою: ${money(d.balance)}` + (Math.abs(df) < 0.005 ? "" : ` · ${df > 0 ? "більше" : "менше"} на ${money(Math.abs(df))}`); };
    $("[data-go]", c.el).onclick = async () => {
      const a = val();
      if ($("[data-sum]", c.el).value === "" || !(a >= 0)) return toast("Впишіть суму", "wrn");
      c.close(); s.close();
      const r = await adminCall("nk_cash_count", { p_amount: a }, "Лише адміністратор.");
      if (r) { const df = num(r.diff); toast(Math.abs(df) < 0.005 ? "Звірено - збігається з програмою" : `Звірено. Різниця: ${df > 0 ? "+" : "−"}${money(Math.abs(df))} (записано в архів)`, Math.abs(df) < 0.005 ? "" : "wrn"); }
    };
  };
  $$("[data-a]", s.el).forEach(b => b.onclick = async () => {
    const a = b.dataset.a;
    if (a === "check") return check();
    if (a === "exp") return cashOp("expense");
    if (a === "ret") return cashOp("return");
    if (a === "annul") {
      if (!await confirmBox(`Анулювати прибуток цього місяця (${money(d.month_profit)})?`, "Анулювати", true)) return;
      s.close(); if (await adminCall("nk_annul_month_profit", {}, "Лише адміністратор.")) toast("Прибуток анульовано");
    }
    if (a === "close") {
      const now = new Date(), prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const mm = prompt("Який місяць закрити? (РРРР-ММ)", ymKey(prev)); if (!mm || !/^\d{4}-\d{2}$/.test(mm)) return;
      if (!await confirmBox(`Закрити ${mm}? Записи цього місяця позначаться як закриті.`, "Закрити")) return;
      s.close(); const r = await adminCall("nk_close_month", { p_month: mm }, "Лише адміністратор."); if (r) toast(`Місяць закрито (${r.rows || 0} записів)`);
    }
  });
}
async function reportsSheet() {
  if (!await askAdmin("Звіти доступні лише адміністратору.")) return;
  const s = sheet(`<h2>Звіти</h2>${periodSelect()}<div data-b style="margin-top:12px"><div class="empty"><span class="spin"></span></div></div>`);
  const draw = async () => {
    const box = $("[data-b]", s.el);
    box.innerHTML = `<div class="empty"><span class="spin"></span></div>`;
    const [a, b] = perBounds($("[data-per]", s.el).value);
    let logs, all;
    try {
      if (!adminActive() && !await askAdmin("Минуло 5 хвилин - пароль адміна ще раз.")) return s.close();
      [logs, all] = await Promise.all([fetchLogs(a, b), select("logs", "select=item,at&or=(action.like.Продаж*,action.like.Борг*)&order=at.desc&limit=20000", { admin: true })]);
    } catch (e) { box.innerHTML = `<div class="empty">${esc(e.text || "немає інтернету")}</div>`; return; }
    const isSale = x => x.startsWith("Продаж") || x.startsWith("Борг");
    const isProfit = x => /^(Продаж|Борг|Списання|Подарунок)/.test(x);
    const sales = logs.filter(l => isSale(l.action));
    const revenue = sales.reduce((s, l) => s + num(l.total), 0), buy = sales.reduce((s, l) => s + num(l.buy_total), 0);
    const profit = logs.filter(l => isProfit(l.action)).reduce((s, l) => s + num(l.profit), 0);
    const receipts = new Set(sales.filter(l => !l.cancelled).map(l => l.receipt_id)).size;
    const losses = -logs.filter(l => /^(Списання|Подарунок)/.test(l.action)).reduce((s, l) => s + num(l.profit), 0);
    const margin = buy ? (revenue - buy) / buy * 100 : null;
    const cats = {}; for (const l of sales) { const c = l.category || "Без категорії"; (cats[c] = cats[c] || [0, 0]); cats[c][0] += num(l.total); cats[c][1] += num(l.profit); }
    const crow = Object.entries(cats).filter(([, v]) => v[0] > 0).sort((x, y) => y[1][1] - x[1][1]);
    const topP = Math.max(1, ...crow.map(([, v]) => v[1]));
    const wd = [0, 0, 0, 0, 0, 0, 0], hr = {};
    for (const l of sales) { const t = new Date(l.at); wd[(t.getDay() + 6) % 7] += num(l.total); hr[t.getHours()] = (hr[t.getHours()] || 0) + num(l.total); }
    const bars = arr => { const m = Math.max(1, ...arr.map(x => x[1])); return `<div class="bars">${arr.map(([lb, v]) => `<div><i style="height:${v / m * 100}%"></i>${lb}</div>`).join("")}</div>`; };
    const hk = Object.keys(hr).map(Number); const hours = hk.length ? Array.from({ length: Math.max(...hk) - Math.min(...hk) + 1 }, (_, i) => [String(Math.min(...hk) + i), hr[Math.min(...hk) + i] || 0]) : [];
    const items = {}; for (const l of sales) { const r = (items[l.item] = items[l.item] || [0, 0, 0]); r[0] += num(l.qty); r[1] += num(l.total); r[2] += num(l.profit); }
    const top = Object.entries(items).filter(([, v]) => v[0] > 0).sort((x, y) => y[1][2] - x[1][2]).slice(0, 10);
    const last = {}; for (const l of all) if (!last[l.item]) last[l.item] = l.at;
    const since30 = Date.now() - 30 * 864e5;
    const dead = view().items.filter(i => !i.unlimited && i.stock > 0 && !(last[i.name] && new Date(last[i.name]).getTime() >= since30))
      .map(i => [i, i.stock * num(i.buy_price)]).sort((x, y) => y[1] - x[1]);
    box.innerHTML = `<div class="kpis">
      <div class="kpi"><small>ВИТОРГ</small><b>${money(revenue)}</b><span>продаж + борг</span></div>
      <div class="kpi"><small>ПРИБУТОК</small><b>${money(profit)}</b><span>після списань</span></div>
      <div class="kpi"><small>НАЦІНКА</small><b>${margin == null ? "-" : "+" + Math.round(margin) + "%"}</b><span>до закупу</span></div>
      <div class="kpi"><small>ЧЕКІВ</small><b>${receipts}</b><span>середній ${money(receipts ? revenue / receipts : 0)}</span></div>
      <div class="kpi"><small>ВТРАТИ</small><b>${money(losses)}</b><span>списання + подарунки</span></div></div>
      <div class="card"><h3>Прибуток за категоріями</h3>${crow.map(([c, v]) => `<div style="margin:8px 0"><div class="row" style="font-size:13px"><span class="grow">${esc(c)}</span><b>${short(Math.round(v[1]))}</b><span class="muted">/ ${short(Math.round(v[0]))} ₴</span></div>
        <div style="background:var(--line);border-radius:4px;height:8px;margin-top:4px"><div class="bar" style="width:${v[1] / topP * 100}%"></div></div></div>`).join("") || '<div class="muted">немає продажів</div>'}</div>
      <div class="card"><h3>Дні тижня</h3>${bars(WEEKDAYS.map((n, i) => [n, wd[i]]))}</div>
      ${hours.length ? `<div class="card"><h3>Години</h3>${bars(hours)}</div>` : ""}
      <div class="card"><h3>Топ-10 товарів за прибутком</h3>${top.map(([n, v], i) => `<div class="row" style="padding:6px 0;font-size:13px"><span class="muted" style="width:20px">${i + 1}.</span><span class="grow ell">${esc(n)}</span><span class="muted">${v[0]} шт</span><b class="accent">${money(v[2])}</b></div>`).join("") || '<div class="muted">-</div>'}</div>
      <div class="card"><h3>Без руху 30 днів</h3>${dead.slice(0, 30).map(([i, val]) => `<div class="row" style="padding:6px 0;font-size:13px"><span class="grow ell">${esc(i.name)}</span><span class="muted">${i.stock} шт</span><b class="warn">${money(val)}</b></div>`).join("") || '<div class="muted">усе продається 👍</div>'}</div>`;
    animIn(box);
  };
  $("[data-per]", s.el).onchange = draw;
  draw();
}
async function logsSheet() {
  if (!await askAdmin("Архів доступний лише адміністратору.")) return;
  const TYPES = [["Усе", () => true], ["Продажі", a => a.startsWith("Продаж")], ["Борги", a => a.startsWith("Борг")],
  ["Погашення", a => a === "Погашення боргу"], ["Прихід", a => a.startsWith("Прихід")], ["Списання", a => a.startsWith("Списання") || a.startsWith("Подарунок")],
  ["Закупи", a => /^Витрата на закупи|^Повернення залишку/.test(a)], ["Скасування", a => a.includes("скасування")]];
  const s = sheet(`<h2>Архів</h2><div class="row">${periodSelect("Сьогодні")}<select data-t>${TYPES.map(([n]) => `<option>${n}</option>`).join("")}</select></div>
    <div data-b style="margin-top:10px"></div>`);
  const draw = async () => {
    const box = $("[data-b]", s.el);
    box.innerHTML = `<div class="empty"><span class="spin"></span></div>`;
    const [a, b] = perBounds($("[data-per]", s.el).value);
    let logs;
    try {
      if (!adminActive() && !await askAdmin("Минуло 5 хвилин - пароль адміна ще раз.")) return s.close();
      logs = await fetchLogs(a, b);
    } catch (e) { box.innerHTML = `<div class="empty">${esc(e.text || "немає інтернету")}</div>`; return; }
    const f = TYPES.find(t => t[0] === $("[data-t]", s.el).value)[1];
    logs = logs.filter(l => f(l.action));
    if (!logs.length) { box.innerHTML = emptyState(ICON_SEARCH, "Записів немає", "Виберіть інший період"); return; }
    const groups = []; const idx = {};
    for (const l of logs) {
      const key = l.receipt_id && /^(Продаж|Борг|Подарунок|Прихід)/.test(l.action) ? l.receipt_id : "id" + l.id;
      if (!(key in idx)) { idx[key] = groups.length; groups.push({ key, rows: [] }); }
      groups[idx[key]].rows.push(l);
    }
    box.innerHTML = groups.slice(0, 400).map(g => {
      const r0 = g.rows[0], t = new Date(r0.at), total = g.rows.reduce((s, l) => s + num(l.total), 0);
      const sale = /^(Продаж|Борг|Подарунок)/.test(r0.action) && !r0.action.includes("скасування");
      const cx = g.rows.every(l => l.cancelled);
      return `<div class="receipt ${cx ? "cx" : ""}"><div class="h"><span>${fmtDate(t)} ${fmtTime(t)} · ${esc(r0.action)}${r0.payment_method && r0.payment_method !== "-" && !/^(Витрата на закупи|Повернення залишку)/.test(r0.action) ? " · " + esc(r0.payment_method) : ""}</span><span>${esc(r0.worker || "")}</span></div>
        ${g.rows.map(l => `<div class="row" style="font-size:13.5px;padding:2px 0"><span class="grow ell">${l.item && l.item !== "-" ? esc(l.item) : ""}${l.qty ? ` × ${l.qty}` : ""}${l.comment ? ` <span class="muted">${l.item && l.item !== "-" ? "· " : ""}${esc(l.comment)}</span>` : ""}</span><b>${short(l.total)}</b></div>`).join("")}
        <div class="row" style="font-size:12px;margin-top:2px"><span class="grow muted">${g.rows.length > 1 ? "разом " + money(total) : ""}</span>
        ${sale && !cx && r0.receipt_id ? `<button class="btn sm dan" data-cx="${esc(r0.receipt_id)}">Скасувати чек</button>` : ""}</div></div>`;
    }).join("");
    stagger(box);
    $$("[data-cx]", box).forEach(btn => btn.onclick = async () => {
      if (!await confirmBox("Скасувати цей чек? Товар повернеться на склад, борг (якщо був) зменшиться.", "Скасувати чек", true)) return;
      if (await adminCall("nk_cancel_receipt", { p_receipt: btn.dataset.cx, p_quick: false }, "Скасування чека - лише адміністратор.")) { toast("Чек скасовано"); draw(); }
    });
  };
  $("[data-per]", s.el).onchange = draw; $("[data-t]", s.el).onchange = draw;
  draw();
}
async function topSheet() {
  const now = new Date();
  const opts = Array.from({ length: 12 }, (_, k) => { const d = new Date(now.getFullYear(), now.getMonth() - k, 1); return [ymKey(d), `${MONTHS[d.getMonth()]} ${d.getFullYear()}`]; });
  const s = sheet(`<h2>Топ продавців</h2><select data-m>${opts.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select><div data-b style="margin-top:10px"></div>`);
  const draw = async () => {
    const box = $("[data-b]", s.el); box.innerHTML = `<div class="empty"><span class="spin"></span></div>`;
    try {
      const rows = await rpc("nk_top_workers", { p_month: $("[data-m]", s.el).value });
      const mx = Math.max(1, ...rows.map(r => num(r.total)));
      box.innerHTML = rows.length ? `<div class="card list" style="padding:2px 12px">${rows.map((r, i) => `<div class="it"><b style="width:26px">${["🥇", "🥈", "🥉"][i] || i + 1 + "."}</b>
        <div class="grow"><div class="ell" style="font-weight:600">${esc(r.worker)}</div><div style="background:var(--line);border-radius:4px;height:6px;margin-top:6px"><div class="bar" style="width:${num(r.total) / mx * 100}%"></div></div></div>
        <div style="text-align:right"><b>${money(r.total)}</b><div class="muted" style="font-size:11px">${r.receipts} чеків</div></div></div>`).join("")}</div>` : emptyState(ICON_CHECK, "Цього місяця ще немає продажів", "Рейтинг з'явиться після перших продажів");
      stagger(box, ".list .it");
    } catch (e) { box.innerHTML = `<div class="empty">${esc(e.text || "немає інтернету")}</div>`; }
  };
  $("[data-m]", s.el).onchange = draw; draw();
}
function settingsSheet() {
  const s = sheet(`<h2>Налаштування</h2>
    <div class="card"><h3>Тема</h3><div class="muted" style="font-size:13px">Береться з каси на ноутбуці автоматично. Зараз: <b>${esc((THEMES[themeKey] || {}).label || themeKey)}</b></div></div>
    <div class="card"><h3>Додати на головний екран</h3><div class="muted" style="font-size:13px">
      <b>iPhone:</b> у Safari кнопка «Поділитися» → «На екран „Додому“».<br><b>Android:</b> у Chrome меню ⋮ → «Додати на головний екран» / «Установити».</div></div>
    <div class="menu-list"><button data-a="wpass">${ICON.key}Пароль працівників<span class="lock">🔒 адмін</span></button>
    <button data-a="apass">${ICON.key}Пароль адміністратора<span class="lock">🔒 адмін</span></button>
    <button data-a="duty">${ICON.clip}Графік чергувань у меню<span class="lock">🔒 адмін</span></button>
    <button data-a="open">${ICON.send}НК відчинилась → у канал</button>
    <button data-a="close">${ICON.send}НК зачинилась → у канал</button>
    <button data-a="combo">${ICON.tag}Комбо дня</button>
    <button data-a="ann">${ICON.send}Оголошення в меню</button>
    <button data-a="menu">${ICON.send}Відкрити меню для семінаристів</button>
    <button data-a="sync">${ICON.sync}Оновити дані зараз</button>
    <button data-a="out" style="color:var(--danger)">${ICON.out}Вийти</button></div>
    <p class="muted" style="font-size:12px;text-align:center">${APP_VERSION} · ${outbox.length ? `у черзі ${outbox.length}` : "черга порожня"}</p>`);
  const changePass = async (admin) => {
    if (!await askAdmin(admin ? "Введіть ПОТОЧНИЙ пароль адміністратора." : "Змінити пароль працівників може лише адміністратор.")) return;
    const p1 = prompt(admin ? "Новий пароль адміністратора (від 8 символів)" : "Новий пароль працівників (від 8 символів)"); if (!p1) return;
    if (p1.length < 8) return toast("Мінімум 8 символів", "wrn");
    if (prompt("Повторіть новий пароль") !== p1) return toast("Паролі не збігаються", "wrn");
    try { await request("PUT", "/auth/v1/user", { body: { password: p1 }, admin }); toast("Пароль змінено"); }
    catch (e) { toast(e.text || e.message, "dan"); }
  };
  $$("[data-a]", s.el).forEach(b => b.onclick = async () => {
    const a = b.dataset.a;
    if (a === "wpass") changePass(false);
    if (a === "apass") changePass(true);
    if (a === "duty") { s.close(); dutySheet(); }
    if (a === "open" || a === "close") { s.close(); postStatus(a === "open"); }
    if (a === "combo") { s.close(); comboSheet(); }
    if (a === "ann") { s.close(); announceSheet(); }
    if (a === "menu") window.open(MENU_BOT_LINK, "_blank");
    if (a === "sync") { s.close(); D.version = -1; await syncOnce(true); toast(online ? "Оновлено" : "Немає інтернету", online ? "" : "wrn"); }
    if (a === "out") {
      if (outbox.length && !await confirmBox(`У черзі ще ${outbox.length} операцій без інтернету. Якщо вийти, вони відправляться після наступного входу. Вийти?`, "Вийти", true)) return;
      s.close(); logout(); showLogin();
    }
  });
}

/* оголошення вгорі меню для покупців */
async function announceSheet() {
  if (!online) return toast("Для цього потрібен інтернет", "wrn");
  let cur = "";
  try { const r = await select("settings", "select=value&key=eq.menu_announce"); if (r && r[0] && r[0].value) cur = (JSON.parse(r[0].value) || {}).text || ""; } catch (e) { }
  const s = sheet(`<h2>Оголошення в меню</h2><p class="muted" style="margin-top:0;font-size:13px">Покупці побачать його вгорі меню. Висить, доки не приберете.</p>
    <textarea data-t rows="3" maxlength="300" placeholder="Напр.: Завтра НК зачинена. Привезли нову каву!">${esc(cur)}</textarea>
    <button class="btn pri full" style="margin-top:14px" data-go>Зберегти</button>
    ${cur ? `<button class="btn dan full" style="margin-top:8px" data-rm>Прибрати оголошення</button>` : ""}`);
  const go = async text => {
    s.close();
    if (!await askWorker("Оголошення в меню - підтвердіть паролем працівника.")) return;
    try { await rpc("nk_set_announce", { p_text: text }); toast(text ? "Оголошення в меню оновлено" : "Оголошення прибрано"); }
    catch (e) { toast(/nk_set_announce|function/i.test(e.text || "") ? "Спершу запустіть 15_ogoloshennia.sql у Supabase" : (e.text || "Немає інтернету"), "wrn"); }
  };
  $("[data-go]", s.el).onclick = () => go($("textarea[data-t]", s.el).value.trim());
  const rm = $("[data-rm]", s.el); if (rm) rm.onclick = () => go("");
}

const DAYS = ["Понеділок", "Вівторок", "Середа", "Четвер", "П'ятниця", "Субота", "Неділя"];
function dutyPeople(d) {
  if (!d) return [];
  if (Array.isArray(d.people)) return d.people.slice(0, 2);
  const ns = String(d.name || "").split("/").map(x => x.trim()), ps = String(d.phone || "").split("/").map(x => x.trim()), out = [];
  for (let k = 0; k < Math.max(ns.length, ps.length); k++) if (ns[k] || ps[k]) out.push({ name: ns[k] || "", phone: ps[k] || "" });
  return out.slice(0, 2);
}
async function dutySheet() {
  if (!await askAdmin("Графік у меню змінює лише адміністратор.")) return;
  let rows;
  try { rows = await select("settings", "select=key,value&key=in.(menu_duty,menu_note,menu_url)"); } catch (e) { return toast(e.text || "Немає інтернету", "dan"); }
  const got = Object.fromEntries(rows.map(r => [r.key, r.value || ""]));
  let duty = []; try { duty = JSON.parse(got.menu_duty || "[]"); } catch (e) { }
  const by = {}; duty.forEach(d => { if (d && Number.isInteger(d.day)) by[d.day] = d; });
  const s = sheet(`<h2>Графік чергувань</h2><p class="muted" style="margin-top:0;font-size:13px">Порожній день - у меню «зачинено». Другий черговий - необов'язково.</p>
    ${DAYS.map((n, i) => { const d = by[i] || {}, pp = dutyPeople(d); while (pp.length < 2) pp.push({ name: "", phone: "" });
      return `<div class="card" style="padding:10px 12px"><div class="row"><b class="grow">${n}</b><input data-t="${i}" value="${esc(d.time || "")}" placeholder="19:00–20:30" style="width:140px;padding:8px"></div>
      ${pp.map((p, k) => `<div class="row" style="margin-top:6px"><input data-n="${i}-${k}" value="${esc(p.name)}" placeholder="Черговий ${k + 1}" style="padding:8px">
      <input data-p="${i}-${k}" value="${esc(p.phone)}" placeholder="+380…" inputmode="tel" style="padding:8px;width:150px;flex:none"></div>`).join("")}</div>`; }).join("")}
    <label class="f">Примітка під графіком</label><input data-note value="${esc(got.menu_note || "")}">
    <button class="btn pri full" style="margin-top:14px" data-go>Зберегти</button>`);
  $("[data-go]", s.el).onclick = async () => {
    const out = [];
    for (let i = 0; i < 7; i++) {
      const t = $(`[data-t="${i}"]`, s.el).value.trim();
      const people = [0, 1].map(k => ({ name: $(`[data-n="${i}-${k}"]`, s.el).value.trim(), phone: $(`[data-p="${i}-${k}"]`, s.el).value.trim() })).filter(p => p.name || p.phone);
      if (t || people.length) out.push({ day: i, time: t, people });
    }
    s.close();
    for (const [k, v] of [["menu_duty", JSON.stringify(out)], ["menu_note", $("[data-note]", s.el).value.trim()]])
      if (!await adminCall("nk_set_setting", { p_key: k, p_value: v }, "Графік у меню змінює лише адміністратор.")) return;
    toast("Збережено - меню покаже за кілька секунд");
  };
}

/* гірлянда з теплими вогниками (Миколаївська тема) */
/* зимова тема: вулична гірлянда з теплими лампочками (дріт провисає між «стовпчиками», лампочки висять на коротких підвісах) */
function winterGarland(host, on) {
  if (!host) return;
  let g = host.querySelector(":scope > .wg");
  if (!on) { if (g) g.remove(); return; }
  if (!g) { g = document.createElement("div"); g.className = "wg"; g.setAttribute("aria-hidden", "true"); host.prepend(g); }
  const w = host.clientWidth;
  if (!w || +g.dataset.gw === w) return;
  g.dataset.gw = w;
  const n = Math.max(2, Math.round(w / 130)), seg = w / n, sag = 7, per = 4;
  let wire = "M0 2", drops = "", bulbs = "";
  for (let i = 0; i < n; i++) {
    const x0 = i * seg;
    wire += ` Q ${(x0 + seg / 2).toFixed(1)} ${2 + sag * 2} ${(x0 + seg).toFixed(1)} 2`;
    for (let k = 0; k < per; k++) {
      const t = (k + 0.5) / per, x = x0 + seg * t, y = 2 + 4 * t * (1 - t) * sag, len = 4 + (k % 2) * 3;
      drops += `M${x.toFixed(1)} ${y.toFixed(1)}v${len}`;
      bulbs += `<i style="left:${(x - 4).toFixed(1)}px;top:${(y + len - 1).toFixed(1)}px;animation-delay:${(Math.random() * 3.2).toFixed(2)}s"></i>`;
    }
  }
  g.innerHTML = `<svg viewBox="0 0 ${w} 28" preserveAspectRatio="none"><path d="${wire}" fill="none" stroke="#2a221c" stroke-width="1.4"/>` +
    `<path d="${drops}" stroke="#2a221c" stroke-width="1.2"/></svg>${bulbs}`;
}
addEventListener("resize", () => winterGarland(document.querySelector("#app header"), themeKey === "christmas"));
function nkGarland(host, on) {
  if (!host) return;
  let g = host.querySelector(":scope > .garland");
  if (!on) { if (g) g.remove(); return; }
  if (!g) { g = document.createElement("div"); g.className = "garland"; g.setAttribute("aria-hidden", "true"); host.prepend(g); }
  const w = host.clientWidth;
  if (!w || +g.dataset.gw === w) return;
  g.dataset.gw = w;
  const n = Math.max(2, Math.round(w / 120)), seg = w / n, sag = 9, cols = ["#ffcf8a", "#ffb36b", "#ffe6b8", "#ff9f6b", "#f6d38f"];
  let path = "M0 3", bulbs = "", c = 0;
  for (let i = 0; i < n; i++) {
    const x0 = i * seg;
    path += ` Q ${x0 + seg / 2} ${3 + sag * 2} ${x0 + seg} 3`;
    for (let k = 1; k <= 3; k++) {
      const t = k / 4, x = x0 + seg * t, y = 3 + 4 * t * (1 - t) * sag;
      bulbs += `<i style="left:${(x - 3.5).toFixed(1)}px;top:${(y + 3).toFixed(1)}px;--c:${cols[c++ % cols.length]};animation-delay:${(Math.random() * 2.6).toFixed(2)}s"></i>`;
    }
  }
  g.innerHTML = `<svg viewBox="0 0 ${w} 36" preserveAspectRatio="none"><path d="${path}" fill="none" stroke="#3b2a1f" stroke-width="1.6"/></svg>${bulbs}`;
}

/* ============================================================ шапка дня й святкові ефекти */
const MONTHS_NOM = ["січень", "лютий", "березень", "квітень", "травень", "червень", "липень", "серпень", "вересень", "жовтень", "листопад", "грудень"];
function monthLabel(m) {                       // «2026-12» -> «грудень 2026»
  const x = /^(\d{4})-(\d{2})/.exec(String(m || ""));
  return x ? `${MONTHS_NOM[+x[2] - 1]} ${x[1]}` : (m || "");
}
const MONTHS_GEN = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
const WD_FULL = ["неділя", "понеділок", "вівторок", "середа", "четвер", "п'ятниця", "субота"];
function nicholasGreet() {
  const d = new Date(), today = new Date(d.getFullYear(), d.getMonth(), d.getDate()), n = Math.round((new Date(d.getFullYear(), 11, 6) - today) / 864e5);
  return n === 0 ? "🎁 З Днем святого Миколая!" : n === 1 ? "✨ Завтра - День святого Миколая" :
    n > 1 && n < 10 ? `✨ До Дня святого Миколая - ${n} ${n < 5 ? "дні" : "днів"}` : "✨ Святковий час святого Миколая";
}
function renderHero() {
  const el = document.getElementById("hero"); if (!el) return;
  const d = new Date(), today = (d.getDay() + 6) % 7;
  const key = themeKey + d.toDateString() + JSON.stringify(D.duty || []);
  if (el.dataset.k === key) return;
  el.dataset.k = key;
  const duty = (D.duty || []).find(x => x && x.day === today);
  const pp = duty ? dutyPeople(duty).map(p => p.name).filter(Boolean) : [];
  const fest = false;
  el.innerHTML = `${fest ? `<div class="art" style="background-image:url(fest/${themeKey}_header.png)"></div>` : ""}
    <div class="t"><div class="d">${d.getDate()} ${MONTHS_GEN[d.getMonth()]}, ${WD_FULL[d.getDay()]}</div>
    <div class="s">${pp.length ? `Сьогодні чергує: <b>${esc(pp.join(", "))}</b>${duty.time ? ` · ${esc(duty.time)}` : ""}` : ""}</div></div>
    ${fest && themeKey !== "nicholas" ? Array.from({ length: 9 }, (_, i) => `<i class="spark" style="left:${48 + Math.random() * 50}%;top:${10 + Math.random() * 70}%;animation-delay:${(i * .37).toFixed(2)}s"></i>`).join("") : ""}`;
  nkGarland(el, themeKey === "nicholas");
}
/* ---------- святкові ефекти: сніжинки, подарунки, іскри (спільне для меню й каси) ---------- */
const NKFX = (() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let cv = null, ctx = null, W = 0, H = 0, dpr = 1, raf = null, mode = null;
  let flakes = [], gifts = [], parts = [], sprites = [], nextGift = 0, last = 0;
  const api = { onGift: null };

  function size() {
    if (!cv) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
    ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  // сніжинка-кристал: шість променів із гілочками, малюємо раз і далі лише копіюємо
  function crystal(r) {
    const s = Math.ceil(r * 2 + 6), c = document.createElement("canvas");
    c.width = c.height = s * dpr;
    const g = c.getContext("2d");
    g.scale(dpr, dpr); g.translate(s / 2, s / 2);
    g.lineCap = "round"; g.lineJoin = "round";
    const lw = Math.max(0.8, r * 0.13);
    const arms = () => {
      for (let k = 0; k < 6; k++) {
        g.save(); g.rotate(k * Math.PI / 3);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r);
        for (const [p, l] of [[0.45, 0.32], [0.72, 0.24]]) {
          g.moveTo(0, -r * p); g.lineTo(-r * l, -r * p - r * l * 0.9);
          g.moveTo(0, -r * p); g.lineTo(r * l, -r * p - r * l * 0.9);
        }
        g.stroke(); g.restore();
      }
    };
    // темний контур - щоб сніжинку було видно й на білих фото товарів
    g.strokeStyle = "rgba(60,30,15,.7)"; g.lineWidth = lw + 1.6; arms();
    g.beginPath(); g.arc(0, 0, Math.max(0.8, r * 0.16) + 0.8, 0, 6.283); g.fillStyle = "rgba(60,30,15,.7)"; g.fill();
    g.shadowColor = "rgba(255,225,180,.8)"; g.shadowBlur = Math.max(1.5, r * 0.3);
    g.strokeStyle = "rgba(255,255,255,.97)"; g.lineWidth = lw; arms();
    g.beginPath(); g.arc(0, 0, Math.max(0.8, r * 0.16), 0, 6.283); g.fillStyle = "#fff"; g.fill();
    return { c, s };
  }
  function seed() {
    sprites = [3, 4.5, 6, 8].map(crystal);
    flakes = [];
    const n = Math.round(Math.min(mode === "nicholas" ? 60 : 70, W * H / 13000));
    for (let i = 0; i < n; i++) flakes.push(newFlake(Math.random() * H));
  }
  function newFlake(y) {
    const t = Math.random();
    if (mode !== "nicholas" || t < 0.45) {            // далекий план: дрібні крапки
      return { dot: true, x: Math.random() * W, y, r: 0.7 + Math.random() * 1.6, vy: 0.25 + Math.random() * 0.45,
               w: Math.random() * 6.3, o: 0.25 + Math.random() * 0.5 };
    }
    const near = t > 0.9;                              // ближній план: великі, швидші
    const sp = near ? 2 + (Math.random() < 0.5 ? 1 : 0) : Math.floor(Math.random() * 2);
    return { dot: false, sp, x: Math.random() * W, y, vy: (near ? 0.9 : 0.45) + Math.random() * 0.5,
             w: Math.random() * 6.3, rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.02,
             o: near ? 0.75 + Math.random() * 0.2 : 0.5 + Math.random() * 0.35 };
  }
  // подарунки в крафтовому папері зі шпагатом (і кілька - у приглушеному журавлинному та шавлієвому)
  const GIFT_COLS = [["#c49a6c", "#f1e5cf"], ["#c49a6c", "#9e4a40"], ["#b88d60", "#f1e5cf"], ["#9e4a40", "#f1e5cf"], ["#7f8f6e", "#f1e5cf"]];
  function spawnGift() {
    const [box, rib] = GIFT_COLS[Math.floor(Math.random() * GIFT_COLS.length)];
    const s = 26 + Math.random() * 12;
    gifts.push({ x: 30 + Math.random() * (W - 60), y: -50, s, vy: 0.9 + Math.random() * 0.5, w: Math.random() * 6.3,
                 rot: (Math.random() - 0.5) * 0.4, box, rib });
  }
  function drawGift(g) {
    const s = g.s, h = s * 0.8;
    ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.rot + Math.sin(g.w) * 0.18);
    ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
    const rr = (x, y, w, hh, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r);
      ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
    ctx.fillStyle = g.box; rr(-s / 2, -h / 2 + s * 0.12, s, h, s * 0.12); ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "rgba(255,255,255,.16)"; rr(-s / 2, -h / 2 + s * 0.12, s, h * 0.35, s * 0.12); ctx.fill();
    ctx.fillStyle = g.box; ctx.filter = "brightness(1.15)"; rr(-s * 0.56, -h / 2, s * 1.12, s * 0.26, s * 0.08); ctx.fill(); ctx.filter = "none";
    // шпагат: дві тонкі нитки навхрест і бантик-петельки
    ctx.strokeStyle = g.rib; ctx.lineWidth = Math.max(1, s * 0.035); ctx.lineCap = "round";
    ctx.beginPath();
    for (const dx of [-s * 0.04, s * 0.04]) { ctx.moveTo(dx, -h / 2); ctx.lineTo(dx, h / 2 + s * 0.12); }
    for (const dy of [-s * 0.04, s * 0.04]) { ctx.moveTo(-s / 2, dy + s * 0.12); ctx.lineTo(s / 2, dy + s * 0.12); }
    ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-s * 0.12, -h / 2 - s * 0.07, s * 0.13, s * 0.08, -0.4, 0, 6.283);
    ctx.moveTo(s * 0.25, -h / 2 - s * 0.07); ctx.ellipse(s * 0.12, -h / 2 - s * 0.07, s * 0.13, s * 0.08, 0.4, 0, 6.283); ctx.stroke();
    // гілочка ялини
    ctx.strokeStyle = "#5f7a55"; ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const x = s * 0.05 + k * s * 0.06, y = -h / 2 - k * s * 0.025;
      ctx.moveTo(x, y); ctx.lineTo(x + s * 0.03, y - s * 0.06); ctx.moveTo(x, y); ctx.lineTo(x + s * 0.04, y + s * 0.04);
    }
    ctx.stroke();
    ctx.restore();
  }
  function burst(x, y, cols) {
    if (reduce || !ctx) return;
    cols = cols || ["#f3c86b", "#ffffff", "#ffd98a"];
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * 6.283, v = 2 + Math.random() * 5;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2.5, r: 1.6 + Math.random() * 2.6, t: Math.random() * 0.15,
                   c: cols[i % cols.length], star: i % 3 === 0 });
    }
    kick();
  }
  function loop(ts) {
    raf = null;
    if (!ctx) return;
    const dt = Math.min(3, last ? (ts - last) / 16.7 : 1); last = ts;
    ctx.clearRect(0, 0, W, H);
    if (mode && !document.hidden) {
      for (const f of flakes) {
        f.y += f.vy * dt; f.w += 0.012 * dt; f.x += Math.sin(f.w) * 0.35 * dt;
        if (f.y > H + 12) Object.assign(f, newFlake(-12));
        ctx.globalAlpha = f.o;
        if (f.dot) {
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fillStyle = "#fff"; ctx.fill();
          if (mode === "nicholas") { ctx.lineWidth = 0.8; ctx.strokeStyle = "rgba(60,30,15,.55)"; ctx.stroke(); }
        }
        else {
          f.rot += f.vr * dt;
          const { c, s } = sprites[f.sp];
          ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.drawImage(c, -s / 2, -s / 2, s, s); ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      if (mode === "nicholas") {
        if (!nextGift) nextGift = ts + 6000 + Math.random() * 8000;
        if (ts > nextGift && gifts.length < 2) { spawnGift(); nextGift = ts + 16000 + Math.random() * 22000; }
        gifts = gifts.filter(g => g.y < H + 60);
        for (const g of gifts) { g.y += g.vy * dt; g.w += 0.03 * dt; g.x += Math.sin(g.w) * 0.6 * dt; drawGift(g); }
      }
    }
    parts = parts.filter(p => p.t < 1);
    for (const p of parts) {
      p.t += 0.022 * dt; p.vy += 0.16 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = Math.max(0, 1 - p.t); ctx.fillStyle = p.c;
      if (p.star) { ctx.font = `${p.r * 4}px serif`; ctx.fillText("✦", p.x, p.y); }
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    if (mode || parts.length) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf) { last = 0; raf = requestAnimationFrame(loop); } }
  // натиснули на подарунок — він розкривається іскрами (на кнопки й товари не впливає)
  addEventListener("pointerdown", e => {
    if (mode !== "nicholas") return;
    const g = gifts.find(g => Math.abs(e.clientX - g.x) < g.s * 0.8 && Math.abs(e.clientY - g.y) < g.s * 0.8);
    if (!g) return;
    gifts = gifts.filter(x => x !== g);
    burst(g.x, g.y, [g.box, g.rib, "#ffffff"]);
    if (api.onGift) api.onGift();
  }, { passive: true });
  addEventListener("resize", () => { size(); if (mode) seed(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && mode) kick(); });

  api.init = canvas => { cv = canvas; size(); if (mode) { seed(); kick(); } };
  api.mode = m => {
    m = reduce ? null : m;
    if (m === mode) return;
    mode = m; gifts = []; nextGift = 0;
    if (!ctx) size();
    if (mode) seed(); else if (ctx) ctx.clearRect(0, 0, W, H);
    kick();
  };
  api.burst = burst;
  api.gift = () => { if (mode === "nicholas") { spawnGift(); gifts[gifts.length - 1].y = 120 + Math.random() * 200; } };
  api.size = () => ({ W, H });
  return api;
})();
const FX = {
  _init: false,
  sync() {
    if (!FX._init) { const c = document.getElementById("fx"); if (!c) return; NKFX.init(c); FX._init = true; }
    NKFX.mode(SNOWY.has(themeKey) ? (themeKey === "nicholas" ? "nicholas" : "snow") : null);
  },
  burst() { const { W, H } = NKFX.size(); NKFX.burst(W / 2, H * 0.44); }
};

/* ============================================================ іконки */
const sv = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICON = {
  pos: sv('<path d="M3 7h18l-2 11H5z"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/>'),
  box: sv('<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
  people: sv('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>'),
  more: sv('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
  tag: sv('<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
  clip: sv('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 11h6M9 15h4"/>'),
  percent: sv('<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>'),
  sort: sv('<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>'),
  send: sv('<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>'),
  cash: sv('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>'),
  chart: sv('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>'),
  list: sv('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  trophy: sv('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  gear: sv('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  out: sv('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
  in: sv('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l-5-5 5-5M5 12h12"/>'),
  x: sv('<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>'),
  lock: sv('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  key: sv('<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9-9M17 6l3 3"/>'),
  sync: sv('<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5"/>'),
};

/* ============================================================ запуск */
function showLogin() {
  $("#login").classList.remove("hidden");
  $("#app").classList.add("hidden");
  const d = new Date();
  $("#login-day").textContent = `${d.getDate()} ${["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"][d.getMonth()]}`;
  setTimeout(() => $("#login-pw").focus(), 300);
}
function showApp() {
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  renderAll();
  requestAnimationFrame(() => moveInd());
  syncOnce(true);
}
function init() {
  applyTheme(D.theme || "warm");
  $("#nav-pos").innerHTML = ICON.pos + "Каса";
  $("#nav-items").innerHTML = ICON.box + "Товари";
  $("#nav-debts").innerHTML = ICON.people + "Борги";
  $("#nav-more").innerHTML = ICON.more + "Ще";
  $$("nav.tabs button").forEach(b => b.onclick = () => switchTab(b.dataset.t));
  addEventListener("resize", () => moveInd());
  $("#cartbar").onclick = openCart;
  let qt;
  $("#pos-q").oninput = e => {
    POS.query = e.target.value; clearTimeout(qt); $("#pos-x").classList.toggle("hidden", !POS.query);
    qt = setTimeout(() => {
      const code = POS.query.trim();
      const hit = /^\d{6,}$/.test(code) && D.items.find(i => i.barcode === code);
      if (hit) { addToCart(hit.name); POS.query = ""; e.target.value = ""; }
      renderPos();
    }, 150);
  };
  $("#pos-x").onclick = () => { POS.query = ""; $("#pos-q").value = ""; $("#pos-x").classList.add("hidden"); renderPos(); };
  $("#it-q").oninput = e => { IT.query = e.target.value; clearTimeout(qt); qt = setTimeout(renderItems, 150); };
  $("#it-recv").onclick = receiveGoods;
  $("#it-new").onclick = () => editItem(null);
  $("#it-more").onclick = itemsMenu;
  $("#login-form").onsubmit = async e => {
    e.preventDefault();
    const err = $("#login-err"); err.innerHTML = '<span class="spin"></span>';
    try { await login($("#login-pw").value); $("#login-pw").value = ""; err.textContent = ""; S.workerOkUntil = Date.now() + 5 * 60000; showApp(); }
    catch (ex) { err.textContent = ex.text || "Немає інтернету"; }
  };
  addEventListener("online", () => { online = true; syncOnce(); });
  addEventListener("offline", () => { online = false; renderHeader(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncOnce(); });
  setInterval(() => { if (!document.hidden) syncOnce(); }, POLL_MS);
  renderHero(); FX.sync();
  if (S.session) showApp(); else showLogin();
  if ("serviceWorker" in navigator) {
    // коли на GitHub з'явилась нова версія - один раз тихо перезавантажити сторінку
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => {
      document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => { }); });
    }).catch(() => { });
  }
}
init();

addEventListener("resize", () => nkGarland(document.getElementById("hero"), themeKey === "nicholas"));
