export type OhlcvBar = {
  timestamp: string;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type FinancialSide = "long" | "short";

export type RiskInput = {
  side: FinancialSide;
  entryPrice: number;
  stopPrice: number;
  targetPrice: number;
  accountBalance: number;
  riskPercent: number;
};

export type RiskCalculation =
  | { valid: false; error: string }
  | {
      valid: true;
      simulatedOnly: true;
      riskAmount: number;
      unitRisk: number;
      quantity: number;
      targetProfit: number;
      riskRewardMultiple: number;
      feesIncluded: false;
      liveOrder: false;
    };

export interface MarketDataAdapter {
  readonly id: string;
  readonly kind: "user_supplied";
  readonly live: false;
  parse(input: string): OhlcvBar[];
}

const MAX_CSV_CHARACTERS = 500_000;
const MAX_BARS = 10_000;

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]!;
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      cells.push(value.trim());
      value = "";
    } else {
      value += char;
    }
  }

  if (quoted) throw new Error("CSV içinde kapanmamış tırnak var.");
  cells.push(value.trim());
  return cells;
}

function normalizeHeader(value: string): string {
  return value.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function parseNumber(value: string): number {
  const normalized = value.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

function chooseColumn(headers: string[], names: string[]): number {
  return headers.findIndex((header) => names.includes(normalizeHeader(header)));
}

/** Parse user-pasted CSV only. No file upload, network, or provider access. */
export function parseOhlcvCsv(input: string): OhlcvBar[] {
  if (input.length > MAX_CSV_CHARACTERS) throw new Error("CSV boyutu 500 KB sınırını aşıyor.");
  const lines = input.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) throw new Error("Başlık ve en az bir OHLCV satırı gerekli.");
  const delimiter = (lines[0]!.match(/;/g)?.length ?? 0) > (lines[0]!.match(/,/g)?.length ?? 0) ? ";" : ",";
  const headers = splitCsvLine(lines[0]!, delimiter);
  const columns = {
    date: chooseColumn(headers, ["date", "datetime", "timestamp", "time", "tarih", "tarihvesaat"]),
    open: chooseColumn(headers, ["open", "acilis"]),
    high: chooseColumn(headers, ["high", "yuksek"]),
    low: chooseColumn(headers, ["low", "dusuk"]),
    close: chooseColumn(headers, ["close", "kapanis"]),
    volume: chooseColumn(headers, ["volume", "vol", "hacim"]),
  };
  if ([columns.open, columns.high, columns.low, columns.close, columns.volume].some((index) => index < 0)) {
    throw new Error("CSV başlıklarında open, high, low, close ve volume sütunları bulunmalı.");
  }

  const rows: OhlcvBar[] = [];
  for (const line of lines.slice(1)) {
    if (rows.length >= MAX_BARS) throw new Error(`En fazla ${MAX_BARS} bar kabul edilir.`);
    const cells = splitCsvLine(line, delimiter);
    const open = parseNumber(cells[columns.open]!);
    const high = parseNumber(cells[columns.high]!);
    const low = parseNumber(cells[columns.low]!);
    const close = parseNumber(cells[columns.close]!);
    const volume = parseNumber(cells[columns.volume]!);
    if (![open, high, low, close, volume].every(Number.isFinite) ||
        open <= 0 || high <= 0 || low <= 0 || close <= 0 || volume < 0 ||
        low > Math.min(open, close) || high < Math.max(open, close) || low > high) {
      throw new Error("OHLCV satırında geçersiz fiyat, hacim veya mum aralığı var.");
    }
    const timestamp = columns.date >= 0 ? (cells[columns.date] ?? "") : "";
    rows.push({ timestamp, date: timestamp, open, high, low, close, volume });
  }
  if (!rows.length) throw new Error("CSV içinde geçerli OHLCV satırı yok.");
  return rows;
}

export const manualCsvAdapter: MarketDataAdapter = Object.freeze({
  id: "manual-csv",
  kind: "user_supplied",
  live: false,
  parse: parseOhlcvCsv,
});

/** No live market-data providers are configured in this closed pilot. */
export const configuredMarketDataAdapters: readonly MarketDataAdapter[] = Object.freeze([]);

function barsFrom(input: unknown): OhlcvBar[] {
  if (!Array.isArray(input)) return [];
  return input.filter((item): item is OhlcvBar => {
    if (!item || typeof item !== "object") return false;
    const bar = item as Partial<OhlcvBar>;
    return [bar.open, bar.high, bar.low, bar.close, bar.volume].every(
      (value) => typeof value === "number" && Number.isFinite(value),
    );
  });
}

function volumePocEstimate(bars: OhlcvBar[]): number | null {
  const buckets = new Map<number, number>();
  for (const bar of bars) {
    const typicalPrice = (bar.high + bar.low + bar.close) / 3;
    const bucket = Math.round(typicalPrice * 100) / 100;
    buckets.set(bucket, (buckets.get(bucket) ?? 0) + bar.volume);
  }
  return [...buckets.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function analyzeMarket(input: unknown, instrument = "unspecified") {
  const bars = barsFrom(input);
  if (!bars.length) {
    return { instrument, dataStatus: "no_data", liveData: false, barCount: 0, vwap: null, rangeLow: null, rangeHigh: null };
  }
  const volumeTotal = bars.reduce((sum, bar) => sum + bar.volume, 0);
  const vwap = volumeTotal > 0
    ? bars.reduce((sum, bar) => sum + ((bar.high + bar.low + bar.close) / 3) * bar.volume, 0) / volumeTotal
    : null;
  const rangeLow = Math.min(...bars.map((bar) => bar.low));
  const rangeHigh = Math.max(...bars.map((bar) => bar.high));
  const span = rangeHigh - rangeLow;
  const result: Record<string, string | number | boolean | null> = {
    instrument,
    dataSource: "user_pasted_csv",
    liveData: false,
    barCount: bars.length,
    vwap,
    rangeLow,
    rangeHigh,
    fib_0: rangeHigh,
    fib_236: rangeHigh - span * 0.236,
    fib_382: rangeHigh - span * 0.382,
    fib_500: rangeHigh - span * 0.5,
    fib_618: rangeHigh - span * 0.618,
    fib_786: rangeHigh - span * 0.786,
    pocEstimate: volumePocEstimate(bars),
    pocSource: "OHLCV tahmini; footprint verisi değil",
    openInterest: "veri yok",
    cvd: "veri yok",
    footprint: "veri yok",
    liquidity: "veri yok",
    liquidations: "veri yok",
    dataStatus: "user_data_only",
  };
  return result;
}

export function calculateRisk(input: RiskInput): RiskCalculation {
  const { side, entryPrice, stopPrice, targetPrice, accountBalance, riskPercent } = input;
  if (![entryPrice, stopPrice, targetPrice, accountBalance, riskPercent].every(Number.isFinite) ||
      entryPrice <= 0 || stopPrice <= 0 || targetPrice <= 0 || accountBalance <= 0 ||
      riskPercent <= 0 || riskPercent > 5) {
    return { valid: false, error: "Fiyatlar ve bakiye pozitif olmalı; risk oranı %0–%5 aralığında olmalı." };
  }
  const directionValid = side === "long"
    ? stopPrice < entryPrice && targetPrice > entryPrice
    : targetPrice < entryPrice && stopPrice > entryPrice;
  if (!directionValid) return { valid: false, error: "Giriş, zarar-kes ve hedef seviyeleri seçilen yönle uyumlu olmalı." };

  const riskAmount = accountBalance * riskPercent / 100;
  const unitRisk = Math.abs(entryPrice - stopPrice);
  const quantity = riskAmount / unitRisk;
  const targetProfit = quantity * Math.abs(targetPrice - entryPrice);
  return {
    valid: true,
    simulatedOnly: true,
    riskAmount,
    unitRisk,
    quantity,
    targetProfit,
    riskRewardMultiple: targetProfit / riskAmount,
    feesIncluded: false,
    liveOrder: false,
  };
}

export function simulatePaperTrades(input: unknown, settings?: Partial<RiskInput> & { instrument?: string }) {
  const bars = barsFrom(input);
  const base = { instrument: settings?.instrument ?? "unspecified", simulatedOnly: true, liveOrder: false, trades: [] as Array<Record<string, string | number | boolean>> };
  if (!bars.length) return { ...base, status: "no_data", message: "Veri yok; senaryo çalıştırılmadı." };
  if (!settings) return { ...base, status: "invalid_settings", message: "Senaryo ayarları eksik." };
  const risk = calculateRisk(settings as RiskInput);
  if (!risk.valid) return { ...base, status: "invalid_settings", message: risk.error };

  const entryIndex = bars.findIndex((bar) => bar.low <= settings!.entryPrice! && bar.high >= settings!.entryPrice!);
  if (entryIndex < 0) return { ...base, status: "entry_not_touched", barsUsed: bars.length, message: "Girilen seviye veride görülmedi; varsayımsal işlem açılmadı." };

  for (let index = entryIndex + 1; index < bars.length; index += 1) {
    const bar = bars[index]!;
    const stopHit = settings!.side === "long" ? bar.low <= settings!.stopPrice! : bar.high >= settings!.stopPrice!;
    const targetHit = settings!.side === "long" ? bar.high >= settings!.targetPrice! : bar.low <= settings!.targetPrice!;
    if (!stopHit && !targetHit) continue;
    const conservativeStopFirst = stopHit && targetHit;
    const outcome = stopHit ? "stop" : "target";
    const exitPrice = outcome === "stop" ? settings!.stopPrice! : settings!.targetPrice!;
    const quantity = risk.quantity;
    const pnl = settings!.side === "long"
      ? (exitPrice - settings!.entryPrice!) * quantity
      : (settings!.entryPrice! - exitPrice) * quantity;
    const trade = {
      instrument: settings?.instrument ?? "unspecified",
      side: settings!.side!,
      entryTime: bars[entryIndex]!.timestamp,
      exitTime: bar.timestamp,
      entryPrice: settings!.entryPrice!,
      exitPrice,
      pnl,
      outcome,
      conservativeStopFirst,
      feesIncluded: false,
      simulatedOnly: true,
    };
    return {
      ...base, status: "closed_scenario", barsUsed: bars.length,
      trades: [trade], feesIncluded: false,
      message: conservativeStopFirst ? "Aynı mumda stop ve hedef görüldü; temkinli olarak stop önce varsayıldı." : "Yalnızca kullanıcı verisiyle varsayımsal sonuç.",
    };
  }
  return { ...base, status: "no_exit_triggered", barsUsed: bars.length, message: "Stop veya hedef görülmedi; kapanmış sanal işlem kaydı üretilmedi." };
}
