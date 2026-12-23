# Handoff

Launch a coin for a cause. Everyone can check the money arrived. Nobody can see who received it.

**Status: early. BNB testnet (chain 97) only, unaudited. Spike 1 (one Pool Launch with test USD) is rehearsed on a
fork of testnet and not yet broadcast. No private claims exist yet.**

## Spike 1

One Flap Pool Launch paid in Flap's test USD, with a 3% buy and sell tax split 80% to a vault and 20% burned. The
vault is Flap's example `SplitVault`, standing in for the Handoff vault.

```bash
git submodule update --init --recursive
cp .env.example .env                      # add a new, testnet-only key
forge test -vv                            # rehearses against live testnet state
forge script script/Spike1Launch.s.sol --rpc-url bsc_testnet --broadcast --legacy --slow --with-gas-price 100000000
```

Live settings read on 23 December 2026 (Portal `v1.3.0`); the script reads them again before it sends anything:

| Setting | Value |
|---|---|
| Token creation paused | No |
| Test USD `0x190C989D5665a0e404B444b53CAE9AbCfb600157` | Enabled quote, priced at $1 |
| Salt lock fee | 0.005 tBNB (needed by a Launcher, not by this direct launch) |
| Minimum pool quote, 100% of supply in the pool | 750 test USD |
| Minimum pool quote, 50% of supply in the pool | 1,500 test USD |

## Credits and disclosure

- Built on [Flap's FlapPoolLaunchVaultExample](https://github.com/flap-sh/FlapPoolLaunchVaultExample), included as
  a git submodule.
- The plan was drafted with AI help, and code is written with AI assistance.
- Not affiliated with, or endorsed by, NELFUND.
