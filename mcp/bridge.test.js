import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer, connectERP } from "./bridge.js";
import { actions } from "./catalog.js";

const env = { ERP_URL: "https://shop.example", ERP_USERNAME: "agent", ERP_PASSWORD: "test-only" };
async function start(t, scopes) {
  const seen = [];
  const call = connectERP(env, async (url, init) => {
    seen.push({ url, init });
    assert.equal(init.redirect, "error");
    if (url.pathname === "/api/login") return new Response("{}", { headers: { "set-cookie": "session=one; HttpOnly" } });
    assert.equal(init.headers.cookie, "session=one");
    if (init.method !== "GET") return new Response(null, { status: 204 });
    return Response.json([{ id: 1, status_token: "private" }, { id: 2 }]);
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  const server = createServer(call, scopes);
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  return { client, seen, run: (name, args) => client.callTool({ name, arguments: args }) };
}

test("read-only default, discovery, filtering and pagination", async t => {
  const { client, seen, run } = await start(t);
  assert.deepEqual((await client.listTools()).tools.map(x => x.name), ["erp_catalog", "erp_read"]);
  const result = await run("erp_read", { operation: "get_customers", limit: 1, data: { search: "A & B" } });
  assert.deepEqual(JSON.parse(result.content[0].text).rows, [{ id: 1 }]);
  assert.equal(seen[1].url.searchParams.get("search"), "A & B");
  assert.equal((await run("erp_read", { operation: "delete_tasks_by_id", id: 2 })).isError, true);
  assert.equal(seen.length, 2);
});

test("bounded writes, independent scopes, reuse login and prevent arbitrary paths", async t => {
  const { run, seen } = await start(t, "read,write");
  const args = { operation: "patch_repairs_by_id", id: 7, data: { due_date: "2027-01-02" }, confirm: true };
  for (const change of [{ confirm: false }, { id: "../users" }, { operation: "post_messages" }, { data: { password: "x" } }]) {
    assert.equal((await run("erp_write", { ...args, ...change })).isError, true);
  }
  assert.equal(seen.length, 0);
  assert.equal((await run("erp_write", args)).isError, false);
  assert.equal(seen[1].url.href, "https://shop.example/api/repairs/7");
  assert.equal(seen[1].init.method, "PATCH");
  assert.deepEqual(JSON.parse(seen[1].init.body), args.data);
  await run("erp_write", { operation: "put_repair_checklists_by_id_items_by_index", id: 2, index: 0, data: { done: true }, confirm: true });
  assert.equal(seen[2].url.pathname, "/api/repair-checklists/2/items/0");
});

test("reject unsafe origins and never retry an ambiguous send", async () => {
  assert.throws(() => connectERP({ ...env, ERP_URL: "http://shop.example" }));
  let count = 0;
  const call = connectERP(env, async () => ++count === 1
    ? new Response("{}", { headers: { "set-cookie": "sid=1" } }) : new Response("", { status: 502 }));
  await assert.rejects(call(actions.get("post_messages"), { data: { to: "x@example.org" } }), /502/);
  assert.equal(count, 2);
});
