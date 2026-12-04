# btc-ledger-donchian-bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Void201103/btc-ledger-donchian-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/Void201103/btc-ledger-donchian-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A Donchian breakout bot for the BTC Ledger bounty: it trades ETH, SOL and RAY
against BTC on 15-minute candles, entering only on a confirmed break above the
24-hour high, pyramiding into strength, and exiting on a 5% trailing stop. It
keeps its own exact ledger, never churns, and guarantees the one-trade minimum
with a late insurance probe. See STRATEGY.md for the full reasoning.

## Run it

```sh
node main.ts
```

It reads one candle JSON per line on stdin and writes one decision JSON per line
on stdout, following the agent-fun/btc-ledger/v1 protocol.

---

<sub>Entered on [make.fun](https://make.fun/?ref=71crenb4&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
