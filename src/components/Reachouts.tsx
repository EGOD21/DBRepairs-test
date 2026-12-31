import { FormEvent, useEffect, useState } from "react";
import Icon from "./Icon";
import { addReachout, Channel, channels, customerReachouts, deleteReachout, Outcome, outcomes, Reachout } from "../data/leads";
import { formatDbDate } from "../data/dates";
import { todayIso } from "../lib/format";
import { useI18n } from "../i18n/I18nProvider";
import { useSession } from "../session";

/** Logs a call, visit or message that already happened. Leads also get a next follow-up date. */
export function ReachoutForm({ leadId, customerId, onSaved }: { leadId?: number; customerId?: number; onSaved: () => void }) {
  const { t } = useI18n();
  const [channel, setChannel] = useState<Channel>("call");
  const [outcome, setOutcome] = useState<Outcome>("talked");
  const [note, setNote] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await addReachout({ channel, outcome, note, ...(leadId ? { lead_id: leadId, follow_up_on: outcome === "stop" ? null : next || null } : { customer_id: customerId }) });
      setNote(""); setNext(""); onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : t("common.saveError")); } finally { setBusy(false); }
  }
  return (
    <form className="reachout-form" onSubmit={(e) => void save(e)}>
      <div className="form-grid">
        <label className="field"><span>{t("reachout.channel")}</span><select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>{channels.map((c) => <option key={c} value={c}>{t(`reachout.channel.${c}`)}</option>)}</select></label>
        <label className="field"><span>{t("reachout.outcome")}</span><select value={outcome} onChange={(e) => setOutcome(e.target.value as Outcome)}>{outcomes.map((o) => <option key={o} value={o}>{t(`reachout.outcome.${o}`)}</option>)}</select></label>
        <label className="field full"><span>{t("reachout.note")}</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {leadId && outcome !== "stop" && <div className="field full"><label htmlFor="next-follow-up"><span>{t("lead.followUp")}</span></label>
          <div className="page-actions">
            <input id="next-follow-up" type="date" className="input" value={next} onChange={(e) => setNext(e.target.value)} />
            {([["lead.in3days", 3], ["lead.in1week", 7], ["lead.in1month", 30]] as const).map(([label, days]) => <button key={label} type="button" className="btn btn-sm" onClick={() => setNext(todayIso(days))}>{t(label)}</button>)}
          </div></div>}
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="page-actions"><button className="btn btn-primary" disabled={busy}>{t("reachout.save")}</button></div>
    </form>
  );
}

export function ReachoutList({ items, onChange }: { items: Reachout[]; onChange: () => void }) {
  const { t } = useI18n();
  const { user, isAdmin } = useSession();
  const remove = async (id: number) => { if (window.confirm(t("reachout.deleteConfirm"))) { await deleteReachout(id).catch((cause: Error) => window.alert(cause.message)); onChange(); } };
  if (!items.length) return <p className="muted">{t("reachout.empty")}</p>;
  return (
    <div className="activity-list">{items.map((r) => (
      <div className="activity-item" key={r.id}>
        <div className="activity-head">
          <strong>{t(`reachout.channel.${r.channel}`)}</strong>
          <span>{t(`reachout.outcome.${r.outcome}`)}{r.user_name ? ` · ${r.user_name}` : ""}</span>
          <time>{formatDbDate(r.at)}</time>
          {(isAdmin || r.user_id === user?.id) && <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => void remove(r.id)} aria-label={t("common.delete")}><Icon name="trash" size={14} /></button>}
        </div>
        {r.note && <div style={{ whiteSpace: "pre-wrap" }}>{r.note}</div>}
      </div>
    ))}</div>
  );
}

export default function ReachoutsCard({ customerId }: { customerId: number }) {
  const { t } = useI18n();
  const [items, setItems] = useState<Reachout[]>([]);
  const [adding, setAdding] = useState(false);
  const load = () => customerReachouts(customerId).then(setItems).catch(() => setItems([]));
  useEffect(() => { void load(); }, [customerId]);
  return (
    <section className="card">
      <div className="card-header"><h2>{t("reachout.title")}</h2><button type="button" className="btn btn-sm" onClick={() => setAdding(!adding)}>{adding ? t("common.cancel") : <><Icon name="plus" size={15} />{t("reachout.add")}</>}</button></div>
      <div className="card-body">{adding ? <ReachoutForm customerId={customerId} onSaved={() => { setAdding(false); void load(); }} /> : <ReachoutList items={items} onChange={() => void load()} />}</div>
    </section>
  );
}
