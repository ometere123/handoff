# Handoff

Launch a coin for a cause. Everyone can check the money arrived. Nobody can see who received it.

**Status: early. BNB testnet (chain 97) only, unaudited. Three spikes are done, separately: a Pool Launch with test
USD, a private claim proved in a browser and checked on testnet, and trading tax reaching a vault. They are not yet
joined into one product.**

## Spike 1

One Flap Pool Launch paid in Flap's test USD, with a 3% buy and sell tax split 80% to a vault and 20% burned. The
vault is Flap's example `SplitVault`, standing in for the Handoff vault.

```bash
git submodule update --init --recursive
(cd spikes/proof && npm ci)               # Semaphore's contracts and proving files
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

Trading it is spike 3, below.

## Spike 2: a private claim

[`PassClaim`](src/spike/PassClaim.sol) is the claim rule the Handoff vault will use. It holds a frozen list of 20
anonymous passes (as one Merkle root) and pays each pass one equal share, to any wallet, using a
[Semaphore v4](https://semaphore.pse.dev) proof. The transaction is submitted by a relayer, so the receiving wallet
needs no gas.

- The root is fixed at deployment and never taken from the caller.
- Used nullifiers are kept in this contract, not in a shared one that someone else could call first.
- Each proof is bound to the chain, contract, round and receiving wallet.

```bash
forge test --match-contract PassClaimTest  # real proofs and Semaphore's verifier, no network needed
cd spikes/proof && npm run build && npm run spike   # make a proof in Chromium (Playwright), claim on testnet
```

Run on testnet, 23 December 2026:

| Step | Transaction |
|---|---|
| Deploy Semaphore's verifier | [0x80a16b1a…](https://testnet.bscscan.com/tx/0x80a16b1af026edc4f0df06248d71db35d24b6e53ed6c07c1f121be09ee10f9bd) |
| Deploy the claim contract | [0x6d364683…](https://testnet.bscscan.com/tx/0x6d364683e11b5f456914d73aa9cdf2417fd4c60c51cd48f6edea3a4393cd7153) |
| Fund it with 1,600 test USD | [0x990531a7…](https://testnet.bscscan.com/tx/0x990531a746174ec92538265c6381667ccc75e700ca17a924698b4b15de034ceb) |
| Claim: 80 test USD to a wallet with 0 BNB | [0xb0d990cb…](https://testnet.bscscan.com/tx/0xb0d990cbeedd40eedeb2ba074497d8d47de310a1a1b922b63f32460c62bc6297) |
| Same pass again: **reverted** | [0x67ad440a…](https://testnet.bscscan.com/tx/0x67ad440a157cbfd5c1517640d0c4a5364bb0026594e26afdb4ac2e54c06d4f0a) |

Claim contract [0x1a36…8550](https://testnet.bscscan.com/address/0x1a36672558dc37ec8f4496eb99e6a5f87e628550), verifier
[0x1877…2dcd](https://testnet.bscscan.com/address/0x1877f4a032283cdc151e6502e7c502a879f02dcd). Full record:
[`result-testnet.json`](spikes/proof/result-testnet.json).

Not shown yet: the proof was made in headless Chromium on a server (0.7 s), not on a phone; the passes lived in one
page's memory, not on 20 phones; and one script played charity and relayer. The proving keys come from Semaphore's
public trusted setup.

## Spike 3: trading tax reaches the vault

[`Spike3Trade`](script/Spike3Trade.s.sol) traded `HSPIKE` on PancakeSwap's testnet router until its tax reached the
vault. Run on testnet, 23 December 2026:

| Step | Transaction |
|---|---|
| Buy with 400 test USD | [0x3d6012f1…](https://testnet.bscscan.com/tx/0x3d6012f18abbd2fa1c0946930a4c2ef38fa41abb9a3ec50e2b329b745718a3d2) |
| Sell half: the buy's tax is converted to test USD | [0xf7ee07ee…](https://testnet.bscscan.com/tx/0xf7ee07ee16b70ed8f388f48fb26c73b48440b9c930f713f1fa0cb1d440a3d476) |
| **10.67 test USD paid into the vault** | [**0x900e7d4e…**](https://testnet.bscscan.com/tx/0x900e7d4e039495a5ae743cff4c00917316cb9ce501beb22c39d547aaca6a779e) |
| Sell the rest | [0xc4710c49…](https://testnet.bscscan.com/tx/0xc4710c4938b7b719f3993aa49c52507ba1ca73395936c96aa90aba3b4bde966e) |
| Withdraw from the vault | [0x75081817…](https://testnet.bscscan.com/tx/0x75081817f8ac91b14e5c500b7127b790fbb748275cb1dea28040c42186549920) |

What this showed:

- **The vault gets 72% of the tax, not 80%.** Flap takes 10% of the tax first. The 80/20 split between vault and burn
  applies to what is left: 72% to the vault, 18% burned.
- **Small trades do not pay out at once.** Tax is held as tokens and converted during a later sale, once enough has
  built up. On a fork of this pool the trigger was about 3,900 tokens, roughly $230 of trading. It may differ with
  other pool states.
- **The payout into the vault was sent by someone else.** A third-party keeper called it three blocks after the sale
  (our own `dispatch` call, made later, had nothing left to do). Anyone can call it, so the product should not
  depend on the keeper.

```bash
forge test --match-contract Spike3 -vv     # repeats the trade on a fork and checks the split
```

## Credits and disclosure

- Built on [Flap's FlapPoolLaunchVaultExample](https://github.com/flap-sh/FlapPoolLaunchVaultExample), included as
  a git submodule.
- Claims use [Semaphore v4](https://github.com/semaphore-protocol/semaphore) (MIT), unchanged, from its npm packages.
- The plan was drafted with AI help, and code is written with AI assistance.
- Not affiliated with, or endorsed by, NELFUND.
