import { useMemo, useState, type FormEvent } from "react";
import { UserButton, useAuth } from "@clerk/react";
import { useGetStaffAccess, getGetStaffAccessQueryKey } from "@workspace/api-client-react";
import { AlertTriangle, BarChart3, ChevronLeft, CircleHelp, ClipboardPaste, Database, LockKeyhole, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { Link, Redirect } from "wouter";
import { analyzeMarket, calculateRisk, parseOhlcvCsv, simulatePaperTrades } from "@/lib/financial-analysis";

type AnyRecord = Record<string, unknown>;
type LocalBar = { timestamp?: string; date?: string; time?: string; open: number; high: number; low: number; close: number; volume: number };
type Instrument = "BTC" | "US100" | "S&P 500" | "Gold" | "Silver" | "FX";
type Side = "long" | "short";

const instruments: Instrument[] = ["BTC", "US100", "S&P 500", "Gold", "Silver", "FX"];
const unavailable = ["Open interest", "CVD", "Footprint", "Liquidity / liquidation"];

function record(value: unknown): AnyRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as AnyRecord : {};
}

function numeric(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function fmt(value: unknown, digits = 4) {
  const n = numeric(value);
  return n === null ? "—" : new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(n);
}

function dateLabel(value: unknown) {
  if (!value) return "Tarih belirtilmemiş";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" });
}

function normalizeBars(parsed: unknown): LocalBar[] {
  const root = record(parsed);
  const source = Array.isArray(parsed) ? parsed : Array.isArray(root.bars) ? root.bars : Array.isArray(root.rows) ? root.rows : Array.isArray(root.candles) ? root.candles : [];
  return source.map((item) => {
    const row = record(item);
    return {
      timestamp: String(row.timestamp ?? row.date ?? row.time ?? ""),
      date: String(row.date ?? row.timestamp ?? row.time ?? ""),
      open: Number(row.open),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      volume: Number(row.volume),
    };
  }).filter((bar) => [bar.open, bar.high, bar.low, bar.close, bar.volume].every(Number.isFinite));
}

function entriesOf(value: unknown) {
  const result = record(value);
  return Object.entries(result).filter(([key, item]) => !["bars", "rows", "candles", "trades", "equityCurve", "series"].includes(key) && (typeof item === "string" || typeof item === "number" || typeof item === "boolean" || item === null));
}

function AccessLoading() {
  return (
    <main className="min-h-[100dvh] bg-[#edf1ee] px-4 py-10 text-[#17302d]" data-testid="state-access-loading">
      <div className="mx-auto max-w-5xl animate-pulse space-y-5" role="status" aria-label="Kurucu erişimi doğrulanıyor">
        <div className="h-8 w-48 bg-[#dce4df]" /><div className="h-36 bg-[#dce4df]" /><div className="h-64 bg-[#dce4df]" />
        <p className="text-sm text-[#62736e]">Kurucu erişimi doğrulanıyor…</p>
      </div>
    </main>
  );
}

function AccessNotice({ title, body, retry }: { title: string; body: string; retry?: () => void }) {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#edf1ee] px-5 py-10 text-[#17302d]">
      <section className="w-full max-w-lg border border-[#ccd7d1] bg-[#f8faf8] p-7 sm:p-9" role="alert" data-testid={retry ? "state-access-error" : "state-unauthorized"}>
        <LockKeyhole className="h-7 w-7 text-[#b55e37]" strokeWidth={1.6} aria-hidden="true" />
        <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#788981]">MMT · kapalı pilot</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-[#5f706a]">{body}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {retry ? <button type="button" onClick={retry} className="border border-[#17302d] px-4 py-2 text-sm font-medium hover:bg-[#e7eeea]" data-testid="button-retry-access">Erişimi yeniden dene</button> : null}
          <Link href="/staff/yonlendir" className="inline-flex items-center gap-1 px-2 py-2 text-sm text-[#52645d] hover:text-[#17302d]" data-testid="link-return-workspace"><ChevronLeft size={15} /> Çalışma alanına dön</Link>
        </div>
      </section>
    </main>
  );
}

export default function StaffFinanceAnalysis() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const access = useGetStaffAccess({
    query: {
      queryKey: [...getGetStaffAccessQueryKey(), userId],
      enabled: isLoaded && Boolean(isSignedIn),
      retry: false,
      refetchOnMount: "always",
    },
  });

  if (!isLoaded) return <AccessLoading />;
  if (!isSignedIn) return <Redirect to="/staff/giris" />;
  if (access.isPending) return <AccessLoading />;
  if (access.isError) return <AccessNotice title="Kurucu yetkisi doğrulanamadı" body="Yetki kontrolü tamamlanmadan analiz ekranı açılmaz. Bağlantıyı kontrol edip yeniden deneyin." retry={() => void access.refetch()} />;
  if (access.data?.role !== "founder") return <AccessNotice title="Yalnız kurucu erişimi" body="Bu kapalı pilot yalnız sunucu tarafından kurucu olarak doğrulanmış hesaplara açıktır. Bu ekran yeni bir yetki sağlamaz." />;

  return <FinanceDesk key={userId ?? "founder"} />;
}

function FinanceDesk() {
  const [csv, setCsv] = useState("");
  const [instrument, setInstrument] = useState<Instrument>("BTC");
  const [side, setSide] = useState<Side>("long");
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [target, setTarget] = useState("");
  const [riskPercent, setRiskPercent] = useState("1");
  const [capital, setCapital] = useState("");
  const [analysis, setAnalysis] = useState<unknown>(null);
  const [risk, setRisk] = useState<unknown>(null);
  const [simulation, setSimulation] = useState<unknown>(null);
  const [bars, setBars] = useState<LocalBar[]>([]);
  const [inputError, setInputError] = useState("");
  const [lastRunAt, setLastRunAt] = useState("");
  const hasData = bars.length > 0;

  const volumeWeightedEstimate = useMemo(() => {
    if (!bars.length) return null;
    const buckets = new Map<number, number>();
    for (const bar of bars) {
      const typical = (bar.high + bar.low + bar.close) / 3;
      const priceBucket = Math.round(typical * 100) / 100;
      buckets.set(priceBucket, (buckets.get(priceBucket) ?? 0) + bar.volume);
    }
    return [...buckets.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }, [bars]);

  const simRecord = record(simulation);
  const tradeRows = Array.isArray(simRecord.trades) ? simRecord.trades.map(record) : [];
  const dailySummary = summarizeTrades(tradeRows, "day");
  const weeklySummary = summarizeTrades(tradeRows, "week");
  const parseCsv = parseOhlcvCsv as unknown as (text: string) => unknown;
  const runAnalysis = analyzeMarket as unknown as (input: unknown, market?: string) => unknown;
  const runRisk = calculateRisk as unknown as (input: unknown) => unknown;
  const runSimulation = simulatePaperTrades as unknown as (input: unknown, settings?: unknown) => unknown;

  function onAnalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInputError("");
    setAnalysis(null);
    setRisk(null);
    setSimulation(null);
    if (!csv.trim()) {
      setBars([]);
      setInputError("Önce OHLCV CSV verisini yapıştırın.");
      return;
    }
    try {
      const parsed = parseCsv(csv);
      const parsedRecord = record(parsed);
      const normalized = normalizeBars(parsed);
      const parserError = parsedRecord.error ?? parsedRecord.message;
      if (!normalized.length || parserError) {
        setBars([]);
        setInputError(typeof parserError === "string" ? parserError : "CSV okunamadı. Tarih, open, high, low, close ve volume sütunlarını kontrol edin.");
        return;
      }
      setBars(normalized);
      setAnalysis(runAnalysis(parsed, instrument));
      const riskInput = {
        side,
        entryPrice: Number(entry),
        stopPrice: Number(stop),
        targetPrice: Number(target),
        accountBalance: Number(capital),
        riskPercent: Number(riskPercent),
      };
      if ([riskInput.entryPrice, riskInput.stopPrice, riskInput.targetPrice, riskInput.accountBalance, riskInput.riskPercent].every(Number.isFinite)) {
        setRisk(runRisk(riskInput));
      }
      setSimulation(runSimulation(parsed, { instrument, side, entryPrice: riskInput.entryPrice, stopPrice: riskInput.stopPrice, targetPrice: riskInput.targetPrice, accountBalance: riskInput.accountBalance, riskPercent: riskInput.riskPercent }));
      setLastRunAt(new Date().toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }));
    } catch (error) {
      setBars([]);
      setInputError(error instanceof Error ? error.message : "CSV çözümlenirken beklenmeyen bir sorun oluştu.");
    }
  }

  function clearSession() {
    setCsv(""); setBars([]); setAnalysis(null); setRisk(null); setSimulation(null); setInputError(""); setLastRunAt("");
  }

  return (
    <main className="min-h-[100dvh] overflow-x-hidden bg-[#edf1ee] text-[#17302d]">
      <header className="border-b border-[#d6dfda] bg-[#f8faf8]">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 px-4 py-3 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/staff/yonetim-paneli" className="inline-flex shrink-0 items-center gap-1 text-xs text-[#687a73] hover:text-[#17302d]" data-testid="link-founder-home"><ChevronLeft size={14} /> Kurucu masası</Link>
            <span className="hidden h-5 w-px bg-[#d6dfda] sm:block" />
            <span className="truncate text-sm font-bold tracking-[0.15em]">MMT <span className="font-normal text-[#788981]">GLOBAL</span></span>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.16em] text-[#a35d3f] md:inline">Araştırma masası / kapalı pilot</span>
          </div>
          <UserButton />
        </div>
      </header>

      <div className="mx-auto max-w-[1240px] px-4 pb-12 pt-8 md:px-8 md:pt-11">
        <section className="grid gap-8 border-b border-[#cdd8d2] pb-8 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#a35d3f]">Founder-only · offline analysis</p>
            <h1 className="mt-3 max-w-3xl text-3xl font-semibold leading-tight tracking-[-0.035em] sm:text-4xl md:text-[44px]">Finansal analiz masası</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#5d7068]">Yalnızca bu oturumda yapıştırdığınız OHLCV verisini inceler. Canlı fiyat, sağlayıcı akışı veya dış analiz servisi kullanılmaz.</p>
          </div>
          <div className="border-l-2 border-[#a35d3f] bg-[#e5ebe7] px-4 py-3 text-xs leading-5 text-[#425750]" data-testid="notice-local-only">
            <p className="flex items-center gap-2 font-semibold text-[#17302d]"><ShieldCheck size={15} /> Yerel ve geçici</p>
            <p className="mt-1 max-w-xs">Veri kaydedilmez; sayfayı kapatınca oturum belleğinden silinir. Bu ekran canlı değildir.</p>
          </div>
        </section>

        <section className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Veri kapsamı" data-testid="panel-data-availability">
          {unavailable.map((name) => (
            <div key={name} className="flex items-center justify-between gap-2 border border-[#d5dfd9] bg-[#f8faf8] px-3 py-3">
              <span className="text-xs text-[#52645d]">{name}</span><span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#87958f]" data-testid={`status-unavailable-${name.toLowerCase().replace(/[^a-z]+/g, "-")}`}>veri yok</span>
            </div>
          ))}
        </section>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(340px,0.92fr)]">
          <section className="border border-[#d0dad4] bg-[#f8faf8]" aria-labelledby="csv-title">
            <div className="flex items-start justify-between gap-4 border-b border-[#d9e1dc] px-5 py-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8a9891]">01 / Input</p>
                <h2 id="csv-title" className="mt-1 text-lg font-semibold">OHLCV verisi</h2>
              </div>
              <ClipboardPaste className="mt-1 text-[#a35d3f]" size={18} aria-hidden="true" />
            </div>
            <form onSubmit={onAnalyze} className="space-y-5 p-5">
              <div>
                <label htmlFor="market-instrument" className="mb-2 block text-xs font-semibold text-[#455a52]">Piyasa grubu</label>
                <select id="market-instrument" value={instrument} onChange={(event) => setInstrument(event.target.value as Instrument)} className="w-full border border-[#cbd6d0] bg-white px-3 py-2.5 text-sm focus:border-[#a35d3f] focus:outline-none focus:ring-2 focus:ring-[#a35d3f]/20" data-testid="select-instrument">
                  {instruments.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="ohlcv-csv" className="mb-2 block text-xs font-semibold text-[#455a52]">CSV’yi yapıştırın</label>
                <p className="mb-2 text-xs leading-5 text-[#788981]">Gerekli sütunlar: date/time, open, high, low, close, volume. Piyasa fiyatı örneği içermez.</p>
                <textarea id="ohlcv-csv" value={csv} onChange={(event) => setCsv(event.target.value)} rows={8} spellCheck={false} className="w-full resize-y border border-[#cbd6d0] bg-[#fbfcfb] px-3 py-3 font-mono text-xs leading-5 text-[#263c36] placeholder:text-[#9aa7a1] focus:border-[#a35d3f] focus:outline-none focus:ring-2 focus:ring-[#a35d3f]/20" placeholder={"date,open,high,low,close,volume\n— CSV verinizi buraya yapıştırın —"} data-testid="input-ohlcv-csv" />
              </div>
              <div className="flex flex-wrap gap-3">
                <button type="submit" className="inline-flex min-h-11 items-center gap-2 bg-[#173d36] px-5 py-2.5 text-sm font-semibold text-[#f4f6f2] transition-colors hover:bg-[#24584d] focus:outline-none focus:ring-2 focus:ring-[#a35d3f] focus:ring-offset-2" data-testid="button-analyze"><BarChart3 size={16} /> CSV’yi incele</button>
                <button type="button" onClick={clearSession} className="inline-flex min-h-11 items-center gap-2 border border-[#cbd6d0] px-4 py-2.5 text-sm text-[#50635b] hover:bg-[#edf2ee] focus:outline-none focus:ring-2 focus:ring-[#a35d3f]" data-testid="button-clear-session"><RotateCcw size={15} /> Oturumu temizle</button>
              </div>
              {inputError ? <p role="alert" className="border-l-2 border-[#a54d3b] bg-[#f8ebe7] px-3 py-2 text-sm leading-5 text-[#823f32]" data-testid="state-input-error">{inputError}</p> : null}
              <p className="flex items-start gap-2 border-t border-[#e0e6e2] pt-4 text-xs leading-5 text-[#72827b]"><LockKeyhole size={14} className="mt-0.5 shrink-0" /> CSV yalnızca tarayıcı belleğinde işlenir; localStorage, ağ isteği ve sunucu tarafı analiz kullanılmaz.</p>
            </form>
          </section>

          <section className="space-y-5">
            <section className="border border-[#d0dad4] bg-[#f8faf8]" aria-labelledby="indicators-title">
              <div className="border-b border-[#d9e1dc] px-5 py-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8a9891]">02 / Data inventory</p>
                <h2 id="indicators-title" className="mt-1 text-lg font-semibold">Gösterge kapsamı</h2>
              </div>
              <div className="divide-y divide-[#e0e6e2]">
                <div className="flex items-start justify-between gap-4 px-5 py-3.5">
                  <div><p className="text-sm font-medium">POC tahmini</p><p className="mt-1 text-xs leading-5 text-[#76867f]">OHLCV barlarından hacim ağırlıklı yaklaşık seviye; footprint verisi değildir.</p></div>
                  <span className="shrink-0 font-mono text-sm text-[#173d36]" data-testid="value-poc-estimate">{volumeWeightedEstimate === null ? "—" : fmt(volumeWeightedEstimate, 2)}</span>
                </div>
                {unavailable.map((item) => <div key={item} className="flex items-center justify-between gap-3 px-5 py-3"><span className="text-xs text-[#596c64]">{item}</span><span className="font-mono text-[10px] text-[#89968f]">veri yok</span></div>)}
              </div>
            </section>

            <section className="border border-[#d0dad4] bg-[#e5ebe7] p-5" data-testid="notice-risk-boundaries">
              <div className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle size={16} className="text-[#a35d3f]" /> Sınırlar</div>
              <p className="mt-2 text-xs leading-5 text-[#5d7068]">Yalnız araştırma ve yerel paper-trade/backtest denemesi. Emir gönderimi, kaldıraç, para transferi veya otomatik yatırım yoktur. Bu araç yatırım tavsiyesi vermez ve getiri garantisi sunmaz.</p>
            </section>
          </section>
        </div>

        <section className="mt-8" aria-labelledby="paper-title">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#cdd8d2] pb-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8a9891]">03 / Local scenario</p>
              <h2 id="paper-title" className="mt-1 text-xl font-semibold">Manuel paper-trade / backtest</h2>
            </div>
            {lastRunAt ? <span className="font-mono text-[10px] text-[#7d8d85]" data-testid="text-last-analysis">Son hesaplama · {lastRunAt}</span> : null}
          </div>
          <div className="mt-4 grid gap-px border border-[#d0dad4] bg-[#d0dad4] sm:grid-cols-2 lg:grid-cols-6">
            <label className="bg-[#f8faf8] p-3 text-xs text-[#5c6e66]">Yön
              <select value={side} onChange={(event) => setSide(event.target.value as Side)} className="mt-2 w-full border border-[#cbd6d0] bg-white px-2.5 py-2 text-sm text-[#17302d] focus:outline-none focus:ring-2 focus:ring-[#a35d3f]/30" data-testid="select-trade-side"><option value="long">Long (simülasyon)</option><option value="short">Short (simülasyon)</option></select>
            </label>
            <NumericField label="Giriş seviyesi" value={entry} onChange={setEntry} testId="input-entry-price" />
            <NumericField label="Zarar-kes seviyesi" value={stop} onChange={setStop} testId="input-stop-price" />
            <NumericField label="Hedef seviyesi" value={target} onChange={setTarget} testId="input-target-price" />
            <NumericField label="Sanal bakiye" value={capital} onChange={setCapital} testId="input-account-balance" />
            <NumericField label="Risk oranı (%)" value={riskPercent} onChange={setRiskPercent} testId="input-risk-percent" />
          </div>
          <p className="mt-2 flex items-center gap-2 text-xs text-[#74847d]"><CircleHelp size={13} /> Tüm değerler kullanıcının girdiği varsayımlardır; canlı fiyatla doğrulanmaz.</p>
        </section>

        {hasData ? (
          <section className="mt-8 space-y-5" aria-label="Yerel analiz sonuçları" data-testid="panel-analysis-results">
            <div className="grid gap-4 md:grid-cols-3">
              <MetricTile label="Yüklenen bar" value={String(bars.length)} detail={`${instrument} · yapıştırılan CSV`} />
              <MetricTile label="İlk gözlem" value={dateLabel(bars[0]?.date)} detail="CSV içeriğinden" />
              <MetricTile label="Son gözlem" value={dateLabel(bars[bars.length - 1]?.date)} detail="CSV içeriğinden" />
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <ResultPanel title="Piyasa özeti" tag="CSV-derived" data={analysis} testId="panel-market-analysis" />
              <ResultPanel title="Risk hesabı" tag="Local only" data={risk} testId="panel-risk-results" />
            </div>
            <section className="border border-[#d0dad4] bg-[#f8faf8]" data-testid="panel-report-summaries">
              <div className="border-b border-[#d9e1dc] px-5 py-4"><p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8a9891]">Paper simulation · no execution</p><h3 className="mt-1 text-lg font-semibold">Rapor özeti</h3></div>
              {simulation === null ? <p className="px-5 py-6 text-sm text-[#718179]">Simülasyon sonucu bulunmuyor. Giriş, stop, hedef ve risk değerlerini girip CSV’yi inceleyin.</p> : (
                <div className="grid gap-px bg-[#d9e1dc] md:grid-cols-2">
                  <SummaryColumn title="Günlük görünüm" summaries={dailySummary} emptyLabel="Günlük trade özeti üretilemedi." testId="daily-report" />
                  <SummaryColumn title="Haftalık görünüm" summaries={weeklySummary} emptyLabel="Haftalık trade özeti üretilemedi." testId="weekly-report" />
                </div>
              )}
              {simulation !== null ? <div className="border-t border-[#d9e1dc] px-5 py-4"><ResultPanel title="Simülasyon metrikleri" tag="Historical inputs only" data={simulation} testId="panel-simulation-results" /></div> : null}
            </section>
          </section>
        ) : (
          <div className="mt-8 flex items-start gap-3 border border-dashed border-[#c9d5ce] bg-[#f4f7f4] px-5 py-6" data-testid="state-analysis-empty">
            <Database size={18} className="mt-0.5 shrink-0 text-[#89978f]" />
            <div><p className="text-sm font-semibold">Henüz analiz verisi yok</p><p className="mt-1 text-sm leading-6 text-[#74847d]">Analiz alanı, CSV yerel olarak çözümlenince görünür. Gerçek veya örnek fiyat otomatik yüklenmez.</p></div>
            <Upload size={16} className="ml-auto mt-0.5 hidden text-[#a35d3f] sm:block" />
          </div>
        )}
        <footer className="mt-10 flex flex-col justify-between gap-2 border-t border-[#cdd8d2] pt-4 text-[11px] leading-5 text-[#87958e] sm:flex-row">
          <span>MMT Research Desk · kapalı kurucu pilotu</span>
          <span>Girdi ve çıktılar yalnızca bu tarayıcı oturumunda tutulur.</span>
        </footer>
      </div>
    </main>
  );
}

function NumericField({ label, value, onChange, testId }: { label: string; value: string; onChange: (value: string) => void; testId: string }) {
  return (
    <label className="bg-[#f8faf8] p-3 text-xs text-[#5c6e66]">{label}
      <input type="number" inputMode="decimal" step="any" value={value} onChange={(event) => onChange(event.target.value)} className="mt-2 w-full min-w-0 border border-[#cbd6d0] bg-white px-2.5 py-2 text-sm text-[#17302d] focus:outline-none focus:ring-2 focus:ring-[#a35d3f]/30" data-testid={testId} />
    </label>
  );
}

function MetricTile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="border border-[#d0dad4] bg-[#f8faf8] px-4 py-4"><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#86948d]">{label}</p><p className="mt-2 break-words text-xl font-semibold tracking-tight text-[#173d36]" data-testid={`value-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{value}</p><p className="mt-1 text-xs text-[#7b8a83]">{detail}</p></div>;
}

function ResultPanel({ title, tag, data, testId }: { title: string; tag: string; data: unknown; testId: string }) {
  const metrics = entriesOf(data);
  return (
    <section className="border border-[#d0dad4] bg-[#f8faf8]" data-testid={testId}>
      <div className="flex items-center justify-between gap-3 border-b border-[#d9e1dc] px-5 py-4"><h3 className="font-semibold">{title}</h3><span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#8a9891]">{tag}</span></div>
      {metrics.length ? <dl className="grid grid-cols-1 divide-y divide-[#e1e7e3] px-5 sm:grid-cols-2 sm:divide-y-0 sm:gap-x-6">
        {metrics.map(([key, value]) => <div key={key} className="flex justify-between gap-3 py-3 text-xs sm:border-b sm:border-[#e1e7e3]"><dt className="break-words capitalize text-[#72827b]">{key.replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ")}</dt><dd className="shrink-0 text-right font-mono text-[#243e36]">{typeof value === "number" ? fmt(value) : String(value ?? "—")}</dd></div>)}
      </dl> : <p className="px-5 py-6 text-sm text-[#7d8c85]" data-testid={`${testId}-empty`}>Bu hesaplama için gösterilebilir sonuç yok.</p>}
    </section>
  );
}

function summarizeTrades(trades: AnyRecord[], period: "day" | "week") {
  const groups = new Map<string, { count: number; pnl: number; wins: number }>();
  for (const trade of trades) {
    const dateValue = trade.exitTime ?? trade.exitDate ?? trade.date ?? trade.timestamp ?? trade.entryTime;
    const date = dateValue ? new Date(String(dateValue)) : null;
    if (!date || Number.isNaN(date.getTime())) continue;
    const key = period === "day" ? date.toISOString().slice(0, 10) : isoWeek(date);
    const group = groups.get(key) ?? { count: 0, pnl: 0, wins: 0 };
    const pnl = numeric(trade.pnl ?? trade.profitLoss ?? trade.netPnl ?? trade.return);
    group.count += 1;
    if (pnl !== null) { group.pnl += pnl; if (pnl > 0) group.wins += 1; }
    groups.set(key, group);
  }
  return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a)).slice(0, 6);
}

function isoWeek(date: Date) {
  const normalized = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  normalized.setUTCDate(normalized.getUTCDate() + 4 - (normalized.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(normalized.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((normalized.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${normalized.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function SummaryColumn({ title, summaries, emptyLabel, testId }: { title: string; summaries: [string, { count: number; pnl: number; wins: number }][]; emptyLabel: string; testId: string }) {
  return (
    <div className="bg-[#f8faf8] p-5" data-testid={testId}>
      <h4 className="text-sm font-semibold">{title}</h4>
      {summaries.length ? <div className="mt-3 divide-y divide-[#e0e6e2]">{summaries.map(([period, summary]) => <div key={period} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-2.5 text-xs"><span className="font-mono text-[#5d7068]">{period}</span><span className="text-[#7b8a83]">{summary.count} işlem</span><span className="text-right font-mono text-[#29483e]">PnL {fmt(summary.pnl, 2)} · {summary.wins} kârda</span></div>)}</div> : <p className="mt-3 text-xs leading-5 text-[#7b8a83]">{emptyLabel}</p>}
    </div>
  );
}
