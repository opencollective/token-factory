/**
 * @opencollective/token-factory
 *
 * Library to deploy and manage ERC20 tokens for communities
 */

export { Token } from './lib/token.ts';
export type { TokenOptions } from './lib/token.ts';
export { TokenFactory } from './lib/factory.ts';
export * as utils from './lib/utils.ts';

// Re-export commonly used types from blockchain module
export type { SupportedChain, ChainConfig } from './lib/blockchain.ts';
export { MINTER_ROLE } from './lib/blockchain.ts';
