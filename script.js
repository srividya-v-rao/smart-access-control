/* =====================================================
   Smart Access Control - script.js (Cloudflare Global)
   ===================================================== */

/* ---------- 1. CONFIG ---------- */
const CONFIG = {
  DEMO_MODE: false,
  DEFAULT_PI_URL: "https://liabilities-opening-deployment-hamburg.trycloudflare.com",
  API_TOKEN: "",

  AUTH_USER: "smartaccess",
  AUTH_PASS: "mini1008",

  STORAGE_KEY_AUTH: "sac_auth_v1",
  STORAGE_KEY_HISTORY: "sac_history_v1",
  STORAGE_KEY_DOOR: "sac_door_v1",
  STORAGE_KEY_URL: "sac_pi_url_v1",
  MAX_HISTORY: 50,
};

function getPiUrl() {
  const saved = safeGet(CONFIG.STORAGE_KEY_URL, "");
  return (saved || CONFIG.DEFAULT_PI_URL).replace(/\/+$/, "");
}

/* ---------- 2. GLOBAL DEVICE API LAYER ---------- */
const DeviceAPI = {
  online: false,

  async fetchStatus() {
    if (CONFIG.DEMO_MODE) {
      await delay(400);
      this.online = true;
      return { ok: true, relay: "OFF", door: "CLOSED" };
    }
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${getPiUrl()}/status`, {
        headers: authHeaders(),
        signal: controller.signal,
      });
      clearTimeout(id);
      if (!res.ok) throw new Error("Offline");
      const data = await res.json();
      this.online = true;
      return { ok: true, ...data };
    } catch (e) {
      this.online = false;
      return { ok: false };
    }
  },

  async openDoor() {
    if (CONFIG.DEMO_MODE) {
      await delay(500);
      return { ok: true };
    }
    const res = await fetch(`${getPiUrl()}/unlock`, {
      method: "POST",
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error("Pi rejected unlock command");
    return { ok: true };
  },

  async lockDoor() {
    if (CONFIG.DEMO_MODE) {
      await delay(500);
      return { ok: true };
    }
    const res = await fetch(`${getPiUrl()}/lock`, {
      method: "POST",
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error("Pi rejected lock command");
    return { ok: true };
  },
};

/* ---------- 3. HELPERS ---------- */
const $ = (id) => document.getElementById(id);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

function authHeaders() {
  const headers = { "Content-Type": "application/json" };
  if (CONFIG.API_TOKEN) {
    headers["Authorization"] = "Bearer " + CONFIG.API_TOKEN;
  }
  return headers;
}

function safeGet(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) {
    return fallback;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    /* ignore */
  }
}

function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ---------- 4. AUTH GATE ---------- */
function isAuthenticated() {
  return safeGet(CONFIG.STORAGE_KEY_AUTH, false) === true;
}

function updateAuthUI() {
  const authed = isAuthenticated();
  $("auth-screen").hidden = authed;
  $("main-app").hidden = !authed;
}

$("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const user = $("login-user").value.trim();
  const pass = $("login-pass").value;

  if (user === CONFIG.AUTH_USER && pass === CONFIG.AUTH_PASS) {
    safeSet(CONFIG.STORAGE_KEY_AUTH, true);
    $("login-error").hidden = true;
    $("login-form").reset();
    updateAuthUI();
    syncFromPi();
    toast("Signed in — global access active", "success");
  } else {
    $("login-error").hidden = false;
  }
});

$("logout-btn").addEventListener("click", () => {
  if (confirm("Sign out on this device? You will need the username and password to sign back in.")) {
    safeSet(CONFIG.STORAGE_KEY_AUTH, false);
    updateAuthUI();
  }
});

/* ---------- 5. STATE ---------- */
let doorLocked = safeGet(CONFIG.STORAGE_KEY_DOOR, true);
let history = safeGet(CONFIG.STORAGE_KEY_HISTORY, []);
let busy = false;
let lastChecked = null;

/* ---------- 6. TOAST ---------- */
let toastTimer;
function toast(message, type = "success") {
  const t = $("toast");
  t.textContent = message;
  t.className = "toast show " + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), 2600);
}

/* ---------- 7. RENDERING ---------- */
function renderDoor() {
  $("door-card").dataset.state = doorLocked ? "locked" : "unlocked";
  $("door-status").textContent = doorLocked ? "LOCKED" : "UNLOCKED";
  $("door-sub").textContent = doorLocked ? "Your door is secure." : "Door is unlocked.";
  $("open-btn").disabled = busy || !doorLocked;
  $("lock-btn").disabled = busy || doorLocked;
}

function renderConnection() {
  const online = DeviceAPI.online;
  const label = online ? "Pi Online (Global)" : "Pi Offline";
  const modeLabel = CONFIG.DEMO_MODE ? "Demo" : "Global Live";

  $("demo-banner").hidden = !CONFIG.DEMO_MODE;
  $("home-mode").textContent = modeLabel;
  $("device-mode").textContent = modeLabel;

  $("conn-pill").className = "pill " + (online ? "pill-online" : "pill-offline");
  $("conn-pill-text").textContent = label;
  $("home-pi").textContent = online ? "Online" : "Offline";

  $("device-pill").className = "pill " + (online ? "pill-online" : "pill-offline");
  $("device-pill").innerHTML = '<span class="dot"></span>' + (online ? "Online" : "Offline");
  $("device-text").textContent = online
    ? "Connected globally to Raspberry Pi"
    : "Cannot reach Raspberry Pi";
  $("device-address").textContent = getPiUrl() || "Not configured";
  $("device-checked").textContent = lastChecked ? formatTime(lastChecked) : "\u2014";
  $("toggle-conn-btn").hidden = !CONFIG.DEMO_MODE;
}

const ICON_OPEN = '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>';
const ICON_LOCK = '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

function historyItemHtml(item) {
  const isOpen = item.type === "open";
  return `
    <li class="history-item">
      <span class="h-icon ${isOpen ? "open" : "lock"}">${isOpen ? ICON_OPEN : ICON_LOCK}</span>
      <span class="h-text">
        <strong>${isOpen ? "Door unlocked" : "Door locked"}</strong>
        <small>${escapeHtml(formatTime(item.time))} &middot; Global</small>
      </span>
    </li>`;
}

function renderHistory() {
  const list = $("history-list");
  list.innerHTML = history.map(historyItemHtml).join("");
  $("history-empty").hidden = history.length > 0;
  $("clear-btn").disabled = history.length === 0;

  $("home-recent").innerHTML = history.length
    ? history.slice(0, 3).map(historyItemHtml).join("")
    : '<li class="muted tiny">No activity yet.</li>';

  $("home-last").textContent = history.length
    ? (history[0].type === "open" ? "Unlocked" : "Locked") + " \u00b7 " + formatTime(history[0].time)
    : "None yet";
}

function renderAll() {
  renderDoor();
  renderConnection();
  renderHistory();
}

/* ---------- 8. GLOBAL SYNC & LOCK/UNLOCK ACTIONS ---------- */
async function syncFromPi() {
  const res = await DeviceAPI.fetchStatus();
  lastChecked = Date.now();
  if (res.ok && res.relay) {
    doorLocked = res.relay === "OFF";
    safeSet(CONFIG.STORAGE_KEY_DOOR, doorLocked);
  }
  renderAll();
  return res.ok;
}

function addHistory(type) {
  history.unshift({
    type,
    time: Date.now(),
  });
  history = history.slice(0, CONFIG.MAX_HISTORY);
  safeSet(CONFIG.STORAGE_KEY_HISTORY, history);
}

async function handleOpen() {
  if (busy) return;
  busy = true;
  $("open-btn").textContent = "Unlocking...";
  renderDoor();
  try {
    await DeviceAPI.openDoor();
    doorLocked = false;
    safeSet(CONFIG.STORAGE_KEY_DOOR, doorLocked);
    addHistory("open");
    toast("Door unlocked globally", "success");
  } catch (err) {
    toast(err.message, "error");
  } finally {
    busy = false;
    $("open-btn").innerHTML = ICON_OPEN + " Open Door";
    renderAll();
  }
}

async function handleLock() {
  if (busy) return;
  busy = true;
  $("lock-btn").textContent = "Locking...";
  renderDoor();
  try {
    await DeviceAPI.lockDoor();
    doorLocked = true;
    safeSet(CONFIG.STORAGE_KEY_DOOR, doorLocked);
    addHistory("lock");
    toast("Door locked globally", "success");
  } catch (err) {
    toast(err.message, "error");
  } finally {
    busy = false;
    $("lock-btn").textContent = "Lock Door";
    renderAll();
  }
}

async function handleCheck() {
  const btn = $("check-btn");
  btn.disabled = true;
  btn.textContent = "Checking...";
  try {
    const ok = await syncFromPi();
    toast(ok ? "Pi reachable globally" : "Pi not reachable", ok ? "success" : "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Check Connection";
  }
}

function handleClear() {
  if (!history.length) return;
  if (confirm("Clear all access history?")) {
    history = [];
    safeSet(CONFIG.STORAGE_KEY_HISTORY, history);
    renderHistory();
    toast("History cleared", "success");
  }
}

/* ---------- 9. NAVIGATION ---------- */
function showView(name) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  window.scrollTo({ top: 0 });
}

document.querySelectorAll("[data-view]").forEach((el) =>
  el.addEventListener("click", () => showView(el.dataset.view))
);

$("open-btn").addEventListener("click", handleOpen);
$("lock-btn").addEventListener("click", handleLock);
$("check-btn").addEventListener("click", handleCheck);
$("clear-btn").addEventListener("click", handleClear);

if ($("edit-url-btn")) {
  $("edit-url-btn").addEventListener("click", async () => {
    const current = getPiUrl();
    const next = prompt("Paste new Cloudflare URL:", current);
    if (!next || !next.trim()) return;
    safeSet(CONFIG.STORAGE_KEY_URL, next.trim().replace(/\/+$/, ""));
    renderConnection();
    toast("URL saved — checking...", "success");
    await syncFromPi();
  });
}

/* ---------- 10. START ---------- */
updateAuthUI();
renderAll();
if (isAuthenticated()) {
  syncFromPi();
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("service-worker.js").catch((e) => console.warn("SW failed", e));
  });
}
