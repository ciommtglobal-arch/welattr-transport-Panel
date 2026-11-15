import assert from "node:assert/strict";
import { test } from "node:test";
import {
  analyzeMarket,
  calculateRisk,
  configuredMarketDataAdapters,
  manualCsvAdapter,
  parseOhlcvCsv,
  simulatePaperTrades,
} from "../src/lib/financial-analysis.ts";

const csv = [
  "date,open,high,low,close,volume",
  "2026-01-01,100,110,90,105,10",
  "2026-01-02,105,120,100,115,20",
  "2026-01-03,115,118,95,100,30",
].join("\n");

test("manual CSV adapter parses only user-provided valid OHLCV rows", () => {
  assert.equal(manualCsvAdapter.live, false);
  assert.equal(configuredMarketDataAdapters.length, 0);
  const bars = manualCsvAdapter.parse(csv);
  assert.equal(bars.length, 3);
  assert.equal(bars[0]?.timestamp, "2026-01-01");
  assert.throws(() => parseOhlcvCsv("open,high,low,close,volume\n100,90,95,100,1"), /mum aralığı/);
  assert.throws(() => parseOhlcvCsv("open,high,low,close\n1,2,1,2"), /volume/);
});

test("market analysis labels source and leaves unavailable indicators explicit", () => {
  const result = analyzeMarket(parseOhlcvCsv(csv), "BTC") as Record<string, unknown>;
  assert.equal(result.liveData, false);
  assert.equal(result.dataSource, "user_pasted_csv");
  assert.equal(result.barCount, 3);
  assert.equal(result.openInterest, "veri yok");
  assert.equal(result.cvd, "veri yok");
  assert.equal(result.footprint, "veri yok");
  assert.equal(result.liquidity, "veri yok");
  assert.equal(result.liquidations, "veri yok");
  assert.equal(typeof result.vwap, "number");
  assert.equal(typeof result.pocEstimate, "number");
});

test("risk calculation is bounded and rejects directionally invalid scenarios", () => {
  const valid = calculateRisk({ side: "long", entryPrice: 100, stopPrice: 95, targetPrice: 110, accountBalance: 1000, riskPercent: 1 });
  assert.equal(valid.valid, true);
  if (valid.valid) assert.equal(valid.riskAmount, 10);
  assert.equal(calculateRisk({ side: "long", entryPrice: 100, stopPrice: 105, targetPrice: 110, accountBalance: 1000, riskPercent: 1 }).valid, false);
  assert.equal(calculateRisk({ side: "short", entryPrice: 100, stopPrice: 105, targetPrice: 90, accountBalance: 1000, riskPercent: 6 }).valid, false);
});

test("paper simulation is local, conservative when OHLCV cannot show event ordering, and never places orders", () => {
  const bars = parseOhlcvCsv([
    "date,open,high,low,close,volume",
    "2026-01-01,100,101,99,100,1",
    "2026-01-02,100,111,94,100,1",
  ].join("\n"));
  const result = simulatePaperTrades(bars, {
    instrument: "BTC", side: "long", entryPrice: 100, stopPrice: 95, targetPrice: 110,
    accountBalance: 1000, riskPercent: 1,
  });
  assert.equal(result.liveOrder, false);
  assert.equal(result.simulatedOnly, true);
  assert.equal(result.status, "closed_scenario");
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0]?.outcome, "stop");
  assert.equal(result.trades[0]?.conservativeStopFirst, true);
});

test("missing data and untriggered exits do not invent trades", () => {
  assert.equal(simulatePaperTrades([], {}).status, "no_data");
  const bars = parseOhlcvCsv("date,open,high,low,close,volume\n2026-01-01,100,101,99,100,1\n2026-01-02,100,101,99,100,1");
  const noEntry = simulatePaperTrades(bars, { side: "long", entryPrice: 200, stopPrice: 190, targetPrice: 220, accountBalance: 1000, riskPercent: 1 });
  assert.equal(noEntry.status, "entry_not_touched");
  const noExit = simulatePaperTrades(bars, { side: "long", entryPrice: 100, stopPrice: 95, targetPrice: 110, accountBalance: 1000, riskPercent: 1 });
  assert.equal(noExit.status, "no_exit_triggered");
  assert.equal(noExit.trades.length, 0);
});
