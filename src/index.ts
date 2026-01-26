/**
 * @opencollective/token-factory
 *
 * Library to deploy and manage ERC20 tokens for communities
 */

export { Token } from './lib/token.js';
export type { TokenOptions } from './lib/token.js';
export { TokenFactory } from './lib/factory.js';
export * as utils from './lib/utils.js';

// Re-export commonly used types from blockchain module
export type { SupportedChain, ChainConfig } from './lib/blockchain.js';
export { MINTER_ROLE } from './lib/blockchain.js';

// Localhost development helpers
export * as localhost from './lib/localhost.js';
export {
  SAFE_CANONICAL_ADDRESSES,
  isLocalhostRunning,
  areSafeContractsDeployed,
  getSafeContractAddresses,
  deploySafeContractsCanonical,
  startLocalNode,
  startLocalNodeWithSafe,
  ensureSafeContracts,
} from './lib/localhost.js';
