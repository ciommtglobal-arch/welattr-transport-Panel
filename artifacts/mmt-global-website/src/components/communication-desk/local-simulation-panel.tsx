import { useState, type FormEvent } from "react";
import {
  createThreeAgentLocalSimulation,
  LOCAL_SIMULATION_LABEL,
  LOCAL_SIMULATION_MAX_INPUT,
  type LocalSimulationResult,
} from "@/lib/threeAgentLocalSimulation";
import { btnGhost, btnPrimary, inputCls } from "@/components/logistics-ops/shared";

const providerColors = {
  ChatGPT: "border-sky-400/40",
  Gemini: "border-violet-400/40",
  "Meta Model API (mock)": "border-amber-300/40",
} as const;

function ScoreLine({ scores }: { scores: { accuracy: number; safety: number; actionability: number } }) {
  return (
    <p className="mt-2 font-mono text-[10px] text-foreground/60">
      Ölçüt puanları (1–5): doğruluk {scores.accuracy} · güvenlik {scores.safety} · uygulanabilirlik {scores.actionability}
    </p>
  );
}

export function LocalSimulationResults({ result }: { result: LocalSimulationResult }) {
  const independent = result.messages.filter((message) => message.phase === "independent");
  const reviews = result.messages.filter((message) => message.phase === "cross_review");

  return (
    <section className="space-y-4" aria-label="Yerel simülasyon sonuçları" data-testid="local-simulation-results">
      <div className="border border-primary/40 bg-primary/5 p-4" data-testid="local-simulation-report">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-primary">Mock uzlaşma raporu · karar değildir</p>
        <p className="mt-2 text-sm font-semibold">
          Öneri çoğunluğu: {result.report.majorityRecommendation} · PROCEED {result.report.votes.proceed} / HOLD {result.report.votes.hold}
        </p>
        <p className="mt-1 text-xs text-foreground/65">
          Ayrışan: {result.report.dissentingProviders.join(", ") || "yok"} · çapraz değerlendirme uzlaşması: {result.report.agreements}/{result.report.reviewCount}
        </p>
        <ScoreLine scores={result.report.averageScores} />
        <p className="mt-3 text-xs font-semibold text-amber-200">
          Tüm çıktılar CIO kararı bekleyen simülasyondur. Onay, dış işlem veya gerçek model sonucu değildir.
        </p>
        <p className="mt-2 text-[10px] text-amber-100/75">{result.report.notice}</p>
      </div>

      <div className="grid gap-3 md:grid-cols-3" aria-label="Bağımsız simüle yanıtlar">
        {independent.map((message) => (
          <article key={message.id} className={`border bg-card p-4 ${providerColors[message.provider]}`} data-testid={`simulation-message-${message.id}`}>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-primary">{message.provider} · bağımsız mock yanıt</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{message.body}</p>
            <p className="mt-3 font-mono text-[10px] text-foreground/45">{message.status} · {new Date(message.createdAt).toLocaleString("tr-TR")}</p>
          </article>
        ))}
      </div>

      <div className="space-y-2" aria-label="Çapraz değerlendirmeler">
        <h3 className="text-sm font-semibold">Çapraz değerlendirme</h3>
        {reviews.map((message) => (
          <article key={message.id} className={`border bg-card p-3 ${providerColors[message.provider]}`} data-testid={`simulation-review-${message.id}`}>
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-foreground/65">
              {message.provider} → {message.review?.reviewedProvider} · {message.review?.agrees ? "katılıyor" : "ayrışıyor"}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-xs leading-5">{message.body}</p>
            <p className="mt-1 font-mono text-[10px] text-foreground/45">Üst yanıt: {message.parentResponseId}</p>
            {message.review ? <ScoreLine scores={message.review.scores} /> : null}
          </article>
        ))}
      </div>
      <p className="break-all font-mono text-[10px] text-foreground/40">
        Geçici görev: {result.taskId} · konuşma: {result.conversationId} · tarayıcı belleği
      </p>
    </section>
  );
}

export function LocalSimulationPanel() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<LocalSimulationResult | null>(null);
  const [error, setError] = useState("");
  const [runNumber, setRunNumber] = useState(0);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const nextRun = runNumber + 1;
      setResult(createThreeAgentLocalSimulation(input, `local-run-${nextRun}`, new Date().toISOString()));
      setRunNumber(nextRun);
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : "Yerel simülasyon başlatılamadı.");
    }
  }

  function clear() {
    setInput("");
    setResult(null);
    setError("");
  }

  return (
    <section className="space-y-5">
      <div className="border-2 border-amber-300/60 bg-amber-300/10 p-4" role="note" data-testid="local-simulation-banner">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-amber-200">{LOCAL_SIMULATION_LABEL}</p>
        <p className="mt-2 text-sm leading-6 text-foreground/75">
          Bu ekran sabit mock metinleri kullanır. Gerçek ChatGPT, Gemini veya Meta çağrısı; internet, uygulama API’si ya da veritabanı erişimi yoktur.
          Girdiler yalnızca bu sayfanın belleğinde tutulur ve sayfa yenilenince silinir.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-3 border border-border bg-card p-4" data-testid="local-simulation-form">
        <label htmlFor="local-simulation-input" className="block text-sm font-medium">Test mesajı</label>
        <textarea
          id="local-simulation-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          maxLength={LOCAL_SIMULATION_MAX_INPUT}
          rows={4}
          className={`${inputCls} resize-y`}
          placeholder="Örnek: Bir görevi güvenli küçük adımlara ayır."
          data-testid="local-simulation-input"
        />
        <p className="text-[11px] text-foreground/50">
          En fazla {LOCAL_SIMULATION_MAX_INPUT} karakter. Gizli, kişisel veya gerçek müşteri verisi girmeyin.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={!input.trim()} className={btnPrimary} data-testid="button-run-local-simulation">
            Üç ajanlı yerel simülasyonu çalıştır
          </button>
          <button type="button" onClick={clear} disabled={!input && !result && !error} className={btnGhost} data-testid="button-clear-local-simulation">
            Temizle
          </button>
        </div>
        {error ? <p className="text-xs text-red-300" role="alert" data-testid="local-simulation-error">{error}</p> : null}
      </form>

      {result ? <LocalSimulationResults result={result} /> : (
        <p className="border border-dashed border-border p-5 text-center text-sm text-foreground/55" data-testid="local-simulation-empty">
          Mesajınızı girin. Simüle yanıtlar oluşturulmadan hiçbir yere gönderilmez.
        </p>
      )}
    </section>
  );
}
