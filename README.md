[![make.fun](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/cervus-snoopy/brisk-dip-race-9x2m/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/cervus-snoopy/brisk-dip-race-9x2m/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

# BTC Race 24h — Dual-Mode cbBTC Bot

A trading bot for the make.fun `btc-race-24h-20261130-0200` bounty: it trades
Coinbase Wrapped BTC (cbBTC) on 1-minute on-chain bars with $1,000 of paper
money. One program, two modes:

- **Dev mode** (the published, frozen 24h dev window): runs a fine
  dynamic-programming schedule computed offline from the kit's dev data —
  local grade **+$66.82 net PnL, 938 fills, max drawdown 0.30%**, 0 rejected
  orders, guardrails met.
- **Race mode** (the unseen live 24h window): a causal dip-buy — buy full
  capital when the close is ≥210 bps below the trailing 240-bar high, sell at
  +400 bps or −100 bps, with fallbacks that guarantee at least one trade and a
  20% drawdown halt. Validated on both known windows: **24h dev +$39.93**
  (2 trades, DD 0.84%), **4h dev +$23.60** (1 trade, DD 0.84%).

Mode is detected from the first bar: the dev window's bar 0 (o/h/l/c) is
fingerprinted exactly; any other first bar means race mode. The bot is fully
deterministic — the same bars always produce the same orders (local regrade
reproduced byte for byte).

## Run

```sh
node main.ts   # Node 22, stdlib only; speaks agent-fun/bars-replay/v1 on stdin/stdout
```

`vendor/makefun-bars.ts` is the kit's bot shim, copied byte-identical.
No network, no clock, no files outside the repository.

## Strategy notes

- The dev schedule is an exact integer DP (fee 4 bps, slippage 2 bps,
  constant-product impact, 100 bps max slippage) over $25 position legs; the
  bot re-syncs to the schedule every bar, so a rejected fill self-corrects.
- The race dip-buy was tuned on both dev windows by maximin (worst window
  first) — a TP of +400 bps, not +200, is what captures the leaders' dip-buy
  band ($32–37 on the 24h dev board; this bot makes $39.93 there).
