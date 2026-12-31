import { useEffect, useState } from "react";
import Icon from "../components/Icon";
import { LeadFormModal } from "../components/LeadModals";
import { ReachoutForm, ReachoutList } from "../components/Reachouts";
import { deleteLead, getLead, Lead, Reachout, Stage, stages, updateLead, winLead } from "../data/leads";
import { fill, formatDay, formatMoney } from "../lib/format";
import { mailtoLink, telLink } from "../lib/email";
import { useI18n } from "../i18n/I18nProvider";
import { useSession } from "../session";
import { href, navigate } from "../router";

export default function LeadPage({ id }: { id: number }) {
  const { t } = useI18n();
  const { isAdmin } = useSession();
  const [lead, setLead] = useState<(Lead & { reachouts: Reachout[] }) | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const load = () => getLead(id).then((l) => { setLead(l); setReason(l.lost_reason ?? ""); }).catch((cause: Error) => setError(cause.message));
  useEffect(() => { void load(); }, [id]);
  const act = async (work: () => Promise<unknown>) => { setError(""); try { await work(); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : t("common.saveError")); } };

  const back = <a className="back-link" href={href({ name: "leads" })}><Icon name="back" size={15} />{t("lead.title")}</a>;
  if (!lead) return <div className="page">{back}<div className="empty">{error || t("common.loading")}</div></div>;

  const win = () => { if (window.confirm(fill(t("lead.winConfirm"), { name: lead.name }))) void act(async () => { navigate({ name: "customer", id: (await winLead(lead.id)).customer_id }); }); };
  const remove = async () => {
    if (!window.confirm(fill(t("lead.deleteConfirm"), { name: lead.name }))) return;
    try { await deleteLead(lead.id); navigate({ name: "leads" }); } catch (cause) { setError(cause instanceof Error ? cause.message : t("common.saveError")); }
  };
  const info: [string, string | null][] = [
    [t("customer.contactPerson"), lead.contact_person], [t("customer.phone"), lead.phone], [t("customer.email"), lead.email], [t("customer.address"), lead.address], [t("lead.town"), lead.town],
    [t("lead.category"), lead.category], [t("lead.value"), lead.value ? formatMoney(lead.value) : null], [t("lead.source"), lead.source], [t("lead.added"), formatDay(lead.created_at)]];

  return (
    <div className="page">
      {back}
      <header className="page-header">
        <div><div className="title-row"><h1>{lead.name}</h1><span className="badge">{t(`lead.industry.${lead.industry}`)}</span>{lead.do_not_contact && <span className="badge danger">{t("lead.doNotContact")}</span>}</div></div>
        <div className="page-actions">
          {lead.phone && !lead.do_not_contact && <a className="btn" href={telLink(lead.phone)}><Icon name="phone" size={16} />{t("customer.call")}</a>}
          {lead.email && !lead.do_not_contact && <a className="btn" href={mailtoLink(lead.email)}><Icon name="mail" size={16} />{t("email.send")}</a>}
          {lead.website && <a className="btn" href={lead.website} target="_blank" rel="noopener noreferrer"><Icon name="globe" size={16} />{t("lead.website")}</a>}
          <button type="button" className="btn" onClick={() => setEditing(true)}><Icon name="pencil" size={16} />{t("common.edit")}</button>
          {isAdmin && <button type="button" className="btn btn-icon btn-danger" onClick={() => void remove()} title={t("common.delete")} aria-label={t("common.delete")}><Icon name="trash" size={16} /></button>}
          {lead.customer_id ? <a className="btn btn-primary" href={href({ name: "customer", id: lead.customer_id })}>{t("lead.openCustomer")}</a> : <button type="button" className="btn btn-primary" onClick={win}><Icon name="check" size={16} />{t("lead.win")}</button>}
        </div>
      </header>
      {error && <div className="alert error">{error}</div>}
      <div className="detail-grid">
        <div className="detail-main">
          {!lead.do_not_contact && <section className="card"><div className="card-header"><h2>{t("reachout.add")}</h2></div><div className="card-body"><ReachoutForm leadId={lead.id} onSaved={() => void load()} /></div></section>}
          <section className="card"><div className="card-header"><h2>{t("reachout.title")}</h2></div><div className="card-body"><ReachoutList items={lead.reachouts} onChange={() => void load()} /></div></section>
        </div>
        <div className="detail-side">
          <section className="card"><div className="card-body lead-next">
            <label className="field"><span>{t("lead.stage")}</span><select value={lead.stage} onChange={(e) => { const stage = e.target.value as Stage; if (stage === "won") win(); else void act(() => updateLead(lead.id, { stage })); }}>{stages.map((s) => <option key={s} value={s}>{t(`lead.stage.${s}`)}</option>)}</select></label>
            {lead.stage === "lost" ? <label className="field"><span>{t("lead.lostReason")}</span><input value={reason} onChange={(e) => setReason(e.target.value)} onBlur={() => { if (reason !== (lead.lost_reason ?? "")) void act(() => updateLead(lead.id, { lost_reason: reason })); }} /></label>
              : lead.stage !== "won" && !lead.do_not_contact && <label className="field"><span>{t("lead.followUp")}</span><input type="date" value={lead.follow_up_on ?? ""} onChange={(e) => void act(() => updateLead(lead.id, { follow_up_on: e.target.value || null }))} /></label>}
          </div></section>
          <section className="card"><div className="card-header"><h2>{t("customer.details")}</h2></div><div className="card-body"><dl className="info-list">{info.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div></section>
          {lead.notes && <section className="card"><div className="card-header"><h2>{t("customer.notes")}</h2></div><div className="card-body" style={{ whiteSpace: "pre-wrap" }}>{lead.notes}</div></section>}
        </div>
      </div>
      {editing && <LeadFormModal lead={lead} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void load(); }} />}
    </div>
  );
}
