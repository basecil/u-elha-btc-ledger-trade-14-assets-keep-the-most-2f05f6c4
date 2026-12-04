[![make.fun](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/basecil/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/basecil/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

# Ardent Ledger II

Entry for the [make.fun BTC Ledger bounty](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4):
a deterministic, long-only trend bot that trades ETH, SOL and RAY quoted in
BTC on 15-minute candles, starting from 1 BTC of paper money.

The score is final BTC x (1 - worst drawdown) and only the top 3 places
are paid, so the bot makes a small number of concentrated, high-conviction
trend bets and otherwise stays in BTC: entry only on EMA alignment plus
strong 4-hour momentum plus relative strength, one 80%-of-holdings position
at a time, exits on hard stop / trailing stop / equity drawdown guard, and
one small fallback trade late in the window if nothing ever triggered, so
the entry always has a filled trade.

`main.ts` speaks the line protocol on stdin/stdout: one candle JSON line in,
one decision JSON line out. Node standard library only, no network, no
randomness. See `STRATEGY.md` for the full decision rules.
