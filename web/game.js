"use strict";

const screenNo = Number(location.pathname.slice(1)); // 0 = controller, 1–3 = reels
const index = screenNo - 1;
const imageMode = new URLSearchParams(location.search).get("images") !== "0";
const action = document.querySelector("#action");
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
  action.textContent =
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
  document.querySelectorAll(".keys button").forEach((button, index) => {
    button.onclick = () => { location.href = "/" + (index + 1) + location.search; };
  });
  action.addEventListener("click", command);
  document.addEventListener("keydown", (event) => {
    if (event.target.closest("details")) return;
    if (event.code !== "Space" || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!event.repeat) command();
  });
}

async function setupReel() {
  const loading = [];
  document.title = screenNo + "번 화면";
  document.querySelector("#home").onclick = () => { location.href = "/" + location.search; };
  document.querySelector("#screen-title").textContent = screenNo + "번 화면";
  const wheel = document.querySelector("#wheel");
  for (let n = 0; n < 10; n++) {
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.textContent = String(n);
    if (imageMode) {
      const image = new Image();
      image.alt = String(n);
      loading.push(new Promise(resolve => {
        image.onload = () => { cell.replaceChildren(image); resolve(); };
        image.onerror = () => resolve();
      }));
      image.src = "/digit/" + n;
    }
    wheel.append(cell);
    cells.push(cell);
  }
  if (imageMode) {
    statusLine.textContent = "이미지 불러오는 중…";
    await Promise.race([Promise.all(loading), new Promise(resolve => setTimeout(resolve, 6000))]);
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
    fullscreen.textContent = on ? "전체 화면 종료" : "전체 화면";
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
  }
}

function celebrate() {
  if (reduced.matches) return;
  for (let i = 0; i < 28; i++) {
    const part = document.createElement("i");
    part.className = "paper";
    part.style.left = Math.random() * 100 + "vw";
    part.style.animationDelay = Math.random() * .8 + "s";
    part.addEventListener("animationend", () => part.remove(), { once: true });
    document.body.append(part);
  }
}

function showStatus() {
  if (state.phase === "result") {
    const digits = screenNo ? "" : state.target.join(" ") + "  ";
    statusLine.textContent = digits + state.result.label;
  } else if (state.phase === "ready") {
    statusLine.textContent = "";
  } else {
    statusLine.textContent = state.phase === "spinning" ? "회전 중" : "정지 중";
  }
}

let lastRules = "";
function showRules(rules) {
  const box = document.querySelector("#rules");
  if (!box || !rules) return;
  const key = JSON.stringify(rules);
  if (key === lastRules) return;
  lastRules = key;
  const {config, source, error} = rules;
  const percent = n => (n * 100).toLocaleString("ko-KR", {maximumFractionDigits: 6}) + "%";
  const title = error === "invalid" ? "rules.py 설정 오류" : "GitHub 연결 실패";
  const fallback = source === "bundled" ? "배포 기본값 사용 중" : "이전 설정 사용 중";
  box.querySelector("summary").textContent = error ? title + " · " + fallback :
    (source === "local" ? "적용 규칙 · 로컬" : "적용 규칙 · GitHub");
  const labels = {...config.special, "트리플": config.triple, "더블": config.double, "그 외": config.miss};
  document.querySelector("#rule-values").textContent = [
    "다음 추첨 기준",
    "더블 → 트리플 " + percent(config.double_to_triple) +
      " · 원래 트리플 → 777 " + percent(config.triple_to_777),
    ...Object.entries(labels).map(([name, [label]]) => name + " · " + label)
  ].join("\n");
  box.hidden = false;
}

function receive(next) {
  const changed = !state || state.phase !== next.phase || state.revision !== next.revision || state.instance !== next.instance;
  const previous = state;
  state = next;
  if (!connected) warn();
  connected = true;
  updateButton();
  if (action) {
    showRules(state.rules);
    const count = state.screens.filter(Boolean).length;
    document.querySelector("#count").textContent = "화면 연결 " + count + " / 3";
  }
  if (!changed) return;
  warn();
  showStatus();
  document.querySelectorAll(".paper").forEach((item) => item.remove());
  if (screenNo) {
    cancelAnimationFrame(frame);
    startTime = performance.now() - state.elapsed * 1000;
    if (state.phase === "spinning" || state.phase === "ready") {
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

const ready = screenNo ? setupReel() : Promise.resolve(setupController());
window.addEventListener("pagehide", () => {
  clearTimeout(watchdog);
  events?.close();
  window.slotCloud?.pause();
});
window.addEventListener("pageshow", (event) => { if (event.persisted) ready.then(connect); });
ready.then(connect);
