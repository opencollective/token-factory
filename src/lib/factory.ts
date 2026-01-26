import {
  Address,
  createPublicClient,
  createWalletClient,
  encodePacked,
  getContractAddress,
  Hash,
  http,
  keccak256,
  encodeAbiParameters,
  decodeEventLog,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ChainConfig, RPC_URLS, SupportedChain } from "./blockchain.js";
import { getEnv } from "./utils.js";
import FACTORY_ABI from "../abis/burnable-token-factory.abi.json" with { type: "json" };

// Get the directory of this module for finding artifacts
const moduleFilename = fileURLToPath(import.meta.url);
const moduleDir = dirname(moduleFilename);

/**
 * TokenFactory - Static class for deploying ERC20 tokens with deterministic addresses
 * Uses CREATE2 to ensure the same token name/symbol deployed by the same address
 * always produces the same contract address
 */
export class TokenFactory {
  /**
   * Default factory addresses shipped with the package
   * These are pre-deployed factories that anyone can use
   * Deploy new ones with: deno run --allow-all scripts/deploy-factory.ts <chain>
   */
  private static readonly DEFAULT_FACTORY_ADDRESSES: Partial<Record<SupportedChain, Address>> = {
    // Mainnet addresses - deployed by Open Collective
    gnosis: "0xe187949860a434470f2689bf359cbc548afd14b2",
    base: "0xe187949860a434470f2689bf359cbc548afd14b2", 
    // Testnet addresses are auto-deployed, no defaults needed
  };

  /**
   * Block explorer API endpoints for contract verification
   */
  private static readonly EXPLORER_API_URLS: Record<SupportedChain, string | null> = {
    base_sepolia: "https://api-sepolia.basescan.org/api",
    base: "https://api.basescan.org/api",
    gnosis_chiado: "https://gnosis-chiado.blockscout.com/api",
    gnosis: "https://gnosis.blockscout.com/api",
    celo: null, // Not yet supported
    polygon: "https://api.polygonscan.com/api",
    localhost: null, // No verification for localhost
  };

  /**
   * Compiler version used to compile BurnableToken
   * Must match the version in hardhat.config.ts (currently 0.8.28)
   */
  private static readonly COMPILER_VERSION = "v0.8.28+commit.7893614a";

  /**
   * Cache for deployed factory addresses by chain
   * This ensures the same factory is reused within a session
   */
  private static factoryAddressCache: Partial<Record<SupportedChain, Address>> = {};

  /**
   * Calculate the salt for CREATE2 deployment
   * Salt is derived from deployer address, token name, and symbol
   * This ensures the same deployer + name + symbol always produces the same address
   */
  private static calculateSalt(
    deployerAddress: Address,
    name: string,
    symbol: string,
  ): `0x${string}` {
    return keccak256(
      encodePacked(
        ["address", "string", "string"],
        [deployerAddress, name, symbol],
      ),
    );
  }

  /**
   * Get the BurnableTokenFactory address for the specified chain
   * @param chain - Blockchain network
   * @param walletClient - Wallet client for deployment if needed
   * @param publicClient - Public client for reading state
   * @returns Factory contract address
   */
  private static async getFactoryAddress(
    chain: SupportedChain,
    walletClient: ReturnType<typeof createWalletClient>,
    publicClient: ReturnType<typeof createPublicClient>,
  ): Promise<Address> {
    // Check cache first
    if (this.factoryAddressCache[chain]) {
      return this.factoryAddressCache[chain]!;
    }

    // Check for environment variable
    const envVarName = `BURNABLE_TOKEN_FACTORY_ADDRESS_${chain.toUpperCase().replace(/-/g, "_")}`;
    const factoryAddress = getEnv(envVarName);

    if (factoryAddress) {
      this.factoryAddressCache[chain] = factoryAddress as Address;
      return factoryAddress as Address;
    }

    // Check for default factory address (shipped with the package)
    const defaultAddress = this.DEFAULT_FACTORY_ADDRESSES[chain];
    if (defaultAddress && defaultAddress !== "0x") {
      this.factoryAddressCache[chain] = defaultAddress;
      return defaultAddress;
    }

    // For testnets and localhost, deploy the factory if not found
    const isTestnet = chain === "gnosis_chiado" || chain === "base_sepolia" || chain === "localhost";

    if (isTestnet) {
      console.log(`Factory not found for ${chain}, deploying...`);
      const deployedAddress = await this.deployFactory(walletClient, publicClient, chain);
      this.factoryAddressCache[chain] = deployedAddress;
      return deployedAddress;
    }

    // For mainnet, throw error with instructions
    throw new Error(
      `BurnableTokenFactory address not configured for ${chain}.\n` +
      `Please set the ${envVarName} environment variable.\n` +
      `Deploy the factory contract first using: deno run --allow-all scripts/deploy-factory.ts`
    );
  }

  /**
   * Deploy the BurnableTokenFactory contract
   * @param walletClient - Wallet client for deployment
   * @param publicClient - Public client for reading state
   * @param chain - Blockchain network
   * @returns Deployed factory address
   */
  private static async deployFactory(
    walletClient: ReturnType<typeof createWalletClient>,
    publicClient: ReturnType<typeof createPublicClient>,
    chain: SupportedChain,
  ): Promise<Address> {
    console.log(`Deploying BurnableTokenFactory on ${chain}...`);

    // Load BurnableTokenFactory artifact
    // Try multiple paths: relative to cwd and relative to the module location
    const possiblePaths = [
      // Relative to cwd
      join(process.cwd(), "hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json"),
      join(process.cwd(), "../../hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json"),
      join(process.cwd(), "../hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json"),
      // Relative to the module location (token-factory/src/lib -> token-factory/hardhat)
      join(moduleDir, "../../hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json"),
    ];

    let artifactData: string | null = null;
    let lastError: Error | null = null;

    for (const path of possiblePaths) {
      try {
        artifactData = readFileSync(path, "utf-8");
        break;
      } catch (err) {
        lastError = err as Error;
        continue;
      }
    }

    if (!artifactData) {
      throw new Error(
        `Could not find BurnableTokenFactory artifact. Please run 'cd hardhat && npx hardhat compile' first.\n` +
        `Last error: ${lastError?.message}`
      );
    }

    const factoryArtifact = JSON.parse(artifactData);

    // Deploy the factory
    const hash = await walletClient.deployContract({
      abi: factoryArtifact.abi as [],
      account: walletClient.account!,
      chain: ChainConfig[chain],
      bytecode: factoryArtifact.bytecode as `0x${string}`,
      args: [],
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const factoryAddress = receipt.contractAddress;

    if (!factoryAddress) {
      throw new Error("Factory deployment failed - no address returned");
    }

    console.log(`BurnableTokenFactory deployed at ${factoryAddress} (tx: ${hash})`);
    console.log(`Set ${`BURNABLE_TOKEN_FACTORY_ADDRESS_${chain.toUpperCase().replace(/-/g, "_")}`}=${factoryAddress} to reuse this factory`);

    return factoryAddress;
  }

  /**
   * Verify contract on block explorer
   * @param contractAddress - Deployed contract address
   * @param name - Token name (constructor argument)
   * @param symbol - Token symbol (constructor argument)
   * @param chain - Blockchain network
   * @param apiKey - Block explorer API key
   */
  private static async verifyContract(
    contractAddress: Address,
    name: string,
    symbol: string,
    chain: SupportedChain,
    apiKey: string,
  ): Promise<void> {
    const apiUrl = this.EXPLORER_API_URLS[chain];

    if (!apiUrl) {
      console.log(`⚠ Contract verification not supported for ${chain}`);
      return;
    }

    console.log(`📝 Verifying contract on block explorer...`);

    try {
      // Read contract source code
      const sourcePaths = [
        join(process.cwd(), "hardhat/contracts/BurnableToken.sol"),
        join(process.cwd(), "../../hardhat/contracts/BurnableToken.sol"),
        join(process.cwd(), "../hardhat/contracts/BurnableToken.sol"),
        join(moduleDir, "../../hardhat/contracts/BurnableToken.sol"),
      ];

      let sourceCode: string | null = null;
      for (const path of sourcePaths) {
        try {
          sourceCode = readFileSync(path, "utf-8");
          break;
        } catch {
          continue;
        }
      }

      if (!sourceCode) {
        throw new Error("Could not find BurnableToken.sol source file");
      }

      // Encode constructor arguments
      const constructorArgs = encodeAbiParameters(
        [
          { name: "name_", type: "string" },
          { name: "symbol_", type: "string" },
        ],
        [name, symbol],
      );

      // Remove '0x' prefix for API
      const encodedArgs = constructorArgs.slice(2);

      // Check if this is Blockscout or Etherscan-compatible API
      const isBlockscout = apiUrl.includes("blockscout");

      if (isBlockscout) {
        // Blockscout API format
        await this.verifyOnBlockscout(
          contractAddress,
          sourceCode,
          encodedArgs,
          apiUrl,
          apiKey,
        );
      } else {
        // Etherscan-compatible API format
        await this.verifyOnEtherscan(
          contractAddress,
          sourceCode,
          encodedArgs,
          apiUrl,
          apiKey,
        );
      }

      console.log(`✅ Contract verification submitted successfully`);
      console.log(
        `   Check status at: ${apiUrl.replace("/api", "")}/address/${contractAddress}#code`,
      );
    } catch (error) {
      console.error(
        `⚠ Contract verification failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      console.error(`   You can verify manually on the block explorer`);
    }
  }

  /**
   * Verify contract on Etherscan-compatible APIs (Basescan, Polygonscan, etc.)
   */
  private static async verifyOnEtherscan(
    contractAddress: Address,
    sourceCode: string,
    constructorArgs: string,
    apiUrl: string,
    apiKey: string,
  ): Promise<void> {
    const formData = new URLSearchParams({
      module: "contract",
      action: "verifysourcecode",
      contractaddress: contractAddress,
      sourceCode: sourceCode,
      codeformat: "solidity-single-file",
      contractname: "BurnableToken",
      compilerversion: this.COMPILER_VERSION,
      optimizationUsed: "0",
      runs: "200",
      constructorArguements: constructorArgs, // Note: Etherscan API uses 'Arguements' (typo in their API)
      evmversion: "paris",
      licenseType: "3", // MIT
      apikey: apiKey,
    });

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
    });

    const result = await response.json() as { status: string; result: string };

    if (result.status !== "1") {
      throw new Error(result.result || "Verification failed");
    }

    // Poll for verification status
    const guid = result.result;
    console.log(`   Verification GUID: ${guid}`);
    console.log(`   Waiting for verification to complete...`);

    // Wait a bit before checking status
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Check status
    const statusUrl = `${apiUrl}?module=contract&action=checkverifystatus&guid=${guid}&apikey=${apiKey}`;
    const statusResponse = await fetch(statusUrl);
    const statusResult = await statusResponse.json() as { status: string; result: string };

    if (statusResult.status === "1") {
      console.log(`   ✅ ${statusResult.result}`);
    } else {
      console.log(`   ⏳ Verification pending: ${statusResult.result}`);
    }
  }

  /**
   * Verify contract on Blockscout APIs
   */
  private static async verifyOnBlockscout(
    contractAddress: Address,
    sourceCode: string,
    constructorArgs: string,
    apiUrl: string,
    apiKey: string,
  ): Promise<void> {
    // Blockscout API uses a different format
    const verifyUrl = apiUrl.replace("/api", "/api/v2/smart-contracts/verification");

    const payload = {
      addressHash: contractAddress,
      compiler_version: this.COMPILER_VERSION,
      optimization: false,
      optimization_runs: 200,
      contract_name: "BurnableToken",
      source_code: sourceCode,
      constructor_arguments: `0x${constructorArgs}`,
      evm_version: "paris",
      license_type: "mit",
    };

    const response = await fetch(verifyUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Blockscout verification failed: ${text}`);
    }

    console.log(`   ⏳ Verification submitted to Blockscout`);
  }

  /**
   * Predict the token address before deployment
   * @param name - Token name
   * @param symbol - Token symbol
   * @param deployerAddress - Address that will deploy the token
   * @param chain - Blockchain network
   * @param factoryAddress - Optional factory address (will be determined if not provided)
   * @returns Predicted token address
   */
  static async predictTokenAddress(
    name: string,
    symbol: string,
    deployerAddress: Address,
    chain: SupportedChain,
    factoryAddress?: Address,
  ): Promise<Address> {
    // Create public client
    const publicClient = createPublicClient({
      chain: ChainConfig[chain],
      transport: http(RPC_URLS[chain]),
    });

    // Get factory address if not provided
    let factory = factoryAddress;
    if (!factory) {
      // Try to get from environment variable
      const envVarName = `BURNABLE_TOKEN_FACTORY_ADDRESS_${chain.toUpperCase().replace(/-/g, "_")}`;
      factory = getEnv(envVarName) as Address | undefined;

      // Fall back to default factory address
      if (!factory) {
        const defaultAddress = this.DEFAULT_FACTORY_ADDRESSES[chain];
        if (defaultAddress && defaultAddress !== "0x") {
          factory = defaultAddress;
        }
      }

      if (!factory) {
        throw new Error(
          `Cannot predict address: Factory address not configured for ${chain}.\n` +
          `Either provide factoryAddress parameter or set ${envVarName} environment variable.`
        );
      }
    }

    // Calculate CREATE2 salt
    const salt = this.calculateSalt(deployerAddress, name, symbol);

    // Get predicted address from factory contract
    const predictedAddress = await publicClient.readContract({
      address: factory,
      abi: FACTORY_ABI,
      functionName: "predictTokenAddress",
      args: [deployerAddress, name, symbol, salt],
    }) as Address;

    return predictedAddress;
  }

  /**
   * Check if a token is already deployed at the predicted address
   * @param name - Token name
   * @param symbol - Token symbol
   * @param deployerAddress - Address that deployed the token
   * @param chain - Blockchain network
   * @param factoryAddress - Optional factory address (will be determined if not provided)
   * @returns True if token is deployed, false otherwise
   */
  static async isTokenDeployed(
    name: string,
    symbol: string,
    deployerAddress: Address,
    chain: SupportedChain,
    factoryAddress?: Address,
  ): Promise<boolean> {
    // Get predicted address
    const predictedAddress = await this.predictTokenAddress(
      name,
      symbol,
      deployerAddress,
      chain,
      factoryAddress,
    );

    // Create public client to check if code exists at address
    const publicClient = createPublicClient({
      chain: ChainConfig[chain],
      transport: http(RPC_URLS[chain]),
    });

    const code = await publicClient.getCode({ address: predictedAddress });
    return code !== undefined && code !== "0x";
  }

  /**
   * Deploy a new ERC20 token using CREATE2 for deterministic addresses
   * If a token with the same name/symbol from the same deployer already exists, returns existing address
   * @param name - Token name
   * @param symbol - Token symbol
   * @param chain - Blockchain network
   * @param deployerPrivateKey - Optional deployer private key (defaults to PRIVATE_KEY env var)
   * @returns Deployed token address
   */
  static async deployToken(
    name: string,
    symbol: string,
    chain: SupportedChain,
    deployerPrivateKey?: `0x${string}`,
  ): Promise<Address> {
    // Get deployer account
    const pk =
      deployerPrivateKey || (getEnv("PRIVATE_KEY") as `0x${string}` | undefined);
    if (!pk) {
      throw new Error(
        "PRIVATE_KEY environment variable is not set and no deployerPrivateKey provided",
      );
    }

    const account = privateKeyToAccount(pk);

    // Create clients
    const publicClient = createPublicClient({
      chain: ChainConfig[chain],
      transport: http(RPC_URLS[chain]),
    });

    const walletClient = createWalletClient({
      account,
      chain: ChainConfig[chain],
      transport: http(RPC_URLS[chain]),
    });

    // Get factory address
    // @ts-expect-error - viem internal type compatibility issue with publicClient
    const factoryAddress = await this.getFactoryAddress(chain, walletClient, publicClient);

    // Calculate CREATE2 salt
    const salt = this.calculateSalt(account.address, name, symbol);

    // Get predicted address from factory contract
    const predictedAddress = await publicClient.readContract({
      address: factoryAddress,
      abi: FACTORY_ABI,
      functionName: "predictTokenAddress",
      args: [account.address, name, symbol, salt],
    }) as Address;

    // Check if token already exists at predicted address
    const existingCode = await publicClient.getCode({ address: predictedAddress });
    if (existingCode && existingCode !== "0x") {
      console.log(`Token already deployed at ${predictedAddress}`);
      console.log(`Skipping deployment (same deployer + name + symbol = same address)`);
      return predictedAddress;
    }

    // Deploy via factory contract
    console.log(`Deploying token ${name} (${symbol}) on ${chain} via factory...`);

    try {
      const hash = await walletClient.writeContract({
        address: factoryAddress,
        abi: FACTORY_ABI,
        functionName: "deployToken",
        args: [name, symbol, salt],
      });

      const receipt = await publicClient.waitForTransactionReceipt({ hash });

      // Parse TokenCreated event to get deployed address
      let deployedAddress = predictedAddress;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() === factoryAddress.toLowerCase()) {
          try {
            const decoded = decodeEventLog({
              abi: FACTORY_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === "TokenCreated") {
              deployedAddress = (decoded.args as any).tokenAddress as Address;
              break;
            }
          } catch {
            // Ignore decode errors
          }
        }
      }

      if (!deployedAddress) {
        throw new Error("Contract deployment failed - no address returned");
      }

      console.log(`Token deployed at ${deployedAddress} (tx: ${hash})`);

      // Verify contract if API key is provided
      const apiKey = getEnv("ETHERSCAN_API_KEY");
      if (apiKey) {
        try {
          await this.verifyContract(deployedAddress, name, symbol, chain, apiKey);
        } catch (error) {
          // Log but don't fail deployment if verification fails
          console.error(
            `⚠ Verification error: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      } else {
        console.log(`ℹ Skipping contract verification (ETHERSCAN_API_KEY not set)`);
      }

      return deployedAddress;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to deploy token: ${errorMessage}`);
    }
  }
}
