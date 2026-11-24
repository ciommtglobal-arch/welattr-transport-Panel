import { ManualGeminiReview } from "./manual-gemini-review";
import { FounderContinuation } from "./founder-continuation";
import { FollowUpEvidence } from "./follow-up-evidence";
import { useState, type FormEvent } from "react";
import { useListCorporateFollowUp, saveCorporateFollowUp, decideCorporateFollowUp, getCorporateFollowUpHistory,
  type CorporateFollowUpData as Data, type CorporateFollowUpDecision, type CorporateFollowUpVersion as Version } from "@workspace/api-client-react";
import { approvals, attachments, categories, complianceStatuses, complianceTypes, reportedAmount, risks, scopes, statuses } from "@/lib/corporate-follow-up";

type TaskReport = { taskId: number; businessProfileId: number; taskTitle: string };
const initial: Data = { scope: "company", category: "corporate", title: "", reference: "", status: "pending",
  nextStep: "", assignee: "", risk: "medium", isTest: false };
const field = "grid min-w-0 gap-1 text-sm font-medium";
const control = "w-full min-w-0 border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-base text-[var(--ink)]";
const textFields = [
  ["title", "Kayıt başlığı", 120, "text", true], ["institution", "Kurum", 120], ["documentType", "Dosya / evrak türü", 100],
  ["reference", "Dosya veya iş numarası", 80, "text", true], ["creditor", "Alacaklı", 120], ["debtor", "Borçlu", 120],
  ["amount", "Kapak hesabı / bloke tutarı (TL, manuel)", 16], ["verifiedOn", "Tutarın son doğrulama tarihi", 10, "date"],
  ["latestAction", "Son safahat işlemi", 500], ["latestActionOn", "Safahat tarihi", 10, "date"],
  ["dueDate", "Vade / süre adayı — doğrulama bekliyor", 10, "date"], ["objectionDeadline", "İtiraz süresi adayı — doğrulama bekliyor", 10, "date"],
  ["attachmentSource", "Haczin kaynak dosyası", 120], ["assignee", "Sorumlu", 120, "text", true],
  ["nextStep", "Senin sıradaki adımın", 500, "text", true], ["evidenceName", "Kanıt / evrak adı", 150], ["evidence", "Kanıt bağlantısı", 500, "url"],
  ["missingInformation", "Eksik / doğrulanmamış bilgi", 500],
] as const;
const labels: Record<string, string> = {
  ...Object.fromEntries(textFields.map(([key, label]) => [key, label])),
  scope: "Kapsam", category: "Kategori", status: "İş durumu", risk: "Risk", isTest: "TEST",
  attachment: "Haciz türü", task: "Görev", compliance: "Uyum başlığı", complianceStatus: "Uyum durumu",
  evidenceReference: "Özel arşiv referansı", evidenceSha256: "SHA-256 (dosya saklanmaz)",
};
function Values({ data }: { data: Data }) {
  const { notice: _, ...fields } = data;
  const display = { ...fields, scope: scopes[data.scope], category: categories[data.category], status: statuses[data.status],
    risk: risks[data.risk], isTest: data.isTest ? "Evet" : "Hayır", attachment: data.attachment && attachments[data.attachment],
    amount: data.amount && reportedAmount(data.amount, data.verifiedOn ?? ""), compliance: data.compliance && complianceTypes[data.compliance],
    complianceStatus: data.complianceStatus && complianceStatuses[data.complianceStatus] };
  return <dl className="break-words text-sm">{Object.entries(display).filter(([,value]) => Boolean(value)).map(([key, value]) =>
    <div key={key}><dt className="inline font-semibold">{labels[key]}: </dt><dd className="inline">{value}</dd></div>)}</dl>;
}
function Select({ label, value, options, onChange, optional, disabled }: {
  label: string; value?: string; options: Record<string, string>; onChange: (value: string) => void; optional?: boolean; disabled?: boolean;
}) {
  return <label className={field}>{label}<select className={control} required={!optional} disabled={disabled} value={value ?? ""} onChange={e => onChange(e.target.value)}>
    <option value="">{optional ? "Belirtilmedi" : "Seçin"}</option>
    {Object.entries(options).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
  </select></label>;
}

export function CorporateFollowUp({ reports, onOpenReports, userId }: { reports: TaskReport[]; onOpenReports: () => void; userId?: string | null }) {
  const query = useListCorporateFollowUp({ query: { queryKey: ["founder-corporate-follow-up", userId], enabled: Boolean(userId),
    retry: false, gcTime: 0, refetchOnMount: "always" } });
  const [scope, setScope] = useState<Data["scope"]>("company");
  const [category, setCategory] = useState<Data["category"]>("corporate");
  const [draft, setDraft] = useState<Data>(initial);
  const [editing, setEditing] = useState<Version | null>(null);
  const [review, setReview] = useState<Version | null>(null);
  const [decision, setDecision] = useState<CorporateFollowUpDecision["decision"] | "">("");
  const [note, setNote] = useState("");
  const [history, setHistory] = useState<Version[]>([]);
  const [busy, setBusy] = useState(false);
  const [hashing, setHashing] = useState(false);
  const [proofKey, setProofKey] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const tasks = Object.fromEntries(reports.map(task => [`${task.businessProfileId}:${task.taskId}`, task.taskTitle]));
  if (draft.task && !tasks[draft.task]) tasks[draft.task] = `Kayıtlı görev · ${draft.task}`;
  const set = <K extends keyof Data,>(key: K, value: Data[K]) => setDraft(old => ({ ...old, [key]: value }));
  async function act(work: () => Promise<void>) {
    if (busy || hashing || !query.isSuccess) return;
    setBusy(true); setError(""); setNotice("");
    try { await work(); }
    catch (cause) {
      const data = cause && typeof cause === "object" && "data" in cause ? cause.data : undefined;
      setError(data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error :
        "İşlem doğrulanamadı. Yeniden işlem yapmadan önce kayıtları kontrol edin.");
    } finally { setBusy(false); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void act(async () => {
      const row = await saveCorporateFollowUp({ id: editing?.id, version: editing?.version, data: draft });
      setEditing(null); setReview(null); setHistory([]); setScope(row.data.scope); setCategory(row.data.category);
      setDraft({ ...initial, scope: row.data.scope });
      setProofKey(key => key + 1);
      setNotice("Kayıt kaydedildi; onayın bekleniyor. İç görevin gerçekten oluşup oluşmadığı aşağıdaki kayıt kartında doğrulanır.");
      await query.refetch();
    });
  }
  function recordDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || !decision) return;
    void act(async () => {
      await decideCorporateFollowUp(review.id, { version: review.version, hash: review.hash, decision, note });
      setReview(null); setHistory([]); setNotice("CIO kararı kaydedildi; dış işlem yapılmadı.");
      await query.refetch();
    });
  }
  const visible = (query.isSuccess ? query.data : []).filter(row => !row.data.notice && row.data.scope === scope && row.data.category === category);
  return <section className="mmt-panel mt-5" aria-labelledby="corporate-follow-up-title">
    <h2 id="corporate-follow-up-title">Kurumsal evrak, iş, icra ve bloke takibi</h2>
    <p className="mmt-management-sub">Sen ve dijital sistem için kurucuya özel geliştirme alanı. Evrak depolama, resmî kurum erişimi, e-imza, ödeme ve gönderim kapalı. Yalnız kanıt referansı ve parmak izi saklanır.</p>
    <p className="text-sm">Şifre, PIN, OTP, kimlik veya hesap numarası, belge içeriği ve gizli bağlantı girmeyin. Uyum durumları kullanıcı beyanıdır; kurum bağlantısı yoktur.</p>
    {query.isPending && <p role="status">Kayıtlar yükleniyor…</p>}
    {query.isError && <p role="alert">Kalıcı kayıt erişimi doğrulanamadı. <button type="button" className="mmt-action-link" onClick={() => void query.refetch()}>Yeniden dene</button></p>}
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <form className="my-5 grid gap-3 sm:grid-cols-2" onSubmit={save}>
      <Select label="Kategori" value={draft.category} options={categories} onChange={value => setDraft(old => ({ ...old, category: value as Data["category"],
        scope: value === "compliance" ? "company" : old.scope, compliance: undefined, complianceStatus: undefined }))} />
      <Select label="Kapsam" value={draft.scope} options={scopes} disabled={draft.category === "compliance"} onChange={value => setDraft(old => ({ ...old, scope: value as Data["scope"], task: value === "personal" ? undefined : old.task }))} />
      {draft.category === "compliance" && <>
        <Select label="Uyum başlığı" value={draft.compliance} options={complianceTypes} onChange={value => set("compliance", value as Data["compliance"])} />
        <Select label="Uyum durumu" value={draft.complianceStatus} options={complianceStatuses} onChange={value => set("complianceStatus", value as Data["complianceStatus"])} />
      </>}
      {textFields.map(([key, label, maxLength, type = "text", required = false]) => <label key={key} className={field}>{label}
        <input className={control} type={type} required={required} maxLength={maxLength} inputMode={key === "amount" ? "decimal" : undefined}
          value={draft[key] ?? ""} onChange={e => set(key, e.target.value)} />
      </label>)}
      <FollowUpEvidence key={`${editing?.id ?? "new"}:${proofKey}`} value={draft} disabled={busy || hashing}
        onBusy={setHashing} onChange={proof => setDraft(old => ({ ...old, ...proof }))} />
      <p role="note" className="text-sm sm:col-span-2">Girilen vade ve itiraz tarihleri yalnız süre adayıdır; doğrulama bekliyor. Sistem kesin hukuki süre hesaplamaz. SHA-256, kayıt sürümünün içerik hash’inden ayrıdır.</p>
      <Select label="İş durumu" value={draft.status} options={statuses} onChange={value => set("status", value as Data["status"])} />
      <Select label="Risk" value={draft.risk} options={risks} onChange={value => set("risk", value as Data["risk"])} />
      <Select label="Haciz türü" value={draft.attachment} options={attachments} optional onChange={value => set("attachment", (value || undefined) as Data["attachment"])} />
      {draft.scope === "company" && <Select label="Mevcut şirket görevi" value={draft.task} options={tasks} optional onChange={value => set("task", value)} />}
      <label><input type="checkbox" checked={draft.isTest} onChange={e => set("isTest", e.target.checked)} /> TEST kaydı</label>
      <div className="flex flex-wrap gap-2 sm:col-span-2"><button className="mmt-action-link" type="submit" disabled={busy || hashing || !query.isSuccess}>{hashing ? "Parmak izi hesaplanıyor…" : editing ? "Yeni sürümü kaydet" : "Kalıcı kayıt ekle"}</button>
        {editing && <button className="mmt-action-link" type="button" disabled={busy || hashing} onClick={() => { setEditing(null); setDraft(initial); setProofKey(key => key + 1); }}>Düzenlemeyi iptal et</button>}
        <button className="mmt-action-link" type="button" onClick={onOpenReports}>Mevcut görev raporları</button>
      </div>
    </form>
    <div className="grid gap-3 sm:grid-cols-2">
      <Select label="Kapsama göre göster" value={scope} options={scopes} onChange={value => { if (value) setScope(value as Data["scope"]); setHistory([]); setReview(null); }} />
      <Select label="Kategoriye göre göster" value={category} options={categories} onChange={value => { if (value) setCategory(value as Data["category"]); setHistory([]); setReview(null); }} />
    </div>
    {query.isSuccess && scope === "company" && category === "compliance" && <ul className="my-3">
      {Object.entries(complianceTypes).map(([key,label]) => {
        const states = visible.filter(row => row.data.compliance === key).map(row => row.data.complianceStatus ? complianceStatuses[row.data.complianceStatus] : "Durum yok");
        return <li key={key}>{label}: {states.join(", ") || "Kayıt yok"}</li>;
      })}
    </ul>}
    <div className="my-4 grid gap-3">
      {query.isSuccess && !visible.length && <p className="mmt-empty-state">Bu kapsam ve kategoride kayıt yok.</p>}
      {visible.map(row => <article key={row.id} className="min-w-0 rounded border border-[var(--line)] p-3">
        <ManualGeminiReview target={{ kind: "case", id: row.id }} />
        <h3>{row.data.isTest ? "TEST · " : ""}{row.data.title}</h3>
        <p>{approvals[row.approval]} · Sürüm {row.version}</p>
        <section className="my-2 grid gap-1 break-words text-sm" aria-label="Kanıt ve senin sıradaki adımın">
          <p><strong>Senin sıradaki adımın:</strong> {row.data.nextStep}</p>
          <p><strong>İç görev nedeni:</strong> Bu kayıt sürümünün kanıt, tutar ve süre adayının senin incelemene sunulması. Başka onaycı yok.</p>
          <p><strong>Risk:</strong> {risks[row.data.risk]} · <strong>Eksik bilgi:</strong> {row.data.missingInformation || "Beyan edilmedi; eksiksizlik doğrulanmadı."}</p>
          <p><strong>Alacaklı / borçlu:</strong> {row.data.creditor || "Eksik"} / {row.data.debtor || "Eksik"}</p>
          <p><strong>Tutar:</strong> {row.data.amount ? reportedAmount(row.data.amount, row.data.verifiedOn ?? "") : "Tutar ve doğrulama tarihi eksik."}</p>
          <p><strong>Süre adayı — doğrulama bekliyor:</strong> {row.data.dueDate || row.data.objectionDeadline || "Tarih girilmedi."}</p>
          <p><strong>Kanıt:</strong> {row.data.evidenceName || "Belge adı eksik"} · {row.data.evidenceReference || "Özel arşiv referansı eksik"}</p>
          <p className="break-all"><strong>SHA-256:</strong> {row.data.evidenceSha256 || "Belge parmak izi eklenmedi."}</p>
          <p>Dosyanın kendisi uygulamada saklanmaz. Kaynak kayıt: {row.id} · Sürüm {row.version}</p>
        </section>
        <FounderContinuation key={`${userId}:${row.version}`} id={row.id} userId={userId}
          initiallyOpen hash={row.hash} version={row.version} />
        <details><summary>Kayıt ayrıntıları</summary><Values data={row.data} /></details>
        {row.data.evidence && <a className="mmt-action-link" href={row.data.evidence} target="_blank" rel="noopener noreferrer">Kanıt bağlantısını aç</a>}
        <div className="flex flex-wrap gap-2">
          <button className="mmt-action-link" type="button" disabled={busy || hashing} onClick={() => { setEditing(row); setDraft(row.data); setProofKey(key => key + 1); setNotice(`${row.data.title} düzenleniyor.`); document.getElementById("corporate-follow-up-title")?.scrollIntoView(); }}>Düzenle</button>
          <button className="mmt-action-link" type="button" disabled={busy} onClick={() => void act(async () => { setHistory([]); setHistory(await getCorporateFollowUpHistory(row.id)); })}>Geçmiş</button>
          {row.approval === "pending_review" && <button className="mmt-action-link" type="button" disabled={busy} onClick={() => { setReview(row); setDecision(""); setNote(""); }}>CIO kararı</button>}
        </div>
      </article>)}
    </div>
    {query.isSuccess && review && <form onSubmit={recordDecision} className="my-4 grid gap-2">
      <h3>CIO kararı: {review.data.title} · Sürüm {review.version}</h3><Values data={review.data} />
      <Select label="Karar" value={decision} options={{ approved: "Onayla", rejected: "Reddet", revision_requested: "Düzeltme iste" }} onChange={value => setDecision(value as typeof decision)} />
      <label className={field}>Gerekçe<textarea className={control} required minLength={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
      <p>Bu karar ödeme, e-imza veya resmî gönderim başlatmaz.</p>
      <div className="flex gap-2"><button className="mmt-action-link" disabled={busy}>Kararı kaydet</button>
        <button className="mmt-action-link" type="button" onClick={() => setReview(null)}>Vazgeç</button></div>
    </form>}
    {query.isSuccess && history.length > 0 && <div className="grid gap-2"><h3>Denetim geçmişi: {history[0]?.data.title}</h3>
      {history.map(row => <details key={row.version}><summary>Sürüm {row.version} · {row.at} · {approvals[row.approval]}</summary>
        <p className="break-all">Aktör: {row.actor}</p>{row.note && <p>Gerekçe: {row.note}</p>}
        {row.previous && <><h4>Önceki değerler {row.previousApproval ? `· ${approvals[row.previousApproval]}` : ""}</h4><Values data={row.previous} /></>}
        <h4>Yeni değerler</h4><Values data={row.data} />
      </details>)}
    </div>}
  </section>;
}
