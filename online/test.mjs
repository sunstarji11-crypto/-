import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {database} from "./mock-db.mjs";
import worker from "../dist/server/index.js";
const env = {DB: database()};
const ctx = {waitUntil(job) {job.catch(console.error);}};
const py = readFileSync("rules.py","utf8");
let remote = py;
globalThis.fetch = async url => {
  if (new URL(url).pathname.endsWith("/rules.py")) {
    return remote === null ? new Response(null,{status:503}) : new Response(remote);
  }
  if (url.endsWith("/7.png")) return new Response("custom image", {headers:{"Content-Type":"image/png"}});
  return new Response(null,{status:404});
};
let now = 1750000000000;
Date.now = () => now;
const origin = "https://slot.example";
const hit = (path, options) => worker.fetch(new Request(origin + path, options), env, ctx);
async function api(verb, rev, room="one", status=200) {
  const response = await hit("/api/" + verb + "?room=" + room + "&rules=1", {
    method:verb==="state"?"GET":"POST",headers:{Origin:origin,"X-Revision":String(rev)}
  });
  if(status) assert.equal(response.status,status);
  const data = await response.json();
  return {...data, status:response.status};
}
for (const path of ["/","/1","/2","/3"]) {
  const page = await (await hit(path)).text();
  assert.match(page, /cloud.js[\s\S]*game.js/);
}
assert.equal(await (await hit("/digit/7")).text(), "custom image");
assert.match(await (await hit("/digit/4")).text(), /<svg/);
assert.equal((await hit("/api/start",{method:"POST",headers:{Origin:"https://example.org"}})).status,403);
assert.equal((await api("state")).phase, "ready");
for(let i=1;i<=3;i++) await api("seen/"+i);
assert.deepEqual((await api("state")).screens,[true,true,true]);
const calls = await Promise.all(Array.from({length:8},()=>api("start",0,"one",null)));
assert.equal(calls.filter(s=>s.status===200).length,1);
const live = await api("state");
assert.equal(live.target,null);
assert.equal(live.result,null);
assert.equal(live.phase,"spinning");
assert.equal((await api("state",0,"two")).phase,"ready");
const draw = await env.DB.prepare("select target from games where room=?").bind("one").first();
now += 800;
const brake = await api("stop",1);
assert.equal(brake.target.join(""),draw.target);
assert.equal(brake.phase,"stopping");
assert.equal(brake.result,null);
assert.equal(brake.brake,.8);
await api("start",2,"one",409);
await api("stop",1,"one",409);
now += 3700;
const result = await api("state");
assert.equal(result.phase,"result");
assert.equal(typeof result.result.label, "string");
assert.equal(result.target.join(""),draw.target);
assert.equal((await api("start",2)).round,2);
now += 16000;
assert.deepEqual((await api("state")).screens,[false,false,false]);
console.log("Worker OK: assets, four clients, one simultaneous draw, room isolation, stop, result, replay, heartbeat expiry");

// Use the actual Python rules as a cross-check of the Worker, including leading zeros.
const expected = JSON.parse(execFileSync("python3", ["-c", `
import json, rules
rows = []
for n in range(1000):
    raw = tuple(map(int, f"{n:03d}"))
    for i in range(10):
        digits = rules.apply_chance(raw, (i + 0.5) / 10)
        rows.append(["".join(map(str, digits)), *rules.judge(digits)])
print(json.dumps(rows, ensure_ascii=False))
`], {encoding:"utf8", maxBuffer:4*1024*1024}));
let digits = [], op;
const prior = Object.getOwnPropertyDescriptor(crypto, "getRandomValues");
Object.defineProperty(crypto, "getRandomValues", {configurable:true, value: a => {
  if (a instanceof Uint8Array) {
    assert.ok(digits.length);
    a[0] = digits.shift();
  } else {
    assert.ok(a instanceof Uint32Array);
    a[0] = Math.floor(op * 2 ** 32);
  }
  return a;
}});
let revision = 0;
async function play(raw, roll, afterStart) {
  digits = [...raw].map(Number);
  op = roll;
  const start = await api("start",revision++,"compare");
  assert.equal(start.target,null);
  assert.equal(start.result,null);
  assert.equal(digits.length,0);
  if (afterStart) await afterStart();
  const stop = await api("stop",revision++,"compare");
  now += Math.max(...stop.times)*1000 + 1;
  const final = await api("state",revision,"compare");
  assert.deepEqual(stop.target,final.target);
  return [final.target.join(""),final.result.label,final.result.celebrate];
}
try {
  assert.equal((await api("state")).rules.source,"github");
  for (let i=0;i<expected.length;i++) {
    const raw = String(Math.floor(i/10)).padStart(3,"0");
    const roll = (i%10+0.5)/10;
    assert.deepEqual(await play(raw,roll),expected[i],raw+" at "+roll);
  }
  // A GitHub edit between start and stop must only affect the next round.
  assert.deepEqual(await play("121",0.1,async () => {
    remote = py.replace('"double_to_triple": 0.5','"double_to_triple": 0')
      .replace('"triple_to_777": 0.2','"triple_to_777": 1')
      .replace('잭팟!!!','새 잭팟');
    now += 61000;
    const edited = (await api("state")).rules;
    assert.equal(edited.config.double_to_triple,0);
    assert.equal(edited.config.triple_to_777,1);
  }),["111","Chaos, Chaos!",false]);
  assert.deepEqual(await play("121",0),["121","진짜 아쉽다! 다음 기회에",false]);
  assert.deepEqual(await play("888",0.95),["777","새 잭팟",true]);
  for (const bad of [py.replace('0.5,','5,'),py.replace('0.2','-1'),py.replace('0.2','"0.2"'),
                     py.replace('# BEGIN',''),py.replace('0.2,','0.2'),null]) {
    now += 61000;
    remote = bad;
    const info = (await api("state")).rules;
    assert.equal(info.error,bad === null ? "offline" : "invalid");
    assert.equal(info.config.triple_to_777,1);
  }
  remote = py;
  now += 16000;
  assert.equal((await api("state")).rules.error,null);
  assert.deepEqual(await play("888",0.95),["888","심바오.",false]);
  console.log("OK: all 10,000 Python/Worker comparisons, live edits, frozen rounds, invalid settings and recovery");
} finally {
  if (prior) Object.defineProperty(crypto,"getRandomValues",prior);
  else delete crypto.getRandomValues;
}
