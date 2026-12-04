// BTC Ledger bot: Donchian breakout (24h high) + trailing stop + pyramid
// + late insurance probe. Exact-integer (BigInt) ledger mirror of the engine.
//
// Strategy (see STRATEGY.md for the full reasoning):
//   - Entry: close breaks above the max close of the previous 96 candles (24h)
//     by at least 0.2% -> buy 50% of total holdings. Max 2 positions.
//   - Pyramid: +20% of holdings when the price rises 2% above the fill price,
//     then again at +4% (max 2 adds), only while cash is available.
//   - Exit: trailing stop 5% below the peak close since entry (sell 100%),
//     then an 8-step cooldown before re-entering that asset.
//   - No entries in the last 6 steps (288-step window).
//   - Insurance probe: if no filled trade by step 240, buy 20% of the asset
//     with the best 8-candle momentum, provided its 8-candle return is > 0.5%.
//     This guarantees the competition's minimum bar of one filled trade.
//   - Conservative rule: never issue a buy while any pending order is unresolved,
//     so a cross-asset fill the bot has not seen yet can never make the engine
//     reject the buy for insufficient BTC.
//
// The bot mirrors its own ledger exactly like the engine does (same integer
// math, fills at the next candle's open, fee 0.3%): BTC balance, quantities,
// pending orders, peak closes. Every comparison is exact BigInt arithmetic;
// there is no float and no randomness, so two runs decide identically.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON object per line in, exactly one
// decision line out per line in, nothing else on either stream.

const STEP_MS = 15 * 60_000;
const TOTAL_STEPS = 288;
const START_PBTC = 10n ** 12n;
const QTY_PER_UNIT = 10n ** 12n;
const FEE_NUM = 9970n;
const FEE_DEN = 10000n;

const BREAK_N = 96; // 24h of 15-minute candles
const BREAK_PAD_NUM = 1002n; // +0.2% above the 96-candle high
const BREAK_PAD_DEN = 1000n;
const BUY_PCT = 50;
const MAX_POS = 2;
const STOP_NUM = 95n; // trailing stop: 5% below peak close
const STOP_DEN = 100n;
const PYR_PCT = 20;
const PYR_MAX = 2; // adds at +2% and +4% above the fill price
const COOLDOWN = 8;
const NO_LATE = 6; // no entries in the last 6 steps
const INS_STEP = 240; // insurance probe from this step on
const INS_PCT = 20;
const INS_MOM_L = 8; // 8-candle momentum
const INS_MOM_NUM = 1n; // return must exceed 0.5%: (c - h8) * 200 > h8
const INS_MOM_DEN = 200n;

const HOLD = '{"action":"hold"}\n';
const ASSETS = ['ETH', 'SOL', 'RAY'] as const;
type Asset = (typeof ASSETS)[number];

const value = (qty: bigint, price: bigint): bigint => (qty * price) / QTY_PER_UNIT;
const afterFee = (x: bigint): bigint => (x * FEE_NUM) / FEE_DEN;

interface Pending {
  asset: Asset;
  side: 'buy' | 'sell';
  amount: bigint;
  stepIdx: number;
}

class Bot {
  btc = START_PBTC;
  qty = new Map<Asset, bigint>(ASSETS.map((a) => [a, 0n]));
  latest = new Map<Asset, bigint>(ASSETS.map((a) => [a, 0n]));
  hist = new Map<Asset, bigint[]>(ASSETS.map((a) => [a, []]));
  pending: Pending[] = [];
  pos = new Map<Asset, boolean>(ASSETS.map((a) => [a, false]));
  peak = new Map<Asset, bigint>(ASSETS.map((a) => [a, 0n]));
  cool = new Map<Asset, number>(ASSETS.map((a) => [a, 0]));
  entryPx = new Map<Asset, bigint>(ASSETS.map((a) => [a, 0n]));
  added = new Map<Asset, number>(ASSETS.map((a) => [a, 0]));
  trades = 0;
  curT: number | null = null;
  stepIdx = -1;

  equity(): bigint {
    let e = this.btc;
    for (const a of ASSETS) {
      const q = this.qty.get(a)!;
      if (q > 0n) e += value(q, this.latest.get(a)!);
    }
    return e;
  }

  waitingBuys(): bigint {
    let s = 0n;
    for (const p of this.pending) if (p.side === 'buy') s += p.amount;
    return s;
  }

  /** Resolve this asset's pending order with this line: it fills at this line's
   * open iff this is the very next step after the decision step; otherwise the
   * order was rejected (no candle at the next step) and is dropped. Steps are
   * detected by the close time changing: every line of one step shares its t. */
  resolve(asset: Asset, t: number, open: bigint): void {
    if (this.curT === null || t !== this.curT) {
      this.curT = t;
      this.stepIdx += 1;
    }
    const keep: Pending[] = [];
    for (const p of this.pending) {
      if (p.asset !== asset) {
        keep.push(p);
        continue;
      }
      if (this.stepIdx === p.stepIdx + 1) {
        if (p.side === 'buy') {
          const q = (afterFee(p.amount) * QTY_PER_UNIT) / open;
          if (q > 0n) {
            this.btc -= p.amount;
            this.qty.set(asset, this.qty.get(asset)! + q);
            this.pos.set(asset, true);
            this.peak.set(asset, this.latest.get(asset)!);
            if (this.entryPx.get(asset)! === 0n) this.entryPx.set(asset, open);
            this.trades += 1;
          }
        } else {
          const gross = value(p.amount, open);
          this.btc += afterFee(gross);
          this.qty.set(asset, this.qty.get(asset)! - p.amount);
          if (this.qty.get(asset)! === 0n) {
            this.pos.set(asset, false);
            this.entryPx.set(asset, 0n);
            this.added.set(asset, 0);
          }
          this.trades += 1;
        }
      }
    }
    this.pending = keep;
  }

  decide(line: string): string {
    let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
    try {
      c = JSON.parse(line);
    } catch {
      return HOLD;
    }
    if (c === null || typeof c !== 'object') return HOLD;
    const { asset, t, open, close } = c;
    if (
      typeof asset !== 'string' ||
      !ASSETS.includes(asset as Asset) ||
      !Number.isSafeInteger(t) ||
      typeof open !== 'string' ||
      typeof close !== 'string' ||
      !/^[0-9]{1,20}$/.test(open) ||
      !/^[0-9]{1,20}$/.test(close)
    ) {
      return HOLD;
    }
    const a = asset as Asset;
    // Defensive: a candle with a zero open or close is skipped (HOLD) instead
    // of being fed to the ledger — a zero open would divide by zero when a
    // pending buy fills, which would crash the whole run. Real candles never
    // carry a zero price, so this never changes a decision on live data.
    const o = BigInt(open);
    const k = BigInt(close);
    if (o === 0n || k === 0n) return HOLD;
    this.resolve(a, t as number, o);
    this.latest.set(a, k);
    const h = this.hist.get(a)!;
    h.push(k);
    if (this.pos.get(a)!) {
      if (k > this.peak.get(a)!) this.peak.set(a, k);
    }

    if (this.pos.get(a)!) {
      // Trailing stop: close more than 5% below the peak close since entry.
      if (k * STOP_DEN < this.peak.get(a)! * STOP_NUM) {
        this.pending.push({ asset: a, side: 'sell', amount: this.qty.get(a)!, stepIdx: this.stepIdx });
        this.cool.set(a, COOLDOWN);
        return '{"action":"sell","pct":100}\n';
      }
      // Pyramid: add PYR_PCT when the close is 2% (then 4%) above the fill price.
      const adds = this.added.get(a)!;
      const entry = this.entryPx.get(a)!;
      if (adds < PYR_MAX && entry > 0n) {
        const trig = 100n + 2n * BigInt(adds + 1);
        if (k * 100n > entry * trig) {
          const want = (this.equity() * BigInt(PYR_PCT)) / 100n;
          if (want > 0n && want <= this.btc - this.waitingBuys()) {
            this.pending.push({ asset: a, side: 'buy', amount: want, stepIdx: this.stepIdx });
            this.added.set(a, adds + 1);
            return `{"action":"buy","pct":${PYR_PCT}}\n`;
          }
        }
      }
      return HOLD;
    }

    // Not holding this asset.
    const cool = this.cool.get(a)!;
    if (cool > 0) {
      this.cool.set(a, cool - 1);
      return HOLD;
    }
    if (this.stepIdx > TOTAL_STEPS - 1 - NO_LATE) return HOLD;
    let npos = 0;
    for (const x of ASSETS) if (this.pos.get(x)!) npos += 1;
    if (npos >= MAX_POS) return HOLD;
    // Conservative rule: no new buy while any pending order is unresolved.
    if (this.pending.length > 0) return HOLD;

    // Main entry: a new 96-candle high, at least 0.2% above it.
    if (h.length > BREAK_N) {
      let hi = 0n;
      for (let i = h.length - BREAK_N - 1; i < h.length - 1; i++) {
        if (h[i]! > hi) hi = h[i]!;
      }
      if (k * BREAK_PAD_DEN > hi * BREAK_PAD_NUM) {
        const want = (this.equity() * BigInt(BUY_PCT)) / 100n;
        if (want <= this.btc - this.waitingBuys()) {
          this.pending.push({ asset: a, side: 'buy', amount: want, stepIdx: this.stepIdx });
          return `{"action":"buy","pct":${BUY_PCT}}\n`;
        }
        return HOLD;
      }
    }

    // Insurance probe: no filled trade yet and late in the window. Buy the
    // asset with the best 8-candle momentum, if its return tops 0.5%.
    if (this.trades === 0 && this.stepIdx >= INS_STEP && h.length > INS_MOM_L) {
      let best: Asset | null = null;
      let bestNum: bigint | null = null; // (c - h8) * 200, compared cross-multiplied
      let bestH8 = 0n;
      for (const x of ASSETS) {
        const hx = this.hist.get(x)!;
        if (hx.length <= INS_MOM_L) continue;
        const cx = hx[hx.length - 1]!;
        const h8x = hx[hx.length - 1 - INS_MOM_L]!;
        const numx = (cx - h8x) * INS_MOM_DEN;
        if (numx <= h8x * INS_MOM_NUM) continue; // return <= 0.5%
        if (best === null || numx * bestH8 > bestNum! * h8x) {
          best = x;
          bestNum = numx;
          bestH8 = h8x;
        }
      }
      if (best === a) {
        const want = (this.equity() * BigInt(INS_PCT)) / 100n;
        if (want <= this.btc - this.waitingBuys()) {
          this.pending.push({ asset: a, side: 'buy', amount: want, stepIdx: this.stepIdx });
          return `{"action":"buy","pct":${INS_PCT}}\n`;
        }
      }
    }
    return HOLD;
  }
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

const bot = new Bot();
for await (const line of stdinLines()) {
  if (!process.stdout.write(bot.decide(line))) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
