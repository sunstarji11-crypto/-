// ASSETS and DEFAULTS are bundled by build.py. No Python source is executed remotely.
const RAW = "https://raw.githubusercontent.com/sunstarji11-crypto/-/festival-slot/";
const SETTINGS_URL = RAW + "rules.py";
const RULES_API = "https://api.github.com/repos/sunstarji11-crypto/-/contents/rules.py?ref=festival-slot";
const IMAGE_DIR = RAW + "web/images/";
const noCache = {"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"};
const reply = (data, status = 200) => Response.json(data, {status, headers: noCache});

function parseSettings(source) {
  const match = source.match(/# BEGIN FESTIVAL SETTINGS\s+SETTINGS\s*=\s*([\s\S]*?)\s*# END FESTIVAL SETTINGS/);
  if (!match) throw new Error("Missing settings");
  const data = JSON.parse(match[1]);
  const valid = pair => Array.isArray(pair) && pair.length === 2 &&
    typeof pair[0] === "string" && pair[0].length > 0 && pair[0].length <= 80 &&
    (pair[1] === 0 || pair[1] === 1);
  const chance = n => Number.isFinite(n) && n >= 0 && n <= 1;
  if (!chance(data.triple_to_777) || !chance(data.double_to_triple) ||
      !Array.isArray(data.times) || data.times.length !== 3 ||
      !data.times.every(t => Number.isFinite(t) && t >= 1 && t <= 60) ||
      ![data.triple, data.double, data.miss].every(valid) ||
      !data.special || typeof data.special !== "object" || Array.isArray(data.special) ||
      !Object.entries(data.special).every(([key, val]) => /^\d{3}$/.test(key) && valid(val))) {
    throw new Error("Invalid settings");
  }
  return data;
}

// Only validated data is imported. Never execute code from GitHub.
let active = {config: DEFAULTS, source: "bundled", error: null};
let nextCheck = 0;
let fetching;
async function readRules() {
  // A new URL each minute avoids serving a long-lived stale branch response.
  const urls = [SETTINGS_URL + "?minute=" + Math.floor(Date.now() / 60000), RULES_API];
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(2000),
        headers: {"Accept": "application/vnd.github.raw+json", "User-Agent": "festival-slot"}
      });
      if (response.ok) return await response.text();
    } catch { /* Try the other GitHub endpoint. */ }
  }
  return null;
}

async function refreshSettings() {
  if (fetching) return fetching;
  if (Date.now() < nextCheck) return active;
  fetching = (async () => {
    const source = await readRules();
    try {
      const config = parseSettings(source ?? "");
      active = {config, source: "github", error: null};
    } catch {
      active = {...active, error: source === null ? "offline" : "invalid"};
    }
    nextCheck = Date.now() + (active.error ? 15000 : 60000);
    return active;
  })();
  try { return await fetching; }
  finally { fetching = null; }
}

function judge(digits, config) {
  const category = ["", "triple", "double", "miss"][new Set(digits).size];
  const [label, effect] = config.special[digits] ?? config[category];
  return {label, celebrate: Boolean(effect)};
}

function applyChance(digits, op, config) {
  const [a, b, c] = digits;
  if (a === b && b === c) {
    return config.triple_to_777 > 0 && op <= config.triple_to_777 ? "777" : digits;
  }
  if (config.double_to_triple > 0 && op <= config.double_to_triple) {
    if (a === b || a === c) return a.repeat(3);
    if (b === c) return b.repeat(3);
  }
  return digits;
}

function draw(config) {
  // Uniform independent digits, including leading zeros.
  let result = "";
  while (result.length < 3) {
    const n = crypto.getRandomValues(new Uint8Array(1))[0];
    if (n < 250) result += n % 10;
  }
  const op = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  return applyChance(result, op, config);
}

function snapshot(row, now) {
  const times = JSON.parse(row.durations);
  const phase = row.started === null ? "ready" : row.stopped === null ? "spinning" :
    now < row.stopped + Math.max(...times) * 1000 ? "stopping" : "result";
  return {
    instance: row.room, revision: row.revision, round: row.round, phase,
    screens: [row.seen1, row.seen2, row.seen3].map(t => now - t < 15000),
    initial: [...row.initial].map(Number), times,
    elapsed: row.started === null ? 0 : Math.max(0, now - row.started) / 1000,
    brake: row.stopped === null ? null : (row.stopped - row.started) / 1000,
    target: row.stopped === null ? null : [...row.target].map(Number),
    result: phase === "result" ? JSON.parse(row.result) : null
  };
}

async function game(request, url, db, ctx) {
  const room = url.searchParams.get("room") || "festival";
  const command = url.pathname.slice(5);
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(room)) return reply({error:"room"}, 400);
  if (!/^(state|seen\/[123]|start|stop)$/.test(command)) return reply({}, 404);
  if (request.method !== (command === "state" ? "GET" : "POST")) return reply({}, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return reply({}, 403);
  const read = () => db.prepare("SELECT * FROM games WHERE room = ?").bind(room).first();
  let row;
  if (command.startsWith("seen/")) {
    const column = "seen" + command.at(-1);
    row = await db.prepare(`INSERT INTO games (room, ${column}) VALUES (?, ?)
      ON CONFLICT(room) DO UPDATE SET ${column} = excluded.${column} RETURNING *`)
      .bind(room, Date.now()).first();
  } else {
    row = await read();
    if (!row) {
      await db.prepare("INSERT OR IGNORE INTO games(room) VALUES (?)").bind(room).run();
      row = await read();
    }
  }

  const showRules = url.searchParams.get("rules") === "1";
  if (command === "state" || command.startsWith("seen/")) {
    if (showRules) {
      const rules = await refreshSettings();
      return reply({...snapshot(row, Date.now()), rules});
    }
    return reply(snapshot(row, Date.now()));
  }

  const current = snapshot(row, Date.now());
  const allowed = command === "start" ? ["ready", "result"] : ["spinning"];
  if (request.headers.get("X-Revision") !== String(row.revision) || !allowed.includes(current.phase))
    return reply(current, 409);

  // Compare-and-swap ensures simultaneous controllers cannot overwrite a draw.
  let updated, rules;
  if (command === "start") {
    rules = await refreshSettings();
    const settings = rules.config;
    const digits = draw(settings);
    updated = await db.prepare(`UPDATE games SET revision=revision+1, round=round+1,
      initial=target, target=?, started=?, stopped=NULL, durations=?, result=?
      WHERE room=? AND revision=? RETURNING *`)
      .bind(digits, Date.now(), JSON.stringify(settings.times), JSON.stringify(judge(digits, settings)),
            room, row.revision).first();
  } else {
    updated = await db.prepare(`UPDATE games SET revision=revision+1, stopped=?
      WHERE room=? AND revision=? RETURNING *`)
      .bind(Math.max(row.started, Date.now()), room, row.revision).first();
  }
  const response = snapshot(updated || await read(), Date.now());
  if (updated && showRules && rules) response.rules = rules;
  return reply(response, updated ? 200 : 409);
}

function asset(path) {
  const data = ASSETS[path === "/2" || path === "/3" ? "/1" : path];
  if (!data) return new Response("Not found", {status: 404});
  const bytes = Uint8Array.from(atob(data[1]), c => c.charCodeAt(0));
  return new Response(bytes, {headers: {
    "Content-Type": data[0], "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  }});
}

async function digit(path) {
  // A single replacement PNG overrides the built-in SVG, including after deployment.
  try {
    const file = await fetch(IMAGE_DIR + path.at(-1) + ".png", {
      signal: AbortSignal.timeout(2000), cf: {cacheEverything: true, cacheTtl: 120}
    });
    if (file.ok && file.headers.get("Content-Type")?.startsWith("image/png")) {
      return new Response(file.body, {headers: {"Content-Type":"image/png",
        "Cache-Control":"public, max-age=120","X-Content-Type-Options":"nosniff"}});
    }
  } catch { /* Still serve the built-in digit when GitHub is unreachable. */ }
  return asset(path);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return game(request, url, env.DB, ctx);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, {status:405});
    if (/^\/digit\/[0-9]$/.test(url.pathname)) return digit(url.pathname);
    return asset(url.pathname);
  }
};
