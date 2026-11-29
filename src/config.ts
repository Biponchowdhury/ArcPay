/**
 * wagmi configuration: Arc Testnet only. No other chain is configured, so the app
 * cannot read from or write to Arc Mainnet or any production network.
 * Built with Arc Studio — https://studio.arc.io
 */

import { http, createConfig } from 'wagmi'
import { injected } from 'wagmi/connectors'
import { registerChain } from './tracing'
import { arcChain, ARC_RPC_URL } from './lib/arc'

// Pre-register chain RPC URLs so trace events show correct chain names immediately
registerChain(arcChain.id, ARC_RPC_URL)

export const config = createConfig({
  chains: [arcChain],
  connectors: [injected()],
  transports: {
    [arcChain.id]: http(ARC_RPC_URL),
  },
})
