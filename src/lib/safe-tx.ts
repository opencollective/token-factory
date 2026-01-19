import {
  Address,
  createPublicClient,
  createWalletClient,
  Hash,
  http,
  zeroAddress,
} from "@wevm/viem";
import { privateKeyToAccount } from "@wevm/viem/accounts";
import { ChainConfig, RPC_URLS, SupportedChain } from "./blockchain.ts";
import { getEnv } from "./utils.ts";

/**
 * Execute a transaction through a Safe wallet using pre-validated signature
 * @param chain - The blockchain network
 * @param safeAddress - The Safe wallet address
 * @param to - The target contract address
 * @param value - The amount of native token to send (usually 0)
 * @param data - The encoded function call data
 * @param deployerPrivateKey - Optional deployer private key (defaults to PRIVATE_KEY env var)
 * @returns Transaction hash
 */
export async function executeSafeTransaction(
  chain: SupportedChain,
  safeAddress: Address,
  to: Address,
  value: bigint,
  data: `0x${string}`,
  deployerPrivateKey?: `0x${string}`,
): Promise<Hash> {
  // Get deployer account
  const pk = deployerPrivateKey || (getEnv("PRIVATE_KEY") as `0x${string}` | undefined);
  if (!pk) {
    throw new Error("PRIVATE_KEY environment variable is not set and no deployerPrivateKey provided");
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

  // Safe ABI for execTransaction
  const safeABI = [
    {
      inputs: [
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "data", type: "bytes" },
        { name: "operation", type: "uint8" },
        { name: "safeTxGas", type: "uint256" },
        { name: "baseGas", type: "uint256" },
        { name: "gasPrice", type: "uint256" },
        { name: "gasToken", type: "address" },
        { name: "refundReceiver", type: "address" },
        { name: "signatures", type: "bytes" },
      ],
      name: "execTransaction",
      outputs: [{ name: "success", type: "bool" }],
      stateMutability: "payable",
      type: "function",
    },
  ] as const;

  // Pre-validated signature format:
  // r = owner address (padded to 32 bytes)
  // s = 0 (32 bytes of zeros)
  // v = 1 (indicates pre-validated signature)
  const signature = `0x000000000000000000000000${account.address.slice(2)}000000000000000000000000000000000000000000000000000000000000000001` as `0x${string}`;

  // Execute transaction through Safe
  const hash = await walletClient.writeContract({
    address: safeAddress,
    abi: safeABI,
    functionName: "execTransaction",
    args: [
      to,
      value,
      data,
      0, // operation: 0 = CALL, 1 = DELEGATECALL
      0n, // safeTxGas
      0n, // baseGas
      0n, // gasPrice
      zeroAddress, // gasToken
      zeroAddress, // refundReceiver
      signature,
    ],
  });

  // Wait for transaction receipt
  await publicClient.waitForTransactionReceipt({ hash });

  return hash;
}
