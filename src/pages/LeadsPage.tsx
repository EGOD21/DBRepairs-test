import { useEffect, useMemo, useState } from "react";
import Icon from "../components/Icon";
import { LeadFormModal, LeadImportModal } from "../components/LeadModals";
import { industries, Industry, Lead, listLeads, Stage, stages, updateLead, winLead } from "../data/leads";
import { fill, formatDay, formatMoney, formatPlainDate, todayIso } from "../lib/format";
import { telLink } from "../lib/email";
import { useI18n } from "../i18n/I18nProvider";
import { href, navigate } from "../router";

const views = ["today", "board", "list"] as const;
type View = typeof views[number];
const COLUMN = 50; // cards drawn per column before "show all"

export default function LeadsPage({ view }: { view?: string }) {
  const { t } = useI18n();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [industry, setIndustry] = useState<Industry | "">("");
  const [town, setTown] = useState("");
  const [open, setOpen] = useState<"new" | "import" | null>(null);
  const [full, setFull] = useState<Stage | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const current: View = views.find((v) => v === view) ?? (window.matchMedia("(max-width: 760px)").matches ? "list" : "board"); // dragging cards needs a mouse
  const today = todayIso();

  const load = () => listLeads().then((rows) => { setLeads(rows); setError(""); }).catch(() => setError(t("common.databaseError"))).finally(() => setLoading(false));
  useEffect(() => { void load(); }, []);

  const towns = useMemo(() => [...new Set(leads.map((l) => l.town).filter((v): v is string => Boolean(v)))].sort(), [leads]);
  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    return leads.filter((l) => (!industry || l.industry === industry) && (!town || l.town === town)
      && (!words || [l.name, l.contact_person, l.email, l.phone, l.address, l.category, l.notes].some((v) => v?.toLowerCase().includes(words))));
  }, [leads, search, industry, town]);
  const due = shown.filter((l) => l.follow_up_on && l.follow_up_on <= today);

  async function move(lead: Lead, stage: Stage) {
    if (lead.stage === stage) return;
    if (stage === "won" && !window.confirm(fill(t("lead.winConfirm"), { name: lead.name }))) return;
    try { if (stage === "won") await winLead(lead.id); else await updateLead(lead.id, { stage }); }
    catch (cause) { window.alert(cause instanceof Error ? cause.message : t("common.saveError")); }
    await load();
  }

  const card = (l: Lead) => (
    <article key={l.id} className="lead-card" draggable onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(l.id)); e.dataTransfer.effectAllowed = "move"; }}>
      <a href={href({ name: "lead", id: l.id })}><strong>{l.name}</strong></a>
      <span className="muted">{[t(`lead.industry.${l.industry}`), l.town].filter(Boolean).join(" · ")}</span>
      <div className="title-row">
        {l.do_not_contact && <span className="badge danger">{t("lead.doNotContact")}</span>}
        {l.value ? <span className="badge">{formatMoney(l.value)}</span> : null}
        {l.follow_up_on && <span className={`badge ${l.follow_up_on <= today ? "warning" : ""}`}><Icon name="calendar" size={11} />{formatPlainDate(l.follow_up_on)}</span>}
      </div>
      <select className="input" aria-label={fill(t("lead.stageOf"), { name: l.name })} value={l.stage} onChange={(e) => void move(l, e.target.value as Stage)}>{stages.map((s) => <option key={s} value={s}>{t(`lead.stage.${s}`)}</option>)}</select>
    </article>
  );
  const table = (rows: Lead[], empty: string) => rows.length === 0 ? <div className="empty"><strong>{empty}</strong></div> : (
    <div className="table-wrap"><table className="responsive rows">
      <thead><tr><th>{t("lead.name")}</th><th>{t("lead.industry")}</th><th>{t("lead.town")}</th><th>{t("customer.phone")}</th><th>{t("lead.stage")}</th><th>{t("lead.lastReachout")}</th><th>{t("lead.followUp")}</th></tr></thead>
      <tbody>{rows.map((l) => (
        <tr key={l.id} className="clickable" onClick={() => navigate({ name: "lead", id: l.id })}>
          <td data-label={t("lead.name")} className="cell-title"><strong><a href={href({ name: "lead", id: l.id })}>{l.name}</a></strong>{l.do_not_contact && <div><span className="badge danger">{t("lead.doNotContact")}</span></div>}</td>
          <td data-label={t("lead.industry")} className="m-sub muted">{t(`lead.industry.${l.industry}`)}{l.town && <span className="phone-only"> · {l.town}</span>}</td>
          <td data-label={t("lead.town")} className="m-hide">{l.town ?? <span className="muted">—</span>}</td>
          <td data-label={t("customer.phone")} className={l.phone ? "nowrap m-end" : "m-hide"} onClick={(e) => e.stopPropagation()}>{l.phone ? <a href={telLink(l.phone)}>{l.phone}</a> : <span className="muted">—</span>}</td>
          <td data-label={t("lead.stage")} className="m-side"><span className={`badge ${l.stage === "won" ? "success" : l.stage === "lost" ? "" : "accent"}`}>{t(`lead.stage.${l.stage}`)}</span></td>
          <td data-label={t("lead.lastReachout")} className={l.last_channel ? "nowrap muted m-sub" : "nowrap m-hide"}>{l.last_channel ? `${t(`reachout.channel.${l.last_channel}`)}, ${formatDay(l.last_reachout_at)}` : <span className="muted">—</span>}</td>
          <td data-label={t("lead.followUp")} className={l.follow_up_on ? "nowrap m-sub m-follow" : "nowrap m-hide"} style={l.follow_up_on && l.follow_up_on < today ? { color: "var(--danger)", fontWeight: 600 } : undefined}><span className="phone-only">{t("lead.followUp")} </span>{formatPlainDate(l.follow_up_on)}</td>
        </tr>))}</tbody>
    </table></div>
  );

  return (
    <div className="page">
      <header className="page-header">
        <h1>{t("lead.title")}</h1>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => setOpen("import")}><Icon name="upload" size={16} />{t("lead.import")}</button>
          <button type="button" className="btn btn-primary" onClick={() => setOpen("new")}><Icon name="plus" size={16} />{t("lead.new")}</button>
        </div>
      </header>
      {error && <div className="alert error">{error}</div>}
      <nav className="tabs" aria-label={t("lead.title")}>{views.map((v) => <a key={v} href={href({ name: "leads", view: v })} className={current === v ? "active" : ""} aria-current={current === v ? "page" : undefined}>{t(`lead.view.${v}`)}{v === "today" && due.length > 0 ? ` (${due.length})` : ""}</a>)}</nav>
      <section className="card">
        <div className="toolbar">
          <div className="search"><Icon name="search" size={16} /><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("lead.search")} aria-label={t("lead.search")} /></div>
          <select className="input" aria-label={t("lead.industry")} value={industry} onChange={(e) => setIndustry(e.target.value as Industry | "")}><option value="">{t("lead.allIndustries")}</option>{industries.filter((i) => leads.some((l) => l.industry === i)).map((i) => <option key={i} value={i}>{t(`lead.industry.${i}`)}</option>)}</select>
          <select className="input" aria-label={t("lead.town")} value={town} onChange={(e) => setTown(e.target.value)}><option value="">{t("lead.allTowns")}</option>{towns.map((v) => <option key={v}>{v}</option>)}</select>
          <span className="count">{fill(t("lead.count"), { count: current === "today" ? due.length : shown.length })}</span>
        </div>
        {loading ? <div className="empty">{t("common.loading")}</div> : current === "today" ? table(due, t("lead.nothingDue")) : current === "list" ? table(shown, t("lead.empty")) : (
          <div className="lead-board">{stages.map((stage) => {
            const list = shown.filter((l) => l.stage === stage), value = list.reduce((sum, l) => sum + (l.value ?? 0), 0);
            return (
              <section key={stage} className={`lead-column${over === stage ? " over" : ""}`} aria-label={t(`lead.stage.${stage}`)}
                onDragOver={(e) => { e.preventDefault(); setOver(stage); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
                onDrop={(e) => { e.preventDefault(); setOver(null); const lead = leads.find((l) => String(l.id) === e.dataTransfer.getData("text/plain")); if (lead) void move(lead, stage); }}>
                <h2>{t(`lead.stage.${stage}`)} <span className="muted">{list.length}{value ? ` · ${formatMoney(value)}` : ""}</span></h2>
                <div className="lead-cards">{(full === stage ? list : list.slice(0, COLUMN)).map(card)}
                  {full !== stage && list.length > COLUMN && <button type="button" className="btn btn-sm" onClick={() => setFull(stage)}>{fill(t("lead.showAll"), { count: list.length })}</button>}</div>
              </section>);
          })}</div>)}
      </section>
      {open === "new" && <LeadFormModal onClose={() => setOpen(null)} onSaved={(id) => navigate({ name: "lead", id })} />}
      {open === "import" && <LeadImportModal onClose={() => setOpen(null)} onSaved={() => void load()} />}
    </div>
  );
}
