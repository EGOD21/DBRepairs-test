import test from "node:test";
import assert from "node:assert/strict";
import { workInput } from "../src/projects.js";
import { buildApp } from "../src/app.js";
import { createSessionKey, issueSession, SESSION_COOKIE } from "../src/auth.js";
import { actions } from "../../mcp/catalog.js";

test("tasks preserve project links and reject invalid timeline and extra fields", () => {
  const task = workInput("tasks", { title: "Check", project_id: 4, starts_on: "2027-01-10" });
  assert.equal(workInput("tasks", { status: "done" }, task).project_id, 4);
  assert.throws(() => workInput("tasks", { due_date: "2027-01-01" }, task));
  assert.throws(() => workInput("tasks", { id: 5 }, task));
});

test("every agent operation matches an ERP route and unauthenticated requests are denied", async t => {
  const sessionKey = createSessionKey("test-only");
  const config = { auth: { sessionKey }, database: {} };
  const app = buildApp({ pool: {}, config, logger: false });
  t.after(() => app.close());
  await app.ready();
  for (const { method, path } of actions.values()) {
    assert.ok(app.hasRoute({ method, url: "/api/" + path }), method + " " + path);
    assert.doesNotMatch(path, /credentials|backups|login|password|vault/);
    const url = "/api/" + path.replace(":id", "1").replace(":index", "0");
    assert.equal((await app.inject({ method, url })).statusCode, 401, url);
  }
});

test("PATCH edits only supplied CRM and repair fields, audits, and rejects unknown keys", async t => {
  const sessionKey = createSessionKey("test-only");
  const config = { auth: { sessionKey }, database: {} };
  const events = [];
  const db = { release() {}, async query(sql, values) {
    events.push({ sql, values });
    if (/FROM users/.test(sql)) return { rows: [{ id: 1, active: true, session_version: 1, role: "tech" }] };
    if (/FROM customers/.test(sql)) return { rows: [{ name: "Ada", tax_number: "A", customer_type: "commercial" }] };
    if (/FROM repairs/.test(sql)) return { rowCount: 1, rows: [{ customer_id: 4, status_id: 1, reported_fault: "Fan" }] };
    return { rows: [] };
  }};
  const app = buildApp({ pool: { ...db, connect: async () => db }, config, logger: false });
  t.after(() => app.close());
  const headers = { cookie: SESSION_COOKIE + "=" + issueSession(sessionKey, { userId: 1, version: 1 }).token };
  const patch = (resource, payload) => app.inject({ method: "PATCH", url: "/api/" + resource + "/1", headers, payload });
  assert.equal((await patch("customers", { phone: "555" })).statusCode, 204);
  assert.deepEqual(events.find(e => e.sql.startsWith("UPDATE customers")).values.slice(0, 4), ["Ada", null, "A", "555"]);
  assert.equal((await patch("repairs", { due_date: "2027-01-10" })).statusCode, 204);
  assert.equal(events.find(e => e.sql.startsWith("UPDATE repairs")).values[7], "Fan");
  assert.equal(events.filter(e => e.sql.includes("INSERT INTO audit_log")).length, 2);
  assert.equal((await patch("customers", { fake: 1 })).statusCode, 400);
  assert.equal(events.at(-1).sql, "ROLLBACK");
  assert.equal((await app.inject({ method: "DELETE", url: "/api/tasks/4", headers })).statusCode, 403);
});
