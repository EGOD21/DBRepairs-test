// CI-only. Exercise the real HTTP transport, signed sessions and PostgreSQL on disposable data.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { buildApp } from "../server/src/app.js";
import { createPool, migrate } from "../server/src/db.js";
import { loadConfig } from "../server/src/config.js";
import { ensureAdmin } from "../server/src/users.js";

assert.equal(process.env.GITHUB_ACTIONS, "true");
const password = randomBytes(24).toString("hex");
const config = loadConfig({
  DATABASE_URL: "postgres://postgres:ci@127.0.0.1:5432/wirehead_ci",
  WIREHEAD_ERP_PASSWORD: password
});
config.backgroundJobs = false;
const pool = createPool(config);
const app = buildApp({ config, pool, logger: false });
const client = new Client({ name: "ci", version: "1" });
let child;
try {
  await migrate(pool);
  await ensureAdmin(pool, password);
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });
  const token = randomBytes(32).toString("hex");
  child = spawn(process.execPath, ["index.js"], { cwd: new URL(".", import.meta.url), stdio: "inherit",
    env: { ERP_URL: origin, ERP_USERNAME: "admin", ERP_PASSWORD: password,
      ERP_SCOPES: "read,write,delete", MCP_PORT: "32198", MCP_TOKEN: token } });
  const url = new URL("http://127.0.0.1:32198/mcp");
  let response;
  for (let i = 0; i < 60 && !response; i++) {
    await sleep(100);
    response = await fetch(url).catch(() => undefined);
  }
  assert.equal(response?.status, 401);
  const headers = { Authorization: "Bearer " + token };
  assert.equal((await fetch(url, { headers: { ...headers, Origin: "https://example.org" } })).status, 403);
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
  async function run(operation, data, id) {
    const scope = operation.startsWith("get_") ? "read" : operation.startsWith("delete_") ? "delete" : "write";
    const result = await client.callTool({ name: "erp_" + scope, arguments: {
      operation, data, id, ...(scope !== "read" && { confirm: true })
    } });
    assert.ok(!result.isError, operation + " " + result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  const customer = await run("post_customers", { name: "Fixture", company: "Example" });
  await run("patch_customers_by_id", { phone: "555" }, customer.id);
  assert.equal((await run("get_customers_by_id", {}, customer.id)).company, "Example");
  const status = (await run("get_statuses")).rows[0];
  const repair = await run("post_repairs", { customer_id: customer.id, status_id: status.id, reported_fault: "Fan" });
  await run("patch_repairs_by_id", { due_date: "2027-01-12" }, repair.id);
  assert.equal((await run("get_repairs_by_id", {}, repair.id)).reported_fault, "Fan");
  const project = await run("post_projects", { title: "Test", customer_id: customer.id });
  const task = await run("post_tasks", { title: "Replace fan", project_id: project.id, repair_id: repair.id });
  await run("patch_tasks_by_id", { status: "done" }, task.id);
  assert.equal((await run("get_tasks", { project_id: project.id })).rows[0].status, "done");
  await run("delete_tasks_by_id", {}, task.id);
  await run("delete_projects_by_id", {}, project.id);
  const csv = "map,kind,name,note,email,phone,address,website\n"
    + "m/1,restaurant,\"Ann's, Diner\",,ann@example.com,417-555-0101,\"1 Main St, Springfield\",https://ann.example\n"
    + "m/2,car repair,Bolt Auto,,,417-555-0102,2 Oak Rd,\nm/3,cafe,Regular,,,555,,\n";
  assert.equal((await run("post_leads_import", { csv, source: "test", dry_run: true })).added, 2);
  assert.equal((await run("get_leads")).totalReturnedByAPI, 0);
  const imported = await run("post_leads_import", { csv, source: "test" });
  assert.deepEqual([imported.added, imported.industries, imported.skipped[0].reason], [2, { food: 1, auto: 1 }, "Already a customer"]);
  assert.equal((await run("post_leads_import", { csv })).added, 0);
  const diner = (await run("get_leads", { search: "diner" })).rows[0];
  assert.deepEqual([diner.town, diner.stage], ["Springfield", "new"]);
  await run("post_reachouts", { lead_id: diner.id, channel: "call", outcome: "talked", follow_up_on: "2027-01-05" });
  assert.equal((await run("get_leads_due", { today: "2027-01-04" })).count, 0);
  assert.equal((await run("get_leads_due", { today: "2027-01-05" })).count, 1);
  assert.equal((await run("get_leads_by_id", {}, diner.id)).stage, "contacted");
  const won = await run("post_leads_by_id_win", {}, diner.id);
  assert.equal((await run("get_reachouts", { customerId: won.customer_id })).rows[0].outcome, "talked");
  assert.deepEqual(await run("post_leads_by_id_win", {}, diner.id), won);
  const bolt = (await run("get_leads", { industry: "auto" })).rows[0];
  await run("post_reachouts", { lead_id: bolt.id, channel: "visit", outcome: "stop", follow_up_on: "2027-01-05" });
  const stopped = await run("get_leads_by_id", {}, bolt.id);
  assert.deepEqual([stopped.do_not_contact, stopped.follow_up_on, stopped.last_channel, stopped.reachout_count], [true, null, "visit", 1]);
  await run("delete_leads_by_id", {}, bolt.id);
  assert.ok((await run("get_customers_by_id_activity", {}, customer.id)).rows.some(e => e.entity === "project"));
  console.log("MCP HTTP and PostgreSQL integration passed");
} finally {
  await client.close();
  child?.kill();
  await app.close();
  await pool.end();
}
