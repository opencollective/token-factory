import {
  Address,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeAbiParameters,
  encodePacked,
  getContractAddress,
  http,
  keccak256,
  parseAbiParameters,
  toHex,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { getEnv } from "./utils.js";
import { ChainConfig, RPC_URLS, SupportedChain } from "./blockchain.js";

// Safe contract addresses by version
// These are canonical addresses deployed across multiple chains
// See: https://github.com/safe-global/safe-deployments
const SAFE_ADDRESSES_BY_VERSION: Record<string, {
  proxyFactory: Address;
  singleton: Address;
  fallbackHandler: Address;
}> = {
  "1.3.0": {
    proxyFactory: "0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2" as Address,
    singleton: "0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552" as Address,
    fallbackHandler: "0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4" as Address,
  },
  "1.4.1": {
    proxyFactory: "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67" as Address,
    singleton: "0x41675C099F32341bf84BFc5382aF534df5C7461a" as Address,
    fallbackHandler: "0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99" as Address,
  },
};

// Default to v1.4.1 for backwards compatibility
const DEFAULT_SAFE_VERSION = "1.4.1";

// Safe version by chain
// Different chains have different Safe versions deployed
const SAFE_VERSIONS_BY_CHAIN: Record<SupportedChain, string> = {
  gnosis_chiado: "1.3.0",
  gnosis: "1.3.0",
  base_sepolia: "1.4.1",
  base: "1.4.1",
  polygon: "1.4.1",
  celo: "1.3.0",
  localhost: "1.4.1", // Use v1.4.1 for localhost
};

// Safe web interface network identifiers
// Maps our chain slugs to Safe's network names
const SAFE_NETWORK_NAMES: Record<SupportedChain, string | null> = {
  gnosis_chiado: "chiado",
  gnosis: "gno",
  base_sepolia: "base-sep",
  base: "base",
  polygon: "matic",
  celo: "celo",
  localhost: null, // No Safe interface for localhost
};

// In-memory cache of deployed Safe addresses
// Key: "chain:provider:providerUserId", Value: deployed address
const deploymentCache = new Map<string, Address>();

/**
 * Safe Proxy Factory ABI for different versions
 * Key difference: ProxyCreation event signature changed between versions
 */
const SAFE_PROXY_FACTORY_ABIS = {
  // Safe v1.3.0 - ProxyCreation event parameters are NOT indexed
  "1.3.0": [
    {
      inputs: [
        { name: "_singleton", type: "address" },
        { name: "initializer", type: "bytes" },
        { name: "saltNonce", type: "uint256" },
      ],
      name: "createProxyWithNonce",
      outputs: [{ name: "proxy", type: "address" }],
      stateMutability: "nonpayable",
      type: "function",
    },
    {
      anonymous: false,
      inputs: [
        { indexed: false, name: "proxy", type: "address" },
        { indexed: false, name: "singleton", type: "address" },
      ],
      name: "ProxyCreation",
      type: "event",
    },
  ] as const,

  // Safe v1.4.1 and v1.5.0 - ProxyCreation event with indexed proxy parameter
  "1.4.1": [
    {
      inputs: [
        { name: "_singleton", type: "address" },
        { name: "initializer", type: "bytes" },
        { name: "saltNonce", type: "uint256" },
      ],
      name: "createProxyWithNonce",
      outputs: [{ name: "proxy", type: "address" }],
      stateMutability: "nonpayable",
      type: "function",
    },
    {
      anonymous: false,
      inputs: [
        { indexed: true, name: "proxy", type: "address" },
        { indexed: false, name: "singleton", type: "address" },
      ],
      name: "ProxyCreation",
      type: "event",
    },
  ] as const,

  // v1.5.0 uses the same ABI as v1.4.1 for ProxyFactory
  "1.5.0": [
    {
      inputs: [
        { name: "_singleton", type: "address" },
        { name: "initializer", type: "bytes" },
        { name: "saltNonce", type: "uint256" },
      ],
      name: "createProxyWithNonce",
      outputs: [{ name: "proxy", type: "address" }],
      stateMutability: "nonpayable",
      type: "function",
    },
    {
      anonymous: false,
      inputs: [
        { indexed: true, name: "proxy", type: "address" },
        { indexed: false, name: "singleton", type: "address" },
      ],
      name: "ProxyCreation",
      type: "event",
    },
  ] as const,
};

/**
 * Get the appropriate Safe Proxy Factory ABI for the chain
 */
function getSafeProxyFactoryABI(chain: SupportedChain) {
  const version = SAFE_VERSIONS_BY_CHAIN[chain];
  return SAFE_PROXY_FACTORY_ABIS[version as keyof typeof SAFE_PROXY_FACTORY_ABIS] || SAFE_PROXY_FACTORY_ABIS["1.4.1"];
}

function getSafeAddresses(chain?: SupportedChain): {
  proxyFactory: Address;
  singleton: Address;
  fallbackHandler: Address;
} {
  // Allow overrides for localhost/testing where Safe contracts are deployed at non-canonical addresses.
  const envProxyFactory = getEnv("SAFE_PROXY_FACTORY_ADDRESS") as Address | undefined;
  const envSingleton = getEnv("SAFE_SINGLETON_ADDRESS") as Address | undefined;
  const envFallbackHandler = getEnv("SAFE_FALLBACK_HANDLER_ADDRESS") as Address | undefined;

  // If all env vars are set, use them (for custom deployments)
  if (envProxyFactory && envSingleton && envFallbackHandler) {
    return {
      proxyFactory: envProxyFactory,
      singleton: envSingleton,
      fallbackHandler: envFallbackHandler,
    };
  }

  // Get version for this chain
  const version = chain
    ? SAFE_VERSIONS_BY_CHAIN[chain]
    : DEFAULT_SAFE_VERSION;

  const addresses = SAFE_ADDRESSES_BY_VERSION[version] || SAFE_ADDRESSES_BY_VERSION[DEFAULT_SAFE_VERSION];

  return {
    proxyFactory: envProxyFactory ?? addresses.proxyFactory,
    singleton: envSingleton ?? addresses.singleton,
    fallbackHandler: envFallbackHandler ?? addresses.fallbackHandler,
  };
}

/**
 * Get the addresses of the Safe owners from environment variables
 */
function getAccountsFromEnv(): { primary: Address; backup?: Address } {
  const pk = getEnv("PRIVATE_KEY") as `0x${string}` | undefined;
  const backupPk = getEnv("BACKUP_PRIVATE_KEY") as `0x${string}` | undefined;

  if (!pk) {
    throw new Error("PRIVATE_KEY environment variable is not set");
  }

  const primaryAccount = privateKeyToAccount(pk);
  const backupAccount = backupPk ? privateKeyToAccount(backupPk) : undefined;

  return {
    primary: primaryAccount.address,
    backup: backupAccount?.address,
  };
}

/**
 * Generate a deterministic salt nonce from a Discord user ID
 */
function generateSaltNonce(provider: string, providerUserId: string): bigint {
  // Hash the discord user ID to create a deterministic salt
  const hash = keccak256(toHex(`${provider}:${providerUserId}`));
  // Convert to bigint
  return BigInt(hash);
}

/**
 * Encode Safe setup data
 * This calls the Safe's setup function with the specified parameters
 */
function encodeSafeSetup(owners: Address[], threshold: number, chain?: SupportedChain): `0x${string}` {
  const { fallbackHandler } = getSafeAddresses(chain);
  // Safe setup function: setup(address[],uint256,address,bytes,address,address,uint256,address)
  // Function selector: 0xb63e800d

  const setupData = encodeAbiParameters(
    parseAbiParameters(
      "address[], uint256, address, bytes, address, address, uint256, address"
    ),
    [
      owners, // _owners
      BigInt(threshold), // _threshold
      zeroAddress, // to (no delegate call)
      "0x", // data (no delegate call data)
      fallbackHandler, // fallbackHandler
      zeroAddress, // paymentToken (no payment)
      0n, // payment (no payment)
      zeroAddress, // paymentReceiver (no payment)
    ]
  );

  // Function selector for setup
  const setupSelector = "0xb63e800d";
  return (setupSelector + setupData.slice(2)) as `0x${string}`;
}

// Safe Proxy bytecode by version
// These are the creation bytecodes used for CREATE2 address prediction
// The bytecode is version-specific and includes the constructor
const SAFE_PROXY_BYTECODE: Record<string, `0x${string}`> = {
  // Safe v1.3.0 proxy bytecode (GnosisSafeProxy.sol)
  "1.3.0": "0x608060405234801561001057600080fd5b506040516101e63803806101e68339818101604052602081101561003357600080fd5b8101908080519060200190929190505050600073ffffffffffffffffffffffffffffffffffffffff168173ffffffffffffffffffffffffffffffffffffffff1614156100ca576040517f08c379a00000000000000000000000000000000000000000000000000000000081526004018080602001828103825260228152602001806101c46022913960400191505060405180910390fd5b806000806101000a81548173ffffffffffffffffffffffffffffffffffffffff021916908373ffffffffffffffffffffffffffffffffffffffff1602179055505060ab806101196000396000f3fe608060405273ffffffffffffffffffffffffffffffffffffffff600054167fa619486e0000000000000000000000000000000000000000000000000000000060003514156050578060005260206000f35b3660008037600080366000845af43d6000803e60008114156070573d6000fd5b3d6000f3fea2646970667358221220d1429297349653a4918076d650332de1a1068c5f3e07c5c82360c277770b955264736f6c63430007060033496e76616c69642073696e676c65746f6e20616464726573732070726f7669646564",
  // Safe v1.4.1 proxy bytecode (SafeProxy.sol)
  "1.4.1": "0x608060405234801561001057600080fd5b506040516101e63803806101e68339818101604052602081101561003357600080fd5b8101908080519060200190929190505050600073ffffffffffffffffffffffffffffffffffffffff168173ffffffffffffffffffffffffffffffffffffffff1614156100ca576040517f08c379a00000000000000000000000000000000000000000000000000000000081526004018080602001828103825260228152602001806101c46022913960400191505060405180910390fd5b806000806101000a81548173ffffffffffffffffffffffffffffffffffffffff021916908373ffffffffffffffffffffffffffffffffffffffff1602179055505060ab806101196000396000f3fe608060405273ffffffffffffffffffffffffffffffffffffffff600054167fa619486e0000000000000000000000000000000000000000000000000000000060003514156050578060005260206000f35b3660008037600080366000845af43d6000803e60008114156070573d6000fd5b3d6000f3fea264697066735822122003d1488ee65e08fa41e58e888a9865554c535f2c77126a82cb4c0f917f31441364736f6c63430007060033496e76616c69642073696e676c65746f6e20616464726573732070726f7669646564",
};

/**
 * Calculate the counterfactual Safe address using CREATE2
 * This predicts where the Safe will be deployed without actually deploying it
 */
function predictSafeAddress(
  owners: Address[],
  threshold: number,
  saltNonce: bigint,
  chain?: SupportedChain
): Address {
  const { proxyFactory, singleton } = getSafeAddresses(chain);
  const version = chain ? SAFE_VERSIONS_BY_CHAIN[chain] : DEFAULT_SAFE_VERSION;

  // Encode the initializer (Safe setup call)
  const initializer = encodeSafeSetup(owners, threshold, chain);
  const initializerHash = keccak256(initializer);

  // Calculate the salt for CREATE2
  // salt = keccak256(abi.encodePacked(keccak256(initializer), saltNonce))
  const salt = keccak256(
    encodePacked(["bytes32", "uint256"], [initializerHash, saltNonce])
  );

  // The Safe Proxy Factory uses CREATE2 with:
  // - The proxy bytecode that delegates to the singleton
  // - The salt calculated above

  // The deployment bytecode includes the constructor that sets the singleton address
  // IMPORTANT: This is the FULL bytecode from type(SafeProxy).creationCode
  // which includes: creation code + runtime code + metadata
  // This matches what Solidity's type(Contract).creationCode returns
  const proxyBytecode = SAFE_PROXY_BYTECODE[version] || SAFE_PROXY_BYTECODE[DEFAULT_SAFE_VERSION];
  const deploymentBytecode = encodePacked(
    ["bytes", "uint256"],
    [proxyBytecode, BigInt(singleton)]
  );

  const bytecodeHash = keccak256(deploymentBytecode);

  // Calculate CREATE2 address
  const predictedAddress = getContractAddress({
    opcode: "CREATE2",
    from: proxyFactory,
    salt,
    bytecodeHash,
  });

  return predictedAddress;
}

/**
 * Get the deterministic Safe address for a Discord user ID
 * Returns a counterfactual address (predicted address before deployment)
 * @param discordUserId - The Discord user ID to generate a Safe address for
 * @param _chainSlug - The blockchain network (optional, defaults to CHAIN env var)
 * @returns The predicted Safe address
 */
export function getSAFEAddress(
  provider: string, // email or discord
  providerUserId: string,
  chainSlug?: SupportedChain
): Address {
  // If chain is provided, check deployment cache first
  // This handles cases where actual deployed address differs from prediction
  if (chainSlug) {
    const chain = chainSlug;
    const cacheKey = `${chain}:${provider}:${providerUserId}`;
    if (deploymentCache.has(cacheKey)) {
      return deploymentCache.get(cacheKey)!;
    }
  }

  const accounts = getAccountsFromEnv();
  const saltNonce = generateSaltNonce(provider, providerUserId);

  // Handle case where backup key is not set or is the same as primary
  // (Safe doesn't allow duplicate owners)
  // This logic MUST match deploySAFE() to ensure prediction matches actual deployment
  const owners = !accounts.backup || accounts.primary.toLowerCase() === accounts.backup.toLowerCase()
    ? [accounts.primary] // Single owner if backup not set or both keys are the same
    : [accounts.primary, accounts.backup].sort((a, b) =>
        a.toLowerCase().localeCompare(b.toLowerCase())
      );
  const threshold = 1;

  // Predict the Safe address (pass chain for correct contract addresses)
  const predictedAddress = predictSafeAddress(owners, threshold, saltNonce, chainSlug);

  return predictedAddress;
}

/**
 * Deploy a Safe for a Discord user ID
 * This function is idempotent - if the Safe already exists, it returns the existing address
 * @param providerUserId - The Discord user ID to deploy a Safe for
 * @param chainSlug - The blockchain network (optional, defaults to CHAIN env var)
 * @returns The deployed or existing Safe address
 */
export async function deploySAFE(
  provider: string,
  providerUserId: string,
  chainSlug?: SupportedChain
): Promise<Address> {
  const chain = (chainSlug || getEnv("CHAIN") || "localhost") as SupportedChain;
  const { proxyFactory, singleton } = getSafeAddresses(chain);

  const publicClient = createPublicClient({
    chain: ChainConfig[chain],
    transport: http(RPC_URLS[chain]),
  });

  // For production chains, we can predict the address reliably
  // For localhost, the prediction may not match due to different Safe versions being deployed
  const predictedAddress = getSAFEAddress(provider, providerUserId, chain);

  // Check if Safe already exists at the predicted address
  // Try calling getOwners() to see if the Safe contract exists and is functional
  try {
    const owners = await publicClient.readContract({
      address: predictedAddress,
      abi: [{
        name: "getOwners",
        type: "function",
        stateMutability: "view",
        inputs: [],
        outputs: [{ type: "address[]" }],
      }],
      functionName: "getOwners",
    });

    if (owners && (owners as any[]).length > 0) {
      console.log(`Safe already exists at ${predictedAddress}`);
      return predictedAddress;
    }
  } catch (e) {
    // Safe doesn't exist or call failed - continue with deployment
    console.log(`Safe not found at ${predictedAddress}, will deploy`);
  }

  // If not found at predicted address, check our deployment cache
  // This handles the case where prediction doesn't match actual deployment (e.g., on localhost)
  const cacheKey = `${chain}:${provider}:${providerUserId}`;
  if (deploymentCache.has(cacheKey)) {
    const cachedAddress = deploymentCache.get(cacheKey)!;
    const cachedCode = await publicClient.getCode({ address: cachedAddress });
    if (cachedCode && cachedCode !== "0x") {
      console.log(`Safe already exists at ${cachedAddress} (from cache)`);
      return cachedAddress;
    }
  }

  // Deploy the Safe
  const pk = getEnv("PRIVATE_KEY") as `0x${string}` | undefined;
  if (!pk) {
    throw new Error("PRIVATE_KEY environment variable is not set");
  }

  const account = privateKeyToAccount(pk);
  const walletClient = createWalletClient({
    account,
    chain: ChainConfig[chain],
    transport: http(RPC_URLS[chain]),
  });

  const accounts = getAccountsFromEnv();
  const saltNonce = generateSaltNonce(provider, providerUserId);

  // Handle case where backup key is not set or is the same as primary
  // (Safe doesn't allow duplicate owners)
  const owners = !accounts.backup || accounts.primary.toLowerCase() === accounts.backup.toLowerCase()
    ? [accounts.primary] // Single owner if backup not set or both keys are the same
    : [accounts.primary, accounts.backup].sort((a, b) =>
        a.toLowerCase().localeCompare(b.toLowerCase())
      );
  const threshold = 1;
  const initializer = encodeSafeSetup(owners, threshold, chain);

  // Get version-specific ABI for this chain
  const proxyFactoryABI = getSafeProxyFactoryABI(chain);
  const safeVersion = SAFE_VERSIONS_BY_CHAIN[chain];

  console.log(
    `Deploying Safe v${safeVersion} for ${provider} user ${providerUserId} on ${chain}...`
  );
  console.log(`Predicted address: ${predictedAddress}`);

  try {
    const hash = await walletClient.writeContract({
      address: proxyFactory,
      abi: proxyFactoryABI,
      functionName: "createProxyWithNonce",
      args: [singleton, initializer, saltNonce],
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash });

    // Parse the ProxyCreation event to get the actual deployed address
    let deployedAddress = predictedAddress;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() === proxyFactory.toLowerCase()) {
        try {
          // ProxyCreation event: ProxyCreation(address indexed proxy, address singleton)
          // The proxy address is indexed and in topics[1]
          const decoded = decodeEventLog({
            abi: proxyFactoryABI,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "ProxyCreation") {
            deployedAddress = (decoded.args as any).proxy as Address;
            break;
          }
        } catch {
          // Ignore decode errors
        }
      }
    }

    console.log(`Safe deployed at ${deployedAddress} (tx: ${hash})`);

    // Show link to Safe web interface
    const networkName = SAFE_NETWORK_NAMES[chain];
    if (networkName) {
      console.log(`🔗 View Safe: https://app.safe.global/balances?safe=${networkName}:${deployedAddress}`);
    }

    // Cache the deployed address for future lookups
    deploymentCache.set(cacheKey, deployedAddress);

    return deployedAddress;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    // If the error is "Internal error" from createProxyWithNonce, it usually means
    // the Safe already exists at that address (CREATE2 collision)
    // For localhost where prediction may not match actual deployment, query recent deployments
    if (errorMessage.includes("Internal error") || errorMessage.includes("Create2 call failed")) {
      console.log("Deployment collision detected, searching for existing Safe...");

      // Query ProxyCreation events from the factory to find our Safe
      try {
        const logs = await publicClient.getContractEvents({
          address: proxyFactory,
          abi: proxyFactoryABI,
          eventName: "ProxyCreation",
          fromBlock: "earliest",
        });

        // Find the most recent Safe deployment with our saltNonce
        for (let i = logs.length - 1; i >= 0; i--) {
          const log = logs[i];
          const args = (log as any).args;
          // Check if this deployment used our saltNonce by verifying the owners match
          const safeAddress = args.proxy as Address;

          try {
            const safeOwners = await publicClient.readContract({
              address: safeAddress,
              abi: [{
                name: "getOwners",
                type: "function",
                stateMutability: "view",
                inputs: [],
                outputs: [{ type: "address[]" }],
              }],
              functionName: "getOwners",
            }) as Address[];

            // Check if owners match what we expect
            const expectedOwners = !accounts.backup || accounts.primary.toLowerCase() === accounts.backup.toLowerCase()
              ? [accounts.primary]
              : [accounts.primary, accounts.backup].sort((a, b) =>
                  a.toLowerCase().localeCompare(b.toLowerCase())
                );

            if (safeOwners.length === expectedOwners.length &&
                safeOwners.every((owner, idx) =>
                  owner.toLowerCase() === expectedOwners[idx].toLowerCase()
                )) {
              console.log(`Found existing Safe at ${safeAddress}`);
              deploymentCache.set(cacheKey, safeAddress);
              return safeAddress;
            }
          } catch (e) {
            // Skip this Safe if we can't read its owners
            continue;
          }
        }
      } catch (e) {
        console.log("Failed to query ProxyCreation events:", e);
      }
    }

    throw new Error(
      `Failed to deploy Safe: ${errorMessage}. Note: Safe contracts must be deployed on the network first.`
    );
  }
}
