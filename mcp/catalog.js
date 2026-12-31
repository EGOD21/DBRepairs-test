import fields from "./fields.json" with { type: "json" };

fields.assets += " brand model serial_number asset_tag os cpu ram storage ip_address mac_address location";
fields.stock += " sku category brand part_number barcode supplier location";

export const actions = new Map();
function add(scope, method, paths, keys = "", help = "") {
  for (const path of paths.split(" ")) {
    const name = method.toLowerCase() + "_" + path.replaceAll("/:id", "_by_id").replaceAll("/:index", "_by_index").replaceAll(/[-/]/g, "_");
    actions.set(name, { scope, method, path, keys: keys ? keys.split(" ") : [], help });
  }
}

add("read", "GET", "dashboard statuses users sla timers timer messaging/status settings photos/archived");
add("read", "GET", "audit", "before userId entity search from to");
add("read", "GET", "customers kb", "search");
add("read", "GET", "repairs", "customerId");
add("read", "GET", "projects", "customer_id user_id after");
add("read", "GET", "tasks", "project_id repair_id user_id after");
add("read", "GET", "customers/:id repairs/:id projects/:id tasks/:id assets/:id invoices/:id kb/:id wipes/:id");
add("read", "GET", "customers/:id/activity customers/:id/billing repairs/:id/history repairs/:id/activity repairs/:id/photos repairs/:id/parts repairs/:id/kb repairs/:id/checklists stock/:id/movements checklists");
add("read", "GET", "leads", "stage industry town customerId due search", "due: YYYY-MM-DD, follow-ups up to that day");
add("read", "GET", "leads/due", "today");
add("read", "GET", "leads/:id");
add("read", "GET", "reachouts", "leadId customerId from to");
add("read", "GET", "contracts maintenance", "customerId active");
add("read", "GET", "contracts/:id/usage", "period");
add("read", "GET", "appointments", "from to userId customerId repairId");
add("read", "GET", "messages wipes", "repairId customerId");
add("read", "GET", "chat/messages", "before after");
add("read", "GET", "invoices", "customerId repairId kind state search");
add("read", "GET", "payments reports", "from to");
add("read", "GET", "time", "from to userId customerId repairId invoiceId unbilled");
add("read", "GET", "assets", "customerId search");
add("read", "GET", "stock", "search low barcode all");
add("read", "GET", "parts", "status");
add("read", "GET", "returns", "open");
add("read", "GET", "unclaimed", "days");

const hints = {
  repairs: "Use get_statuses. Create requires customer_id, status_id, reported_fault. May trigger configured email/SMS or push.",
  customers: "Create requires name. Use camelCase for inputs, snake_case in results.",
  projects: "Create requires title. Dates YYYY-MM-DD. Status planned, active, blocked, done or cancelled.",
  appointments: "title, starts_at and ends_at (ISO timestamps). Kind onsite, remote, dropoff, pickup or other.",
  checklists: "Workflow template. Supply name and newline-separated items.",
  maintenance: "Recurring repair workflow. weekly, monthly, quarterly or yearly frequency.",
  invoices: "Supply all lines including description, quantity, unit_price and taxable."
};
hints.tasks = hints.projects;
for (const resource of ["projects", "tasks", "customers", "repairs", "assets", "appointments", "stock", "returns",
  "time", "maintenance", "contracts", "kb", "checklists", "wipes", "invoices", "parts"]) {
  const patch = ["customers", "repairs", "projects", "tasks"].includes(resource);
  const create = resource === "parts" ? "repairs/:id/parts" : resource;
  const keys = resource === "invoices" ? "customer_id repair_id kind prefill"
    : resource === "repairs" ? fields.repairs.split(" diagnosis")[0] : fields[resource];
  add("write", "POST", create, keys, resource === "invoices" ? "Draft invoice or estimate" : hints[resource]);
  add("write", patch ? "PATCH" : "PUT", resource + "/:id",
    resource === "stock" ? fields.stock.replace(" quantity", "") : fields[resource], hints[resource]);
  add("delete", "DELETE", resource + "/:id");
}
const lead = "name contact_person email phone address town website category industry source notes stage value follow_up_on lost_reason do_not_contact user_id";
add("write", "POST", "leads", lead, "A prospect. Create requires name. Stage new, contacted, quoted or lost.");
add("write", "PATCH", "leads/:id", lead, "Mark a lead won with post_leads_by_id_win");
add("write", "POST", "leads/:id/win", "", "Links or makes the customer");
add("write", "POST", "leads/import", "csv rows source dry_run", "csv text with a header row, or rows of objects. Run with dry_run true first. Leaves out leads and customers already there.");
add("write", "POST", "reachouts", "lead_id customer_id channel outcome note follow_up_on", "Records contact that already happened, sends nothing. channel call, visit, email, text, dm, mail or other. outcome no_answer, left_message, sent, talked, interested, not_interested or stop.");
add("delete", "DELETE", "leads/:id reachouts/:id");
add("write", "POST", "repairs/:id/checklists", "template_id");
add("write", "PUT", "repair-checklists/:id/items/:index", "done note", "Zero-based item index");
add("write", "POST", "repairs/:id/use-stock", "item_id quantity");
add("write", "POST", "stock/:id/adjust", "change reason note");
add("write", "POST", "timer/start", "customer_id repair_id description");
add("write", "POST", "timer/stop", "description");
add("write", "POST", "maintenance/:id/run repairs/:id/reminded invoices/:id/convert");
add("write", "POST", "repairs/:id/comeback", "reported_fault");
add("write", "POST", "contracts/:id/invoice", "period");
add("write", "POST", "invoices/:id/status", "status");
add("write", "POST", "invoices/:id/payments", "amount method paid_at reference note");
add("write", "PUT", "chat/messages/:id/resolved", "resolved");
add("delete", "DELETE", "payments/:id repair-checklists/:id timer chat/messages/:id photos/:id");
add("send", "POST", "messages", fields.messages, "Immediately send email or SMS. Include to, channel, body and email subject.");
add("send", "POST", "chat/messages", fields["chat/messages"], "Immediately post to team chat");
add("settings", "PUT", "settings", fields.settings, "Partial update. String values. notify.received and notify.ready control automated messaging (1/0).");
