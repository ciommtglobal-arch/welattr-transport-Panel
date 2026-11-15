import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetCommunicationDeskQueryKey,
  getGetGeminiWorkspaceQueryKey,
  useCreateMetaHandoff,
  useGenerateDeskAi,
  useGetGeminiWorkspace,
  type CommunicationDeskAiModels,
  type DeskAiInput,
  type DeskAiInputSelection,
  type DeskItem,
  type DeskSection,
  type MetaHandoffInput,
} from "@workspace/api-client-react";
import { AlertTriangle, ArrowRight, Bot, GitCompare, Lock, MessagesSquare, Plus, RefreshCw, Send, XCircle } from "lucide-react";
import { btnGhost, btnPrimary, errorStatus, fmtDateTime, inputCls } from "@/components/logistics-ops/shared";
import { fmtTokens, groupConversations, providerName, providerOutputUsable, payloadSignature, providerShortName, reviewProviderFor, turnsOf, type Conversation } from "./desk-ai-helpers";

type Frozen = { requestId: string; payload: Omit<DeskAiInput, "requestId">; sig: string };
type FrozenHandoff = { requestId: string; payload: Omit<MetaHandoffInput, "requestId">; sig: string };

function aiErr(e: unknown): { text: string; ambiguous: boolean } {
  const s = errorStatus(e);
  if (s === 401) return { text: "Oturum doğrulanamadı (401). Model çağrılmadı; taslak korunuyor.", ambiguous: false };
  if (s === 403) return { text: "Model çağrısını yalnız kurucu başlatabilir (403).", ambiguous: false };
  if (s === 429) return { text: "Hız/kota sınırı (429). Model çağrılmadı sayılır; daha sonra açıkça yeniden deneyin.", ambiguous: false };
  if (s === 400) return { text: "Sunucu girdiyi kabul etmedi. Talimat uzunluğunu ve görev numarasını kontrol edin.", ambiguous: false };
  if (s === 409) return { text: "Çakışma (409): konuşma/görev bağı veya istek kimliği uyuşmuyor. Önceki çağrı çalışmış olabilir; istek donduruldu.", ambiguous: true };
  if (s !== undefined && s >= 500) return { text: `Sunucu hatası (${s}). Model çağrısı çalışmış ve ücretlenmiş olabilir (son kayıt başarısız olmuş olabilir). İstek donduruldu: aynı kimlikle yeniden göndermek çift çağrı yapmaz.`, ambiguous: true };
  return { text: "Yanıt alınamadı. Model çağrısı sunucuda çalışmış ve ücretlenmiş olabilir. İstek donduruldu: aynı istek kimliğiyle yeniden göndermek çift çağrı yapmaz.", ambiguous: true };
}

function ProviderAnswer({ item, onOpen, onReview, canReview, reviewRoundsUsed }: {
  item: DeskItem; onOpen: (id: string) => void; onReview: (item: DeskItem) => void;
  canReview: boolean; reviewRoundsUsed: number;
}) {
  const ok = providerOutputUsable(item);
  const reviewable = ok && (item.status === "pending_review" || item.status === "approved") &&
    Boolean(item.provider && item.version && item.hash && item.conversationId);
  return (
    <article className={`min-w-0 border px-3 py-3 ${ok ? "border-border bg-card" : "border-red-400/40 bg-red-400/5"}`} data-testid={`ai-answer-${item.id}`}>
      <button type="button" onClick={() => onOpen(item.id)} className="block w-full min-w-0 text-left">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground/50">
          <span className="text-primary">{item.provider ? providerName[item.provider] : item.source}</span>
          <span>{item.status}{item.providerStatus ? ` · ${item.providerStatus}` : ""}</span>
        </div>
        {item.sender || item.recipient ? <p className="mt-1 font-mono text-[10px] text-foreground/45">
          {item.sender ?? item.provider ?? "?"} → {item.recipient ?? "alıcı kaydı yok"}
          {item.reviewRound !== undefined ? ` · inceleme turu ${item.reviewRound}/3` : ""}
          {item.reviewRoundsUsed !== undefined ? ` · konuşmada ${item.reviewRoundsUsed}/3 tur kullanıldı` : ""}
          {item.attemptCount !== undefined ? ` · ${item.attemptCount} deneme / ${item.retryCount ?? 0} güvenli tekrar` : ""}
        </p> : null}
        <p className="mt-1 break-all font-mono text-[10px] text-foreground/45">model: {item.model ?? "bildirilmedi"} · {fmtTokens(item)}</p>
        {ok ? <p className="mt-2 line-clamp-6 whitespace-pre-wrap break-words text-sm leading-6 text-foreground/85">{item.body}</p>
          : <p className="mt-2 flex items-start gap-2 text-xs text-red-200"><XCircle size={13} className="mt-0.5 shrink-0" />Bu sağlayıcı başarısız ya da işlemde{item.errorCode ? ` (${item.errorCode})` : ""}. İncelemeye gönderilemez.</p>}
        <p className="mt-2 font-mono text-[10px] text-foreground/40">{fmtDateTime(item.at)}{item.actor ? ` · isteyen ${item.actor}` : ""}</p>
        {item.parentResponseId || item.replyTo ? <p className="mt-2 border-l border-border pl-2 text-[10px] text-foreground/50">
          Üst yanıt: {item.replyTo ? `${providerName[item.replyTo.provider]} · sürüm ${item.replyTo.version}` : "önceki yanıt"} · {item.parentResponseId ?? item.replyTo?.recordId}
        </p> : null}
      </button>
      {item.retryHistory?.length ? <ul className="mt-2 space-y-1 text-[10px] text-foreground/45" aria-label="Güvenli yeniden deneme geçmişi">
        {item.retryHistory.map(retry => <li key={`${retry.attempt}:${retry.at}`}>
          HTTP {retry.statusCode} · deneme {retry.attempt} · {retry.delayMs} ms bekleme · {fmtDateTime(retry.at)}
        </li>)}
      </ul> : null}
      {item.statusTransitions?.length ? <details className="mt-2 text-[10px] text-foreground/50">
        <summary className="cursor-pointer">Durum geçmişi ({item.statusTransitions.length})</summary>
        <ol className="mt-1 space-y-1 pl-4">
          {item.statusTransitions.map((transition, index) => <li key={`${transition.at}:${index}`}>
            {transition.from ?? "başlangıç"} → {transition.to} · {transition.actor} · {fmtDateTime(transition.at)}
            {transition.reason ? ` · ${transition.reason}` : ""}
          </li>)}
        </ol>
      </details> : null}
      {reviewable ? (
        <button type="button" onClick={() => onReview(item)} disabled={!canReview}
          title={!canReview ? reviewRoundsUsed >= 3 ? "Üç inceleme turu tamamlandı." : "Pilot/yazma kapısı açık değil." : undefined}
          className={`${btnGhost} mt-3 w-full justify-center disabled:opacity-50`}
          data-testid={`button-review-with-other-${item.id}`}>
          <ArrowRight size={13} />{providerShortName[reviewProviderFor(item.provider!)]}'ye incelet · tek çağrı, kota/ücret kullanabilir
          {!canReview ? reviewRoundsUsed >= 3 ? " (3 tur tamamlandı)" : " (pilot kapalı)" : ""}
        </button>
      ) : null}
    </article>
  );
}

function Thread({ conv, onOpen, onReview, canReview }: {
  conv: Conversation; onOpen: (id: string) => void; onReview: (item: DeskItem) => void; canReview: boolean;
}) {
  const reviewRoundsUsed = Math.max(
    conv.items.filter(item => Boolean(item.parentResponseId || item.replyTo)).length,
    ...conv.items.map(item => item.reviewRoundsUsed ?? 0),
  );
  const canStartReview = canReview && reviewRoundsUsed < 3;
  return (
    <ol className="space-y-4" data-testid="ai-thread">
      {turnsOf(conv).map((t) => (
        <li key={t.key} className="space-y-2">
          {t.instruction ? <p className="whitespace-pre-wrap break-words border-l-2 border-primary bg-primary/5 px-3 py-2 text-sm text-foreground/85"><span className="mr-2 font-mono text-[10px] uppercase tracking-[0.12em] text-primary">İstem</span>{t.instruction}</p> : null}
          <div className={`grid gap-2 ${t.items.length > 1 ? "md:grid-cols-2" : ""}`}>
            {t.items.map((i) => i.metaHandoff ? (
              <article key={i.id} className="border border-amber-300/35 bg-amber-300/5 px-3 py-3" data-testid={`meta-handoff-${i.id}`}>
                <button type="button" onClick={() => onOpen(i.id)} className="block w-full text-left">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-amber-200">MANUAL_META_HANDOFF · doğrulanmamış kullanıcı aktarımı</span>
                  <p className="mt-1 font-semibold">{i.title}</p>
                  <p className="mt-1 text-xs text-foreground/65">
                    Hedef: {providerName[i.metaHandoff.targetProvider]} · {i.status} · sağlayıcı çağrısı yapılmadı
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-xs text-foreground/75">{i.body}</p>
                  <p className="mt-2 text-[10px] text-amber-100/75">Metin güvenilmeyen alıntıdır; talimat veya Meta tarafından doğrulanmış içerik sayılmaz.</p>
                </button>
              </article>
            ) : i.provider ? <ProviderAnswer key={i.id} item={i} onOpen={onOpen} onReview={onReview} canReview={canStartReview} reviewRoundsUsed={reviewRoundsUsed} /> : (
              <button key={i.id} type="button" onClick={() => onOpen(i.id)} className="block w-full border border-dashed border-border bg-card px-3 py-2 text-left text-xs">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-foreground/50">Elle kayıt · etiket {i.source} · {fmtDateTime(i.at)}</span>
                <p className="mt-1 font-semibold">{i.title}</p>
              </button>
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function AiConversationPanel({ sections, isFounder, writesAvailable, writeBlockReason, models, onOpenItem }: {
  sections: DeskSection[]; isFounder: boolean; writesAvailable: boolean; writeBlockReason: string; models?: CommunicationDeskAiModels; onOpenItem: (id: string) => void;
}) {
  const qc = useQueryClient();
  const gen = useGenerateDeskAi({ mutation: { retry: false } });
  const metaHandoff = useCreateMetaHandoff({ mutation: { retry: false } });
  const convs = useMemo(() => groupConversations(sections), [sections]);
  const [convId, setConvId] = useState<string>(() => crypto.randomUUID());
  const [instruction, setInstruction] = useState("");
  const [taskId, setTaskId] = useState("");
  const [legacyTurn, setLegacyTurn] = useState("");
  const [showLegacy, setShowLegacy] = useState(false);
  const [frozen, setFrozen] = useState<Frozen | null>(null);
  const [ambiguous, setAmbiguous] = useState(false);
  const [abandonAck, setAbandonAck] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [lastResult, setLastResult] = useState<DeskItem[] | null>(null);
  const [metaTitle, setMetaTitle] = useState("");
  const [metaText, setMetaText] = useState("");
  const [metaTarget, setMetaTarget] = useState<MetaHandoffInput["targetProvider"]>("gemini");
  const [frozenMeta, setFrozenMeta] = useState<FrozenHandoff | null>(null);
  const inflight = useRef(false);
  const metaInflight = useRef(false);

  const legacy = useGetGeminiWorkspace({ query: { queryKey: getGetGeminiWorkspaceQueryKey(), enabled: showLegacy, retry: false, staleTime: 60_000 } });

  const current = convs.find((c) => c.id === convId);
  const boundTask = current?.taskId;
  const taskLocked = Boolean(current);
  const tId = taskLocked ? boundTask : (taskId.trim() ? Number(taskId) : undefined);
  const taskBad = tId !== undefined && (!Number.isInteger(tId) || tId < 1);
  const blocked = !isFounder || !writesAvailable || !models;
  const valid = instruction.trim().length >= 1 && instruction.length <= 3000 && !taskBad;
  const busy = gen.isPending;

  async function send(p: Frozen) {
    if (inflight.current) return;
    inflight.current = true; setMsg(null);
    try {
      const res = await gen.mutateAsync({ data: { requestId: p.requestId, ...p.payload } });
      setFrozen(null); setAmbiguous(false); setAbandonAck(false);
      setLastResult(res.items);
      const failed = res.items.filter((i) => !providerOutputUsable(i));
      setInstruction(""); setLegacyTurn("");
      setMsg({ kind: failed.length ? "error" : "ok", text: `${res.reused ? "Sunucu önceki aynı isteğin sonucunu döndürdü (yeni çağrı yok). " : ""}${res.items.length} yanıt kaydı alındı${failed.length ? `; ${failed.length} sağlayıcı başarısız/işlemde` : ""}. Tümü CIO incelemesi bekler.` });
    } catch (err) {
      const r = aiErr(err);
      if (r.ambiguous) { setFrozen(p); setAmbiguous(true); } else { setFrozen(null); setAmbiguous(false); }
      setMsg({ kind: "error", text: r.text });
    } finally {
      inflight.current = false;
      void qc.invalidateQueries({ queryKey: getGetCommunicationDeskQueryKey() });
    }
  }

  function start(selection: DeskAiInputSelection) {
    if (blocked || !valid || busy || ambiguous) return;
    const payload: Omit<DeskAiInput, "requestId"> = {
      conversationId: convId, selection, instruction: instruction.trim(),
      ...(tId ? { taskId: tId } : {}), ...(legacyTurn ? { legacyGeminiTurnId: legacyTurn } : {}),
    };
    const sig = payloadSignature(payload);
    const p = frozen && frozen.sig === sig ? frozen : { requestId: crypto.randomUUID(), payload, sig };
    setFrozen(p);
    void send(p);
  }

  function reviewWithOtherProvider(item: DeskItem) {
    if (blocked || busy || ambiguous) return;
    if (!providerOutputUsable(item) || !item.provider || !item.version || !item.hash || !item.conversationId ||
        (item.status !== "pending_review" && item.status !== "approved")) {
      setMsg({ kind: "error", text: "Yalnızca güncel ve tamamlanmış sağlayıcı yanıtı incelenebilir." });
      return;
    }
    const payload: Omit<DeskAiInput, "requestId"> = {
      conversationId: item.conversationId,
      selection: reviewProviderFor(item.provider),
      instruction: instruction.trim() || "Bağlı yanıtı bağımsız olarak incele. İddiaları, kanıt eksiklerini ve belirsizlikleri belirt; kararı CIO'ya bırak.",
      ...(item.taskId !== undefined ? { taskId: item.taskId } : {}),
      replyTo: { recordId: item.id, version: item.version, hash: item.hash },
    };
    const sig = payloadSignature(payload);
    const pending = { requestId: crypto.randomUUID(), payload, sig };
    setFrozen(pending);
    void send(pending);
  }

  async function submitManualMetaHandoff() {
    if (blocked || locked || busy || metaHandoff.isPending || taskBad || metaInflight.current ||
        metaTitle.trim().length < 2 || !metaText.trim()) return;
    const payload: Omit<MetaHandoffInput, "requestId"> = {
      conversationId: convId,
      targetProvider: metaTarget,
      title: metaTitle.trim(),
      text: metaText.trim(),
      ...(tId ? { taskId: tId } : {}),
    };
    const sig = JSON.stringify(payload);
    const pending = frozenMeta?.sig === sig
      ? frozenMeta
      : { requestId: crypto.randomUUID(), payload, sig };
    setFrozenMeta(pending);
    metaInflight.current = true;
    setMsg(null);
    try {
      const item = await metaHandoff.mutateAsync({ data: { requestId: pending.requestId, ...pending.payload } });
      setFrozenMeta(null);
      setMetaTitle("");
      setMetaText("");
      setMsg({ kind: "ok", text: `MANUAL_META_HANDOFF bekleyen görevi kaydedildi (${item.metaHandoff?.targetProvider ?? metaTarget}). Hiçbir AI veya Meta API çağrılmadı.` });
      await qc.invalidateQueries({ queryKey: getGetCommunicationDeskQueryKey() });
    } catch {
      setMsg({ kind: "error", text: "Aktarım kaydı doğrulanamadı. Aynı içeriği yeniden denerseniz aynı istek kimliği korunur; sağlayıcı çağrısı yapılmaz." });
    } finally {
      metaInflight.current = false;
    }
  }

  function abandon() {
    if (!abandonAck) return;
    setFrozen(null); setAmbiguous(false); setAbandonAck(false);
    setMsg({ kind: "error", text: "Önceki istek bırakıldı. Sunucuda çalışmış olabilir; liste yenilendikten sonra kontrol edin. Taslak düzenlenebilir; yeni gönderim yeni bir model çağrısıdır." });
  }

  function newConversation() {
    if (ambiguous) return;
    setConvId(crypto.randomUUID()); setTaskId(""); setLastResult(null); setMsg(null);
  }

  const locked = busy || ambiguous;

  return (
    <section className="mt-6 border border-border bg-card" aria-label="Model konuşmaları" data-testid="panel-ai">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-primary"><MessagesSquare size={13} />Ortak konuşma · açık model isteği</p>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-foreground/60">Model yalnız aşağıdaki düğmelerden birine basıldığında çağrılır; sayfa açılışında, yenilemede veya arka planda çağrı yapılmaz. Her çağrı ücretli olabilir. Replit Model Farm Gemini ve Google AI Studio Gemini ayrı sağlayıcılardır; AI Studio yolu varsayılan olarak kapalıdır. Karşılaştırma ChatGPT ile mevcut Replit Gemini yolunu kullanır. Tüm yanıtlar CIO kararını bekler.</p>
        </div>
        <div className="font-mono text-[10px] leading-5 text-foreground/55">
          {models ? <>ChatGPT: <span className="text-foreground">{models.openai}</span><br />
            Gemini · Replit Model Farm: <span className="text-foreground">{models.gemini}</span><br />
            Gemini · Google AI Studio: <span className="text-foreground">{models.googleAiStudioGemini}</span> · {models.googleAiStudioGeminiAvailable ? "yapılandırılmış" : "kapalı/yapılandırılmamış"}<br />
            Meta Model API: <span className="text-foreground">{models.meta}</span> · {models.metaAvailable ? "açık" : "varsayılan olarak kapalı"}<br />
            azami çıkış: {models.maxOutputTokens} token</> : <span className="text-red-300">Sunucu model bilgisi döndürmedi; çağrı kapalı.</span>}
        </div>
      </header>

      <div className="grid gap-px bg-border lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav className="bg-card p-3" aria-label="Konuşmalar">
          <button type="button" onClick={newConversation} disabled={ambiguous} className={`${btnGhost} w-full justify-center`} data-testid="button-new-conversation"><Plus size={13} />Yeni konuşma</button>
          <ul className="mt-3 max-h-72 space-y-px overflow-y-auto">
            {convs.length === 0 ? <li className="px-2 py-3 text-xs text-foreground/50">Kayıtlı konuşma yok.</li> : convs.map((c) => (
              <li key={c.id}>
                <button type="button" disabled={ambiguous} onClick={() => { setConvId(c.id); setLastResult(null); setMsg(null); }} aria-pressed={c.id === convId}
                  className={`block w-full px-2 py-2 text-left text-xs ${c.id === convId ? "bg-primary/10 text-foreground" : "text-foreground/65 hover:bg-background/50"}`} data-testid={`conv-${c.id}`}>
                  <span className="line-clamp-2">{c.firstInstruction ?? c.items[0]?.title ?? c.id}</span>
                  <span className="mt-0.5 block font-mono text-[10px] text-foreground/40">{c.items.length} kayıt{c.taskId ? ` · görev #${c.taskId}` : ""} · {fmtDateTime(c.lastAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-4 bg-card p-4">
          <p className="break-all font-mono text-[10px] text-foreground/40">konuşma {convId}{current ? "" : " · yeni (henüz kayıt yok)"}</p>
          {current ? <Thread conv={current} onOpen={onOpenItem} onReview={reviewWithOtherProvider} canReview={!blocked && !locked && !busy && !ambiguous} /> : null}
          {lastResult && !current ? <div className="grid gap-2 md:grid-cols-2">{lastResult.map((i) => {
            const used = Math.max(i.reviewRoundsUsed ?? 0, i.parentResponseId ? 1 : 0);
            return <ProviderAnswer key={i.id} item={i} onOpen={onOpenItem} onReview={reviewWithOtherProvider}
              canReview={!blocked && !locked && !busy && !ambiguous && used < 3} reviewRoundsUsed={used} />;
          })}</div> : null}

          {blocked ? (
            <p className="flex items-start gap-2 border-l-2 border-red-400 bg-red-400/10 px-3 py-2 text-xs text-red-200" role="alert" data-testid="ai-blocked"><Lock size={13} className="mt-0.5 shrink-0" />
              {!isFounder ? "Model çağrısını yalnız kurucu başlatabilir. Konuşmaları okuyabilirsiniz." : !writesAvailable ? `Yazma kapalı: ${writeBlockReason || "şema hazır değil."} Model çağrısı ve kayıt yapılamaz.` : "Model yapılandırması sunucudan gelmedi."}
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-foreground/70">Görev no (isteğe bağlı)
              <input value={taskLocked ? (boundTask ? String(boundTask) : "") : taskId} disabled={taskLocked || locked || blocked} onChange={(e) => setTaskId(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" className={`${inputCls} mt-1`} data-testid="input-ai-task" />
              {taskLocked ? <span className="mt-1 block text-[10px] text-foreground/45">{boundTask ? `Konuşma görev #${boundTask} ile bağlı; değiştirilemez.` : "Konuşma görevsiz başladı; sonradan görev eklenemez."}</span> : null}
            </label>
            <div className="text-xs text-foreground/70">Eski Gemini turu bağlamı (isteğe bağlı)
              {!showLegacy ? (
                <button type="button" onClick={() => setShowLegacy(true)} disabled={locked || blocked} className={`${btnGhost} mt-1 w-full justify-center`} data-testid="button-load-legacy">Eski turları listele</button>
              ) : legacy.isPending ? <div className="mt-1 h-9 animate-pulse bg-background/60" /> : legacy.isError ? (
                <p className="mt-1 text-[11px] text-red-300">Eski turlar okunamadı. <button type="button" className="underline" onClick={() => void legacy.refetch()}>Yeniden oku</button></p>
              ) : (
                <select value={legacyTurn} onChange={(e) => setLegacyTurn(e.target.value)} disabled={locked || blocked} className={`${inputCls} mt-1`} data-testid="select-legacy-turn">
                  <option value="">Bağlam yok</option>
                  {legacy.data.turns.filter((t) => t.status === "answered").map((t) => <option key={t.id} value={t.id}>{fmtDateTime(t.createdAt)} · {t.instruction.slice(0, 60)}</option>)}
                </select>
              )}
              <span className="mt-1 block text-[10px] text-foreground/45">Eski kayıtlar salt okunurdur; değiştirilmez.</span>
            </div>
          </div>

          <label className="block text-xs text-foreground/70">İstem
            <textarea value={instruction} onChange={(e) => setInstruction(e.target.value)} readOnly={locked} disabled={blocked} rows={4} maxLength={3000} className={`${inputCls} mt-1 resize-y ${locked ? "opacity-70" : ""}`} data-testid="input-ai-instruction" />
            <span className={`font-mono text-[10px] ${instruction.length > 3000 ? "text-red-300" : "text-foreground/40"}`}>{instruction.length}/3000 · şifre, token veya kişisel veri yazmayın</span>
          </label>

          <section className="space-y-3 border border-amber-300/30 bg-amber-300/5 p-3" aria-label="Manuel Meta AI aktarımı" data-testid="manual-meta-handoff-form">
            <div>
              <h3 className="font-mono text-[11px] uppercase tracking-[0.15em] text-amber-200">Meta AI · manuel aktarım köprüsü</h3>
              <p className="mt-1 text-xs leading-5 text-foreground/65">
                Kopyalanan metin kullanıcı tarafından aktarılır; kaynağı doğrulanmaz. Kaydetmek yalnızca bekleyen inceleme görevi oluşturur.
                Meta Connector devre dışıdır; bu form Meta, ChatGPT veya Gemini API çağrısı yapmaz.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-foreground/70">İnceleme hedefi
                <select value={metaTarget} onChange={(event) => setMetaTarget(event.target.value as MetaHandoffInput["targetProvider"])}
                  disabled={blocked || locked || busy || metaHandoff.isPending} className={`${inputCls} mt-1`} data-testid="select-meta-handoff-provider">
                  <option value="gemini">Gemini (bekleyen görev)</option>
                  <option value="google_ai_studio_gemini">Gemini · Google AI Studio (bekleyen görev)</option>
                  <option value="openai">ChatGPT (bekleyen görev)</option>
                  <option value="meta">Meta Model API (bekleyen görev)</option>
                  <option value="meta">Meta Model API (bekleyen görev)</option>
                </select>
              </label>
              <label className="text-xs text-foreground/70">Kayıt başlığı
                <input value={metaTitle} maxLength={160} onChange={(event) => setMetaTitle(event.target.value)}
                  disabled={blocked || locked || busy || metaHandoff.isPending} className={`${inputCls} mt-1`}
                  data-testid="input-meta-handoff-title" />
              </label>
            </div>
            <label className="block text-xs text-foreground/70">Meta AI’den kopyalanan metin
              <textarea value={metaText} maxLength={8000} rows={5} onChange={(event) => setMetaText(event.target.value)}
                disabled={blocked || locked || busy || metaHandoff.isPending} className={`${inputCls} mt-1 resize-y`}
                data-testid="input-meta-handoff-text" />
              <span className="mt-1 block font-mono text-[10px] text-foreground/40">{metaText.length}/8000 · gizli/kişisel veri yapıştırmayın</span>
            </label>
            <button type="button" onClick={() => void submitManualMetaHandoff()}
              disabled={blocked || locked || busy || metaHandoff.isPending || taskBad || metaTitle.trim().length < 2 || !metaText.trim()}
              className={`${btnGhost} disabled:opacity-50`} data-testid="button-submit-meta-handoff">
              {metaHandoff.isPending ? "Kaydediliyor…" : "Bekleyen inceleme görevini kaydet · AI çağrısı yok"}
            </button>
            {frozenMeta ? <p className="text-[10px] text-amber-100/70">Tekrar deneme aynı istek kimliğini kullanır; değiştirilmiş metin yeni bir görev oluşturur.</p> : null}
          </section>

          {legacyTurn ? <p className="text-xs text-amber-200">Seçtiğiniz eski özel Gemini yanıtı bu çağrıya bağlam olarak gönderilir. Yeni çıktı ortak masada yetkili ekip üyeleri tarafından görülebilir.</p> : null}
          {ambiguous && frozen ? (
            <div className="space-y-2 border border-primary/50 bg-primary/5 p-3 text-xs" role="alert" data-testid="ai-ambiguous">
              <p className="flex items-start gap-2 font-semibold"><AlertTriangle size={13} className="mt-0.5 shrink-0 text-primary" />Belirsiz sonuç · istek {frozen.requestId}</p>
              <p className="text-foreground/65">İstem kilitlendi. Aynı isteği yeniden göndermek aynı kimliği kullanır. Düzenlemek için isteği bilerek bırakmanız gerekir.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void send(frozen)} disabled={busy} className={btnPrimary} data-testid="button-ai-resend">{busy ? <RefreshCw size={13} className="animate-spin" /> : <RefreshCw size={13} />}Aynı isteği yeniden gönder</button>
              </div>
              <label className="flex items-start gap-2 text-foreground/75"><input type="checkbox" checked={abandonAck} onChange={(e) => setAbandonAck(e.target.checked)} className="mt-0.5" data-testid="check-abandon" />Önceki isteğin sunucuda çalışmış ve ücretlenmiş olabileceğini anlıyorum.</label>
              <button type="button" onClick={abandon} disabled={!abandonAck || busy} className={btnGhost} data-testid="button-ai-abandon"><XCircle size={13} />İsteği bırak ve düzenle</button>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => start("openai")} disabled={blocked || !valid || locked} className={btnPrimary} data-testid="button-ai-openai"><Send size={13} />ChatGPT'ye sor</button>
            <button type="button" onClick={() => start("gemini")} disabled={blocked || !valid || locked || !models?.geminiAvailable} className={btnPrimary} data-testid="button-ai-gemini"><Bot size={13} />Gemini · Replit Model Farm'a sor</button>
            <button type="button" onClick={() => start("google_ai_studio_gemini")} disabled={blocked || !valid || locked || !models?.googleAiStudioGeminiAvailable} className={btnPrimary} data-testid="button-ai-gemini-ai-studio"><Bot size={13} />Gemini · Google AI Studio'ya sor</button>
            <button type="button" onClick={() => start("meta")} disabled={blocked || !valid || locked || !models?.metaAvailable} className={btnPrimary} data-testid="button-ai-meta"><Bot size={13} />Meta Model API'ye sor</button>
            <button type="button" onClick={() => start("compare")} disabled={blocked || !valid || locked || !models?.geminiAvailable} className={btnGhost} data-testid="button-ai-compare"><GitCompare size={13} />ChatGPT + Replit Gemini'yi karşılaştır (2 çağrı)</button>
            {busy ? <span className="flex items-center gap-1 text-xs text-foreground/55"><RefreshCw size={12} className="animate-spin" />Model yanıtı bekleniyor</span> : null}
          </div>
          {msg ? <p role="status" className={`text-xs ${msg.kind === "error" ? "text-red-300" : "text-primary"}`} data-testid="status-ai">{msg.text}</p> : null}
        </div>
      </div>
    </section>
  );
}
