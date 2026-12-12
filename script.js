const DEFAULT_DEVICE_URL = "https://debug-pop-coal-revelation.trycloudflare.com";
const STORAGE_KEY_URL = "smartdoor_device_url";
const POLL_INTERVAL_MS = 3000;

let deviceUrl = (localStorage.getItem(STORAGE_KEY_URL) || DEFAULT_DEVICE_URL).replace(/\/+$/, "");
let isBusy = false;

function $(selector) {
  return document.querySelector(selector);
}

function setText(selectors, text) {
  for (const sel of selectors) {
    const el = $(sel);
    if (el) el.textContent = text;
  }
}

function setBadgeState(isOnline, isUnlocked) {
  const connEl = $("#connection-status, #conn-status, .connection-status");
  if (connEl) {
    connEl.textContent = isOnline ? "ONLINE" : "OFFLINE";
    connEl.classList.toggle("online", isOnline);
    connEl.classList.toggle("offline", !isOnline);
  }

  const lockEl = $("#lock-status, #relay-status, .lock-status");
  if (lockEl) {
    lockEl.textContent = isUnlocked ? "UNLOCKED" : "LOCKED";
    lockEl.classList.toggle("unlocked", isUnlocked);
    lockEl.classList.toggle("locked", !isUnlocked);
  }
}

async function apiRequest(endpoint, method = "GET", bodyObj = null) {
  const url = `${deviceUrl}${endpoint}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  const options = {
    method,
    mode: "cors",
    cache: "no-store",
    headers: {
      "Accept": "application/json",
    },
    signal: controller.signal,
  };

  if (bodyObj !== null) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(bodyObj);
  }

  try {
    const response = await fetch(url, options);
    clearTimeout(timeoutId);

    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.includes("application/json")) {
      throw new Error(`HTTP ${response.status} (Tunnel offline or warming up)`);
    }

    return await response.json();
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

async function fetchDoorStatus() {
  try {
    const data = await apiRequest("/status", "GET");
    const isUnlocked = data.relay === "ON" || data.status === "UNLOCKED";

    setBadgeState(true, isUnlocked);
    setText(["#door-state", "#door-status", ".door-state"], data.door || "CLOSED");
    setText(["#system-status", ".system-status"], data.status || "STANDBY");
    setText(["#last-event", ".last-event"], data.last_event || "Ready");
    setText(["#active-url", "#device-url-display", ".device-url"], deviceUrl);

    if (Array.isArray(data.people)) {
      setText(["#enrolled-people", ".enrolled-people"], data.people.length ? data.people.join(", ") : "None");
    }

    return data;
  } catch (err) {
    setBadgeState(false, false);
    setText(["#system-status", ".system-status"], "OFFLINE");
    return null;
  }
}

function setButtonsDisabled(disabled) {
  document.querySelectorAll("#btn-unlock, #btn-lock, .btn-unlock, .btn-lock").forEach((btn) => {
    btn.disabled = disabled;
  });
}

async function unlockDoor() {
  if (isBusy) return;
  isBusy = true;
  setButtonsDisabled(true);

  try {
    const res = await apiRequest("/unlock", "POST", { source: "WEB_APP" });
    if (res && res.ok) {
      setBadgeState(true, true);
      setText(["#system-status", ".system-status"], "UNLOCKED");
      setText(["#last-event", ".last-event"], "Unlocked remotely via App");
    }
  } catch (err) {
    alert(`Failed to unlock door: ${err.message}`);
  } finally {
    isBusy = false;
    setButtonsDisabled(false);
    setTimeout(fetchDoorStatus, 400);
  }
}

async function lockDoor() {
  if (isBusy) return;
  isBusy = true;
  setButtonsDisabled(true);

  try {
    const res = await apiRequest("/lock", "POST", { source: "WEB_APP" });
    if (res && res.ok) {
      setBadgeState(true, false);
      setText(["#system-status", ".system-status"], "STANDBY");
      setText(["#last-event", ".last-event"], "Locked remotely via App");
    }
  } catch (err) {
    alert(`Failed to lock door: ${err.message}`);
  } finally {
    isBusy = false;
    setButtonsDisabled(false);
    setTimeout(fetchDoorStatus, 400);
  }
}

function changeDeviceUrl(newUrlInput) {
  const raw = typeof newUrlInput === "string" && newUrlInput.trim()
    ? newUrlInput
    : prompt("Enter Raspberry Pi Cloudflare URL:", deviceUrl);

  if (!raw) return;

  const cleaned = raw.trim().replace(/\/+$/, "");
  if (!cleaned.startsWith("http://") && !cleaned.startsWith("https://")) {
    alert("URL must start with https:// or http://");
    return;
  }

  deviceUrl = cleaned;
  localStorage.setItem(STORAGE_KEY_URL, deviceUrl);
  setText(["#active-url", "#device-url-display", ".device-url"], deviceUrl);
  fetchDoorStatus();
}

document.addEventListener("DOMContentLoaded", () => {
  setText(["#active-url", "#device-url-display", ".device-url"], deviceUrl);

  const unlockBtn = $("#btn-unlock, .btn-unlock");
  if (unlockBtn) unlockBtn.addEventListener("click", unlockDoor);

  const lockBtn = $("#btn-lock, .btn-lock");
  if (lockBtn) lockBtn.addEventListener("click", lockDoor);

  const changeUrlBtn = $("#btn-change-url, .btn-change-url");
  if (changeUrlBtn) {
    changeUrlBtn.addEventListener("click", () => {
      const inputEl = $("#url-input, .url-input");
      changeDeviceUrl(inputEl ? inputEl.value : null);
    });
  }

  const checkBtn = $("#btn-check-connection, .btn-check-connection");
  if (checkBtn) checkBtn.addEventListener("click", fetchDoorStatus);

  fetchDoorStatus();
  setInterval(fetchDoorStatus, POLL_INTERVAL_MS);
});

window.unlockDoor = unlockDoor;
window.lockDoor = lockDoor;
window.changeDeviceUrl = changeDeviceUrl;
window.fetchDoorStatus = fetchDoorStatus;
