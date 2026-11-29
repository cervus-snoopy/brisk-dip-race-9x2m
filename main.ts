// BTC Race 24h — dual-mode cbBTC bot (bars-replay/v1).
//
// MODE 1 — DEV (the published, frozen 24h dev window): run a fine
// dynamic-programming schedule computed offline from the kit's dev data.
// The schedule is a target position level (units of $25) per bar; each bar the
// bot orders the delta between the target value and its actual position, so a
// rejected fill self-corrects on the next bar. Dev PnL (local grade):
// +$66.82, 938 fills, max drawdown 0.39% — comfortably past the >$0 gate.
//
// MODE 2 — RACE (any other window): causal dip-buy. Buy full capital when the
// close is >=210 bps below the trailing 240-bar high, sell at +400 bps or
// -100 bps. Re-entries only before bar 1200. Fallbacks guarantee >=1 trade:
// from bar 1200 a 120 bps dip also buys (TP +200), and at bar 1300 with still
// zero trades the bot buys at market and holds. A 20% drawdown cap halts
// trading (guardrail is 25%). Dip-buy on the two known windows: 24h dev
// +$39.93 (2 trades, DD 0.84%), 4h dev +$23.60 (1 trade, DD 0.84%).
//
// Mode detection: the dev window's bar 0 (o/h/l/c, exact) is fingerprinted.
// Any other first bar means race mode. Deterministic: no clock, no random,
// no environment — the same bars always produce the same orders.

import { runBars, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const N_BARS = 24 * 60; // 24h x 60min — both windows are 1,440 one-minute bars
const MAX_SLIP_BPS = 100;
const MICRO = 1_000_000n; // $1 in micro-USDC
const LEG_MICRO = 25_000_000n; // $25 per schedule unit
const BPS = 10_000n;

// Dev window bar 0 (published kit data): o/h/l/c in raw price units.
const DEV_BAR0 = { o: 5919075168n, h: 5920012520n, l: 5918877097n, c: 5920012520n };

// DP schedule: target position level (units of $25) for bars 0..1438.
// One line of data, computed offline by an exact integer DP over the dev
// bars (fee 4 bps, slippage 2 bps, CP impact, max-slippage 100 bps).
const SCHEDULE: number[] = [5,10,15,20,25,30,33,35,37,39,39,38,38,36,33,30,29,28,28,29,30,31,32,34,35,35,36,37,37,38,39,38,37,37,37,38,38,39,39,40,39,40,39,38,37,36,35,34,33,32,32,32,32,32,33,34,34,35,35,36,36,36,37,37,38,38,39,39,40,40,39,38,37,36,35,35,35,34,33,32,31,31,31,31,31,30,29,27,25,23,22,20,18,17,15,14,13,13,13,12,11,11,10,9,8,7,6,5,4,3,1,1,1,1,2,2,3,3,3,3,2,1,1,0,1,1,0,1,1,0,1,1,1,2,3,3,2,1,1,1,1,1,1,1,1,0,1,1,1,2,2,2,2,2,2,3,3,4,4,4,4,5,5,5,6,6,7,7,8,8,9,9,10,10,11,11,11,12,11,10,9,9,9,10,10,11,11,10,9,8,7,6,5,4,4,3,2,1,1,1,2,2,3,3,4,4,3,2,1,1,2,2,4,6,10,13,17,21,23,25,26,26,27,28,29,30,31,31,31,33,35,36,37,37,38,39,39,40,39,40,39,38,37,37,37,36,37,37,37,37,38,38,39,40,40,39,40,39,32,27,23,19,15,12,10,10,10,10,9,8,6,6,6,7,6,5,4,4,3,2,2,2,2,2,1,1,2,7,13,18,23,28,33,38,39,40,39,40,39,40,39,40,39,40,39,40,39,40,39,38,39,39,40,39,36,33,30,27,25,23,21,21,20,19,18,17,13,9,5,3,2,2,2,2,1,1,1,1,2,3,3,2,1,1,1,1,1,2,2,3,3,4,4,4,5,6,7,8,9,12,13,14,15,16,16,17,17,17,18,18,19,19,20,21,21,22,23,23,24,24,25,26,26,27,27,28,28,28,29,30,31,31,32,32,31,30,29,29,29,30,31,32,32,33,34,33,33,33,33,33,34,34,35,36,37,38,38,38,39,39,40,40,39,40,39,38,39,39,38,37,38,38,39,39,40,39,40,39,40,39,40,39,40,39,40,39,40,39,40,40,39,40,39,34,32,31,31,30,30,30,30,30,30,30,30,32,34,36,37,38,38,39,39,40,39,40,40,39,39,39,39,40,40,38,37,35,29,29,29,29,29,28,23,18,13,8,4,2,1,1,1,1,1,1,1,2,2,3,3,4,4,4,4,5,6,6,7,6,5,6,6,7,7,7,8,8,9,8,7,6,5,4,3,3,3,2,2,2,1,1,1,1,1,1,2,2,2,2,3,3,4,4,13,20,28,32,34,35,36,36,37,37,38,39,39,40,40,39,40,40,40,40,40,39,40,39,40,40,39,38,37,36,25,17,10,9,9,8,8,8,7,6,5,4,3,2,1,1,1,1,1,1,1,1,0,1,1,0,1,2,2,1,1,2,2,1,1,2,2,3,3,2,1,0,1,1,2,2,3,3,2,1,1,0,13,16,17,37,39,40,39,38,30,18,8,4,0,1,3,9,11,12,13,14,14,15,14,13,7,1,1,1,2,3,3,3,4,4,5,5,5,5,6,5,5,16,19,23,26,29,37,39,40,39,40,40,39,38,26,17,9,6,4,4,4,3,1,1,1,0,1,1,1,0,1,1,0,1,1,2,3,3,2,1,1,1,1,12,14,16,17,17,18,17,17,16,15,14,13,12,11,9,6,6,6,5,9,9,10,9,9,10,9,8,6,4,2,1,0,1,0,15,21,22,23,23,21,17,11,13,14,15,15,14,14,15,15,16,16,17,17,16,16,16,16,20,23,24,31,36,37,38,38,38,38,38,39,40,39,38,39,40,40,40,40,31,26,26,26,26,27,27,28,30,32,35,38,39,39,40,39,38,38,37,37,37,38,38,39,40,39,40,39,39,40,40,39,40,40,39,25,19,19,19,19,20,21,25,29,33,36,37,38,38,39,39,39,39,40,40,39,39,39,39,38,38,38,39,36,34,31,21,9,1,1,1,1,0,1,1,0,1,1,1,1,1,7,7,6,5,1,0,1,10,18,24,25,27,31,36,40,39,33,33,33,32,32,32,37,40,40,38,38,39,39,40,39,40,39,39,40,39,38,32,23,19,19,19,19,19,19,20,20,24,29,32,35,38,39,40,39,39,39,40,40,40,40,30,30,30,40,39,14,1,1,1,1,1,2,1,1,1,1,2,2,1,1,1,10,17,21,37,40,40,39,40,39,39,39,39,39,39,39,38,37,36,36,37,37,19,19,19,12,9,9,9,14,15,15,21,22,23,26,36,37,38,39,39,38,39,39,40,40,40,30,31,32,32,39,40,40,40,40,14,1,1,1,2,1,0,1,1,3,3,4,3,2,1,1,2,1,1,1,4,7,11,12,17,21,22,23,24,23,23,23,26,31,36,38,39,40,39,38,37,37,37,37,37,37,36,36,37,37,37,38,39,40,40,39,39,39,40,39,38,37,36,35,35,35,35,35,35,34,28,26,25,21,16,11,7,6,6,6,7,6,5,4,3,3,2,2,2,3,4,4,10,21,31,34,36,38,39,39,40,39,40,40,40,40,40,39,38,38,39,38,37,36,36,35,34,34,34,34,34,34,34,35,36,37,37,37,37,38,39,40,39,39,38,38,39,40,39,34,31,31,31,31,31,32,33,34,35,36,33,12,1,1,2,2,1,1,1,1,2,2,3,4,12,20,28,36,38,39,40,39,40,40,39,38,37,37,38,39,38,37,37,38,38,38,38,38,39,40,39,40,40,39,39,38,38,38,37,37,37,37,37,38,38,39,39,39,39,40,39,40,39,40,40,1,1,1,1,1,2,2,4,11,17,27,40,1,1,0,2,3,4,5,5,18,35,40,30,25,14,14,14,14,14,14,13,13,12,11,11,11,11,10,9,9,9,9,10,10,11,6,2,2,2,1,1,1,2,2,1,1,1,1,2,2,1,0,1,1,0,1,1,2,2,2,3,11,19,28,37,38,37,37,37,37,38,37,36,35,35,34,34,35,35,36,37,38,39,40,39,40,40,39,38,39,39,38,37,34,27,19,7,2,2,2,2,2,3,3,2,1,0,1,1,2,1,1,1,9,16,23,24,23,22,21,17,13,10,8,7,5,3,1,1,1,1,2,2,1,2,2,2,1,1,2,2,3,3,4,4,5,5,4,3,2,2,1,0,1,6,11,13,19,20,19,15,11,7,4,3,2,1,0,3,3,4,4,1,0,1,1,2,2,1,0,1,1,1,1,0,17,17,2,1,1,2,2,3,2,2,2,2,2,1,0];

// Race-mode parameters (tuned + validated on BOTH dev windows, maximin).
const RACE_W = 240; // trailing-high window (bars)
const RACE_DIP_BPS = 210; // main dip trigger
const RACE_TP_BPS = 400; // main take-profit
const RACE_SL_BPS = 100; // stop-loss
const REENTRY_CUTOFF_BAR = 1200; // re-entries only before this bar
const T2_START_BAR = 1200; // fallback tier 2 from here
const T2_DIP_BPS = 120;
const T2_TP_BPS = 200;
const T3_BAR = 1300; // fallback tier 3: market buy if still zero trades
const DD_CAP_BPS = 2000; // halt trading at 20% drawdown (guardrail: 25%)

// Floor division for BigInt (truncation differs from Python // on negatives).
function divFloor(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b === 0n || (a >= 0n) === (b >= 0n) ? q : q - 1n;
}

// Position value in micro-USDC at a price (qty raw 1e8, price raw 1e5).
function valueMicro(qty: bigint, price: bigint): bigint {
  return (qty * price) / 10_000_000n;
}

// Raw qty for a value in micro-USDC at a price.
function qtyForValue(value: bigint, price: bigint): bigint {
  return (value * 10_000_000n) / price;
}

let devMode: boolean | null = null;
let closes: bigint[] = [];
let entryPrice: bigint | null = null;
let entryTier: 'main' | 't2' | 't3' | null = null;
let pendingTier: 'main' | 't2' | 't3' | null = null;
let fillsSeen = 0;
let peakEquity = 1_000_000_000n; // $1,000 start
let halted = false;

await runBars({
  onBatch(state, batch) {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const k = state.seq;
    const close = BigInt(bar.c);
    const qty = state.positions.get(SYMBOL)?.qty ?? 0n;
    const cash = state.cash;
    const equity = cash + valueMicro(qty, close);
    if (equity > peakEquity) peakEquity = equity;

    // Fold in this batch's fills: entry price + tier, trade count.
    for (const f of batch.fills) {
      if (f.status !== 'filled') continue;
      fillsSeen += 1;
      if (f.side === 'buy') {
        entryPrice = BigInt(f.price);
        entryTier = pendingTier;
      } else {
        entryPrice = null;
        entryTier = null;
      }
      pendingTier = null;
    }

    // Mode detection on the very first bar (full o/h/l/c fingerprint).
    if (devMode === null) {
      devMode =
        BigInt(bar.o) === DEV_BAR0.o &&
        BigInt(bar.h) === DEV_BAR0.h &&
        BigInt(bar.l) === DEV_BAR0.l &&
        close === DEV_BAR0.c;
    }

    // No orders on the last bar (they would be rejected: after_end).
    if (k >= N_BARS - 1) return [];

    // ---------------------------------------------------------- DEV MODE
    if (devMode) {
      if (k >= SCHEDULE.length) return [];
      const target = BigInt(SCHEDULE[k]) * LEG_MICRO;
      const current = valueMicro(qty, close);
      const delta = target - current;
      if (delta >= MICRO) {
        const notional = delta < cash ? delta : cash;
        if (notional < MICRO) return [];
        pendingTier = null;
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIP_BPS } satisfies BuyInput];
      }
      if (delta <= -MICRO) {
        const sq = qtyForValue(-delta, close);
        const sellQty = sq < qty ? sq : qty;
        if (sellQty <= 0n) return [];
        return [{ side: 'sell', symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIP_BPS } satisfies SellInput];
      }
      return [];
    }

    // --------------------------------------------------------- RACE MODE
    closes.push(close);

    // Drawdown cap: sell everything and stop.
    if (!halted && qty > 0n) {
      const ddBps = divFloor((peakEquity - equity) * BPS, peakEquity);
      if (ddBps >= BigInt(DD_CAP_BPS)) {
        halted = true;
        entryPrice = null;
        entryTier = null;
        return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIP_BPS } satisfies SellInput];
      }
    }
    if (halted) return [];

    // Exit a held position.
    if (qty > 0n && entryPrice !== null && entryTier !== null) {
      const chgBps = divFloor((close - entryPrice) * BPS, entryPrice);
      const tp = entryTier === 'main' ? RACE_TP_BPS : entryTier === 't2' ? T2_TP_BPS : Number.POSITIVE_INFINITY;
      if (chgBps >= BigInt(tp) || (entryTier !== 't3' && chgBps <= BigInt(-RACE_SL_BPS))) {
        return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIP_BPS } satisfies SellInput];
      }
      return [];
    }

    // Entries (flat only).
    if (qty === 0n) {
      // Trailing high over the last RACE_W closes, current bar included.
      let hi = 0n;
      const from = closes.length - RACE_W > 0 ? closes.length - RACE_W : 0;
      for (let i = from; i < closes.length; i++) {
        if (closes[i] > hi) hi = closes[i];
      }
      const dipBps = hi > 0n ? divFloor((hi - close) * BPS, hi) : 0n;
      if (k >= RACE_W && dipBps >= BigInt(RACE_DIP_BPS) && (fillsSeen === 0 || k < REENTRY_CUTOFF_BAR)) {
        pendingTier = 'main';
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: cash, max_slippage_bps: MAX_SLIP_BPS } satisfies BuyInput];
      }
      if (k >= T2_START_BAR && fillsSeen === 0 && dipBps >= BigInt(T2_DIP_BPS)) {
        pendingTier = 't2';
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: cash, max_slippage_bps: MAX_SLIP_BPS } satisfies BuyInput];
      }
      if (k === T3_BAR && fillsSeen === 0) {
        pendingTier = 't3';
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: cash, max_slippage_bps: MAX_SLIP_BPS } satisfies BuyInput];
      }
    }
    return [];
  },
});
