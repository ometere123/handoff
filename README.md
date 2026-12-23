# Handoff

Launch a coin for a cause. Everyone can check the money arrived. Nobody can see who received it.

**Status: early. BNB testnet (chain 97) only, unaudited. Spike 1 is done: one Pool Launch with test USD is live on
testnet. No private claims exist yet.**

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

## Launched on testnet, 23 December 2026

| Step | Transaction |
|---|---|
| Deploy the vault factory | [0xae2cdd52…](https://testnet.bscscan.com/tx/0xae2cdd52594a677f70ef4793855df8c8ec5c7cad002dd072817ca53528ca7a1f) |
| Mint test USD | [0x6135ddea…](https://testnet.bscscan.com/tx/0x6135ddeadbbe228521bcc2b665ddbae9acdfd2a37647749f42f71bbcb777faa4) |
| Approve the Portal | [0x8c44899b…](https://testnet.bscscan.com/tx/0x8c44899b5cdde9260b0c07381a70402c884f7994e658c660dfc59c7179092f1b) |
| Pool Launch | [0x08c0d9a6…](https://testnet.bscscan.com/tx/0x08c0d9a6762ee663b7fbedbe24022e700a09ab080ce73f5faf5c92a7d420cc49) |

| Contract | Address |
|---|---|
| Token `HSPIKE` | [0xf52dcDc0F96805C9f519a0C334899D14D5fc7777](https://testnet.bscscan.com/address/0xf52dcDc0F96805C9f519a0C334899D14D5fc7777) |
| Pool | [0xd8C5faa8E717b47A3B9B7f7273e7f726Ba2df029](https://testnet.bscscan.com/address/0xd8C5faa8E717b47A3B9B7f7273e7f726Ba2df029) |
| Vault | [0xbc33B2322ADd0b3d33024fCF8571eD9A008D5fB1](https://testnet.bscscan.com/address/0xbc33B2322ADd0b3d33024fCF8571eD9A008D5fB1) |
| Vault factory | [0xdAb4720a4eD34bB04962b00df69c1ea82399D379](https://testnet.bscscan.com/address/0xdAb4720a4eD34bB04962b00df69c1ea82399D379) |

No trades yet, so no tax has reached the vault. That is spike 3.

## Credits and disclosure

- Built on [Flap's FlapPoolLaunchVaultExample](https://github.com/flap-sh/FlapPoolLaunchVaultExample), included as
  a git submodule.
- The plan was drafted with AI help, and code is written with AI assistance.
- Not affiliated with, or endorsed by, NELFUND.
