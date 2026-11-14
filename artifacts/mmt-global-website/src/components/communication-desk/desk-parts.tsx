import { useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetCommunicationDeskQueryKey,
  useCreateDeskRecord,
  useDecideDeskRecord,
  type DeskItem,
  type DeskSection,
  type DeskRecordInputKind,
  type DeskRecordInputSource,
  type DeskDecisionInputDecision,
} from "@workspace/api-client-react";
import { AlertTriangle, CheckCircle2, ExternalLink, FileLock2, Lock, RefreshCw, Save, Scale } from "lucide-react";
import { btnGhost, btnPrimary, classifyError, errorStatus, fmtDateTime, inputCls } from "@/components/logistics-ops/shared";
import { fmtTokens, isServerGenerated, MANUAL_SOURCE_NOTE, providerName, providerOutputUsable } from "./desk-ai-helpers";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;

export const sectionMeta: Record<DeskSection["key"], { label: string; hint: string }> = {
  tasks: { label: "Görevler", hint: "Size ve ekibe atanmış gerçek görevler" },
  reports: { label: "Raporlar", hint: "Görevlere bağlı kayıtlı raporlar" },
  messages: { label: "İç mesajlar", hint: "Elle kaydedilen ekip içi notlar" },
  notifications: { label: "Bildirimler", hint: "Sistem bildirim kayıtları" },
  ai: { label: "AI kayıtları", hint: "Sunucunun gerçek model yanıtları ve elle yapıştırılmış çıktılar" },
  memory: { label: "Hafıza", hint: "Kalıcı masa kayıtları" },
  approvals: { label: "CIO kuyruğu", hint: "Karar bekleyen kayıtlar" },
  history: { label: "Denetim geçmişi", hint: "Kim, ne zaman, ne yaptı" },
};

export const statusLabel: Record<string, string> = {
  pending_review: "İnceleme bekliyor",
  approved: "Onaylandı (kayıt)",
  rejected: "Reddedildi (kayıt)",
  revision_requested: "Revizyon istendi",
  recorded: "Kaydedildi",
};

function StatusTag({ status }: { status: string }) {
  const tone = status === "pending_review" ? "border-primary/70 text-primary" : status === "rejected" ? "border-red-400/60 text-red-300" : status === "approved" ? "border-emerald-400/50 text-emerald-300" : "border-border text-foreground/55";
  return <span className={`border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] ${tone}`}>{statusLabel[status] ?? status}</span>;
}

export function isDecidable(item: DeskItem) {
  return UUID.test(item.id) && typeof item.version === "number" && item.version >= 1 && typeof item.hash === "string" && HASH.test(item.hash) && item.status === "pending_review" && providerOutputUsable(item);
}

export function sourceText(item: DeskItem) {
  return isServerGenerated(item) && item.provider ? `${providerName[item.provider]} · ${item.model ?? "model?"}` : `elle: ${item.source}`;
}

export function SectionList({ section, isFounder, selectedId, onSelect, filter }: {
  section: DeskSection; isFounder: boolean; selectedId: string | null; onSelect: (id: string) => void; filter?: "mine" | "team" | "all";
}) {
  const unavailable = section.state === "unavailable";
  const warn = unavailable ? (
    <div className="mb-2 border border-dashed border-red-400/40 bg-red-400/5 px-4 py-3 text-sm text-red-200" role="alert" data-testid={`unavailable-${section.key}`}>
      <p className="flex items-center gap-2 font-semibold"><AlertTriangle size={14} />Bu bölüm tam okunamıyor</p>
      <p className="mt-1 text-xs leading-5 text-red-200/80">{section.message || "Kaynak erişilemedi."} {section.items.length ? "Aşağıdaki kayıtlar eksik olabilir." : "Bu, kayıt olmadığı anlamına gelmez."}</p>
    </div>
  ) : null;
  if (unavailable && section.items.length === 0) return warn;
  const items = section.items.filter((i) => filter === "mine" ? i.mine === true : filter === "team" ? i.mine !== true : true);
  return (
    <div>
      {warn}
      {!unavailable && section.message ? <p className="mb-2 text-xs text-foreground/50">{section.message}</p> : null}
      {items.length === 0 ? (
        <div className="flex flex-col items-center border border-dashed border-border px-5 py-10 text-center" data-testid={`empty-${section.key}`}>
          <FileLock2 className="h-8 w-8 text-foreground/25" strokeWidth={1.4} />
          <p className="mt-3 max-w-sm text-sm text-foreground/55">Sunucu bu bölüm için kayıt döndürmedi.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border border border-border">
          {items.map((item) => {
            const active = selectedId === item.id;
            return (
              <li key={item.id}>
                <button type="button" onClick={() => onSelect(item.id)} aria-pressed={active}
                  className={`block w-full min-w-0 px-4 py-3 text-left transition-colors ${active ? "bg-primary/10" : "bg-card hover:bg-card/60"}`} data-testid={`item-${item.id}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground/45">
                    <span>{sourceText(item)} · {fmtDateTime(item.at)}{item.taskId ? ` · görev #${item.taskId}` : ""}{item.mine ? " · bana" : ""}</span>
                    <StatusTag status={item.status} />
                  </div>
                  <p className="mt-1.5 truncate text-sm font-semibold">{item.title}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-5 text-foreground/60">{item.body}</p>
                  {isFounder && isDecidable(item) ? <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-primary">Kayıt kararı verilebilir</p> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {section.limited ? <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground/40">Liste sınırlandırıldı; tüm kayıtlar gösterilmiyor.</p> : null}
    </div>
  );
}

function decideErr(e: unknown) {
  const s = errorStatus(e);
  if (s === 403) return "Bu kararı yalnız kurucu verebilir (403).";
  if (s === 409) return "Kayıt bu arada değişti (409). Güncel sürüm yükleniyor; yeniden okuyup karar verin.";
  if (s === 404) return "Kayıt bulunamadı veya bu ortamda kapalı (404).";
  if (s === 503) return "Hafıza tabloları kullanılamıyor (503). Karar kaydedilmedi.";
  if (classifyError(e) === "validation") return "Sunucu kararı kabul etmedi; notu kontrol edin.";
  return "Sonuç belirsiz. Karar kaydedilmiş sayılmaz; liste yeniden kontrol ediliyor.";
}

export function ItemDetail({ item, sectionKey, isFounder, writesAvailable = true }: { item: DeskItem; sectionKey: DeskSection["key"]; isFounder: boolean; writesAvailable?: boolean }) {
  const qc = useQueryClient();
  const decide = useDecideDeskRecord({ mutation: { retry: false } });
  const [read, setRead] = useState(false);
  const [decision, setDecision] = useState<DeskDecisionInputDecision | "">("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const busy = useRef(false);
  const decidable = isDecidable(item);
  const legacy = !UUID.test(item.id) || item.version === undefined || !item.hash;
  const canSubmit = writesAvailable && isFounder && decidable && read && decision !== "" && note.trim().length >= 3 && !decide.isPending;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || busy.current || !item.hash || item.version === undefined || !decision) return;
    busy.current = true;
    setMsg(null);
    try {
      await decide.mutateAsync({ id: item.id, data: { version: item.version, hash: item.hash, decision, note: note.trim() } });
      setMsg({ kind: "ok", text: "Karar sunucuda kaydedildi. Bu yalnız masa kaydının kararıdır." });
      setNote(""); setDecision(""); setRead(false);
    } catch (err) {
      setMsg({ kind: "error", text: decideErr(err) });
    } finally {
      busy.current = false;
      void qc.invalidateQueries({ queryKey: getGetCommunicationDeskQueryKey() });
    }
  }

  return (
    <article className="border border-border bg-card" data-testid="panel-detail">
      <header className="border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground/45">
          <span>{sectionMeta[sectionKey].label} · {fmtDateTime(item.at)}</span>
          <StatusTag status={item.status} />
        </div>
        <h2 className="mt-2 break-words text-lg font-semibold">{item.title}</h2>
        <p className="mt-1 text-xs text-foreground/55">{isServerGenerated(item) && item.provider ? <>Sunucu model çağrısı: <span className="font-mono">{providerName[item.provider]}</span></> : <>Kaynak etiketi: <span className="font-mono">{item.source}</span> ({MANUAL_SOURCE_NOTE})</>}{item.actor ? <> · Kaydeden: <span className="font-mono break-all">{item.actor}</span></> : null}</p>
      </header>
      <div className="max-h-[50dvh] overflow-y-auto px-4 py-3">
        <p className="whitespace-pre-wrap break-words text-sm leading-6 text-foreground/85">{item.body}</p>
      </div>
      <dl className="grid grid-cols-2 gap-px border-t border-border bg-border font-mono text-[10px] text-foreground/55">
        <div className="bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">Kimlik</dt><dd className="break-all">{item.id}</dd></div>
        <div className="bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">Sürüm</dt><dd>{item.version ?? "yok"}</dd></div>
        <div className="col-span-2 bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">Özet (hash)</dt><dd className="break-all">{item.hash ?? "yok"}</dd></div>
        {isServerGenerated(item) ? <>
          <div className="col-span-2 bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">Model (sunucu)</dt><dd className="break-all">{item.model ?? "bildirilmedi"}</dd></div>
          <div className="bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">Sağlayıcı durumu</dt><dd className="break-all">{item.providerStatus ?? "yok"}{item.errorCode ? ` · ${item.errorCode}` : ""}</dd></div>
          <div className="bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">Token</dt><dd>{fmtTokens(item)}</dd></div>
        </> : null}
        {item.instruction ? <div className="col-span-2 bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">İstem</dt><dd className="whitespace-pre-wrap break-words">{item.instruction}</dd></div> : null}
        {item.conversationId ? <div className="col-span-2 bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">Konuşma</dt><dd className="break-all">{item.conversationId}</dd></div> : null}
        {item.legacyGeminiTurnId ? <div className="col-span-2 bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">Eski Gemini turu bağlamı</dt><dd className="break-all">{item.legacyGeminiTurnId}</dd></div> : null}
        {item.correlationId ? <div className="col-span-2 bg-card px-3 py-2"><dt className="uppercase tracking-[0.12em]">İlişki kimliği</dt><dd className="break-all">{item.correlationId}</dd></div> : null}
      </dl>

      {legacy && (sectionKey === "approvals" || item.status.toLowerCase().includes("pending")) ? (
        <div className="border-t border-border px-4 py-3 text-xs leading-5 text-foreground/65" data-testid="legacy-readonly">
          <p className="flex items-center gap-2 font-semibold text-foreground"><Lock size={13} />Salt okunur eski iş akışı kaydı</p>
          Bu kaydın sürüm/hash bilgisi yok; bu masadan karar verilemez ve hiçbir onay otomatik çağrılmaz. Mevcut inceleme ekranını kullanın.
          <div className="mt-2"><Link href="/staff/sorumluluk-merkezi" className={btnGhost}><ExternalLink size={13} />Sorumluluk merkezinde incele</Link></div>
        </div>
      ) : null}

      {isServerGenerated(item) && !providerOutputUsable(item) ? (
        <p className="border-t border-border px-4 py-3 text-xs text-red-200" data-testid="provider-not-approvable"><Lock size={12} className="mr-1 inline" />Başarısız veya işlemdeki model çıktısı onaylanamaz.</p>
      ) : null}

      {decidable && !isFounder ? (
        <p className="border-t border-border px-4 py-3 text-xs text-foreground/60"><Lock size={12} className="mr-1 inline" />Bu kayıt kurucu kararı bekliyor. Şirket üyeleri karar veremez.</p>
      ) : null}

      {decidable && isFounder && !writesAvailable ? <p className="border-t border-border px-4 py-3 text-xs text-red-200" role="alert"><Lock size={12} className="mr-1 inline" />Yazma kapalı; karar verilemez.</p> : null}
      {decidable && isFounder && writesAvailable ? (
        <form onSubmit={submit} className="space-y-3 border-t border-border px-4 py-4" data-testid="form-decision">
          <p className="flex items-start gap-2 text-xs leading-5 text-foreground/65"><Scale size={14} className="mt-0.5 shrink-0 text-primary" />CIO kayıt kararı: yalnız bu masa kaydının durumunu değiştirir. Eski iş akışı onayı, birleştirme, ödeme, dağıtım veya Telegram gönderimi yapmaz.</p>
          <label className="flex items-start gap-2 text-xs text-foreground/80">
            <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} className="mt-0.5 accent-[hsl(var(--primary))]" data-testid="check-read" />
            Yukarıdaki metnin tamamını okudum (sürüm {item.version}).
          </label>
          <fieldset className="grid gap-px border border-border bg-border sm:grid-cols-3" disabled={!read}>
            <legend className="sr-only">Karar</legend>
            {([["approved", "Onayla"], ["revision_requested", "Revizyon iste"], ["rejected", "Reddet"]] as const).map(([v, l]) => (
              <label key={v} className={`cursor-pointer px-3 py-2 text-center text-xs font-semibold ${decision === v ? "bg-primary text-primary-foreground" : "bg-card text-foreground/70"} ${!read ? "opacity-40" : ""}`}>
                <input type="radio" name="decision" value={v} checked={decision === v} onChange={() => setDecision(v)} className="sr-only" data-testid={`radio-${v}`} />{l}
              </label>
            ))}
          </fieldset>
          <div>
            <label htmlFor="decision-note" className="text-xs font-semibold uppercase tracking-[0.12em] text-foreground/70">Karar notu (zorunlu, en az 3 karakter)</label>
            <textarea id="decision-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={3} className={`${inputCls} mt-1`} data-testid="input-decision-note" />
          </div>
          <button type="submit" disabled={!canSubmit} className={btnPrimary} data-testid="button-decide">
            {decide.isPending ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}Kararı kaydet
          </button>
          {msg ? <p role="status" className={`text-xs ${msg.kind === "error" ? "text-red-300" : "text-primary"}`}>{msg.text}</p> : null}
        </form>
      ) : null}
    </article>
  );
}

function createErr(e: unknown): { text: string; ambiguous: boolean } {
  const s = errorStatus(e);
  if (s === 401) return { text: "Oturum doğrulanamadı (401). Metniniz korunuyor.", ambiguous: false };
  if (s === 403) return { text: "Bu kaynak etiketi veya işlem için yetkiniz yok (403). CIO ve WelatTR yalnız kurucuya ayrılmıştır.", ambiguous: false };
  if (s === 503) return { text: "Hafıza tabloları kullanılamıyor (503). Kayıt yapılmadı; metniniz korunuyor.", ambiguous: false };
  if (s === 409) return { text: "Aynı istek kimliği farklı içerikle kullanılmış (409). Metniniz korunuyor.", ambiguous: false };
  if (classifyError(e) === "validation") return { text: "Sunucu girdiyi kabul etmedi. Alan uzunluklarını kontrol edin.", ambiguous: false };
  return { text: "Yanıt alınamadı; kayıt sunucuya ulaşmış olabilir. Liste yeniden kontrol ediliyor. Aynı metinle yeniden denerseniz aynı istek kimliği kullanılır, çift kayıt oluşmaz.", ambiguous: true };
}

export function RecordForm({ isFounder, writesAvailable, writeBlockReason }: { isFounder: boolean; writesAvailable: boolean; writeBlockReason: string }) {
  const qc = useQueryClient();
  const create = useCreateDeskRecord({ mutation: { retry: false } });
  const [kind, setKind] = useState<DeskRecordInputKind>("report");
  const [source, setSource] = useState<DeskRecordInputSource>(isFounder ? "CIO" : "Ekip");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [taskId, setTaskId] = useState("");
  const [evidence, setEvidence] = useState("");
  const [convId, setConvId] = useState("");
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const pending = useRef<{ sig: string; requestId: string } | null>(null);
  const inflight = useRef(false);

  const tId = taskId.trim() ? Number(taskId) : undefined;
  const taskBad = tId !== undefined && (!Number.isInteger(tId) || tId < 1);
  const valid = title.trim().length >= 2 && title.length <= 160 && body.trim().length >= 1 && body.length <= 8000 && evidence.length <= 300 && !taskBad && (!convId.trim() || UUID.test(convId.trim()));
  const disabled = !writesAvailable || sending || !valid;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (disabled || inflight.current) return;
    inflight.current = true;
    const data = { kind, source, title: title.trim(), body: body.trim(), ...(tId ? { taskId: tId } : {}), ...(evidence.trim() ? { evidence: evidence.trim() } : {}), ...(convId.trim() ? { conversationId: convId.trim() } : {}) };
    const sig = JSON.stringify(data);
    if (!pending.current || pending.current.sig !== sig) pending.current = { sig, requestId: crypto.randomUUID() };
    setSending(true); setMsg(null);
    try {
      const saved = await create.mutateAsync({ data: { requestId: pending.current.requestId, ...data } });
      pending.current = null;
      setTitle(""); setBody(""); setTaskId(""); setEvidence(""); setConvId("");
      setMsg({ kind: "ok", text: saved.status === "pending_review" ? "Sunucuda kaydedildi; durum: inceleme bekliyor." : kind === "message" ? "Mesaj kaydedildi (yalnız kayıt; kimseye gönderilmedi)." : `Sunucuda kaydedildi; durum: ${statusLabel[saved.status] ?? saved.status}.` });
    } catch (err) {
      const r = createErr(err);
      if (!r.ambiguous) pending.current = null;
      setMsg({ kind: "error", text: r.text });
    } finally {
      inflight.current = false;
      setSending(false);
      void qc.invalidateQueries({ queryKey: getGetCommunicationDeskQueryKey() });
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 border border-border bg-card p-4" data-testid="form-record">
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">Yeni kayıt</p>
        <p className="mt-1 text-xs leading-5 text-foreground/60">Elle kayıt: kaynak etiketi elle seçilir; içeriğin gerçekten o model veya kişiden geldiği doğrulanmaz. Bu form model çağırmaz (gerçek çağrı için yukarıdaki konuşma panelini kullanın). Rapor ve AI çıktısı "inceleme bekliyor" olarak kaydedilir; mesajlar yalnız kaydedilir, kimseye iletilmez.</p>
      </div>
      {!writesAvailable ? (
        <p className="flex items-start gap-2 border-l-2 border-red-400 bg-red-400/10 px-3 py-2 text-xs text-red-200" role="alert" data-testid="write-blocked"><Lock size={13} className="mt-0.5 shrink-0" />Kayıt şu an kapalı: {writeBlockReason || "sunucu yazmaya izin vermiyor."} Hiçbir şey kaydedilmez.</p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-foreground/70">Tür
          <select value={kind} onChange={(e) => setKind(e.target.value as DeskRecordInputKind)} className={`${inputCls} mt-1`} data-testid="select-kind">
            <option value="report">Rapor</option><option value="ai_output">AI çıktısı (yapıştırılmış)</option><option value="message">İç mesaj</option>
          </select>
        </label>
        <label className="text-xs text-foreground/70">Kaynak etiketi
          <select value={source} onChange={(e) => setSource(e.target.value as DeskRecordInputSource)} className={`${inputCls} mt-1`} data-testid="select-source">
            <option value="CIO" disabled={!isFounder}>CIO{isFounder ? "" : " (kurucuya ayrılmış)"}</option>
            <option value="WelatTR" disabled={!isFounder}>WelatTR{isFounder ? "" : " (kurucuya ayrılmış)"}</option>
            <option value="ChatGPT">ChatGPT</option><option value="Gemini">Gemini</option><option value="Ekip">Ekip</option>
          </select>
        </label>
      </div>
      <label className="block text-xs text-foreground/70">Başlık
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} className={`${inputCls} mt-1`} data-testid="input-title" />
      </label>
      <label className="block text-xs text-foreground/70">İçerik
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} className={`${inputCls} mt-1 resize-y`} data-testid="input-body" />
        <span className={`font-mono text-[10px] ${body.length > 8000 ? "text-red-300" : "text-foreground/40"}`}>{body.length}/8000</span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-foreground/70">Görev no (isteğe bağlı)
          <input value={taskId} onChange={(e) => setTaskId(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" className={`${inputCls} mt-1`} data-testid="input-task" />
        </label>
        <label className="text-xs text-foreground/70">Kanıt / referans (isteğe bağlı)
          <input value={evidence} onChange={(e) => setEvidence(e.target.value)} maxLength={300} className={`${inputCls} mt-1`} data-testid="input-evidence" />
        </label>
      </div>
      <label className="block text-xs text-foreground/70">Konuşma kimliği (isteğe bağlı, UUID)
        <input value={convId} onChange={(e) => setConvId(e.target.value)} className={`${inputCls} mt-1 font-mono`} data-testid="input-conversation" />
      </label>
      <p className="flex items-start gap-2 text-[11px] text-foreground/50"><AlertTriangle size={12} className="mt-0.5 shrink-0 text-primary" />Şifre, token, kart bilgisi veya müşteri kişisel verisi yazmayın.</p>
      <button type="submit" disabled={disabled} className={btnPrimary} data-testid="button-save-record">
        {sending ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}{sending ? "Kaydediliyor" : "Kaydet"}
      </button>
      {msg ? <p role="status" className={`text-xs ${msg.kind === "error" ? "text-red-300" : "text-primary"}`} data-testid="status-record">{msg.text}</p> : null}
    </form>
  );
}
