"use strict";

const screenNo = Number(location.pathname.slice(1)); // 0 = controller, 1–3 = reels
const index = screenNo - 1;
const action = document.querySelector("#action");
const keys = [...document.querySelectorAll(".keys a")];
const statusLine = document.querySelector("#status");
const notice = document.querySelector(".notice");
const reel = document.querySelector(".reel");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const cells = [];
let state, events, watchdog, frame, startTime;
let connected = false;
let pending = false;

function warn(message = "") {
  notice.textContent = message;
  notice.hidden = !message;
}

function updateButton() {
  if (!action) return;
  const phase = state?.phase;
  action.disabled = !connected || pending || phase === "stopping";
  action.querySelector("strong").textContent =
    phase === "spinning" ? "정지" : phase === "stopping" ? "정지 중" : "작동";
}

async function command() {
  if (window.slotCloud) return window.slotCloud.command();
  if (action.disabled || !state) return;
  const verb = state.phase === "spinning" ? "stop" : "start";
  pending = true;
  updateButton();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 4000);
  try {
    const response = await fetch("/" + verb, {
      method: "POST",
      headers: { "X-Game": state.instance, "X-Revision": String(state.revision) },
      signal: abort.signal,
    });
    if (response.status === 403) {
      warn("조작 노트북에서 127.0.0.1 주소로 접속하세요.");
    } else if (response.status === 500) {
      warn("결과 규칙을 확인하세요. 서버 창에 오류가 표시됩니다.");
    } else if (!response.ok && response.status !== 409) {
      throw new Error("command failed");
    }
  } catch {
    warn("명령을 확인하지 못했습니다. 서버에 다시 연결합니다.");
    connect();
  } finally {
    clearTimeout(timer);
    pending = false;
    updateButton();
  }
}

function setupController() {
  action.addEventListener("click", command);
  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat) command();
  });
}

function setupReel() {
  document.title = screenNo + "번 화면 · LUCKY SLOT";
  document.querySelector("#screen-title").textContent = screenNo + "번 화면";
  const wheel = document.querySelector("#wheel");
  for (let n = 0; n < 10; n++) {
    const cell = document.createElement("div");
    cell.className = "cell";
    const image = new Image();
    image.alt = String(n);
    image.onerror = () => {
      const fallback = document.createElement("strong");
      fallback.textContent = String(n);
      cell.replaceChildren(fallback);
    };
    image.src = "/digit/" + n;
    cell.append(image);
    wheel.append(cell);
    cells.push(cell);
  }
  const fullscreen = document.querySelector("#fullscreen");
  fullscreen.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      warn("브라우저에서 F11 키로 전체 화면을 켜세요.");
      setTimeout(() => { if (connected) warn(); }, 4000);
    }
  });
  document.addEventListener("fullscreenchange", () => {
    const on = Boolean(document.fullscreenElement);
    fullscreen.title = on ? "전체 화면 종료" : "전체 화면";
    fullscreen.setAttribute("aria-label", fullscreen.title);
    fullscreen.querySelector("path").setAttribute("d", on
      ? "M9 3v6H3m18 0h-6V3M9 21v-6H3m18 0h-6v6"
      : "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6");
  });
}

// Position is in digit heights. Both sides of the stop command have the same
// position and velocity. Select the nearest whole turns ending on the target.
function positionAt(elapsed, game, i) {
  const speed = 14 + i;
  const origin = game.initial[i];
  if (game.phase === "ready") return origin;
  if (game.phase === "spinning" || elapsed < game.brake) return origin + speed * elapsed;
  const seconds = game.times[i];
  const t = (elapsed - game.brake) / seconds;
  const target = game.target[i];
  if (game.phase === "result" || t >= 1) return target;
  const start = origin + speed * game.brake;
  const end = target + 10 * Math.round((start + speed * seconds / 2 - target) / 10);
  const distance = end - start;
  const power = speed * seconds / distance;
  return end - distance * Math.pow(1 - t, power);
}

function renderReel() {
  const elapsed = Math.max(0, (performance.now() - startTime) / 1000);
  const moving = state.phase === "spinning" ||
    (state.phase === "stopping" && elapsed < state.brake + state.times[index]);
  // With reduced motion, use discrete updates instead of scrolling.
  const sample = reduced.matches && moving ? Math.floor(elapsed * 5) / 5 : elapsed;
  let pos = positionAt(sample, state, index);
  if (reduced.matches) pos = Math.round(pos);
  for (let n = 0; n < cells.length; n++) {
    const offset = (pos - n + 15) % 10 - 5;
    const visible = Math.abs(offset) < 1.001;
    const cell = cells[n];
    if (visible) cell.style.transform = "translateY(" + (100 * offset) + "%)";
    cell.style.visibility = visible ? "visible" : "hidden";
  }
  if (moving) {
    frame = requestAnimationFrame(renderReel);
  } else {
    reel.setAttribute("aria-label", "숫자 " + Math.round(pos) % 10);
    if (state.phase !== "ready") reel.classList.add("settled");
  }
}

function celebrate() {
  if (reduced.matches) return;
  const colors = ["#ffcc16", "#ff4868", "#86f9ff", "#8bff9a", "#fcf0ff"];
  for (let i = 0; i < 64; i++) {
    const part = document.createElement("i");
    part.className = "paper";
    part.style.left = Math.random() * 100 + "vw";
    part.style.setProperty("--drift", (Math.random() - .5) * 35 + "vw");
    part.style.backgroundColor = colors[i % colors.length];
    part.style.animationDelay = Math.random() * .8 + "s";
    part.addEventListener("animationend", () => part.remove(), { once: true });
    document.body.append(part);
  }
}

function label(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function showStatus() {
  const count = state.screens.filter(Boolean).length;
  const round = label("small", state.round + "회차");
  if (state.phase === "ready") {
    if (screenNo) statusLine.textContent = "시작 대기 중";
    else statusLine.replaceChildren("화면 연결", label("b", count + " / 3"));
  } else if (state.phase === "result") {
    const digits = label("b", state.target.join(" "));
    statusLine.replaceChildren(screenNo ? round : digits, state.result.label);
  } else {
    statusLine.replaceChildren(round, state.phase === "spinning" ? "회전 중" : "정지 중");
  }
}

function receive(next) {
  const changed = !state || state.phase !== next.phase || state.revision !== next.revision || state.instance !== next.instance;
  const previous = state;
  state = next;
  if (!connected) warn();
  connected = true;
  updateButton();
  keys.forEach((key, i) => {
    const online = Boolean(state.screens[i]);
    key.classList.toggle("online", online);
    key.querySelector("span").textContent = online ? "연결됨" : "대기 중";
  });
  if (changed || state.phase === "ready") showStatus();
  if (!changed) return;
  warn();
  document.body.dataset.phase = state.phase;
  document.querySelectorAll(".paper").forEach((item) => item.remove());
  if (screenNo) {
    cancelAnimationFrame(frame);
    startTime = performance.now() - state.elapsed * 1000;
    if (state.phase === "spinning" || state.phase === "ready") {
      reel.classList.remove("settled");
      reel.setAttribute("aria-label", "회전 중");
    }
    renderReel();
  }
  if (state.result?.celebrate && previous?.phase === "stopping") celebrate();
}

function offline() {
  connected = false;
  updateButton();
  warn("서버와 연결이 끊겼습니다. 다시 연결 중…");
}

function connect() {
  if (window.slotCloud) return window.slotCloud.connect();
  events?.close();
  clearTimeout(watchdog);
  connected = false;
  updateButton();
  events = new EventSource("/events/" + screenNo);
  const check = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => { offline(); connect(); }, 5500);
  };
  events.onmessage = (event) => {
    check();
    receive(JSON.parse(event.data));
  };
  events.onerror = offline;
  check();
}

if (screenNo) setupReel();
else setupController();
window.addEventListener("pagehide", () => {
  clearTimeout(watchdog);
  events?.close();
  window.slotCloud?.pause();
});
window.addEventListener("pageshow", (event) => { if (event.persisted) connect(); });
connect();
