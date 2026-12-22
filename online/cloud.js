"use strict";

// One shared URL carries the room to all three screens. No accounts or setup.
const room = new URLSearchParams(location.search).get("room") || "festival";
const suffix = "?room=" + encodeURIComponent(room);
for (const link of document.querySelectorAll("a[href]")) {
  link.search = location.search;
}

let timer, pollId = 0, heartAt = 0, lastGood = 0;

async function request(path, method = "GET", headers = {}) {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 6000);
  try {
    const sent = performance.now();
    const response = await fetch("/api/" + path + suffix, {
      method, headers, cache: "no-store", signal: controller.signal
    });
    if (!response.ok && response.status !== 409) throw new Error("Server unavailable");
    const snapshot = await response.json();
    // Estimate the return trip without comparing the clocks of different laptops.
    snapshot.elapsed += Math.min(0.25, (performance.now() - sent) / 2000);
    return snapshot;
  } finally {
    clearTimeout(deadline);
  }
}

function accept(snapshot) {
  if (state && snapshot.revision < state.revision) return;
  if (state && snapshot.revision === state.revision && state.phase === "result" &&
      snapshot.phase !== "result") return;
  lastGood = performance.now();
  receive(snapshot);
}

async function runOnline() {
  if (!state || pending || !connected || state.phase === "stopping") return;
  pending = true;
  updateButton();
  try {
    const verb = state.phase === "spinning" ? "stop" : "start";
    accept(await request(verb, "POST", {"X-Revision": String(state.revision)}));
  } catch {
    offline();
  } finally {
    pending = false;
    updateButton();
    resync();
  }
}

function resync() {
  const id = ++pollId;
  clearTimeout(timer);
  async function read() {
    let delay = 900;
    try {
      const heartbeat = screenNo && performance.now() >= heartAt;
      const next = await request(heartbeat ? "seen/" + screenNo : "state", heartbeat ? "POST" : "GET");
      if (id !== pollId) return;
      if (heartbeat) heartAt = performance.now() + 4800;
      accept(next);
      if (state.phase === "stopping") {
        const remain = Math.max(...state.times) + state.brake - state.elapsed;
        delay = Math.max(100, Math.min(900, remain * 1000 + 75));
      } else if (screenNo) {
        delay = state.phase === "spinning" ? 160 : 400;
      }
    } catch {
      if (id === pollId && (!lastGood || performance.now() - lastGood > 3000)) offline();
      delay = 950;
    }
    if (id === pollId) timer = setTimeout(read, delay);
  }
  read();
}

function pausePolling() {
  ++pollId;
  clearTimeout(timer);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) resync();
});

window.slotCloud = { command: runOnline, connect: resync, pause: pausePolling };
