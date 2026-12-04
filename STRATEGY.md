# STRATEGY.md — BTC Ledger bot

## The game

Start with 1 BTC of paper money. Trade ETH, SOL and RAY against BTC on 15-minute
candles. Every trade pays a 0.3% fee and fills at the next candle's open. A buy or
sell must be 20–100% of total holdings. Score = final BTC × (1 − worst drawdown),
so a 10% drawdown costs 10% of the final BTC no matter how well the bot recovers.
An entry needs at least one filled trade of its own, or it ranks below every entry
that traded and takes no prize. The final window (11–14 Dec 2026) is recorded after
entries close, so the strategy must work in a window it has never seen.

## What the practice window taught us

The practice window (1–4 Dec, 288 candles) is 54 hours of chop followed by an
18-hour rally in which all three assets rise 7–10% against BTC. The house momentum
baseline churns through it: 440 trades, 23% of the starting capital lost to fees,
score 0.62. Buy-and-hold of one asset scores 1.03–1.07, but it is a coin flip on
the final window's direction and it has no protection if the market falls. The
conclusion: trade rarely, only on confirmed breakouts, size big enough to matter,
and protect the equity curve — fees and drawdown are the real opponents.

## The bot

**Donchian breakout, 24-hour high.** A position opens only when an asset's close
breaks above the highest close of the previous 96 candles (24 hours) by at least
0.2%. That filter never fired during the 54 flat hours of the practice window and
never fired at all on the time-reversed (downtrend) window, so the bot simply stays
in BTC when there is no trend. Entry size is 50% of total holdings, at most two
positions.

**Pyramid.** When a position rises 2% above its fill price, the bot adds 20% of
total holdings; at +4% it adds another 20%. Adds only happen while cash is free,
so a single-asset rally gets up to ~90% invested while a two-asset breakout is
already fully invested.

**Trailing stop.** A position is sold in full when its close falls 5% below the
highest close since entry. After an exit the asset cools down for 8 steps before
it may re-enter. No entries are taken in the last 6 steps of the 288-step window.

**Insurance probe.** If no trade has filled by step 240, the bot buys 20% of total
holdings in the asset with the best 8-candle momentum, provided that momentum tops
0.5%. This guarantees the one-trade minimum bar in a flat or falling final window,
at a worst-case cost of about 1% of equity; on the reversed practice window the
probe actually gained.

**Own ledger.** The bot mirrors its own balances exactly like the engine does —
same integer arithmetic, fills at the next candle's open, 0.3% fee — so it always
knows its BTC balance, positions and pending orders. It never issues a buy while
any pending order is unresolved, which keeps the engine from ever rejecting a buy
for insufficient BTC. All price comparisons use exact BigInt arithmetic; there is
no floating point and no randomness, so two runs decide identically.

## Measured results (local grader, practice window)

| Window | Score | Final BTC | Drawdown | Trades |
|---|---|---|---|---|
| Practice, full | 1.0462 | 1.0716 | 2.37% | 2 |
| Practice, time-reversed (downtrend) | 1.0016 | 1.0032 | 0.16% | 2 |
| Practice, offset windows | 0.9944 – 1.0301 | | | 2 – 3 |

House momentum baseline on the same window: 0.6209. The bot beats it by ~69%
while never dropping below 0.99 in any tested regime.
