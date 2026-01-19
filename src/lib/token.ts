import {
  Address,
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  Hash,
  http,
  parseUnits,
  PublicClient,
  WalletClient,
} from "@wevm/viem";
import { privateKeyToAccount } from "@wevm/viem/accounts";
import {
  burnTokensFrom,
  ChainConfig,
  getBalance as getTokenBalance,
  getSafeOwners as getSafeOwnersFromBlockchain,
  grantRole,
  mintTokens,
  MINTER_ROLE,
  revokeRole,
  RPC_URLS,
  SupportedChain,
} from "./blockchain.ts";
import { deploySAFE, getSAFEAddress } from "./safe.ts";
import { executeSafeTransaction } from "./safe-tx.ts";
import { TokenFactory } from "./factory.ts";
import { getEnv, loadPrivateKey } from "./utils.ts";
import ERC20_BURNABLE_ABI from "../abis/erc20-burnable.abi.json" with { type: "json" };

/**
 * Token class options
 */
export interface TokenOptions {
  /** Token name (e.g., "My Community Token") */
  name: string;
  /** Token symbol (e.g., "MCT") */
  symbol: string;
  /** Blockchain network to deploy on */
  chain: SupportedChain;
  /** Optional deployer private key (defaults to env or file) */
  deployerPrivateKey?: `0x${string}`;
  /** Optional existing token address (if already deployed) */
  tokenAddress?: Address;
}

/**
 * Parsed identifier type
 */
interface ParsedIdentifier {
  type: "address" | "provider";
  address?: Address;
  provider?: string;
  providerUserId?: string;
}

/**
 * Token class for managing ERC20 tokens with Safe wallet integration
 *
 * Example usage:
 * ```ts
 * const token = new Token({
 *   name: "My Community Token",
 *   symbol: "MCT",
 *   chain: "base_sepolia",
 * });
 *
 * await token.deployToken();
 * await token.mintTo(1000000, "discord:123456");
 * await token.transfer("discord:123456", "email:test@test.com", 500000);
 * ```
 */
export class Token {
  private name: string;
  private symbol: string;
  private chain: SupportedChain;
  private deployerPrivateKey: `0x${string}` | null = null;
  private _tokenAddress: Address | null = null;
  private _publicClient: PublicClient | null = null;
  private _walletClient: WalletClient | null = null;

  constructor(options: TokenOptions) {
    this.name = options.name;
    this.symbol = options.symbol;
    this.chain = options.chain;

    // Store deployer private key if provided
    if (options.deployerPrivateKey) {
      this.deployerPrivateKey = options.deployerPrivateKey;
    }

    // Store token address if provided
    if (options.tokenAddress) {
      this._tokenAddress = options.tokenAddress;
    }
  }

  /**
   * Get token address (throws if not deployed yet)
   */
  private get tokenAddress(): Address {
    if (!this._tokenAddress) {
      throw new Error(
        "Token not deployed yet. Call deployToken() first or provide tokenAddress in constructor.",
      );
    }
    return this._tokenAddress;
  }

  /**
   * Get or create public client (lazy initialization)
   */
  private getPublicClient(): PublicClient {
    if (!this._publicClient) {
      // @ts-expect-error - viem internal type compatibility issue
      this._publicClient = createPublicClient({
        chain: ChainConfig[this.chain],
        transport: http(RPC_URLS[this.chain]),
      });
    }
    // @ts-expect-error - viem internal type compatibility issue
    return this._publicClient;
  }

  /**
   * Get or create wallet client (lazy initialization)
   */
  private async getWalletClient(): Promise<WalletClient> {
    if (!this._walletClient) {
      // Load private key from: provided > env > file
      let pk: `0x${string}` | null = this.deployerPrivateKey;
      if (!pk) {
        pk = (getEnv("PRIVATE_KEY") as `0x${string}`) || null;
      }
      if (!pk) {
        pk = await loadPrivateKey();
      }

      const account = privateKeyToAccount(pk);
      this._walletClient = createWalletClient({
        account,
        chain: ChainConfig[this.chain],
        transport: http(RPC_URLS[this.chain]),
      });
    }
    return this._walletClient;
  }

  /**
   * Parse an identifier string into its components
   * @param identifier - Can be "0x..." address, "discord:id", or "email:address"
   */
  private parseIdentifier(identifier: string): ParsedIdentifier {
    // Plain address
    if (identifier.startsWith("0x")) {
      return {
        type: "address",
        address: identifier as Address,
      };
    }

    // Provider identifier (discord:id or email:address)
    const parts = identifier.split(":", 2);
    if (parts.length !== 2) {
      throw new Error(
        `Invalid identifier format: ${identifier}. Expected "0x...", "discord:id", or "email:address"`,
      );
    }

    const [provider, providerUserId] = parts;
    if (!provider || !providerUserId) {
      throw new Error(`Invalid identifier format: ${identifier}`);
    }

    return {
      type: "provider",
      provider,
      providerUserId,
    };
  }

  /**
   * Resolve an identifier to an Ethereum address
   * @param identifier - Can be "0x..." address, "discord:id", or "email:address"
   */
  private resolveIdentifier(identifier: string): Address {
    const parsed = this.parseIdentifier(identifier);

    if (parsed.type === "address") {
      return parsed.address!;
    }

    // Get Safe address for provider identifier
    return getSAFEAddress(
      parsed.provider!,
      parsed.providerUserId!,
      this.chain,
    );
  }

  /**
   * Deploy the token contract using CREATE2
   * Returns the deployed address (or existing address if already deployed)
   */
  async deployToken(): Promise<Address> {
    const walletClient = await this.getWalletClient();
    const deployerAddress = walletClient.account!.address;

    const address = await TokenFactory.deployToken(
      this.name,
      this.symbol,
      this.chain,
      this.deployerPrivateKey || undefined,
    );

    this._tokenAddress = address;
    return address;
  }

  /**
   * Get the Safe address for a user identifier
   * @param provider - "discord" or "email"
   * @param providerUserId - Discord user ID or email address
   */
  getUserAddress(provider: string, providerUserId: string): Address {
    return getSAFEAddress(provider, providerUserId, this.chain);
  }

  /**
   * Mint tokens to an address or user identifier
   * @param amount - Amount to mint (number or bigint, 6 decimals)
   * @param to - Target address ("0x..."), discord user ("discord:id"), or email ("email:address")
   */
  async mintTo(
    amount: number | bigint,
    to: string
  ): Promise<Hash | null> {
    const toAddress = this.resolveIdentifier(to);

    // Convert amount to string for blockchain.ts functions
    const amountStr = typeof amount === "number"
      ? amount.toString()
      : (Number(amount) / 1_000_000).toString(); // Convert from wei to tokens (6 decimals)

    return await mintTokens(
      this.chain,
      this.tokenAddress,
      toAddress,
      amountStr,
      6, // BurnableToken uses 6 decimals
    );
  }

  /**
   * Burn tokens from an address or user identifier
   * @param amount - Amount to burn (number or bigint, 6 decimals)
   * @param from - Source address ("0x..."), discord user ("discord:id"), or email ("email:address")
   */
  async burnFrom(
    amount: number | bigint,
    from: string
  ): Promise<Hash | null> {
    const fromAddress = this.resolveIdentifier(from);

    // Convert amount to string for blockchain.ts functions
    const amountStr = typeof amount === "number"
      ? amount.toString()
      : (Number(amount) / 1_000_000).toString(); // Convert from wei to tokens (6 decimals)

    return await burnTokensFrom(
      this.chain,
      this.tokenAddress,
      fromAddress,
      amountStr,
      6, // BurnableToken uses 6 decimals
    );
  }

  /**
   * Transfer tokens from one user to another
   * Auto-deploys sender's Safe if it's a provider identifier and not yet deployed
   * @param from - Source identifier
   * @param to - Target identifier
   * @param amount - Amount to transfer (number or bigint, 6 decimals)
   */
  async transfer(
    from: string,
    to: string,
    amount: number | bigint
  ): Promise<Hash> {
    const parsedFrom = this.parseIdentifier(from);
    const toAddress = this.resolveIdentifier(to);

    // Convert amount to wei (6 decimals)
    const amountWei = typeof amount === "number"
      ? parseUnits(amount.toString(), 6)
      : amount;

    // If from is a provider identifier (discord:id or email:address), we need to use Safe
    if (parsedFrom.type === "provider") {
      const fromAddress = getSAFEAddress(
        parsedFrom.provider!,
        parsedFrom.providerUserId!,
        this.chain,
      );

      // Check if Safe is deployed, deploy if needed
      const isDeployed = await this.isDeployed(fromAddress);
      if (!isDeployed) {
        console.log(`Deploying Safe for ${from}...`);
        await deploySAFE(
          parsedFrom.provider!,
          parsedFrom.providerUserId!,
          this.chain,
        );
      }

      // Encode ERC20 transfer call
      const transferData = encodeFunctionData({
        abi: ERC20_BURNABLE_ABI,
        functionName: "transfer",
        args: [toAddress, amountWei],
      });

      // Execute via Safe
      return await executeSafeTransaction(
        this.chain,
        fromAddress,
        this.tokenAddress,
        0n, // No native token value
        transferData,
        this.deployerPrivateKey || undefined,
      );
    } else {
      // Direct transfer from a plain address (not through Safe)
      // This would require the private key of the from address, which we don't have
      throw new Error(
        "Direct transfers from plain addresses are not supported. Use provider identifiers (discord:id or email:address) to transfer through Safe wallets.",
      );
    }
  }

  /**
   * Get token balance for an address or user identifier
   * @param identifier - Address or user identifier
   * @returns Balance as bigint (6 decimals)
   */
  async getBalance(identifier: string): Promise<bigint> {
    const address = this.resolveIdentifier(identifier);
    return await getTokenBalance(this.chain, this.tokenAddress, address);
  }

  /**
   * Check if a Safe wallet is deployed for a user identifier
   * @param identifier - Address or user identifier
   * @returns True if Safe is deployed
   */
  async isDeployed(identifier: string): Promise<boolean> {
    const address = this.resolveIdentifier(identifier);
    const publicClient = this.getPublicClient();

    try {
      const code = await publicClient.getCode({ address });
      // Contract is deployed if code exists and is not empty
      return !!code && code.length > 2; // More than just "0x"
    } catch {
      return false;
    }
  }

  /**
   * Get the list of owners for a Safe wallet
   * @param identifier - Address or user identifier
   * @returns Array of owner addresses
   */
  async getSafeOwners(identifier: string): Promise<Address[]> {
    const address = this.resolveIdentifier(identifier);
    return await getSafeOwnersFromBlockchain(this.chain, address);
  }

  /**
   * Grant minter role to an address or user identifier
   * @param identifier - Address or user identifier to grant minter role
   */
  async addMinter(identifier: string): Promise<Hash | null> {
    const address = this.resolveIdentifier(identifier);
    return await grantRole(
      this.chain,
      this.tokenAddress,
      MINTER_ROLE,
      address,
    );
  }

  /**
   * Revoke minter role from an address or user identifier
   * @param identifier - Address or user identifier to revoke minter role
   */
  async removeMinter(identifier: string): Promise<Hash | null> {
    const address = this.resolveIdentifier(identifier);
    return await revokeRole(
      this.chain,
      this.tokenAddress,
      MINTER_ROLE,
      address,
    );
  }
}
