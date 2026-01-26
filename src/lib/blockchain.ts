import {
  createPublicClient,
  createWalletClient,
  defineChain,
  formatUnits,
  http,
  parseUnits,
} from "viem";
import type {
  Abi,
  Account,
  Address,
  Hash,
  PublicClient,
  TransactionReceipt,
  WalletClient,
  WriteContractParameters,
} from "viem";

import { base, baseSepolia, celo, gnosis, gnosisChiado, localhost, polygon } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import type { SimulateContractParameters } from "viem/actions";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ERC20_BURNABLE_ABI from "../abis/erc20-burnable.abi.json" with { type: "json" };
import accessControlABI from "../abis/IAccessControlUpgradeable.abi.json" with { type: "json" };
import { readCache, writeCache } from "./cache.js";
import { getEnv } from "./utils.js";

export const MINTER_ROLE = "0x9f2df0fed2c77648de5860a4cc508cd0818c85b8b8a1ab4ceeef8d981c8956a6";

export const PROFILE_ADMIN_ROLE =
  "0x224b562a599bb6f57441f98a50de513dff0de3d9b620f342c27a4e4a898ce8e2";

// Hard-coded RPC URLs for supported chains
export const RPC_URLS = {
  celo: "https://celo-json-rpc.stakely.io",
  gnosis: "https://rpc.gnosischain.com",
  gnosis_chiado: "https://rpc.chiadochain.net",
  base_sepolia: "https://base-sepolia-rpc.publicnode.com",
  base: "https://base.llamarpc.com",
  polygon: "https://polygon.llamarpc.com",
  localhost: "http://127.0.0.1:8545",
} as const;

export type SupportedChain = keyof typeof RPC_URLS;
export const ChainConfig = {
  "base_sepolia": baseSepolia,
  "base": base,
  "celo": celo,
  "gnosis": gnosis,
  "gnosis_chiado": gnosisChiado,
  "polygon": polygon,
  "localhost": defineChain({
    id: 31337,
    name: "Localhost",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: {
      default: { http: ["http://127.0.0.1:8545"] },
      public: { http: ["http://127.0.0.1:8545"] },
    },
    blockExplorers: { default: { name: "Localhost", url: "http://127.0.0.1:8545" } },
    testnet: true,
  }),
};

export async function deployContract(
  chainSlug: SupportedChain,
  contractName: string,
  args: unknown[],
): Promise<Address> {
  const client = getWalletClient(chainSlug);
  const publicClient = createPublicClient({
    chain: ChainConfig[chainSlug],
    transport: http(RPC_URLS[chainSlug]),
  });
  let contractJSON;
  const contractFilepath = join(process.cwd(), `hardhat/artifacts/contracts/${contractName}.sol/${contractName}.json`);
  try {
    const contractRawData = readFileSync(contractFilepath, "utf-8");
    contractJSON = JSON.parse(contractRawData);
  } catch (e) {
    throw new Error(`Failed to parse contract file: ${contractFilepath}`, { cause: e });
  }
  const contractAbi = contractJSON.abi;
  const contractBytecode = contractJSON.bytecode;
  try {
    console.log(
      ">>> Deploying contract on chain",
      chainSlug,
      "with address",
      client.account?.address,
      "balance:",
      await publicClient.getBalance({ address: client.account?.address as Address }),
    );
    const hash = await client.deployContract({
      abi: contractAbi,
      account: client.account!,
      chain: ChainConfig[chainSlug],
      args: args,
      bytecode: contractBytecode as `0x${string}`,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    return receipt.contractAddress as Address;
  } catch (e) {
    if (e && typeof e === 'object' && 'details' in e && e.details === "insufficient funds for transfer") {
      throw new Error(
        "Insufficient funds to deploy this token. Please send some ETH to " +
          client.account?.address + " on " + chainSlug,
      );
    }
    throw new Error(
      `Failed to deploy contract: ${contractName} on ${chainSlug}`,
      { cause: JSON.stringify(e) },
    );
  }
}


export type Clients = { publicClient: PublicClient; walletClient: WalletClient; account?: Account };

export async function getBaseFee(chainSlug: SupportedChain): Promise<bigint | undefined> {
  const rpcUrl = RPC_URLS[chainSlug];
  console.log(">>> ChainConfig[chainSlug]", ChainConfig[chainSlug]);
  const client = createPublicClient({ transport: http(rpcUrl), chain: ChainConfig[chainSlug] });
  // @ts-expect-error - viem internal type compatibility issue with getBlock return type
  const fees = await getInitialGasParams(client, chainSlug);
  return fees.maxFeePerGas;
}

async function getInitialGasParams(
  publicClient: PublicClient,
  chainSlug?: SupportedChain,
): Promise<
  | { gasPrice: bigint; maxFeePerGas?: undefined; maxPriorityFeePerGas?: undefined }
  | { gasPrice?: undefined; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }
> {
  // Special handling for Gnosis chains - use fixed low gas prices
  // Gnosis chains have very stable and low gas prices (1-2 gwei)
  if (chainSlug === "gnosis" || chainSlug === "gnosis_chiado") {
    const gnosisGasPrice = 2_000_000_000n; // 2 gwei - safe for Gnosis chains
    return { gasPrice: gnosisGasPrice };
  }

  try {
    // Prefer EIP-1559 if available
    const maybeEstimate = (publicClient as unknown as {
      estimateFeesPerGas?: () => Promise<{
        maxFeePerGas?: bigint;
        maxPriorityFeePerGas?: bigint;
      }>;
    }).estimateFeesPerGas;
    if (typeof maybeEstimate === "function") {
      const fees = await maybeEstimate();
      if (fees.maxFeePerGas && fees.maxPriorityFeePerGas) {
        return {
          maxFeePerGas: fees.maxFeePerGas,
          maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
        };
      }
    }
  } catch {
    // ignore and fallback
  }
  // Legacy gas price fallback
  const gasPrice = await publicClient.getGasPrice();
  return { gasPrice };
}

function bumpGasParams(
  params:
    | { gasPrice: bigint; maxFeePerGas?: undefined; maxPriorityFeePerGas?: undefined }
    | { gasPrice?: undefined; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint },
  bumpPercent: number,
) {
  const rounded = Math.round(bumpPercent);
  if ("gasPrice" in params && params.gasPrice !== undefined) {
    const bumped = (params.gasPrice * BigInt(100 + rounded)) / 100n;
    return { gasPrice: bumped } as const;
  }
  const bumpedMaxFee = (params.maxFeePerGas * BigInt(100 + rounded)) / 100n;
  const bumpedPriority = (params.maxPriorityFeePerGas * BigInt(100 + rounded)) / 100n;
  return { maxFeePerGas: bumpedMaxFee, maxPriorityFeePerGas: bumpedPriority } as const;
}

export async function submitTransaction(
  client: WalletClient,
  params: {
    chainSlug: SupportedChain;
    contractAddress: Address;
    abi: Abi;
    functionName: string;
    args: unknown[];
  },
  options?: {
    maxRetries?: number;
    timeoutMs?: number;
    gasBumpPercent?: number;
    nonce?: number;
  },
): Promise<Hash | null> {
  const maxRetries = options?.maxRetries ?? 3;
  const timeoutMs = options?.timeoutMs ?? 20_000;
  const gasBumpPercent = options?.gasBumpPercent ?? 20;

  const DRY_RUN = getEnv("DRY_RUN") === "true";

  const publicClient = createPublicClient({
    transport: http(RPC_URLS[params.chainSlug]),
    chain: ChainConfig[params.chainSlug],
  });
  // @ts-expect-error - viem internal type compatibility issue with getBlock return type
  let gasParams = await getInitialGasParams(publicClient, params.chainSlug);
  const clientAddress = client.account?.address as Address;
  const nonce = options?.nonce ?? await publicClient.getTransactionCount({
    address: clientAddress,
    blockTag: "pending",
  });

  const writeContractParams = {
    address: params.contractAddress,
    abi: params.abi,
    chain: null,
    account: client.account as Account,
    functionName: params.functionName,
    args: params.args,
    nonce,
    ...gasParams,
    // Manual gas limit for Gnosis chains to prevent overestimation
    ...(params.chainSlug === "gnosis" || params.chainSlug === "gnosis_chiado"
      ? { gas: 500_000n } // Safe upper limit for most operations
      : {}),
  };

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    console.log(
      writeContractParams.functionName,
      writeContractParams.args,
      "attempt",
      attempt,
      "nonce",
      nonce,
    );
    try {
      const { request } = await publicClient.simulateContract(
        writeContractParams as unknown as SimulateContractParameters,
      );
      if (DRY_RUN) {
        console.log(
          "DRY_RUN: would have submitted transaction with params:",
          writeContractParams.functionName,
          writeContractParams.args,
        );
        return "0x" + "1".repeat(64) as Hash;
      }
      const txHash = await client.writeContract(request as WriteContractParameters);
      const txPromise = publicClient.waitForTransactionReceipt({ hash: txHash });
      const timeoutPromise = new Promise<Hash | "__timeout__">((resolve) => {
        timer = setTimeout(() => resolve("__timeout__"), timeoutMs);
      });
      const res = await Promise.race([txPromise, timeoutPromise]);

      if (res !== "__timeout__") {
        return txHash as Hash;
      }

      if (attempt === maxRetries) {
        console.log(
          "Max retries reached for transaction",
          writeContractParams.functionName,
          writeContractParams.args,
        );
        break;
      }
      gasParams = bumpGasParams(gasParams, gasBumpPercent);
      continue;
    } catch (err: unknown) {
      const code = (err as { code?: number; cause?: { code?: number } })?.code ?? (
        err as { cause?: { code?: number } }
      )?.cause?.code;
      const msg = (err as { message?: string })?.message ?? "";

      // Handle Hardhat simulation failures on localhost after many transactions
      // Known issue: simulateContract can fail with "Internal error" after ~300 transactions
      // Fall back to sending transaction directly without simulation
      if (params.chainSlug === "localhost" && (msg.includes("Internal error") || msg.includes("reverted with the following reason"))) {
        console.log(
          `⚠️  Simulation failed on localhost (Hardhat state issue), sending transaction directly...`,
          writeContractParams.functionName,
        );
        try {
          if (DRY_RUN) {
            console.log(
              "DRY_RUN: would have submitted transaction with params:",
              writeContractParams.functionName,
              writeContractParams.args,
            );
            return "0x" + "1".repeat(64) as Hash;
          }
          const txHash = await client.writeContract(writeContractParams as WriteContractParameters);
          const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
          return txHash as Hash;
        } catch (writeErr) {
          // If direct write also fails, log and throw the original error
          console.log(`⚠️  Direct write also failed:`, (writeErr as Error).message);
          throw err;
        }
      }

      if (code === -32000 && attempt < maxRetries) {
        gasParams = bumpGasParams(gasParams, gasBumpPercent);
        continue;
      }
      // If previous attempt mined, this is expected — don't keep resending.
      if (msg.includes("Nonce provided") && msg.includes("lower than the current nonce")) {
        if (attempt === 1) {
          const newNonce = await publicClient.getTransactionCount({
            address: clientAddress,
            blockTag: "pending",
          });
          console.log(
            `Nonce provided (${writeContractParams.nonce}) lower than the current nonce, updating nonce to ${newNonce}`,
          );
          writeContractParams.nonce = newNonce;
        }
        console.log(
          "Previous attempt likely mined; not resending.",
          writeContractParams.functionName,
          writeContractParams.args,
        );
      }
      if (attempt === maxRetries) throw err;
      gasParams = bumpGasParams(gasParams, gasBumpPercent);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  return null;
}

export async function deployTokenContract(
  chainSlug: SupportedChain,
  name: string,
  symbol: string,
): Promise<Address> {
  return await deployContract(chainSlug, "BurnableToken", [
    name,
    symbol,
  ]);
}

export function getWalletClient(chainSlug: SupportedChain): WalletClient {
  const pk = getEnv("PRIVATE_KEY") as `0x${string}` | undefined;
  if (!pk) {
    throw new Error("PRIVATE_KEY environment variable is not set");
  }
  const account = privateKeyToAccount(pk);
  return createWalletClient({
    account,
    chain: ChainConfig[chainSlug],
    transport: http(RPC_URLS[chainSlug]),
  });
}

export async function getBalance(
  chainSlug: SupportedChain,
  tokenAddress: string,
  address: string,
): Promise<bigint> {
  const client = createPublicClient({
    transport: http(RPC_URLS[chainSlug]),
    chain: ChainConfig[chainSlug],
  });
  const res = await client.readContract({
    address: tokenAddress as Address,
    abi: ERC20_BURNABLE_ABI as Abi,
    functionName: "balanceOf",
    args: [address as Address],
  });
  return res as bigint;
}

export async function getNativeBalance(
  chainSlug: SupportedChain,
  address: string,
): Promise<bigint> {
  const client = createPublicClient({
    transport: http(RPC_URLS[chainSlug]),
    chain: ChainConfig[chainSlug],
  });
  return await client.getBalance({ address: address as Address });
}

export async function mintTokens(
  chainSlug: SupportedChain,
  tokenAddress: string,
  toAddress: string,
  amount: string,
  decimals: number = 6,
): Promise<Hash | null> {
  const client = getWalletClient(chainSlug);
  const [address] = await client.getAddresses();

  const hasMinter = await hasRole(chainSlug, tokenAddress, MINTER_ROLE, address);
  if (!hasMinter) {
    throw new Error(
      `Signer (${address}) does not have the MINTER_ROLE on token contract ${tokenAddress}`,
    );
  }

  const amountWei = parseUnits(amount, decimals);

  return await submitTransaction(client, {
    chainSlug,
    contractAddress: tokenAddress as Address,
    abi: ERC20_BURNABLE_ABI as Abi,
    functionName: "mint",
    args: [toAddress as Address, amountWei],
  });
}

export async function burnTokens(
  chainSlug: SupportedChain,
  tokenAddress: string,
  amount: string,
): Promise<Hash | null> {
  const client = getWalletClient(chainSlug);

  const amountWei = parseUnits(amount, 18);

  return await submitTransaction(client, {
    chainSlug,
    contractAddress: tokenAddress as Address,
    abi: ERC20_BURNABLE_ABI as Abi,
    functionName: "burn",
    args: [amountWei],
  });
}

export async function burnTokensFrom(
  chainSlug: SupportedChain,
  tokenAddress: string,
  fromAddress: string,
  amount: string,
  decimals: number = 6,
): Promise<Hash | null> {
  const client = getWalletClient(chainSlug);

  const amountWei = parseUnits(amount, decimals);

  const balance = await getBalance(chainSlug, tokenAddress, fromAddress);
  if (balance < amountWei) {
    throw new Error(
      `Insufficient balance (${
        formatUnits(balance, decimals)
      } < ${amount}) for ${fromAddress} on ${tokenAddress})`,
    );
  }

  return await submitTransaction(client, {
    chainSlug,
    contractAddress: tokenAddress as Address,
    abi: ERC20_BURNABLE_ABI as Abi,
    functionName: "burnFrom",
    args: [fromAddress as Address, amountWei],
  });
}

export function isFunctionInABI(
  func: string,
  abi: Array<{ type?: string; name?: string }>,
): boolean {
  return abi.some((item) => item.type === "function" && item.name === func);
}

export async function hasRole(
  chainSlug: SupportedChain,
  tokenAddress: string,
  role: string,
  account: string,
) {
  const client = createPublicClient({
    transport: http(RPC_URLS[chainSlug]),
    chain: ChainConfig[chainSlug],
  });
  if (role === "minter") {
    role = MINTER_ROLE;
  } else if (role === "profile_admin") {
    role = PROFILE_ADMIN_ROLE;
  }

  return await client.readContract({
    address: tokenAddress as Address,
    abi: accessControlABI as Abi,
    functionName: "hasRole",
    args: [role, account as Address],
  });
}

/**
 * Grant a role to an account on a token contract
 * @param chainSlug - The blockchain network
 * @param tokenAddress - The token contract address
 * @param role - The role hash (e.g., MINTER_ROLE)
 * @param account - The account to grant the role to
 * @returns Transaction hash or null
 */
export async function grantRole(
  chainSlug: SupportedChain,
  tokenAddress: string,
  role: string,
  account: string,
): Promise<Hash | null> {
  const client = getWalletClient(chainSlug);

  // Normalize role string to role hash if needed
  if (role === "minter") {
    role = MINTER_ROLE;
  } else if (role === "profile_admin") {
    role = PROFILE_ADMIN_ROLE;
  }

  return await submitTransaction(client, {
    chainSlug,
    contractAddress: tokenAddress as Address,
    abi: accessControlABI as Abi,
    functionName: "grantRole",
    args: [role, account as Address],
  });
}

/**
 * Revoke a role from an account on a token contract
 * @param chainSlug - The blockchain network
 * @param tokenAddress - The token contract address
 * @param role - The role hash (e.g., MINTER_ROLE)
 * @param account - The account to revoke the role from
 * @returns Transaction hash or null
 */
export async function revokeRole(
  chainSlug: SupportedChain,
  tokenAddress: string,
  role: string,
  account: string,
): Promise<Hash | null> {
  const client = getWalletClient(chainSlug);

  // Normalize role string to role hash if needed
  if (role === "minter") {
    role = MINTER_ROLE;
  } else if (role === "profile_admin") {
    role = PROFILE_ADMIN_ROLE;
  }

  return await submitTransaction(client, {
    chainSlug,
    contractAddress: tokenAddress as Address,
    abi: accessControlABI as Abi,
    functionName: "revokeRole",
    args: [role, account as Address],
  });
}

/**
 * Get the list of owners for a Safe wallet
 * @param chainSlug - The blockchain network
 * @param safeAddress - The Safe wallet address
 * @returns Array of owner addresses
 */
export async function getSafeOwners(
  chainSlug: SupportedChain,
  safeAddress: string,
): Promise<Address[]> {
  const client = createPublicClient({
    transport: http(RPC_URLS[chainSlug]),
    chain: ChainConfig[chainSlug],
  });

  // Minimal Safe ABI for getOwners function
  const safeABI = [
    {
      inputs: [],
      name: "getOwners",
      outputs: [{ name: "", type: "address[]" }],
      stateMutability: "view",
      type: "function",
    },
  ] as const;

  const owners = await client.readContract({
    address: safeAddress as Address,
    abi: safeABI,
    functionName: "getOwners",
  });

  return owners as Address[];
}
