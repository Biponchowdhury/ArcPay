# ArcPay Testnet

> Built with Arc Studio - money-powered apps in minutes

This is the **project memory** - what Arc Studio remembers about building this app. It helps future agents (or humans) understand and extend the project.

---

## What This App Does

Send & Receive USDC wallet on Arc Testnet only (chain 5042002). Direct ERC-20 transfers, no custom contract. History comes from the Arc explorer Blockscout API (`/api/v2`). Config in `src/lib/arc.ts` (env overrides: VITE_ARC_RPC_URL, VITE_ARC_EXPLORER_URL, VITE_ARC_EXPLORER_API_URL, VITE_ARC_USDC_ADDRESS). Transfers are blocked unless USDC address equals the official one and the RPC reports chain 5042002. Payment request links use `?to=0x..&amount=..`.

## Tech Stack

- Frontend: React 18, Vite, TypeScript, Tailwind CSS
- Web3: wagmi v2, viem v2, ConnectKit
- Contracts: Solidity 0.8.28 + Foundry. Sources in `contracts/`, unit tests in `contracts/test/*.t.sol`. Build with `bun run contracts:build` (`forge build`), test with `bun run contracts:test` (`forge test`).
- Wallet: injected (MetaMask, etc.)
- Chain: Arc Testnet (Chain ID: 5042002, imported from `viem/chains`)
- Token: USDC (6 decimals) (Address: 0x3600000000000000000000000000000000000000, Chain: Arc Testnet)
- Toasts: Sonner

## Key Files

- `src/App.tsx` - Main application logic
- `src/components/` - UI components
- `src/config.ts` - wagmi config (chains, connectors, transports)

## Share links

- Starter apps already ship `getShareBase`, `buildShareLink` and `installShareSync` in `src/lib/share.ts`; import them instead of rewriting them.
- Keep shareable state in the URL path or query, not in the `#fragment`.
- Never put a secret (private key, claim secret, seed phrase, session token, API key) in the URL path or query, encoded or not: every in-app path and query is mirrored to the visitor's studio.arc.io address bar and browser history and reaches servers. A bearer claim secret goes only in the `#fragment` appended to the share link (`` `${await buildShareLink('/claim')}#${secret}` ``) and is read from `location.hash` on load. A link to the app's own share URL shown inside the app must be copy-only or open in a new tab with `target="_blank" rel="noopener noreferrer"`.
- Build every link a user copies or sends with `buildShareLink()` from `src/lib/share.ts`.
- Keep the `installShareSync()` call in `src/main.tsx` when editing it; it keeps the Studio address bar in step with in-app navigation.
- Navigate inside the app with relative links.

## To Run

```bash
bun install
bun run dev
```

## Merchant payments

- No backend or contract. Invoices (`src/lib/invoices.ts`, `src/hooks/useMerchant.ts`) live in localStorage per wallet.
- Each invoice amount carries a unique reference code (1 to 999 micro-USDC). A payment counts only when a confirmed incoming USDC transfer of the exact amount is found after the invoice was created (`matchInvoices`).
- Checkout links: `?to=&amount=&inv=&memo=&biz=&exp=`. Links with `inv` open Send in locked mode (recipient and amount read-only).
- Limits: detection runs while the merchant view is open; no webhooks. A contract-based gateway (invoice ID in an event) would be the upgrade path.

## Payment splitter

- `src/lib/split.ts` (maths, rounding leftovers go to the first or largest row so parts equal the total exactly) and `src/components/split/*`.
- No contract: sequential ERC-20 transfers, one wallet confirmation each, not atomic. A transfer that succeeded is never resent; unconfirmed ones must be re-checked, not resent. Leaving the screen stops the run.

## Swap

- Circle App Kit (`kit.estimateSwap` / `kit.swap`) loaded on demand in `src/lib/swap.ts`, wallet adapter from the connected wagmi connector, keyless in the browser. Arc Testnet supports USDC, EURC and cirBTC; the UI offers USDC and EURC.
- EURC address comes from `VITE_ARC_EURC_ADDRESS` (Arc Testnet EURC, verified onchain: symbol EURC, 6 decimals). Swap is disabled unless that check passes.
- Swap only runs from the button click; success is shown only after the receipt confirms.

## Bridge

- `src/lib/bridge.ts` + `src/components/bridge/BridgeView.tsx`: Circle App Kit `kit.bridge` / `kit.estimateBridge` (CCTP) with `useForwarder: true`, so no destination gas or wallet is needed. One side is always Arc Testnet; peers are testnets from `@/onchain-facts`.
- The wagmi config stays Arc-only. The bridge reads other chains with its own viem public clients and switches the wallet itself (`switchWalletChain`) only when the user clicks Bridge. The wrong-network banner is hidden on the bridge view.
- Success is shown only from the SDK result (`state: success`); failed bridges keep the result so `kit.retryBridge` can resume instead of starting over.
