import { useState, type FormEvent } from "react";
import { ClipboardCheck } from "lucide-react";
import { categories, followUpSchema, istanbulDate, reportedAmount, risks, statuses, type FollowUpInput } from "@/lib/corporate-follow-up";

type RecordEntry = FollowUpInput & { id: string; taskLabel?: string };
type TaskReport = { taskId: number; businessProfileId: number; taskTitle: string };
const initial: FollowUpInput = {
  category: "corporate", title: "", reference: "", status: "pending", nextStep: "", assignee: "",
  dueDate: "", evidence: "", approvalPending: true, risk: "medium", amount: "", verifiedOn: "", task: "", isTest: false,
};
const field = "grid min-w-0 gap-1 text-sm font-medium";
const control = "w-full min-w-0 border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-base text-[var(--ink)]";

export function CorporateFollowUp({ reports, onOpenReports }: { reports: TaskReport[]; onOpenReports: () => void }) {
  const [entries, setEntries] = useState<RecordEntry[]>([]);
  const [filter, setFilter] = useState<keyof typeof categories>("corporate");
  const [draft, setDraft] = useState<FollowUpInput>(initial);
  const [editing, setEditing] = useState<RecordEntry | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const keys = new Map(reports.map(report => [`${report.businessProfileId}:${report.taskId}`, report]));
  const update = <K extends keyof FollowUpInput,>(key: K, value: FollowUpInput[K]) =>
    setDraft(old => ({ ...old, [key]: value }));
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const result = followUpSchema.safeParse(draft);
    if (!result.success) {
      const issue = result.error.issues[0];
      setError(issue.code === "custom" ? issue.message : "Zorunlu alanları ve tarihleri kontrol edin.");
      return;
    }
    const task = keys.get(result.data.task);
    const taskLabel = task ? `${task.taskTitle} · Görev #${task.taskId}` :
      editing && editing.task === result.data.task ? editing.taskLabel : undefined;
    const entry = { ...result.data, id: editing?.id ?? crypto.randomUUID(), taskLabel };
    setEntries(old => editing ? old.map(item => item.id === editing.id ? entry : item) : [...old, entry]);
    setFilter(entry.category);
    setDraft({ ...initial, category: entry.category });
    setEditing(null);
    setNotice(editing ? "Kayıt bu oturumda güncellendi." : "Kayıt bu önizleme oturumuna eklendi.");
  }
  return (
    <section className="mmt-panel mt-5" aria-labelledby="corporate-follow-up-title">
      <h2 id="corporate-follow-up-title"><ClipboardCheck size={18} aria-hidden="true" />Kurumsal iş, icra ve bloke takibi</h2>
      <p className="mmt-management-sub">Geliştirme önizlemesi · Kayıtlar yalnız bu açık ekranda kalır; sayfayı yenileyince kaybolur. Ortak veritabanına yazılmaz. Banka, UYAP ve resmî gönderim bağlantısı yoktur.</p>
      <p className="mt-2 text-sm">Şifre, PIN, OTP, kimlik veya hesap numarası ve gizli belge bağlantısı girmeyin.</p>
      <form className="mt-5 grid gap-3 sm:grid-cols-2" onSubmit={save}>
        <label className={field}>Kategori<select className={control} value={draft.category} onChange={e => update("category", e.target.value as FollowUpInput["category"])}>{Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label className={field}>Kurum / dosya adı<input className={control} required maxLength={120} value={draft.title} onChange={e => update("title", e.target.value)} /></label>
        <label className={field}>Dosya veya iş referansı<input className={control} required maxLength={80} value={draft.reference} onChange={e => update("reference", e.target.value)} /></label>
        <label className={field}>Sorumlu<input className={control} required maxLength={120} value={draft.assignee} onChange={e => update("assignee", e.target.value)} /></label>
        <label className={field}>Son durum<select className={control} value={draft.status} onChange={e => update("status", e.target.value as FollowUpInput["status"])}>{Object.entries(statuses).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label className={field}>Son tarih<input className={control} type="date" value={draft.dueDate} onChange={e => update("dueDate", e.target.value)} /></label>
        <label className={field}>Risk<select className={control} value={draft.risk} onChange={e => update("risk", e.target.value as FollowUpInput["risk"])}>{Object.entries(risks).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label className={field}>Kanıt / belge bağlantısı<input className={control} type="url" maxLength={500} value={draft.evidence} onChange={e => update("evidence", e.target.value)} /></label>
        <label className={field}>Dosya hesabı / bloke tutarı (TL)<input className={control} inputMode="decimal" maxLength={15} value={draft.amount} onChange={e => update("amount", e.target.value)} /></label>
        <label className={field}>Tutarın kontrol tarihi<input className={control} type="date" max={istanbulDate()} value={draft.verifiedOn} onChange={e => update("verifiedOn", e.target.value)} /></label>
        <label className={field}>Mevcut görev raporuyla ilişkilendir<select className={control} value={draft.task} onChange={e => update("task", e.target.value)}>
          <option value="">Görev seçilmedi</option>
          {editing?.task && !keys.has(editing.task) && <option value={editing.task}>{editing.taskLabel}</option>}
          {[...keys].map(([key, task]) => <option key={key} value={key}>{task.taskTitle} · Görev #{task.taskId}</option>)}
        </select></label>
        <label className={field}>Yapılacak adım<textarea className={control} required rows={2} maxLength={500} value={draft.nextStep} onChange={e => update("nextStep", e.target.value)} /></label>
        <div className="flex flex-wrap gap-4 sm:col-span-2">
          <label><input type="checkbox" checked={draft.approvalPending} onChange={e => update("approvalPending", e.target.checked)} /> CIO onayı bekliyor</label>
          <label><input type="checkbox" checked={draft.isTest} onChange={e => update("isTest", e.target.checked)} /> TEST kaydı</label>
        </div>
        <p className="text-sm sm:col-span-2">Onay işareti yalnızca takip içindir; CIO kararı veya resmî onay üretmez.</p>
        {error && <p role="alert" className="text-sm sm:col-span-2">{error}</p>}
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <button className="mmt-action-link" type="submit">{editing ? "Değişikliği kaydet" : "Oturuma kayıt ekle"}</button>
          {editing && <button className="mmt-action-link" type="button" onClick={() => { setEditing(null); setDraft({ ...initial, category: filter }); setError(""); }}>Düzenlemeyi iptal et</button>}
          <button className="mmt-action-link" type="button" onClick={onOpenReports}>Mevcut görev raporlarına git</button>
        </div>
      </form>
      <p role="status" className="mt-3 text-sm">{notice}</p>
      <div className="mt-5 flex flex-wrap gap-3" role="group" aria-label="Takip kategorileri">
        {Object.entries(categories).map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} className={`mmt-action-link ${filter === id ? "underline" : ""}`} onClick={() => setFilter(id as typeof filter)}>{label}</button>)}
      </div>
      <div className="mt-4 grid gap-3">
        {!entries.some(item => item.category === filter) && <p className="mmt-empty-state">Bu kategoride oturum kaydı yok.</p>}
        {entries.filter(item => item.category === filter).map(item => (
          <article key={item.id} className="min-w-0 break-words border border-[var(--line)] bg-[var(--paper)] p-4">
            <h3 className="font-semibold">{item.isTest ? "TEST · " : ""}{item.title}</h3>
            <p className="mt-2 text-sm">{item.reference} · {statuses[item.status]} · Risk: {risks[item.risk]}</p>
            <p className="text-sm">Sorumlu: {item.assignee} · Son tarih: {item.dueDate || "Belirtilmedi"}{item.dueDate && item.dueDate < istanbulDate() && item.status !== "closed" ? " (geçti)" : ""}</p>
            <p className="text-sm">Sonraki adım: {item.nextStep}</p>
            <p className="text-sm">{reportedAmount(item.amount, item.verifiedOn)}</p>
            <p className="text-sm">{item.approvalPending ? "CIO onayı bekliyor" : "Bekleyen onay işaretlenmedi"}</p>
            {item.taskLabel && <p className="text-sm">Görev raporu: {item.taskLabel}</p>}
            {item.evidence && <a className="mmt-action-link" href={item.evidence} target="_blank" rel="noopener noreferrer">Belge bağlantısını aç (yeni sekme)</a>}
            <button className="mmt-action-link" type="button" onClick={() => { setEditing(item); setDraft(item); setNotice(`Düzenleniyor: ${item.title}`); setError(""); }}>Düzenle</button>
          </article>
        ))}
      </div>
    </section>
  );
}
