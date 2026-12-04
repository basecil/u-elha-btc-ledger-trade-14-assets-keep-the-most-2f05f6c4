# Strategy — Ardent Ledger II

Long-only, one position at a time, trading ETH/SOL/RAY quoted in BTC on
15-minute candles. The score is final BTC x (1 - worst drawdown) and only
the top 3 places are paid, so the bot makes a small number of concentrated,
high-conviction trend bets and otherwise stays in BTC. Churn is fatal here:
each round trip costs 0.6% in fees on the traded fraction.

## Entry (all must hold, steps 96..263 of 288)
- EMA(12) of closes is more than 0.2% above EMA(64).
- 16-bar (4h) momentum is at least +2.5%.
- Relative strength: the asset's 16-bar momentum is within 1% of the best
  of ETH/SOL/RAY.
- No other position open or pending; at least 32 bars since this asset's
  last exit; not in a drawdown-guard halt.
- Buy 80% of total holdings (fills at the next candle's open, 0.3% fee).

## Exit (sell 100%, which closes the position)
- Hard stop: close is 5% or more below the entry fill.
- Trailing stop: after the peak close is at least 2% above entry, a close
  2% or more below that peak exits.
- Equity drawdown guard: if estimated equity is 4% or more below its peak,
  exit and pause new entries for 48 bars.
- Otherwise the position is held through noise; there is no EMA-flip or
  momentum-flip exit (both tested worse on held-out windows: they cut
  trends early and pay extra round-trip fees). A position still open at the
  end is liquidated by the harness at the latest close.

## Fallback
If no trade has filled by step 252, buy 20% of holdings in ETH and sell it
two steps later. This guarantees the at-least-one-filled-trade prize bar at
small cost when no trend ever triggered.

## Accounting and determinism
The bot tracks its own pending orders (filled at the next candle's open),
cash, quantities and latest closes to estimate equity for sizing and the
drawdown guard. No randomness, no clock, no network, no dependencies;
identical input gives identical decisions. Malformed lines are answered
with hold, keeping the one-line-in/one-line-out protocol in lockstep.
