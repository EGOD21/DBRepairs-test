import { audit, diff } from "./audit.js";
import { choice, date, id, object, pathId, text, ValidationError } from "./validation.js";

const links = { projects: ["customer_id", "user_id"], tasks: ["project_id", "repair_id", "user_id"] };

export function workInput(table, body, previous = {}) {
  const fields = ["title", "notes", "status", "starts_on", "due_date", ...links[table]];
  if (!Object.keys(object(body)).length || Object.keys(body).some(key => !fields.includes(key))) {
    throw new ValidationError("Supply only editable work fields");
  }
  const row = { ...previous, ...body };
  const input = {
    title: text(row.title, "title", { required: true, max: 250 }),
    notes: text(row.notes, "notes"),
    status: choice(row.status, "status", ["planned", "active", "blocked", "done", "cancelled"], "planned"),
    starts_on: date(row.starts_on, "starts_on"),
    due_date: date(row.due_date, "due_date"),
  };
  if (input.starts_on && input.due_date && input.starts_on > input.due_date) throw new ValidationError("Due date precedes start");
  for (const key of links[table]) input[key] = row[key] == null ? null : id(row[key], key);
  return input;
}

export function registerProjects(app, pool, requireAdmin) {
  // Only constant table and field names reach SQL. Read and patch under the same lock.
  for (const [table, keys] of Object.entries(links)) {
    const base = "/api/" + table;
    app.get(base, async request => {
      const values = [];
      const where = [];
      for (const key of keys) {
        if (request.query[key]) where.push(key + "=$" + values.push(pathId(request.query[key])));
      }
      if (request.query.after) where.push("id>$" + values.push(pathId(request.query.after)));
      return (await pool.query("SELECT * FROM " + table + (where.length ? " WHERE " + where.join(" AND ") : "") +
        " ORDER BY id LIMIT 200", values)).rows;
    });
    app.get(base + "/:id", async (request, reply) => {
      const result = await pool.query("SELECT * FROM " + table + " WHERE id=$1", [pathId(request.params.id)]);
      return result.rows[0] ?? reply.code(404).send({ error: "Not found" });
    });
    for (const [method, action] of [["post", "create"], ["patch", "update"], ["delete", "delete"]]) {
      app[method](method === "post" ? base : base + "/:id", async request => {
        if (method === "delete") requireAdmin(request);
        const db = await pool.connect();
        try {
          await db.query("BEGIN");
          let before, row;
          if (method !== "post") {
            before = (await db.query("SELECT * FROM " + table + " WHERE id=$1 FOR UPDATE", [pathId(request.params.id)])).rows[0];
            if (!before) throw Object.assign(new Error("Not found"), { statusCode: 404 });
          }
          if (method === "delete") {
            await db.query("DELETE FROM " + table + " WHERE id=$1", [before.id]);
            row = before;
          } else {
            const input = workInput(table, request.body, before);
            const names = Object.keys(input).join(",");
            const args = Object.values(input);
            const slots = args.map((_, i) => "$" + (i + 1)).join(",");
            const sql = before
              ? `UPDATE ${table} SET (${names})=(${slots}), updated_at=now() WHERE id=$${args.push(before.id)}`
              : `INSERT INTO ${table} (${names}) VALUES (${slots})`;
            row = (await db.query(sql + " RETURNING *", args)).rows[0];
          }
          await audit(db, request, { action, entity: table.slice(0, -1), entityId: row.id,
            customerId: row.customer_id, repairId: row.repair_id, summary: row.title,
            changes: action === "update" ? diff(before, row) : null });
          await db.query("COMMIT");
          return row;
        } catch (error) {
          await db.query("ROLLBACK");
          throw error;
        } finally { db.release(); }
      });
    }
  }
}
