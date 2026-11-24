import { useEffect, useRef, useState, type FormEvent } from "react";
import { useListCorporateFollowUp, saveCorporateFollowUp, decideCorporateFollowUp, useGetGmailIntake, useGetCorporateFollowUpHistory,
  type CorporateFollowUpData as Data, type CorporateFollowUpDecision, type CorporateFollowUpVersion as Version,
  type OfficialNotice, type OfficialNoticeDocument } from "@workspace/api-client-react";
import { summarizeNoticeFile } from "@/lib/official-notice-file";
import { FounderContinuation } from "./founder-continuation";

const phases: Record<OfficialNotice["phase"], string> = { new: "Yeni", document_pending: "Belge bekleniyor",
  reviewing: "İnceleniyor", action_pending: "Süre / işlem bekliyor", completed: "Tamamlandı" };
const sources: Record<OfficialNotice["source"], string> = { uets: "UETS / PTT", notary: "Noter" };
const risks: Record<Data["risk"], string> = { low: "Düşük", medium: "Orta", high: "Yüksek" };
const approvals: Record<Version["approval"], string> = { pending_review: "CIO kararı bekliyor", approved: "Onaylandı",
  rejected: "Reddedildi", revision_requested: "Düzeltme istendi" };
const field = "grid min-w-0 gap-1 text-sm font-medium";
const control = "w-full min-w-0 border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-base text-[var(--ink)]";

type Draft = { source: OfficialNotice["source"]; addressee: string; phase: OfficialNotice["phase"]; emailAt: string;
  operation?: OfficialNotice["operation"];
  institution: string; reference: string; title: string; assignee: string; risk: Data["risk"];
  latestAction: string; latestActionOn: string; nextStep: string; evidenceName: string; evidence: string; isTest: boolean };
const empty: Draft = { source: "uets", addressee: "", phase: "new", emailAt: "", institution: "", reference: "", title: "",
  assignee: "", risk: "medium", latestAction: "", latestActionOn: "", nextStep: "", evidenceName: "", evidence: "", isTest: false };
type Pending = { name: string; sha256: string; archiveReference: string; deliveredOn: string; servedOn: string;
  deadlineCandidateOn: string; deadlineSource?: OfficialNoticeDocument["deadlineSource"];
  suggestions: Awaited<ReturnType<typeof summarizeNoticeFile>>["suggestions"]; reviewed: boolean };

const effectivePhase = (n: OfficialNotice) => !n.document ? "document_pending" : n.phase;
const fmt = (v?: string) => v ? new Date(v).toLocaleString("tr-TR") : "";
const signaturePending = (row: Version) => row.data.notice?.operation === "legally_binding" &&
  row.approval !== "rejected" && row.approval !== "revision_requested";
const actionNames = { create: "Kayıt açıldı", update: "Kayıt güncellendi", decision: "CIO kararı kaydedildi" };

function NoticeTimeline({ row, userId }: { row: Version; userId?: string | null }) {
  const [open, setOpen] = useState(false);
  const history = useGetCorporateFollowUpHistory(row.id, { query: {
    queryKey: ["founder-official-notice-history", userId, row.id, row.version],
    enabled: open && Boolean(userId), retry: false, gcTime: 0,
  } });
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer">Denetim zaman çizelgesi</summary>
    {open && (history.isPending ? <p role="status">Sürüm geçmişi yükleniyor…</p>
      : history.isError ? <p role="alert">Sürüm geçmişi doğrulanamadı. <button type="button" className="mmt-action-link" onClick={() => void history.refetch()}>Yeniden dene</button></p>
      : <ol className="my-2 grid gap-2 border-l border-[var(--line)] pl-3 text-sm">
        {[...history.data].sort((a, b) => b.version - a.version).map(event => <li key={event.version}>
          <p><strong>Sürüm {event.version} · {actionNames[event.action]}</strong> · <time dateTime={event.at}>{fmt(event.at)}</time></p>
          <p>Aktör: {event.actor === userId ? "Kurucu (siz)" : "Yetkili aktör"} · {signaturePending(event) ? "Dijital imza bekliyor" : approvals[event.approval]}</p>
          {event.data.notice && <p>{event.previous?.notice && `${phases[effectivePhase(event.previous.notice)]} → `}{phases[effectivePhase(event.data.notice)]}{event.data.notice.document?.deadlineCandidateOn && ` · Süre adayı: ${event.data.notice.document.deadlineCandidateOn}`}</p>}
          {event.note && <p className="break-words">Karar gerekçesi: {event.note}</p>}
          <p className="break-all text-xs">Sürüm özeti: {event.hash}</p>
        </li>)}
      </ol>)}
  </details>;
}

function candidatePriority(row: Version, today: string) {
  const candidate = row.data.notice?.document?.deadlineCandidateOn;
  if (!candidate) return 2;
  if (candidate <= today) return 0;
  const days = (Date.parse(candidate) - Date.parse(today)) / 86_400_000;
  return days <= 3 ? 1 : 2;
}

function nextAction(row: Version): string {
  const n = row.data.notice!;
  if (!n.document) return "Orijinal belgeyi cihazdan seçip parmak izini ekleyin";
  if (signaturePending(row)) return "Dijital imza bekliyor · doğrulama bağlı değil";
  if (row.approval === "pending_review") return "Bu sürüm için CIO kararı verin";
  if (row.approval === "revision_requested" || row.approval === "rejected") return "Kaydı düzeltip yeni sürüm kaydedin";
  if (effectivePhase(n) === "completed") return "Takip tamamlandı";
  return row.data.nextStep;
}

export function OfficialNotices({ userId }: { userId?: string | null }) {
  const query = useListCorporateFollowUp({ query: { queryKey: ["founder-corporate-follow-up", userId], enabled: Boolean(userId),
    retry: false, gcTime: 0, refetchOnMount: "always" } });
  const gmail = useGetGmailIntake({ query: { queryKey: ["founder-gmail", userId], enabled: Boolean(userId), retry: false, gcTime: 0, refetchOnMount: "always" } });
  const [draft, setDraft] = useState<Draft>(empty);
  const [editing, setEditing] = useState<Version | null>(null);
  const [attachFor, setAttachFor] = useState<Version | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [review, setReview] = useState<Version | null>(null);
  const [decision, setDecision] = useState<CorporateFollowUpDecision["decision"] | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const selection = useRef(0);
  const documentHeading = useRef<HTMLHeadingElement>(null);
  const decisionHeading = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const set = <K extends keyof Draft,>(k: K, v: Draft[K]) => setDraft(o => ({ ...o, [k]: v }));
  useEffect(() => {
    if (attachFor) documentHeading.current?.focus();
    else if (review) decisionHeading.current?.focus();
  }, [attachFor, review]);

  function openAttachment(row: Version | null) {
    selection.current += 1;
    setReview(null);
    setAttachFor(row);
    setPending(null);
  }

  async function act(work: () => Promise<void>) {
    if (lock.current || !query.isSuccess) return;
    lock.current = true; setBusy(true); setError(""); setStatus("");
    try { await work(); }
    catch (cause) {
      const data = cause && typeof cause === "object" && "data" in cause ? cause.data : undefined;
      setError(data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error :
        "İşlem doğrulanamadı. Yeniden denemeden önce kayıtları kontrol edin.");
    } finally { lock.current = false; setBusy(false); }
  }

  function build(base: Data | undefined, d: Draft, document?: OfficialNoticeDocument): Data {
    const doc = document ?? base?.notice?.document;
    const notice: OfficialNotice = { source: d.source, addressee: d.addressee.trim(), phase: doc ? d.phase : "document_pending",
      ...(d.operation ? { operation: d.operation } : {}),
      ...(d.emailAt ? { email: { receivedAt: new Date(d.emailAt).toISOString() } } : {}), ...(doc ? { document: doc } : {}) };
    const opt = (v: string) => v.trim() || undefined;
    return { ...(base ?? {}), scope: "company", category: "corporate", status: base?.status ?? "pending", task: undefined,
      title: d.title.trim(), reference: d.reference.trim(), institution: opt(d.institution), assignee: d.assignee.trim(),
      risk: d.risk, latestAction: opt(d.latestAction), latestActionOn: opt(d.latestActionOn), nextStep: d.nextStep.trim(),
      evidenceName: opt(d.evidenceName), evidence: opt(d.evidence), isTest: d.isTest, notice };
  }

  function toDraft(row: Version): Draft {
    const n = row.data.notice!; const at = n.email?.receivedAt;
    return { source: n.source, addressee: n.addressee, operation: n.operation, phase: effectivePhase(n), emailAt: at ? new Date(new Date(at).getTime() - new Date(at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "",
      institution: row.data.institution ?? "", reference: row.data.reference, title: row.data.title, assignee: row.data.assignee,
      risk: row.data.risk, latestAction: row.data.latestAction ?? "", latestActionOn: row.data.latestActionOn ?? "",
      nextStep: row.data.nextStep, evidenceName: row.data.evidenceName ?? "", evidence: row.data.evidence ?? "", isTest: row.data.isTest };
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void act(async () => {
      await saveCorporateFollowUp({ id: editing?.id, version: editing?.version, data: build(editing?.data, draft) });
      setEditing(null); setDraft(empty); setReview(null);
      setStatus("Tebligat kaydedildi. CIO kararı bekliyor; dış işlem yapılmadı.");
      await query.refetch();
    });
  }

  async function pick(file: File | undefined) {
    if (lock.current) return;
    const picked = ++selection.current;
    setError(""); setPending(null);
    if (!file) return;
    try {
      const s = await summarizeNoticeFile(file);
      if (picked !== selection.current) return;
      const hasSug = Object.values(s.suggestions).some(Boolean);
      setPending({ name: s.name.slice(0, 150), sha256: s.sha256, archiveReference: "", deliveredOn: "", servedOn: "",
        deadlineCandidateOn: "", suggestions: s.suggestions, reviewed: !hasSug });
    } catch {
      if (picked === selection.current) setError("Belge parmak izi cihazda hesaplanamadı. Dosya gönderilmedi.");
    }
  }

  function attach(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const row = attachFor; const p = pending;
    if (!row || !p || !p.reviewed || !p.archiveReference.trim()) return;
    void act(async () => {
      const doc: OfficialNoticeDocument = { name: p.name, sha256: p.sha256, archiveReference: p.archiveReference.trim(),
        ...(p.deliveredOn ? { deliveredOn: p.deliveredOn } : {}), ...(p.servedOn ? { servedOn: p.servedOn } : {}) };
      if (p.deadlineCandidateOn && p.deadlineSource) {
        doc.deadlineCandidateOn = p.deadlineCandidateOn;
        doc.deadlineSource = p.deadlineSource;
      }
      const d = toDraft(row);
      await saveCorporateFollowUp({ id: row.id, version: row.version, data: build(row.data, { ...d, phase: d.phase === "document_pending" ? "reviewing" : d.phase }, doc) });
      setAttachFor(null); setPending(null);
      setStatus("Belge parmak izi yeni sürüm olarak kaydedildi. Belgenin kendisi cihazdan çıkmadı. CIO kararı bekliyor.");
      await query.refetch();
    });
  }

  function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!review || !decision || (decision === "approved" && (!review.data.notice?.document || signaturePending(review)))) return;
    void act(async () => {
      await decideCorporateFollowUp(review.id, { version: review.version, hash: review.hash, decision, note: note.trim() });
      setReview(null); setStatus("CIO kararı bu sürüm için kaydedildi; tarih veya işlem otomatik değiştirilmedi.");
      await query.refetch();
    });
  }

  const rows = (query.isSuccess ? query.data : []).filter(r => r.data.category === "corporate" && r.data.scope === "company" && r.data.notice);
  const newCount = rows.filter(r => r.action === "create" || r.data.notice?.phase === "new").length;
  const pendingCount = rows.filter(r => r.approval === "pending_review").length;
  const work = rows.filter(r => effectivePhase(r.data.notice!) !== "completed");
  const signedGate = work.filter(signaturePending);
  const today = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Istanbul" }).format();
  const top = [...rows].sort((a, b) => {
    const w = (r: Version) => !r.data.notice!.document ? 0 : r.approval === "pending_review" ? 1 : effectivePhase(r.data.notice!) === "completed" ? 9 : 2;
    return candidatePriority(a, today) - candidatePriority(b, today) ||
      w(a) - w(b) || ({ high: 0, medium: 1, low: 2 }[a.data.risk] - { high: 0, medium: 1, low: 2 }[b.data.risk]);
  }).find(r => effectivePhase(r.data.notice!) !== "completed");
  const g = gmail.isSuccess ? gmail.data : undefined;
  const gmailReady = Boolean(g?.configured && g.databaseReady && g.connected && g.tracking);
  const phaseLocked = !editing?.data.notice?.document;

  return <section id="official-notices" className="mmt-panel mt-5 ph-no-capture" aria-labelledby="official-notices-title" data-testid="section-official-notices">
    <h2 id="official-notices-title">Resmî Tebligatlar ve Evrak Takibi</h2>
    <p className="mmt-management-sub">Manuel kayıt. Orijinal belge yalnız bu cihazda okunur; uygulama belgeyi göndermez veya saklamaz, yalnız ad ve SHA-256 parmak izi kaydedilir. Yapay zekâya açılmaz.</p>
    <p className="text-sm">Şifre, OTP, e-imza PIN’i veya kurum oturum bilgisi girmeyin.</p>

    <div className="my-3 border border-[var(--line)] p-3" data-testid="card-next-action">
      <p className="text-sm font-semibold">Sıradaki işlem {query.isSuccess && <span data-testid="text-new-count">· {newCount} yeni · {pendingCount} karar bekleyen</span>}</p>
      {query.isPending && <p role="status">Tebligatlar yükleniyor…</p>}
      {query.isError && <p role="alert">Kayıtlar doğrulanamadı. <button type="button" className="mmt-action-link" data-testid="button-retry-notices" onClick={() => void query.refetch()}>Yeniden dene</button></p>}
      {query.isSuccess && !top && <p data-testid="text-no-action">Açık tebligat yok.</p>}
      {top && <><p className="text-lg font-semibold" data-testid="text-next-action">{nextAction(top)}</p>
        <p className="text-sm break-words">{top.data.title} · {top.data.reference} · {phases[effectivePhase(top.data.notice!)]}</p>
        <p className="text-sm">Sorumlu: {top.data.assignee}</p>
        {top.data.notice?.document?.deadlineCandidateOn && <p className="text-sm font-semibold">Süre adayı: {top.data.notice.document.deadlineCandidateOn} · Hukuki kontrol bekliyor{candidatePriority(top, today) < 2 ? " · Öncelikli inceleme" : ""}</p>}
        <button type="button" className="mmt-action-link" disabled={busy} data-testid="button-next-action" onClick={() => {
          if (!top.data.notice!.document) openAttachment(top);
          else if (top.approval === "pending_review") { openAttachment(null); setReview(top); setDecision(""); setNote(""); }
          else { setEditing(top); setDraft(toDraft(top)); document.getElementById("official-notices-title")?.scrollIntoView(); }
        }}>{!top.data.notice!.document ? "Belge ekle" : top.approval === "pending_review" ? "CIO kararı" : "Kaydı aç"}</button></>}
    </div>

    <p className="text-sm" data-testid="status-gmail">Gmail: {gmail.isPending ? "Durum yükleniyor…" : gmail.isError ? "Durum doğrulanamadı." :
      gmailReady ? "Bağlı · manuel kontrollü. Otomatik içe aktarma veya ek erişimi yok; e-posta zamanını elle girin." :
      <>Kurulum bekliyor ({!g?.configured ? "Google OAuth yapılandırılmadı" : !g.databaseReady ? "depolama doğrulanmadı" : !g.connected ? "Google onayıyla bağlanmadı" : "etiket veya gönderen kuralı yok"}). <a className="mmt-action-link" href="#gmail-intake" data-testid="link-gmail-intake">Gmail alımı</a></>}</p>
    <p className="text-sm">PTT UETS belge alımı: <strong>Kurulum bekliyor.</strong> Kuruma özel PTT entegrasyon yetkisi gerekir. Portal girişi yapılmaz.</p>
    <p className="text-sm">Dış işlemler kapalı. Bu paneldeki CIO kararı dijital imza değildir; başvuru, cevap veya ödeme başlatmaz.</p>
    <details className="my-3 border border-[var(--line)] p-3" data-testid="notice-work-queue">
      <summary className="cursor-pointer font-semibold">Otomasyon ve işlem kuyruğu {query.isSuccess && `· ${work.length} açık · ${signedGate.length} imza bekleyen`}</summary>
      <p className="my-2 text-sm">Mevcut takip kayıtlarından görünüm; arka planda iş çalıştırmaz. Gmail olay alımı ve PTT belge alımı erişim bekliyor. PDF OCR, otomatik görev, atama ve hatırlatma bağlı değil.</p>
      {query.isSuccess && work.length > 0 && <ul className="grid gap-2 text-sm">
        {work.map(row => <li key={row.id}><a className="mmt-action-link" href={`#tebligat-${row.id}`}>{row.data.title}</a>
          {" · "}{row.data.assignee}{" · "}{signaturePending(row) ? "Dijital imza bekliyor" : nextAction(row)}</li>)}
      </ul>}
      {query.isSuccess && work.length === 0 && <p className="text-sm">Açık işlem yok.</p>}
    </details>

    {error && <p role="alert" data-testid="text-error">{error}</p>}{status && <p role="status" data-testid="text-status">{status}</p>}

    <form className="my-5 grid gap-3 sm:grid-cols-2" onSubmit={save} data-testid="form-notice">
      <h3 className="sm:col-span-2">{editing ? `Düzenleniyor · Sürüm ${editing.version}` : "Yeni tebligat"}</h3>
      <label className={field}>Kaynak<select className={control} value={draft.source} data-testid="select-source" onChange={e => set("source", e.target.value as Draft["source"])}>
        {Object.entries(sources).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className={field}>Aşama<select className={control} value={phaseLocked ? "document_pending" : draft.phase} disabled={phaseLocked} data-testid="select-phase" onChange={e => set("phase", e.target.value as Draft["phase"])}>
        {Object.entries(phases).filter(([k]) => k !== "completed" || draft.operation !== "legally_binding").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {phaseLocked && <span className="text-xs font-normal">Belge eklenene kadar “Belge bekleniyor”.</span>}</label>
      <label className={field}>İşlem türü<select className={control} value={draft.operation ?? ""} disabled={editing?.data.notice?.operation === "legally_binding"}
        onChange={e => { const operation = e.target.value as NonNullable<Draft["operation"]> | "";
          setDraft(d => ({ ...d, operation: operation || undefined, phase: operation === "legally_binding" && d.phase === "completed" ? "action_pending" : d.phase })); }}>
        <option value="">Yalnız tebligat kaydı</option>
        <option value="internal_follow_up">İç takip · imza gerekmez</option>
        <option value="legally_binding">Hukuki sonuç doğuran dış işlem · imza gerekir</option>
      </select></label>
      {([["institution", "Kurum", 120, false], ["addressee", "Muhatap", 150, true], ["reference", "Referans (barkod)", 80, true],
        ["title", "Konu", 120, true], ["assignee", "Sorumlu", 120, true]] as const).map(([k, l, m, r]) =>
        <label key={k} className={field}>{l}<input className={control} required={r} maxLength={m} value={draft[k]} data-testid={`input-${k}`} onChange={e => set(k, e.target.value)} /></label>)}
      <label className={field}>Risk<select className={control} value={draft.risk} data-testid="select-risk" onChange={e => set("risk", e.target.value as Draft["risk"])}>
        {Object.entries(risks).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className={field}>Bildirim e-postası zamanı (manuel)<input className={control} type="datetime-local" value={draft.emailAt} data-testid="input-email-at" onChange={e => set("emailAt", e.target.value)} /></label>
      <label className={field}>Son işlem<input className={control} maxLength={500} value={draft.latestAction} data-testid="input-latest-action" onChange={e => set("latestAction", e.target.value)} /></label>
      <label className={field}>Son işlem tarihi<input className={control} type="date" value={draft.latestActionOn} data-testid="input-latest-action-on" onChange={e => set("latestActionOn", e.target.value)} /></label>
      <label className={field}>Kanıt adı<input className={control} maxLength={150} value={draft.evidenceName} data-testid="input-evidence-name" onChange={e => set("evidenceName", e.target.value)} /></label>
      <label className={field}>Kanıt bağlantısı (isteğe bağlı)<input className={control} type="url" maxLength={500} value={draft.evidence} data-testid="input-evidence-url" onChange={e => set("evidence", e.target.value)} /><span className="text-xs font-normal">Yalnız kendi erişim denetimi olan HTTPS bağlantısı. Şifre veya geçici erişim anahtarı eklemeyin.</span></label>
      <label className={`${field} sm:col-span-2`}>Sıradaki adım<input className={control} required maxLength={500} value={draft.nextStep} data-testid="input-next-step" onChange={e => set("nextStep", e.target.value)} /></label>
      <label><input type="checkbox" checked={draft.isTest} data-testid="checkbox-test" onChange={e => set("isTest", e.target.checked)} /> TEST kaydı</label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className="mmt-action-link" type="submit" disabled={busy || !query.isSuccess} data-testid="button-save-notice">{busy ? "Kaydediliyor…" : editing ? "Yeni sürümü kaydet" : "Tebligat ekle"}</button>
        {editing && <button className="mmt-action-link" type="button" data-testid="button-cancel-edit" onClick={() => { setEditing(null); setDraft(empty); }}>Vazgeç</button>}
      </div>
    </form>

    {attachFor && <form className="my-4 grid gap-2 border border-[var(--line)] p-3" onSubmit={attach} data-testid="form-attach">
      <h3 ref={documentHeading} tabIndex={-1}>Orijinal belge · {attachFor.data.title} · Sürüm {attachFor.version}</h3>
      <p className="text-sm">Dosya cihazda okunur, yalnız parmak izi hesaplanır. Metin (UTF-8) belgelerde öneriler çıkar; PDF yalnız parmak izi.</p>
      <input type="file" accept=".pdf,.txt,application/pdf,text/plain" disabled={busy} data-testid="input-notice-file" onChange={e => void pick(e.target.files?.[0])} />
      {pending && <>
        <p className="break-all text-sm" data-testid="text-file-hash">{pending.name} · SHA-256 {pending.sha256}</p>
        {!pending.reviewed && <div className="text-sm" data-testid="card-suggestions"><p className="font-semibold">Doğrulanmamış öneriler — kontrol edin:</p>
          <ul>{Object.entries(pending.suggestions).filter(([, v]) => v).map(([k, v]) => <li key={k}>{{ reference: "Referans", title: "Konu", institution: "Kurum", deliveredOn: "Teslim", servedOn: "Tebliğ", deadlineCandidateOn: "Süre adayı" }[k]}: {v}</li>)}</ul>
          <button type="button" className="mmt-action-link" data-testid="button-review-suggestions" onClick={() => setPending(p => p && { ...p, reviewed: true,
            deliveredOn: p.suggestions.deliveredOn ?? p.deliveredOn, servedOn: p.suggestions.servedOn ?? p.servedOn,
            deadlineCandidateOn: p.suggestions.deadlineCandidateOn ?? p.deadlineCandidateOn,
            deadlineSource: p.suggestions.deadlineCandidateOn ? "document_label" : p.deadlineSource })}>Önerileri inceledim, tarihleri forma al</button></div>}
        <label className={field}>Özel arşiv referansı<input className={control} required maxLength={150} value={pending.archiveReference} data-testid="input-archive-reference" onChange={e => setPending(p => p && { ...p, archiveReference: e.target.value })} /></label>
        <label className={field}>Teslim tarihi (bu belgeye bağlı)<input className={control} type="date" value={pending.deliveredOn} data-testid="input-delivered-on" onChange={e => setPending(p => p && { ...p, deliveredOn: e.target.value })} /></label>
        <label className={field}>Tebliğ tarihi (bu belgeye bağlı)<input className={control} type="date" value={pending.servedOn} data-testid="input-served-on" onChange={e => setPending(p => p && { ...p, servedOn: e.target.value })} /></label>
        <label className={field}>Belgede yazan süre adayı<input className={control} type="date" value={pending.deadlineCandidateOn} data-testid="input-candidate-deadline" onChange={e => setPending(p => p && { ...p, deadlineCandidateOn: e.target.value, deadlineSource: e.target.value ? "manual_document_review" : undefined })} /><span className="text-xs font-normal">Kesin süre değildir. Belgede açık tarih yoksa boş bırakın.</span></label>
      </>}
      <div className="flex gap-2"><button className="mmt-action-link" disabled={busy || !pending?.reviewed || !pending.archiveReference.trim()} data-testid="button-attach">Parmak izini kaydet</button>
        <button type="button" className="mmt-action-link" data-testid="button-cancel-attach" onClick={() => openAttachment(null)}>Vazgeç</button></div>
    </form>}

    {review && <form className="my-4 grid gap-2 border border-[var(--line)] p-3" onSubmit={decide} data-testid="form-decision">
      <h3 ref={decisionHeading} tabIndex={-1}>CIO kararı · {review.data.title} · Sürüm {review.version}</h3>
      <p className="break-all text-xs">Sürüm özeti {review.hash}{review.data.notice?.document && ` · Belge ${review.data.notice.document.sha256}`}</p>
      {!review.data.notice?.document && <p role="alert">Belge eklenmeden onay verilemez.</p>}
      <label className={field}>Karar<select className={control} required value={decision} data-testid="select-decision" onChange={e => setDecision(e.target.value as typeof decision)}>
        <option value="">Seçin</option>{review.data.notice?.document && !signaturePending(review) && <option value="approved">Onayla</option>}
        <option value="rejected">Reddet</option><option value="revision_requested">Düzeltme iste</option></select></label>
      <label className={field}>Gerekçe<textarea className={control} required minLength={3} maxLength={1000} value={note} data-testid="input-decision-note" onChange={e => setNote(e.target.value)} /></label>
      <p className="text-sm">{signaturePending(review) ? "Dijital imza bekliyor. Geçerli imza doğrulaması bağlı değil; yalnızca ret veya düzeltme kararı kaydedilebilir." : "Karar yalnız bu sürüme bağlanır; tarih, aşama veya dış işlem otomatik değişmez."}</p>
      <div className="flex gap-2"><button className="mmt-action-link" disabled={busy || !decision || (decision === "approved" && (!review.data.notice?.document || signaturePending(review)))} data-testid="button-save-decision">Kararı kaydet</button>
        <button type="button" className="mmt-action-link" data-testid="button-cancel-decision" onClick={() => setReview(null)}>Vazgeç</button></div>
    </form>}

    <div className="my-4 grid gap-3">
      {query.isSuccess && !rows.length && <p className="mmt-empty-state" data-testid="text-empty">Henüz resmî tebligat kaydı yok. İlk UETS/PTT veya noter bildirimini yukarıdan ekleyin.</p>}
      {rows.map(row => { const n = row.data.notice!; const doc = n.document;
        return <article key={row.id} id={`tebligat-${row.id}`} className="min-w-0 break-words border border-[var(--line)] p-3" data-testid={`card-notice-${row.id}`}>
          <h3>{row.data.isTest ? "TEST · " : ""}{row.data.title}</h3>
          <p className="text-sm">{sources[n.source]} · {phases[effectivePhase(n)]} · {signaturePending(row) ? "Dijital imza bekliyor" : approvals[row.approval]} · Sürüm {row.version} · Risk {risks[row.data.risk]}</p>
          <p className="text-sm font-semibold">Sıradaki: {nextAction(row)}</p>
          <FounderContinuation key={`${userId}:${row.version}`} id={row.id} userId={userId} />
          <details><summary>Ayrıntılar</summary><dl className="text-sm">
            <div><dt className="inline font-semibold">Kurum: </dt><dd className="inline">{row.data.institution || "—"}</dd></div>
            <div><dt className="inline font-semibold">Muhatap: </dt><dd className="inline">{n.addressee}</dd></div>
            <div><dt className="inline font-semibold">Referans: </dt><dd className="inline">{row.data.reference}</dd></div>
            <div><dt className="inline font-semibold">Sorumlu: </dt><dd className="inline">{row.data.assignee}</dd></div>
            {row.data.latestAction && <div><dt className="inline font-semibold">Son işlem: </dt><dd className="inline">{row.data.latestAction} {row.data.latestActionOn}</dd></div>}
            {row.data.evidenceName && <div><dt className="inline font-semibold">Kanıt: </dt><dd className="inline">{row.data.evidenceName}</dd></div>}
            {row.data.evidence && <div><dt className="inline font-semibold">Kanıt bağlantısı: </dt><dd className="inline break-all">{row.data.evidence}</dd></div>}
            <div><dt className="inline font-semibold">E-posta kaydı: </dt><dd className="inline">{n.email ? fmt(n.email.receivedAt) : "Yok"}</dd></div>
            <div><dt className="inline font-semibold">Belge: </dt><dd className="inline break-all">{doc ? `${doc.name} · ${doc.archiveReference} · ${doc.sha256}${doc.deliveredOn ? ` · Teslim ${doc.deliveredOn}` : ""}${doc.servedOn ? ` · Tebliğ ${doc.servedOn}` : ""}` : "Eklenmedi"}</dd></div>
            {doc?.deadlineCandidateOn && <div><dt className="inline font-semibold">Süre adayı: </dt><dd className="inline">{doc.deadlineCandidateOn} · {doc.deadlineSource === "document_label" ? "Kaynak belgedeki metin etiketi" : "Kaynak belgeden elle girildi"} · Hukuki kontrol bekliyor</dd></div>}
          </dl></details>
          <NoticeTimeline row={row} userId={userId} />
          <div className="flex flex-wrap gap-2">
            <button className="mmt-action-link" type="button" disabled={busy} data-testid={`button-edit-${row.id}`} onClick={() => { setEditing(row); setDraft(toDraft(row)); document.getElementById("official-notices-title")?.scrollIntoView(); }}>Düzenle</button>
            <button className="mmt-action-link" type="button" disabled={busy} data-testid={`button-attach-${row.id}`} onClick={() => openAttachment(row)}>{doc ? "Belgeyi değiştir" : "Belge ekle"}</button>
            {row.approval === "pending_review" && <button className="mmt-action-link" type="button" disabled={busy} data-testid={`button-decide-${row.id}`} onClick={() => { openAttachment(null); setReview(row); setDecision(""); setNote(""); }}>CIO kararı</button>}
          </div>
        </article>; })}
    </div>
  </section>;
}
