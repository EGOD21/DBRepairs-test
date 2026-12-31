import { useState } from "react";
import Modal from "./Modal";
import { createLead, importLeads, ImportResult, industries, Industry, Lead, LeadInput, updateLead } from "../data/leads";
import { fill } from "../lib/format";
import { useI18n } from "../i18n/I18nProvider";

export function LeadFormModal({ lead, onClose, onSaved }: { lead?: Lead; onClose: () => void; onSaved: (id: number) => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState({
    name: lead?.name ?? "", contact_person: lead?.contact_person ?? "", phone: lead?.phone ?? "", email: lead?.email ?? "", website: lead?.website ?? "", address: lead?.address ?? "",
    town: lead?.town ?? "", category: lead?.category ?? "", industry: (lead?.industry ?? "") as Industry | "", value: lead?.value?.toString() ?? "", source: lead?.source ?? "", notes: lead?.notes ?? "",
  });
  const [stop, setStop] = useState(lead?.do_not_contact ?? false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setError("");
    const input: LeadInput = { ...form, do_not_contact: stop };
    try { onSaved((lead ? await updateLead(lead.id, input) : await createLead(input)).id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : t("common.saveError")); setBusy(false); }
  }
  const field = (key: Exclude<keyof typeof form, "industry" | "notes">, label: string, type = "text", full = false) => (
    <label className={`field${full ? " full" : ""}`}><span>{t(label)}{key === "name" ? " *" : ""}</span><input type={type} value={form[key]} min={type === "number" ? 0 : undefined} step={type === "number" ? "0.01" : undefined} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>);
  return (
    <Modal title={lead ? t("lead.edit") : t("lead.new")} onClose={onClose} wide footer={<><button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
      <button type="button" className="btn btn-primary" disabled={busy || !form.name.trim()} onClick={() => void save()}>{t("common.save")}</button></>}>
      <div className="modal-body">
        <div className="form-grid">
          {field("name", "lead.name")}{field("contact_person", "customer.contactPerson")}
          {field("phone", "customer.phone", "tel")}{field("email", "customer.email", "email")}
          {field("website", "lead.website")}{field("value", "lead.value", "number")}
          {field("address", "customer.address")}{field("town", "lead.town")}
          <label className="field"><span>{t("lead.industry")}</span><select value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value as Industry })}>
            {!lead && <option value="">—</option>}{industries.map((i) => <option key={i} value={i}>{t(`lead.industry.${i}`)}</option>)}</select></label>
          {field("source", "lead.source")}
          <label className="field full"><span>{t("customer.notes")}</span><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          {lead && <label className="check"><input type="checkbox" checked={stop} onChange={(e) => setStop(e.target.checked)} />{t("lead.doNotContact")}</label>}
        </div>
        {error && <div className="alert error">{error}</div>}
      </div>
    </Modal>
  );
}

/** Checks a CSV first, shows what would happen, then adds it. */
export function LeadImportModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const [csv, setCsv] = useState("");
  const [source, setSource] = useState("");
  const [plan, setPlan] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(text: string, dry: boolean) {
    setBusy(true); setError("");
    try { const result = await importLeads(text, source, dry); setPlan(result); if (!dry) onSaved(); }
    catch (cause) { setPlan(null); setError(cause instanceof Error ? cause.message : t("common.saveError")); } finally { setBusy(false); }
  }
  async function choose(file?: File) {
    if (!file) return;
    const text = await file.text();
    setCsv(text);
    if (!source) setSource(file.name.replace(/\.csv$/i, ""));
    await run(text, true);
  }
  const groups = Object.entries(plan?.industries ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <Modal title={t("lead.import")} onClose={onClose} footer={<><button type="button" className="btn" onClick={onClose}>{plan && !plan.dry_run ? t("common.close") : t("common.cancel")}</button>
      {(!plan || plan.dry_run) && <button type="button" className="btn btn-primary" disabled={busy || !plan?.added} onClick={() => void run(csv, false)}>{plan ? fill(t("lead.importAdd"), { count: plan.added }) : t("lead.import")}</button>}</>}>
      <div className="modal-body">
        {(!plan || plan.dry_run) && <>
          <label className="field"><span>{t("lead.importFile")}</span><input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => void choose(e.target.files?.[0])} /></label>
          <label className="field"><span>{t("lead.source")}</span><input value={source} maxLength={200} onChange={(e) => setSource(e.target.value)} /></label></>}
        {error && <div className="alert error">{error}</div>}
        {plan && !plan.dry_run && <div className="alert success" role="status">{fill(t("lead.importDone"), { count: plan.added })}</div>}
        {groups.length > 0 && <div className="title-row">{groups.map(([name, count]) => <span key={name} className="badge">{t(`lead.industry.${name}`)} {count}</span>)}</div>}
        {plan && plan.skipped.length > 0 && <div><strong>{fill(t("lead.importSkipped"), { count: plan.skipped.length })}</strong>
          <ul className="import-skipped">{plan.skipped.map((s) => <li key={s.row}>{s.name || `#${s.row}`}: {s.reason}</li>)}</ul></div>}
      </div>
    </Modal>
  );
}
