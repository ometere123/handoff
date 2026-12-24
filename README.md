# Handoff

Launch a coin for a cause. Everyone can check the money arrived. Nobody can see who received it.

**Status: early. BNB testnet (chain 97) only, unaudited.** The contracts run end to end on testnet: a charity signs,
donors buy, the last ticket launches the coin on Flap, a recipient claims privately, and trading tax pays a second
round. **Live on testnet: https://handoff-delealufejoel-4184s-projects.vercel.app** (Next.js, in [`web/`](web)).

## How it works

1. Recipients each make an anonymous pass. A charity signs the list (as one Merkle root) and the sale terms.
2. Donors buy equal tickets. The last one launches the token on Flap: half the raise seeds the pool, half goes to a
   vault. Donors split half the token supply. If the sale does not fill, everyone is refunded.
3. Each pass takes one equal share per round, to any wallet, with a
   [Semaphore v4](https://semaphore.pse.dev) proof. A relayer submits it, so the wallet needs no gas.
4. Trading tax fills later rounds. Anyone can open one once it is worth at least 1 test USD per pass.

| Contract | What it guarantees |
|---|---|
| [`HandoffLauncherFactory`](src/handoff/HandoffLauncherFactory.sol) | Only terms the charity signed, for that organiser |
| [`HandoffLauncher`](src/handoff/HandoffLauncher.sol) | Equal tickets, refund on failure, half the raise to the vault in the launch transaction. Immutable |
| [`HandoffVaultFactory`](src/handoff/HandoffVaultFactory.sol) | A vault only for a launch by one of those Launchers |
| [`HandoffVault`](src/handoff/HandoffVault.sol) | Frozen pass list, equal shares, no owner and no withdrawal |

No Handoff contract has a function that pays the organiser. In the testnet run, the pool's liquidity tokens went to the
burn address, so nobody can withdraw the pool. Flap's Guardian, and only the Guardian, can upgrade vault logic (Flap's
recommended pattern), so "nobody can touch it" holds only as far as you trust the Guardian.

## Run on testnet, 23 December 2026

| Step | Transaction |
|---|---|
| Organiser creates the sale through Flap's Portal, with the charity's signature | [0xc3c3c8fd…](https://testnet.bscscan.com/tx/0xc3c3c8fd5322e4495f6340d6d28b77748be8a235d90676c46132bb6d3e06466d) |
| Tenth ticket, from a separate donor wallet: **launches the coin, locks 1,600 test USD** | [0x171faaa6…](https://testnet.bscscan.com/tx/0x171faaa617890d2f47ff80f2c99dd5ae235ddc81f92cf701e4d99e5d3e2c607b) |
| Donor takes their coins | [0xba196ff4…](https://testnet.bscscan.com/tx/0xba196ff484403ccd6782e20907fd1052ebecb1eabdccb91248a26173bec9fbc2) |
| **Claim round 1: 80 test USD to a new wallet holding 0 BNB** | [0x2bde72a0…](https://testnet.bscscan.com/tx/0x2bde72a00ab93f311bdd3d70e334d6376317107f6820fb6646c7cad0b019a717) |
| Same pass again: **reverted** | [0xab19adcf…](https://testnet.bscscan.com/tx/0xab19adcf67dc3e45b1085fa3326919502c35a6c2991023bcfab35d1df9c84307) |
| Buy, then sell half; Flap's keeper pays the tax into the vault | [0x858d9cca…](https://testnet.bscscan.com/tx/0x858d9ccac7d7c42d68b23870d83dbd694cb1e406685fa92e0cc7c3ed1ce9ae96) |
| Open round 2 | [0x6171e2f8…](https://testnet.bscscan.com/tx/0x6171e2f8f4006bb906386a4a3cf174007c4569db56410f12c58cbe10e4e0cf66) |
| Claim round 2, to another new wallet | [0xed59868c…](https://testnet.bscscan.com/tx/0xed59868c9189e732488e04a07f31e99b90cdab47f2b2ce5b922089ee3e44408b) |

Sale [0x1e6197C5A04cb1C5cE6C270070B4d95597580096](https://testnet.bscscan.com/address/0x1e6197C5A04cb1C5cE6C270070B4d95597580096), vault [0xefAcf519CE88477F302C3A4Bdda3bE2D08E0A4BE](https://testnet.bscscan.com/address/0xefAcf519CE88477F302C3A4Bdda3bE2D08E0A4BE), token [0x921e3098B9380c2e8945145b4D7f62Dcc4ee7777](https://testnet.bscscan.com/address/0x921e3098B9380c2e8945145b4D7f62Dcc4ee7777). Every transaction is in
[`e2e-testnet.json`](spikes/proof/e2e-testnet.json).

What was scripted: one wallet played organiser, nine donors, relayer and trader; the charity was a new wallet that only
signed; all 20 passes were made in one headless browser page on a server. The last ticket costs about 5.1 million gas,
because it carries the launch.

```bash
git submodule update --init --recursive && (cd spikes/proof && npm ci)
cp .env.example .env                        # add a new, testnet-only key
forge test                                  # claim rules with real proofs; the rest on a fork of testnet
cd spikes/proof && npm run build && npm run e2e
```

## The site

A Next.js app in [`web/`](web).

| Route | What it does |
|---|---|
| `/` | The problem, the live cause, four steps |
| `/causes` | Listed causes, or open any sale by its address |
| `/c/<sale>` | Fill a ticket, then watch: totals, one sealed card per pass, "Who was it?", later rounds, donor coins, refunds |
| `/c/<sale>/claim` | A recipient proves a pass on their device; the relayer sends it, so no gas is needed |
| `/pass` | Make a pass and back it up |
| `/new` | Organiser drafts, charity signs, organiser opens the sale |
| `/how-it-works`, `/privacy`, `/contracts` | The money flow, who can see what, and the deployed addresses |
| `/api/relay` | The relayer |

```bash
cd web && npm ci
npm run dev                  # http://127.0.0.1:3000, with the relayer using the key in ../.env
npm run seed                 # open a demo sale with 9 of 10 tickets sold; pass files land in web/.demo/
npm run trade -- 0xSale      # buy and sell the coin, so tax reaches the vault
npm run test:ui              # every route and flow in a real browser against a local copy of testnet (needs anvil)
```

It is deployed on Vercel with `web` as the root directory, and a push to `main` redeploys it. `RELAYER_KEY` is set
there (see [`web/.env.example`](web/.env.example)).

- The site loads nothing from anyone else: fonts and proving files come from itself, and a Content-Security-Policy
  ([`proxy.ts`](web/proxy.ts)) allows only itself and one public testnet node.
- [`lib/relay.ts`](web/lib/relay.ts) pays the gas for claims. It only serves vaults made by the Handoff factory, checks
  each claim before paying for it, and keeps no log of its own (a hosting provider may keep one). Give a deployed copy
  its own testnet key, never the organiser's. It has no rate limit, so someone could drain that key by opening causes of
  their own.
- The vault stores only the root of the pass list, and a proof needs the whole list. The list identifies nobody. It
  travels in the recipient's link (after `#`, which browsers never send to a server) or as a file under `public/lists/`.
- `npm audit` flags issues in Semaphore's dependencies (snarkjs, ws, underscore). The site uses snarkjs only to make
  proofs, which the contract verifies itself.
- Checked on real testnet on 24 December with a scripted browser and stand-in wallet:
  [the last ticket launching](https://testnet.bscscan.com/tx/0x9b2ce4683b257361d98ef341482f8fb88a9ef241a3766fce13528d6f90cdc993) and
  [a claim from the page](https://testnet.bscscan.com/tx/0xe462facb2b8586451db752bd4a43e7b4957361bfb6734cca5485870204da4868). Later rounds and the
  new-cause steps were run only on a local copy of testnet. On the public site the same scripted browser
  [filled a last ticket](https://testnet.bscscan.com/tx/0xc79bac14f47ba2ff94a10d7146ffa30ca457d8584c32bc28355f3d506c136ad3) and
  [claimed through the deployed relayer](https://testnet.bscscan.com/tx/0x5d838a8dcf21a8e1b991a4837df5dc455a0adf46a207fd2553b4c36f49e818ef).
  No real browser wallet or real phone has been tried yet.

## Limits

- The proof shows money went to approved passes, not that each pass is a real person. The charity is trusted for that.
- A claim hides only among the approved passes. Twenty is a small crowd.
- Claiming at an unusual time, or sending the money on to a known wallet, can reveal someone. The relayer sees the
  recipient's IP address.
- Trading tax may be small. The half locked at launch is the part that can be relied on. Flap takes 10% of the tax
  first, so the vault gets 72% of it.
- This is a donation, not an investment. The coin can lose all value.
- Unaudited, testnet only. Flap has not approved these factories.

The sections below record the three experiments that came first.

## Spike 1

One Flap Pool Launch paid in Flap's test USD, with a 3% buy and sell tax split 80% to a vault and 20% burned. The
vault is Flap's example `SplitVault`, standing in for the Handoff vault.

```bash
forge test --match-contract Spike1 -vv     # rehearses against live testnet state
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

[`PassClaim`](src/spike/PassClaim.sol) was the first version of the claim rule now in the vault. It holds a frozen list of 20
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
