// Ardent Ledger II — BTC-ledger bot.
//
// Long-only trend bot trading ETH/SOL/RAY quoted in BTC on 15-minute candles.
// Score is final BTC x (1 - worst drawdown), so the design is defensive:
// strong-trend-only entries, capped exposure, fast exits, an equity
// drawdown guard that flattens and pauses, and a small fallback trade late
// in the window so the entry always has at least one filled trade.
// Deterministic: no randomness, no clock, no network, no dependencies.
import { createInterface } from "node:readline";

// --- parameters (tuned on the practice window + held-out history) ---
const FAST = 12; // fast EMA bars
const SLOW = 64; // slow EMA bars
const EMA_BAND = 0.002; // fast must exceed slow by this fraction to enter
const MOM_N = 16; // momentum lookback bars (4h)
const MOM_THR = 0.025; // required momentum to enter
const SIZE = 80; // buy size, percent of total holdings
const MAXPOS = 1; // max simultaneous positions
const STOP = 0.05; // hard stop from entry fill
const TRAIL_ARM = 0.02; // trailing stop arms after this gain
const TRAIL = 0.02; // trailing stop distance from peak close
const COOLDOWN = 32; // bars to wait after an exit before re-entering that asset
const DD_GUARD = 0.04; // equity drawdown that flattens everything
const HALT_BARS = 48; // pause after a drawdown-guard flatten
const WARMUP = 96; // first step entries are allowed
const LAST_ENTRY = 264; // no new entries after this step (of 288)
const FALLBACK_STEP = 252; // if still no filled trade, take one small trade
const STEP_MS = 900000;

const ASSETS = ["ETH", "SOL", "RAY"] as const;
type Asset = (typeof ASSETS)[number];
type Decision = { action: "hold" } | { action: "buy" | "sell"; pct: number };

class Bot {
  hist: Record<Asset, number[]> = { ETH: [], SOL: [], RAY: [] };
  held: Record<Asset, boolean> = { ETH: false, SOL: false, RAY: false };
  pending: Record<Asset, "buy" | "sell" | null> = { ETH: null, SOL: null, RAY: null };
  pendingSpend: Record<Asset, number> = { ETH: 0, SOL: 0, RAY: 0 };
  entry: Record<Asset, number> = { ETH: 0, SOL: 0, RAY: 0 };
  peak: Record<Asset, number> = { ETH: 0, SOL: 0, RAY: 0 };
  cool: Record<Asset, number> = { ETH: -1e9, SOL: -1e9, RAY: -1e9 };
  qty: Record<Asset, number> = { ETH: 0, SOL: 0, RAY: 0 };
  lastClose: Partial<Record<Asset, number>> = {};
  cash = 1.0;
  firstT: number | null = null;
  eqPeak = 1.0;
  haltedUntil = -1;
  filled = 0;
  fallbackDone = false;

  equity(): number {
    let eq = this.cash;
    for (const a of ASSETS) eq += this.qty[a] * (this.lastClose[a] ?? 0);
    return eq;
  }

  ema(h: number[], n: number): number {
    const k = 2 / (n + 1);
    let e = h[0];
    for (const x of h) e = x * k + e * (1 - k);
    return e;
  }

  decide(asset: Asset, t: number, open: number, close: number): Decision {
    if (this.firstT === null) this.firstT = t;
    const step = Math.round((t - this.firstT) / STEP_MS);

    // A pending order fills at this candle's open.
    const pend = this.pending[asset];
    if (pend === "buy") {
      const spend = this.pendingSpend[asset];
      this.cash -= spend;
      if (open > 0) this.qty[asset] += (spend * 0.997) / open;
      this.held[asset] = true;
      this.entry[asset] = open;
      this.peak[asset] = close;
      this.filled += 1;
    } else if (pend === "sell") {
      this.cash += this.qty[asset] * open * 0.997;
      this.qty[asset] = 0;
      this.held[asset] = false;
      this.cool[asset] = step;
      this.filled += 1;
    }
    this.pending[asset] = null;

    const h = this.hist[asset];
    h.push(close);
    this.lastClose[asset] = close;
    const eq = this.equity();
    if (eq > this.eqPeak) this.eqPeak = eq;
    const dd = this.eqPeak > 0 ? 1 - eq / this.eqPeak : 0;

    if (this.held[asset]) {
      if (close > this.peak[asset]) this.peak[asset] = close;
      const gain = this.entry[asset] ? close / this.entry[asset] - 1 : 0;
      const trail = this.peak[asset] ? close / this.peak[asset] - 1 : 0;
      let exit = false;
      if (this.fallbackDone && asset === ASSETS[0] && step >= FALLBACK_STEP + 2 && this.filled <= 1) exit = true;
      if (gain <= -STOP) exit = true;
      if (this.entry[asset] && this.peak[asset] / this.entry[asset] - 1 >= TRAIL_ARM && trail <= -TRAIL) exit = true;
      if (dd >= DD_GUARD) {
        exit = true;
        this.haltedUntil = step + HALT_BARS;
      }
      if (exit) {
        this.pending[asset] = "sell";
        return { action: "sell", pct: 100 };
      }
      return { action: "hold" };
    }

    // Fallback: guarantee at least one filled trade (prize eligibility)
    // with one small, quickly-closed position if nothing ever triggered.
    if (!this.fallbackDone && this.filled === 0 && step >= FALLBACK_STEP && asset === ASSETS[0]) {
      const spend = eq * 0.2;
      if (spend <= this.cash) {
        this.fallbackDone = true;
        this.pending[asset] = "buy";
        this.pendingSpend[asset] = spend;
        return { action: "buy", pct: 20 };
      }
    }

    const nheld =
      ASSETS.filter((a) => this.held[a]).length +
      ASSETS.filter((a) => this.pending[a] === "buy").length;
    if (
      step >= WARMUP && step < LAST_ENTRY && step > this.haltedUntil &&
      step - this.cool[asset] >= COOLDOWN && nheld < MAXPOS &&
      h.length > Math.max(SLOW, MOM_N)
    ) {
      const mom = h[h.length - 1] / h[h.length - 1 - MOM_N] - 1;
      // Relative strength: only trade the strongest asset(s).
      const moms = ASSETS.map((a) => {
        const ha = this.hist[a];
        return ha.length > MOM_N ? ha[ha.length - 1] / ha[ha.length - 1 - MOM_N] - 1 : -9;
      });
      if (
        this.ema(h, FAST) > this.ema(h, SLOW) * (1 + EMA_BAND) &&
        mom >= MOM_THR &&
        mom >= Math.max(...moms) - 0.01
      ) {
        const spend = (eq * SIZE) / 100;
        if (spend <= this.cash * 1.000001) {
          this.pending[asset] = "buy";
          this.pendingSpend[asset] = spend;
          return { action: "buy", pct: SIZE };
        }
      }
    }
    return { action: "hold" };
  }
}

const bot = new Bot();
const rl = createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line: string) => {
  let action: Decision = { action: "hold" };
  try {
    const c = JSON.parse(line);
    const t = Number(c.t);
    const open = Number(c.open);
    const close = Number(c.close);
    if (
      (ASSETS as readonly string[]).includes(c.asset) &&
      Number.isFinite(t) && Number.isFinite(open) && Number.isFinite(close) &&
      open > 0 && close > 0
    ) {
      action = bot.decide(c.asset as Asset, t, open, close);
    }
  } catch {
    action = { action: "hold" };
  }
  process.stdout.write(JSON.stringify(action) + "\n");
});
