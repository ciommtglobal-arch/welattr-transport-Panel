import { useRef, useState, type FormEvent } from "react";
import { useAuth, UserButton } from "@clerk/react";
import { Link, Redirect } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetCommunicationDeskQueryKey,
  getGetGeminiWorkspaceQueryKey,
  getGetStaffAccessQueryKey,
  useGenerateDeskAi,
  useGetGeminiWorkspace,
  useGetStaffAccess,
  type DeskItem,
} from "@workspace/api-client-react";
import { AlertTriangle, Lock, Send } from "lucide-react";
import { errorStatus } from "@/components/logistics-ops/shared";
import { createGeminiSubmissionController } from "@/lib/gemini-submission";
import { GeminiLogisticsStart } from "@/components/gemini-logistics-start";

const noAuthRetry = (count: number, error: unknown) => {
  const status = errorStatus(error);
  if ([401, 403, 404, 429, 503].includes(status ?? 0)) return false;
  return count < 2;
};

export default function StaffGemini() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const access = useGetStaffAccess({
    query: {
      queryKey: [...getGetStaffAccessQueryKey(), userId],
      enabled: isLoaded && Boolean(isSignedIn),
      staleTime: 60_000,
      retry: noAuthRetry,
    },
  });

  if (!isLoaded || access.isPending) return <main className="p-6 text-sm text-foreground/60">Yükleniyor…</main>;
  if (!isSignedIn) return <Redirect to="/staff/giris" />;
  if (access.isError || access.data?.role !== "founder") {
    return <main className="mx-auto max-w-xl p-6 text-sm" role="alert">Bu çalışma alanı yalnızca kurucu oturumuyla açılır.</main>;
  }

  return <GeminiDeskEntry userId={userId ?? ""} />;
}

function GeminiDeskEntry({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const legacyKey = [...getGetGeminiWorkspaceQueryKey(), userId] as const;
  const history = useGetGeminiWorkspace({ query: { queryKey: legacyKey, retry: noAuthRetry, staleTime: 60_000 } });
  const generate = useGenerateDeskAi({ mutation: { retry: false } });
  const submission = useRef(createGeminiSubmissionController());
  const [conversationId] = useState(() => crypto.randomUUID());
  const [instruction, setInstruction] = useState("");
  const [legacyTurnId, setLegacyTurnId] = useState("");
  const [taskId, setTaskId] = useState("");
  const [busy, setBusy] = useState(false);
  const [commonDrafts, setCommonDrafts] = useState<DeskItem[]>([]);
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsedTaskId = taskId.trim() ? Number(taskId) : undefined;
    if (busy || instruction.trim().length === 0 || instruction.length > 3000 ||
        (parsedTaskId !== undefined && (!Number.isInteger(parsedTaskId) || parsedTaskId < 1))) return;
    const started = submission.current.begin(instruction);
    if (!started) return;
    setBusy(true);
    setNotice("");
    try {
      const response = await generate.mutateAsync({
        data: {
          requestId: started.requestId,
          conversationId,
          selection: "gemini",
          instruction: started.instruction,
          ...(parsedTaskId !== undefined ? { taskId: parsedTaskId } : {}),
          ...(legacyTurnId ? { legacyGeminiTurnId: legacyTurnId } : {}),
        },
      });
      setCommonDrafts((current) => [...response.items, ...current]);
      setInstruction("");
      setLegacyTurnId("");
      setNotice(response.items.some((item) => item.status === "pending_review")
        ? "Gemini yanıtı ortak İletişim Masası'na taslak olarak kaydedildi; CIO kararı bekliyor."
        : "İstek ortak masaya ulaştı; sağlayıcı durumunu İletişim Masası'nda inceleyin.");
      submission.current.finish(false);
      void queryClient.invalidateQueries({ queryKey: getGetCommunicationDeskQueryKey() });
    } catch (error) {
      const status = errorStatus(error);
      submission.current.finish(status === undefined || status >= 500 || status === 409);
      setNotice(status === 503
        ? "Ortak pilot veya sağlayıcı şu anda doğrulanmadı; istek tamamlanmadı. İletişim Masası'ndaki engel bilgisini kontrol edin."
        : "İstek ortak masaya gönderilemedi. Metniniz korundu; İletişim Masası'ndaki durumu kontrol edin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-[100dvh] bg-background px-4 py-5 text-foreground md:px-8">
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">MMT Global · Gemini</p>
          <h1 className="mt-1 text-2xl font-semibold">Ortak çalışma masası</h1>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/staff/iletisim-masasi" className="text-sm text-primary underline">İletişim Masası</Link>
          <UserButton />
        </div>
      </header>

      <div className="mx-auto max-w-4xl">
        {import.meta.env.DEV && <section className="my-4 rounded border border-border p-3 text-sm">
          <h2 className="font-semibold">Gemini · Manuel bağımsız inceleme</h2>
          <p>Gemini’ye MMT Connect üzerinden çağrı yapılmaz. Önce ilgili kaydı seçerek paylaşılacak redakte paketi açın.</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <a href="/staff/yonetim-paneli#gmail-intake" className="text-primary underline">Gmail alımı</a>
            <a href="/staff/yonetim-paneli#corporate-follow-up-title" className="text-primary underline">Kurumsal takip</a>
            <Link href="/staff/iletisim-masasi" className="text-primary underline">Görevler · İletişim Masası</Link>
          </div>
        </section>}
        <p className="mt-4 flex items-start gap-2 border-l-2 border-primary/60 bg-card px-3 py-2 text-xs leading-5 text-foreground/65">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-primary" />
          Yeni Gemini isteği ortak AI görev akışını kullanır. Yanıtlar CIO kararı gelene kadar taslaktır; eski Gemini kayıtları korunur ve yalnızca geçmiş/bağlam olarak gösterilir.
        </p>

        <GeminiLogisticsStart userId={userId} busy={busy} onPrepare={(draft) => {
          setInstruction((current) => current.trim() ? `${current.trim()}\n\n${draft}` : draft);
          setNotice("Lojistik metni yalnızca talimata eklendi; henüz gönderilmedi.");
        }} />

        <label className="mt-4 block text-xs text-foreground/70">
          Eski Gemini yanıtını bağla (isteğe bağlı)
          <select
            value={legacyTurnId}
            onChange={(event) => setLegacyTurnId(event.target.value)}
            disabled={busy || history.isPending || history.isError}
            className="mt-1 w-full border border-border bg-card px-3 py-2 text-sm"
          >
            <option value="">Eski bağlam kullanma</option>
            {(history.data?.turns ?? []).filter((turn) => turn.status === "answered").map((turn) => (
              <option key={turn.id} value={turn.id}>
                {new Date(turn.createdAt).toLocaleString("tr-TR")} · {turn.instruction.slice(0, 70)}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[10px] text-foreground/45">Seçilen eski kayıt değiştirilmez; ortak talimata yalnızca bağlam olarak eklenir.</span>
        </label>

        <label className="mt-4 block text-xs text-foreground/70">
          Şirket görevi no (isteğe bağlı)
          <input
            value={taskId}
            onChange={(event) => setTaskId(event.target.value.replace(/[^0-9]/g, ""))}
            disabled={busy || commonDrafts.length > 0}
            inputMode="numeric"
            className="mt-1 w-full border border-border bg-card px-3 py-2 text-sm"
            placeholder="Örn. 123"
          />
          <span className="mt-1 block text-[10px] text-foreground/45">
            Görev sahipliği sunucuda doğrulanır. İlk gönderimden sonra bu konuşmanın görev bağı değiştirilemez.
          </span>
        </label>

        <form onSubmit={submit} className="mt-5 border border-border bg-card p-4">
          <label htmlFor="gemini-instruction" className="text-sm font-medium">Gemini'ye ortak çalışma talimatı</label>
          <p className="mt-1 text-xs text-foreground/55">Gemini yalnızca Gönder'e bastığınızda çağrılır. Şifre, token veya kişisel müşteri bilgisi yazmayın.</p>
          <textarea
            id="gemini-instruction"
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            disabled={busy}
            maxLength={3000}
            rows={5}
            className="mt-3 w-full resize-y border border-border bg-background px-3 py-2 text-sm"
            placeholder="Bir teknik inceleme taslağı hazırla; işlem veya onay verme."
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-[10px] text-foreground/45">{instruction.length}/3000</span>
            <button type="submit" disabled={busy || !instruction.trim() || instruction.length > 3000 ||
              (taskId.length > 0 && (!Number.isInteger(Number(taskId)) || Number(taskId) < 1))}
              className="inline-flex items-center gap-2 bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              <Send size={14} />{busy ? "Bekleyin…" : "Gönder"}
            </button>
          </div>
          {notice ? <p className="mt-3 text-sm text-foreground/75" role="status" aria-live="polite">{notice}</p> : null}
        </form>

        {commonDrafts.length > 0 ? (
          <section className="mt-5 space-y-3" aria-label="Bu oturumdaki ortak Gemini taslakları">
            {commonDrafts.map((item) => (
              <article key={item.id} className="border border-border bg-card p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-primary">
                  Gemini · {item.model ?? "model bilgisi yok"} · {item.status === "pending_review" ? "CIO incelemesi bekliyor" : item.status}
                </p>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{item.body}</p>
                <p className="mt-2 text-[10px] text-foreground/45">Kalıcı ortak kayıt ve karar geçmişi İletişim Masası'nda görüntülenir.</p>
              </article>
            ))}
          </section>
        ) : null}

        <section className="mt-7" aria-label="Eski Gemini geçmişi">
          <h2 className="text-sm font-semibold">Eski Gemini geçmişi</h2>
          <p className="mt-1 text-xs text-foreground/50">Bu kayıtlar silinmedi; yalnızca eski geçmiş olarak okunur. Yeni yanıtlar ortak masaya yazılır.</p>
          {history.isPending ? <p className="mt-3 text-sm text-foreground/55">Geçmiş yükleniyor…</p>
            : history.isError ? <p className="mt-3 text-sm text-red-300">Eski geçmiş şu anda okunamadı.</p>
              : history.data.turns.length === 0 ? <p className="mt-3 text-sm text-foreground/50">Eski Gemini kaydı yok.</p>
                : <ol className="mt-3 space-y-3">{history.data.turns.map((turn) => (
                  <li key={turn.id} className="border border-border bg-card p-3">
                    <p className="text-xs font-medium">Talimat · {new Date(turn.createdAt).toLocaleString("tr-TR")}</p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm">{turn.instruction}</p>
                    {turn.reply ? <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-border pl-3 text-sm text-foreground/70">{turn.reply}</p> : null}
                    <p className="mt-2 text-[10px] text-foreground/45">{turn.status} · tarihsel kayıt</p>
                  </li>
                ))}</ol>}
        </section>
      </div>
    </main>
  );
}
