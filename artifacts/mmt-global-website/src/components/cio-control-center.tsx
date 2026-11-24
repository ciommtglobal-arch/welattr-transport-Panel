import { useMemo, useState } from "react";
import { AlertTriangle, History, RefreshCw, ServerCog, ShieldQuestion } from "lucide-react";
import type { OfficialInternalReviewOverview } from "@workspace/api-client-react";
import { OfficialQueueControls } from "./official-queue-controls";

type TaskCategory = "open" | "done" | "waiting";

export type CioTask = {
  id: string;
  title: string;
  category: TaskCategory;
  owner?: string;
  evidence?: string;
  status?: string;
  verification?: string;
  risk?: string;
  next?: string;
  approval?: string;
  updated?: string;
};

export type CioControlCenterProps = {
  board: {
    state: "loading" | "error" | "ready";
    source?: string;
    updatedAt?: string;
    tasks?: CioTask[];
    history?: string;
    internalReview?: OfficialInternalReviewOverview;
  };
  retry: () => void;
  reportConnection: "loading" | "verified" | "unverified";
};

const NONE = "Kayıt yok";
const has = (v?: string) => typeof v === "string" && v.trim().length > 0;
const show = (v?: string) => (has(v) ? v!.trim() : NONE);

const filters: Array<{ key: "all" | TaskCategory; label: string }> = [
  { key: "all", label: "Tümü" },
  { key: "open", label: "Açık" },
  { key: "waiting", label: "Bekliyor" },
  { key: "done", label: "Tamam" },
];

const categoryLabel: Record<TaskCategory, string> = { open: "Açık", waiting: "Bekliyor", done: "Tamam" };
const categoryTone: Record<TaskCategory, string> = {
  open: "bg-[#f4dfd0] text-[#a24721]",
  waiting: "bg-[#e5e3f0] text-[#4a4870]",
  done: "bg-[#e7ecea] text-[#4f6662]",
};

function Field({ label, value, testId }: { label: string; value?: string; testId: string }) {
  const present = has(value);
  return (
    <div className="min-w-0">
      <dt className="font-['Space_Mono',monospace] text-[10px] font-bold uppercase tracking-[.1em] text-[var(--muted)]">{label}</dt>
      <dd data-testid={testId} className={`mt-1 whitespace-pre-wrap break-words text-sm leading-6 ${present ? "text-[var(--ink)]" : "italic text-[var(--muted)]"}`}>
        {show(value)}
      </dd>
    </div>
  );
}

export function CioControlCenter({ board, retry, reportConnection }: CioControlCenterProps) {
  const [filter, setFilter] = useState<"all" | TaskCategory>("all");
  const [historyOpen, setHistoryOpen] = useState(false);
  const tasks = useMemo(() => board.tasks ?? [], [board.tasks]);

  const counts = useMemo(() => ({
    all: tasks.length,
    open: tasks.filter((t) => t.category === "open").length,
    waiting: tasks.filter((t) => t.category === "waiting").length,
    done: tasks.filter((t) => t.category === "done").length,
  }), [tasks]);

  const visible = filter === "all" ? tasks : tasks.filter((t) => t.category === filter);

  // Decisions/risks reference the same rows; shown as compact pointers only.
  const attention = useMemo(
    () => tasks.filter((t) => t.category === "waiting" || (t.category !== "done" && has(t.risk))),
    [tasks],
  );

  const services: Array<{ name: string; label: string; note: string; verified: boolean }> = [
    { name: "ChatGPT", label: "Doğrulanmadı", note: "Bu uygulamadan entegrasyon kanıtı yok.", verified: false },
    { name: "Gemini", label: "Doğrulanmadı", note: "Bu panelde dış entegrasyon kanıtı yok.", verified: false },
    { name: "Replit", label: "Barındırma bağlamı", note: "Uygulama şu anda Replit üzerinde barındırılıyor. Agent çalışma zamanı entegrasyonu doğrulanmadı.", verified: false },
    { name: "GitHub", label: "Doğrulanmadı", note: "Depo bağlantısı bu panelden doğrulanmadı.", verified: false },
    { name: "Render", label: "Doğrulanmadı", note: "Dağıtım bağlantısı bu panelden doğrulanmadı.", verified: false },
    {
      name: "Neon",
      label: "Doğrulanmadı",
      note: reportConnection === "verified"
        ? "Rapor API'si yanıt verdi; bu yalnızca mevcut uygulamanın rapor API'sini doğrular, Neon host veya branch'ini doğrulamaz."
        : "Neon host ve branch bu panelden doğrulanmadı.",
      verified: false,
    },
    { name: "Telegram", label: "Doğrulanmadı", note: "Bot veya kanal bağlantısı doğrulanmadı.", verified: false },
  ];

  const reportText = reportConnection === "loading"
    ? "Rapor API'si kontrol ediliyor…"
    : reportConnection === "verified"
      ? "Mevcut uygulama rapor API'si yanıt verdi (yalnızca bu API doğrulandı)."
      : "Mevcut uygulama rapor API'si doğrulanamadı.";

  return (
    <section className="mmt-panel mt-[14px] ph-no-capture" aria-labelledby="cio-control-title" data-testid="section-cio-control">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <p className="mmt-kicker">CIO kontrol merkezi</p>
          <h2 id="cio-control-title" className="!mb-2 !mt-2"><ServerCog size={18} aria-hidden="true" />Görev panosu ve bağlantı kanıtları</h2>
          <p className="mmt-management-sub">Yalnızca kaynak kayıtlarında bulunan alanlar gösterilir. Eksik alanlar tahmin edilmez; “{NONE}” olarak işaretlenir.</p>
        </div>
        <dl className="grid shrink-0 gap-1 text-xs text-[var(--muted)] sm:text-right">
          <div><dt className="inline">Kaynak: </dt><dd className="inline break-words" data-testid="text-board-source">{show(board.source)}</dd></div>
          <div><dt className="inline">Güncelleme: </dt><dd className="inline" data-testid="text-board-updated">{show(board.updatedAt)}</dd></div>
        </dl>
      </div>

      <p className="mt-4 border-l-2 border-[var(--orange)] bg-[#e4e8e4] px-4 py-3 text-xs leading-6 text-[#5c6973]" role="status" data-testid="status-report-connection">{reportText}</p>
      {board.state === "ready" && <p className="mt-3 text-sm" data-testid="status-official-internal-review">
        <a href="#official-notices" className="mmt-action-link">Resmî takip</a>{" · "}
        {board.internalReview?.status === "READ_ONLY" && board.internalReview.openRecords !== undefined && board.internalReview.missingOriginal !== undefined
          ? `${board.internalReview.openRecords} açık kayıt, ${board.internalReview.missingOriginal} asıl belge bekliyor. Kaynak: resmî takip kayıtları (salt okunur).`
          : "Resmî takip kaynağı doğrulanamadı."}{" "}
        Bu sayılar kaynak kayıt sayılarıdır; kuyruk veya çalışan worker kanıtı değildir.
        {" "}İç worker varsayılan kapalıdır; açık geliştirme ve verified-pilot izinleri olmadan çalışmaz.
        Kayıt bazındaki kuyruk durumu devam özetinde gösterilir.
      </p>}
      {board.state === "ready" && <OfficialQueueControls />}

      {board.state === "loading" && (
        <div className="mt-5 grid gap-3" role="status" aria-label="Görev panosu yükleniyor" data-testid="status-board-loading">
          {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse border border-[var(--line)] bg-[#f0eee8]" />)}
        </div>
      )}

      {board.state === "error" && (
        <div className="mmt-empty-state mt-5" role="alert" data-testid="error-board">
          <p className="m-0">Görev panosu yüklenemedi. Kaynak veya bağlantı doğrulanamadı.</p>
          <button type="button" onClick={retry} className="mmt-action-link" data-testid="button-board-retry"><RefreshCw size={15} aria-hidden="true" /> Yeniden dene</button>
        </div>
      )}

      {board.state === "ready" && (
        <>
          <div className="mt-5 flex flex-wrap gap-2 pb-1" role="group" aria-label="Görev filtresi">
            {filters.map((f) => {
              const active = filter === f.key;
              return (
                <button key={f.key} type="button" aria-pressed={active} onClick={() => setFilter(f.key)}
                  data-testid={`button-filter-${f.key}`}
                  className={`min-h-11 shrink-0 border px-4 text-[13px] font-bold transition-colors ${active ? "border-[var(--navy)] bg-[var(--navy)] text-[var(--paper)]" : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--orange)]"}`}>
                  {f.label} <span className="ml-1 font-['Space_Mono',monospace] text-[11px] opacity-70">{counts[f.key]}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_.6fr]">
            <div className="min-w-0">
              {visible.length === 0 ? (
                <p className="mmt-empty-state" data-testid="text-board-empty">Bu filtrede kayıt yok.</p>
              ) : (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {visible.map((t) => (
                    <li key={t.id} id={`cio-task-${t.id}`} data-testid={`row-task-${t.id}`} className="min-w-0 scroll-mt-6 border border-[var(--line)] bg-[var(--paper)] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="m-0 font-['Space_Mono',monospace] text-[10px] text-[var(--muted)]">#{t.id}</p>
                          <h3 className="m-0 mt-1 break-words font-['Manrope',sans-serif] text-[15px] font-bold">{t.title}</h3>
                        </div>
                        <span className={`shrink-0 px-2 py-1 font-['Space_Mono',monospace] text-[10px] font-bold uppercase tracking-[.08em] ${categoryTone[t.category]}`}>{categoryLabel[t.category]}</span>
                      </div>
                      <dl className="m-0 mt-4 grid gap-x-5 gap-y-3 sm:grid-cols-2">
                        <Field label="Sorumlu" value={t.owner} testId={`text-owner-${t.id}`} />
                        <Field label="Durum" value={t.status} testId={`text-status-${t.id}`} />
                        <Field label="Kanıt / bağlantı / dosya veya commit" value={t.evidence} testId={`text-evidence-${t.id}`} />
                        <Field label="Doğrulama" value={t.verification} testId={`text-verification-${t.id}`} />
                        <Field label="Risk" value={t.risk} testId={`text-risk-${t.id}`} />
                        <Field label="Sonraki adım" value={t.next} testId={`text-next-${t.id}`} />
                        <Field label="Onay" value={t.approval} testId={`text-approval-${t.id}`} />
                        <Field label="Güncelleme" value={t.updated} testId={`text-updated-${t.id}`} />
                      </dl>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <aside className="min-w-0" aria-labelledby="cio-attention-title">
              <h3 id="cio-attention-title" className="m-0 flex items-center gap-2 font-['Manrope',sans-serif] text-sm font-bold">
                <AlertTriangle size={16} className="text-[var(--orange)]" aria-hidden="true" />Bekleyen kararlar ve açık riskler
              </h3>
              <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Aynı satırlardan türetilir; ayrıntılar listede.</p>
              {attention.length === 0 ? (
                <p className="mmt-empty-state mt-3 !min-h-0" data-testid="text-attention-empty">Bekleyen karar veya açık risk kaydı yok.</p>
              ) : (
                <ul className="m-0 mt-3 grid list-none gap-2 p-0">
                  {attention.map((t) => (
                    <li key={t.id} data-testid={`row-attention-${t.id}`}>
                      <button type="button" data-testid={`button-attention-${t.id}`}
                        onClick={() => { setFilter("all"); requestAnimationFrame(() => document.getElementById(`cio-task-${t.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })); }}
                        className="w-full min-h-11 border-l-2 border-[var(--orange)] bg-[#f0eee8] px-3 py-2 text-left hover:bg-[#ebe6dc]">
                        <span className="block break-words text-[13px] font-semibold">{t.title}</span>
                        <span className="mt-1 block text-[11px] text-[var(--muted)]">
                          {has(t.risk) ? "Açık risk" : "Görev bekliyor"} · CIO kapısı: {show(t.approval)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>

          <div className="mt-6 border-t border-[var(--line)] pt-4">
            <button type="button" onClick={() => setHistoryOpen((v) => !v)} aria-expanded={historyOpen}
              className="mmt-action-link !mt-0" data-testid="button-toggle-history">
              <History size={15} aria-hidden="true" /> {historyOpen ? "Geçmişi gizle" : "Geçmişi göster"}
            </button>
            {historyOpen && (
              has(board.history)
                ? <pre data-testid="text-board-history" className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words border border-[var(--line)] bg-[var(--paper)] p-4 font-['Space_Mono',monospace] text-xs leading-6 text-[var(--ink)]">{board.history}</pre>
                : <p className="mmt-empty-state mt-3 !min-h-0" data-testid="text-history-empty">{NONE}</p>
            )}
          </div>
        </>
      )}

      <div className="mt-6 border-t border-[var(--line)] pt-5" aria-labelledby="cio-services-title">
        <h3 id="cio-services-title" className="m-0 flex items-center gap-2 font-['Manrope',sans-serif] text-sm font-bold">
          <ShieldQuestion size={16} className="text-[var(--orange)]" aria-hidden="true" />Hizmetler ve kanıt durumu
        </h3>
        <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Bu panel dış hizmetlere çağrı yapmaz. Etiketler yalnızca mevcut kanıtı yansıtır.</p>
        <ul className="m-0 mt-3 grid list-none gap-2 p-0 sm:grid-cols-2 xl:grid-cols-4">
          {services.map((s) => (
            <li key={s.name} data-testid={`card-service-${s.name.toLowerCase()}`} className="min-w-0 border border-[var(--line)] bg-[var(--paper)] p-3">
              <div className="flex items-center justify-between gap-2">
                <strong className="font-['Manrope',sans-serif] text-sm">{s.name}</strong>
                <span className={`px-2 py-0.5 font-['Space_Mono',monospace] text-[9px] font-bold uppercase tracking-[.08em] ${s.name === "Replit" ? "bg-[#e7ecea] text-[#4f6662]" : "bg-[#f4dfd0] text-[#a24721]"}`}>{s.label}</span>
              </div>
              <p className="m-0 mt-2 break-words text-xs leading-5 text-[var(--muted)]">{s.note}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
