import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {database} from "./mock-db.mjs";
import worker from "../dist/server/index.js";
const env = {DB: database()};
const ctx = {waitUntil(job) {job.catch(console.error);}};
const py = readFileSync("rules.py","utf8");
globalThis.fetch = async url => {
  if (url.endsWith("/rules.py")) return new Response(py.replace("럭키 세븐!", "777 특별상!"));
  if (url.endsWith("/7.png")) return new Response("custom image", {headers:{"Content-Type":"image/png"}});
  return new Response(null,{status:404});
};
let now = 1750000000000;
Date.now = () => now;
const origin = "https://slot.example";
const hit = (path, options) => worker.fetch(new Request(origin + path, options), env, ctx);
async function api(verb, rev, room="one", status=200) {
  const response = await hit("/api/" + verb + "?room=" + room, {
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
