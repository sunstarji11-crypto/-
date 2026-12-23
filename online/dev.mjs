import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {database} from "./mock-db.mjs";
import worker from "../dist/server/index.js";
const env = {DB: database()};
const ctx = {waitUntil(job) {job.catch(console.error);}};
globalThis.fetch = async url => new URL(url).pathname.endsWith("/rules.py")
  ? new Response(readFileSync("rules.py")) : new Response(null, {status:404});
const portIndex = process.argv.indexOf("--port");
const port = Number(portIndex >= 0 ? process.argv[portIndex + 1] : process.env.PORT || 5173);
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, req.headers.origin || "http://" + req.headers.host);
    const reply = await worker.fetch(new Request(url, {method: req.method, headers: req.headers}), env, ctx);
    res.writeHead(reply.status, Object.fromEntries(reply.headers));
    res.end(Buffer.from(await reply.arrayBuffer()));
  } catch (err) { console.error(err); res.writeHead(500); res.end(); }
}).listen(port, "0.0.0.0", () => console.log("Preview on port", port));
