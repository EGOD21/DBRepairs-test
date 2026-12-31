import { audit, diff } from "./audit.js";
import { transaction } from "./billing.js";
import { choice, date, flag, id, money, object, pathId, text, ValidationError, webUrl } from "./validation.js";

export const STAGES = ["new", "contacted", "quoted", "won", "lost"];
export const CHANNELS = ["call", "visit", "email", "text", "dm", "mail", "other"];
export const OUTCOMES = ["no_answer", "left_message", "sent", "talked", "interested", "not_interested", "stop"];
const FIELDS = ["name", "contact_person", "email", "phone", "address", "town", "website", "category", "industry", "source", "notes", "stage", "value",
  "follow_up_on", "lost_reason", "do_not_contact", "user_id"];

// First match wins, on whole words or word starts ("car repair" is auto before anything reads "repair").
const GROUPS = [
  ["church", /worship|church|religio|ministr/],
  ["school", /school|college|universit|kindergarten|education|childcare|library/],
  ["food", /restaurant|cafe|coffee|fast food|pub\b|bar\b|brewer|winer|wine|cater|bakery|butcher|ice cream|deli\b/],
  ["lodging", /hotel|motel|guest house|resort|hostel|campsite|chalet/],
  ["auto", /^car\b|car (repair|parts|wash|rental)|auto|tyres?\b|tires?\b|motorcycle|truck/],
  ["health", /clinic|dentist|doctor|hospital|pharmacy|veterinary|optician|medical|chiropract|cannabis/],
  ["trades", /plumber|roofer|hvac|electrician|construction|contractor|carpent|stonemason|painter|builder|landscap|carpet/],
  ["professional", /lawyer|insurance|estate agent|mortgage|accountant|bail bond|financial|bank|architect|photographer|company|office|funeral|consult/],
  ["personal", /hairdresser|beauty|barber|salon|spa\b|gym|fitness|tattoo|massage/],
  ["nonprofit", /charity|nonprofit|non-profit|ngo\b|foundation|association/],
  ["retail", /shop|store|cloth|gift|furniture|craft|antique|second hand|bicycle|stationery|doityourself|agrarian|jewel|florist|hardware|supermarket|books|sports|toys|electronics|computer/],
];
export const INDUSTRIES = [...GROUPS.map(([name]) => name), "other"];
export function industryOf(category) {
  const words = String(category ?? "").toLowerCase().replaceAll("_", " ");
  return GROUPS.find(([, pattern]) => pattern.test(words))?.[0] ?? "other";
}

/** "12 Main St, Springfield, MO 65801" gives "Springfield". Null when the address names no town. */
export function townOf(address) {
  const parts = String(address ?? "").split(",").map((part) => part.replace(/\b[A-Z]{2}\b\.?\s*(\d{5}(-\d{4})?)?\s*$/, "").trim());
  return parts.length < 2 ? null : parts.slice(1).reverse().find((part) => part && !/\d/.test(part)) ?? null;
}

const digits = (value) => String(value ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const plain = (value) => String(value ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const site = (value) => { try { return new URL(value).hostname.replace(/^www\./, ""); } catch { return ""; } };

export function leadInput(body, previous = {}) {
  if (!Object.keys(object(body)).length || Object.keys(body).some((key) => !FIELDS.includes(key))) throw new ValidationError("Supply only editable lead fields");
  const row = { ...previous, ...body };
  const input = {
    name: text(row.name, "name", { required: true, max: 200 }),
    contact_person: text(row.contact_person, "contact_person", { max: 200 }),
    email: text(row.email, "email", { max: 254 }),
    phone: text(row.phone, "phone", { max: 80 }),
    address: text(row.address, "address", { max: 1000 }),
    town: text(row.town, "town", { max: 200 }),
    website: null,
    category: text(row.category, "category", { max: 100 }),
    source: text(row.source, "source", { max: 200 }),
    notes: text(row.notes, "notes"),
    stage: choice(row.stage, "stage", STAGES, "new"),
    value: money(row.value, "value"),
    follow_up_on: date(row.follow_up_on, "follow_up_on"),
    lost_reason: text(row.lost_reason, "lost_reason", { max: 500 }),
    do_not_contact: flag(row.do_not_contact),
    user_id: row.user_id == null || row.user_id === "" ? null : id(row.user_id, "user_id"),
  };
  if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) throw new ValidationError("email is not an email address");
  const website = text(row.website, "website", { max: 2000 });
  if (website) input.website = webUrl(/^[a-z][a-z\d+.-]*:/i.test(website) ? website : `https://${website}`, "website");
  // A new address or category moves the town or group with it, unless that was given too.
  if (!body.town && (body.address !== undefined || !input.town)) input.town = townOf(input.address) ?? (body.address !== undefined && "town" in body ? null : input.town);
  input.industry = body.industry || body.category === undefined ? choice(row.industry, "industry", INDUSTRIES, industryOf(input.category)) : industryOf(input.category);
  if (input.do_not_contact || input.stage === "won" || input.stage === "lost") input.follow_up_on = null;
  if (input.stage !== "lost") input.lost_reason = null;
  return input;
}

/** Reads CSV text (quotes, commas and line breaks inside quotes) into objects keyed by the header row. */
export function parseCsv(source) {
  const rows = [[]];
  let cell = "", quoted = false;
  const input = String(source).replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i += 1) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') { cell += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === ",") { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell.replace(/\r$/, "")); cell = ""; rows.push([]); }
    else cell += c;
  }
  if (quoted) throw new ValidationError("The file has a quote that is never closed");
  rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((row) => row.some((value) => value.trim()));
  if (!head) throw new ValidationError("The file is empty");
  return body.map((row) => Object.fromEntries(head.map((key, i) => [key.trim().toLowerCase(), (row[i] ?? "").trim()])));
}

const COLUMNS = {
  name: ["name", "business", "business name", "company", "company name", "organization"], contact_person: ["contact_person", "contact", "contact name", "owner"],
  email: ["email", "e-mail", "email address"], phone: ["phone", "phone number", "telephone", "mobile"], address: ["address", "street address", "location"],
  town: ["town", "city"], website: ["website", "url", "site", "web"], category: ["category", "kind", "type"], industry: ["industry"], notes: ["notes", "note", "comments"],
  source_ref: ["source_ref", "map", "map link"],
};
const pick = (row, names) => names.map((name) => row[name]).find((value) => value != null && String(value).trim() !== "");

/** Sorts rows into what can be added and what is left out, with the reason. `known` holds the leads and customers there are. */
export function planImport(rows, known) {
  const refs = new Set(), phones = new Map(), names = new Map(), customerPhones = new Set(), customerEmails = new Set();
  const remember = (lead) => {
    if (lead.source_ref) refs.add(lead.source_ref);
    const name = plain(lead.name);
    if (!names.has(name)) names.set(name, []);
    names.get(name).push(lead);
    if (digits(lead.phone)) phones.set(digits(lead.phone), plain(lead.name));
  };
  known.leads.forEach(remember);
  for (const c of known.customers) {
    for (const phone of [c.phone, c.mobile]) if (digits(phone)) customerPhones.add(digits(phone));
    if (c.email) customerEmails.add(c.email.toLowerCase());
  }
  const add = [], skipped = [];
  rows.forEach((raw, index) => {
    const row = Object.fromEntries(Object.entries(COLUMNS).map(([field, options]) => [field, pick(raw, options)]).filter(([, value]) => value !== undefined));
    const { source_ref: given, ...fields } = row;
    const skip = (reason) => skipped.push({ row: index + 1, name: String(row.name ?? "").slice(0, 200), reason });
    let lead;
    try { lead = { ...leadInput({ name: "", ...fields }), source_ref: text(given, "source_ref", { max: 500 }) }; }
    catch (error) { if (error instanceof ValidationError) return skip(error.message); throw error; }
    const phone = digits(lead.phone);
    if ((phone && customerPhones.has(phone)) || (lead.email && customerEmails.has(lead.email.toLowerCase()))) return skip("Already a customer");
    // The same name alone is not enough: chains and churches share names between towns.
    const twin = names.get(plain(lead.name))?.some((other) => (phone && phone === digits(other.phone)) || (site(lead.website) && site(lead.website) === site(other.website)
      && plain(lead.town) === plain(other.town)) || (!phone && !lead.website && plain(lead.town) === plain(other.town)));
    if ((lead.source_ref && refs.has(lead.source_ref)) || twin) return skip("Already a lead");
    if (phone && phones.has(phone)) lead.notes = [lead.notes, "Shares its phone number with another lead."].filter(Boolean).join("\n");
    remember(lead);
    add.push(lead);
  });
  return { add, skipped };
}

const leadSelect = `SELECT l.*, u.display_name user_name, c.name customer_name, r.at last_reachout_at, r.channel last_channel, r.outcome last_outcome, COALESCE(r.total, 0)::integer reachout_count
  FROM leads l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN customers c ON c.id = l.customer_id
  LEFT JOIN LATERAL (SELECT at, channel, outcome, COUNT(*) OVER () total FROM reachouts WHERE lead_id = l.id ORDER BY at DESC, id DESC LIMIT 1) r ON true`;
const missing = () => Object.assign(new Error("Not found"), { statusCode: 404 });
const today = (value) => date(value, "today") ?? new Date().toISOString().slice(0, 10);

const locked = async (db, leadId) => {
  const row = (await db.query("SELECT * FROM leads WHERE id=$1 FOR UPDATE", [leadId])).rows[0];
  if (!row) throw missing();
  return row;
};
async function save(db, input, before) {
  const names = Object.keys(input), values = Object.values(input), slots = values.map((_, i) => `$${i + 1}`).join(",");
  const closed = ["won", "lost"].includes(input.stage) ? (before?.stage === input.stage ? "closed_at" : "now()") : "NULL";
  if (!before) return (await db.query(`INSERT INTO leads (${names}, closed_at) VALUES (${slots}, ${closed}) RETURNING *`, values)).rows[0];
  return (await db.query(`UPDATE leads SET (${names}, closed_at, updated_at) = (${slots}, ${closed}, now()) WHERE id=$${values.length + 1} RETURNING *`, [...values, before.id])).rows[0];
}
const editable = (row) => Object.fromEntries(FIELDS.map((key) => [key, row[key]]));

export function registerLeadRoutes(app, pool, requireAdmin) {
  app.get("/api/leads", async (request) => {
    const q = request.query ?? {}, where = [], values = [];
    const add = (sql, value) => { values.push(value); where.push(sql.replaceAll("?", `$${values.length}`)); };
    if (q.stage) add("l.stage = ?", choice(q.stage, "stage", STAGES));
    if (q.industry) add("l.industry = ?", choice(q.industry, "industry", INDUSTRIES));
    if (q.town) add("l.town = ?", String(q.town));
    if (q.customerId) add("l.customer_id = ?", pathId(q.customerId, "customerId"));
    if (q.due) add("l.follow_up_on <= ?", today(q.due));
    if (typeof q.search === "string" && q.search.trim()) {
      add("(l.name ILIKE ? OR l.contact_person ILIKE ? OR l.email ILIKE ? OR l.phone ILIKE ? OR l.address ILIKE ? OR l.category ILIKE ? OR l.notes ILIKE ?)", `%${q.search.trim().slice(0, 100)}%`);
    }
    // ponytail: everything in one answer; page it when there are more than 2,000 leads
    return (await pool.query(`${leadSelect}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY l.follow_up_on NULLS LAST, lower(l.name), l.id LIMIT 2000`, values)).rows;
  });

  app.get("/api/leads/due", async (request) =>
    (await pool.query("SELECT COUNT(*)::integer count FROM leads WHERE follow_up_on <= $1", [today(request.query?.today)])).rows[0]);

  app.get("/api/leads/:id", async (request) => {
    const lead = (await pool.query(`${leadSelect} WHERE l.id=$1`, [pathId(request.params.id)])).rows[0];
    if (!lead) throw missing();
    return { ...lead, reachouts: (await pool.query("SELECT * FROM reachouts WHERE lead_id=$1 ORDER BY at DESC, id DESC", [lead.id])).rows };
  });

  app.post("/api/leads", async (request, reply) => {
    const input = leadInput(request.body);
    if (input.stage === "won") throw new ValidationError("Add the lead first, then mark it won");
    const row = await transaction(pool, async (db) => {
      const lead = await save(db, input);
      await audit(db, request, { action: "create", entity: "lead", entityId: lead.id, summary: `Lead ${lead.name} added` });
      return lead;
    });
    return reply.code(201).send(row);
  });

  app.patch("/api/leads/:id", async (request) => transaction(pool, async (db) => {
    const before = await locked(db, pathId(request.params.id));
    const input = leadInput(request.body, editable(before));
    if (input.stage === "won" && before.stage !== "won") throw new ValidationError("Use the won action, which also makes the customer");
    const row = await save(db, input, before);
    await audit(db, request, { action: "update", entity: "lead", entityId: row.id, customerId: row.customer_id, summary: `Lead ${row.name} updated`, changes: diff(before, row, FIELDS) });
    return row;
  }));

  app.delete("/api/leads/:id", async (request, reply) => {
    requireAdmin(request);
    await transaction(pool, async (db) => {
      const lead = await locked(db, pathId(request.params.id));
      await db.query("DELETE FROM leads WHERE id=$1", [lead.id]);
      await audit(db, request, { action: "delete", entity: "lead", entityId: lead.id, summary: `Lead ${lead.name} deleted` });
    });
    return reply.code(204).send();
  });

  // Won: links the customer with the same phone or email, or makes one, and gives them the lead's history.
  app.post("/api/leads/:id/win", async (request) => transaction(pool, async (db) => {
    const lead = await locked(db, pathId(request.params.id));
    let customer = lead.customer_id;
    if (!customer) {
      const people = (await db.query("SELECT id, phone, mobile, email FROM customers ORDER BY id")).rows, phone = digits(lead.phone), email = lead.email?.toLowerCase();
      customer = people.find((c) => (email && c.email?.toLowerCase() === email) || (phone && [c.phone, c.mobile].some((p) => digits(p) === phone)))?.id;
    }
    if (!customer) {
      const notes = [lead.notes, lead.website && `Website: ${lead.website}`].filter(Boolean).join("\n") || null;
      customer = (await db.query(`INSERT INTO customers (name, contact_person, phone, email, address, notes, customer_type) VALUES ($1,$2,$3,$4,$5,$6,'commercial') RETURNING id`,
        [lead.name, lead.contact_person, lead.phone, lead.email, lead.address, notes])).rows[0].id;
      await audit(db, request, { action: "create", entity: "customer", entityId: customer, customerId: customer, summary: `Customer ${lead.name} created from a lead` });
    }
    await db.query("UPDATE reachouts SET customer_id=$1 WHERE lead_id=$2", [customer, lead.id]);
    await db.query("UPDATE leads SET stage='won', customer_id=$1, follow_up_on=NULL, lost_reason=NULL, closed_at=COALESCE(CASE WHEN stage='won' THEN closed_at END, now()), updated_at=now() WHERE id=$2", [customer, lead.id]);
    await audit(db, request, { action: "update", entity: "lead", entityId: lead.id, customerId: customer, summary: `Lead ${lead.name} won` });
    return { customer_id: customer };
  }));

  // `csv` text or `rows` of objects. With dry_run it only says what would happen.
  app.post("/api/leads/import", { bodyLimit: 5 * 1024 * 1024 }, async (request) => {
    const body = object(request.body), dry = flag(body.dry_run), source = text(body.source, "source", { max: 200 });
    const rows = typeof body.csv === "string" ? parseCsv(body.csv) : body.rows;
    if (!Array.isArray(rows) || !rows.length) throw new ValidationError("Nothing to import");
    if (rows.length > 2000) throw new ValidationError("Import at most 2000 rows at a time");
    rows.forEach(object);
    return transaction(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(87234023)");       // two imports at once would miss each other's rows
      const known = { leads: (await db.query("SELECT name, phone, website, town, source_ref FROM leads")).rows, customers: (await db.query("SELECT phone, mobile, email FROM customers")).rows };
      const { add, skipped } = planImport(rows, known);
      if (!dry) for (const lead of add) await save(db, { ...lead, source });
      if (!dry && add.length) await audit(db, request, { action: "create", entity: "lead", summary: `${add.length} leads imported${source ? ` from ${source}` : ""}` });
      const industries = {};
      for (const lead of add) industries[lead.industry] = (industries[lead.industry] ?? 0) + 1;
      return { dry_run: dry, added: add.length, skipped, industries };
    });
  });

  app.get("/api/reachouts", async (request) => {
    const q = request.query ?? {}, where = [], values = [];
    const add = (sql, value) => { values.push(value); where.push(sql.replace("?", `$${values.length}`)); };
    if (q.leadId) add("r.lead_id = ?", pathId(q.leadId, "leadId"));
    if (q.customerId) add("r.customer_id = ?", pathId(q.customerId, "customerId"));
    if (q.from) add("r.at >= ?::date", date(q.from, "from"));
    if (q.to) add("r.at < ?::date + 1", date(q.to, "to"));
    return (await pool.query(`SELECT r.*, l.name lead_name, c.name customer_name FROM reachouts r LEFT JOIN leads l ON l.id = r.lead_id LEFT JOIN customers c ON c.id = r.customer_id
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY r.at DESC, r.id DESC LIMIT 500`, values)).rows;
  });

  // Records a call, visit or message that already happened. Nothing is sent.
  app.post("/api/reachouts", async (request, reply) => {
    const body = object(request.body);
    const input = { channel: choice(body.channel, "channel", CHANNELS, null), outcome: choice(body.outcome, "outcome", OUTCOMES, null), note: text(body.note, "note", { max: 5000 }) };
    if (!input.channel || !input.outcome) throw new ValidationError("channel and outcome are required");
    const leadId = body.lead_id == null ? null : id(body.lead_id, "lead_id"), next = date(body.follow_up_on, "follow_up_on");
    let customerId = body.customer_id == null ? null : id(body.customer_id, "customer_id");
    if (!leadId && !customerId) throw new ValidationError("lead_id or customer_id is required");
    if (!leadId && next) throw new ValidationError("Follow-up dates belong to leads");
    const row = await transaction(pool, async (db) => {
      const lead = leadId ? await locked(db, leadId) : null;
      if (lead) customerId = lead.customer_id;
      const made = (await db.query("INSERT INTO reachouts (lead_id, customer_id, channel, outcome, note, user_id, user_name) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *",
        [leadId, customerId, input.channel, input.outcome, input.note, request.user?.id ?? null, request.user?.display_name || request.user?.username || null])).rows[0];
      if (lead) {
        const change = { follow_up_on: next, ...(lead.stage === "new" && { stage: "contacted" }), ...(input.outcome === "stop" && { do_not_contact: true }) };
        await save(db, leadInput(change, editable(lead)), lead);
      }
      await audit(db, request, { action: "create", entity: "reachout", entityId: made.id, customerId, summary: `${input.channel}: ${input.outcome.replaceAll("_", " ")}${lead ? ` (${lead.name})` : ""}` });
      return made;
    });
    return reply.code(201).send(row);
  });

  app.delete("/api/reachouts/:id", async (request, reply) => {
    const row = (await pool.query("SELECT * FROM reachouts WHERE id=$1", [pathId(request.params.id)])).rows[0];
    if (!row) throw missing();
    if (row.user_id !== request.user.id) requireAdmin(request);
    await transaction(pool, async (db) => {
      await db.query("DELETE FROM reachouts WHERE id=$1", [row.id]);
      await audit(db, request, { action: "delete", entity: "reachout", entityId: row.id, customerId: row.customer_id, summary: `${row.channel} removed` });
    });
    return reply.code(204).send();
  });
}
