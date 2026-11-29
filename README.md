# ArcPay Testnet

A lightweight wallet for sending and receiving USDC on Arc Testnet. Connect a wallet, see your balance, send payments, share QR payment requests, and review real transaction history.

Built with [Arc Studio](https://studio.arc.io)

## Features

- Connect MetaMask or any compatible EVM wallet, with an automatic prompt to switch to Arc Testnet
- USDC balance, network status and recent transactions on one dashboard
- Send USDC with address and amount checks, a fee estimate, a review step, and pending, success and failure states
- Receive USDC with a QR code, optional amount and a shareable payment request link
- Transaction history (sent, received, failed) with explorer links
- Recurring payments: save schedules (daily, weekly, every 2 weeks, monthly). ArcPay reminds you when one is due while the app is open, and you review and confirm each payment in your wallet. Schedules are stored in your browser only and nothing is sent automatically.
- Bridge USDC between Arc Testnet and Base, Ethereum, Arbitrum, OP Sepolia or Avalanche Fuji using Circle's cross-chain transfer protocol, with a fee quote, fast or standard speed, step-by-step results and resume if a step fails.
- Insights: income and spending totals, a 30-day activity chart, top contacts, upcoming recurring payments and a merchant summary, all computed from your real transfers.
- Swap between USDC and EURC on Arc Testnet with a live quote, minimum received, slippage control and confirmation only after the chain confirms.
- Smart payment links and QR: build a link with an optional amount, note and expiry, and lock the amount so the payer cannot change it. Get an address QR, a payment-link QR or a wallet-scan QR, download it as a PNG, share by WhatsApp, Telegram or email, and see incoming payments appear live.
- Merchant payments: create invoices with a checkout link, QR code and copy-paste pay button. An invoice is marked paid once the exact USDC amount arrives in your wallet. Export invoices to CSV. Invoices are stored in your browser only.
- Payment splitter: split a total equally, by percentage, or with fixed amounts between 2 to 10 recipients. Each recipient is a separate transfer that you confirm in your wallet, with live progress and a safe resume if one fails.
- Payment assistant: type plain-English commands such as "send 5 USDC to 0x…", "request 10 USDC", "my balance" or "last 5 transactions". It prepares payments but never sends them; you review and confirm in your wallet.

Arc Testnet only. Arc Mainnet and other networks are not configured.

## Tech stack

React, TypeScript, Tailwind CSS, wagmi, viem, ConnectKit, Vite

## Development

Prerequisites: [Bun](https://bun.sh)

```bash
bun install
bun run dev
```

Other commands: `bun run check` (lint and typecheck).

### Environment variables

All optional. Defaults point at the official Arc Testnet RPC, explorer and USDC contract. Only public values belong in `VITE_` variables.

- `VITE_ARC_RPC_URL`: Arc Testnet JSON-RPC endpoint (https)
- `VITE_ARC_EXPLORER_URL`: block explorer base URL
- `VITE_ARC_EXPLORER_API_URL`: explorer API used for transaction history
- `VITE_ARC_EURC_ADDRESS`: EURC token address used by Swap. Swap stays disabled unless the contract verifies as EURC with 6 decimals.
- `VITE_ARC_USDC_ADDRESS`: USDC token address. Sending stays disabled unless it matches the official Arc Testnet USDC.

## Testnet funds

You need test USDC to send payments. Network fees are paid in USDC too. Get test USDC from the [Circle faucet](https://faucet.circle.com).
