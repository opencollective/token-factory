/**
 * Test helper utilities
 */

import { createPublicClient, createWalletClient, http, parseEther } from "@wevm/viem";
import { privateKeyToAccount } from "@wevm/viem/accounts";
import { gnosisChiado } from "@wevm/viem/chains";
import { ChainConfig, RPC_URLS } from "../src/lib/blockchain.ts";

interface SkippedTest {
  name: string;
  reason: "no_localhost" | "no_testnet_balance";
  details?: string;
}

const skippedTests: SkippedTest[] = [];
const SKIP_FILE = "tests/.skipped-tests.json";

/**
 * Load skipped tests from file
 */
async function loadSkippedTests(): Promise<void> {
  try {
    const content = await Deno.readTextFile(SKIP_FILE);
    const loaded = JSON.parse(content) as SkippedTest[];
    skippedTests.push(...loaded);
  } catch {
    // File doesn't exist or is invalid, that's ok
  }
}

/**
 * Save skipped tests to file
 */
async function saveSkippedTests(): Promise<void> {
  try {
    await Deno.writeTextFile(SKIP_FILE, JSON.stringify(skippedTests, null, 2));
  } catch {
    // Ignore write errors
  }
}

/**
 * Check if localhost blockchain is available
 */
export async function isLocalhostAvailable(): Promise<boolean> {
  try {
    const response = await fetch("http://127.0.0.1:8545", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "eth_blockNumber",
        params: [],
        id: 1,
      }),
    });
    // Consume the response body to prevent resource leaks
    await response.text();
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Fund the configured account on localhost from Hardhat's default account
 * Hardhat provides pre-funded accounts, and account #0 has 10,000 ETH
 */
export async function fundAccountOnLocalhost(): Promise<{
  success: boolean;
  funded?: boolean;
  balance?: string;
  error?: string;
}> {
  try {
    // Check if localhost is available
    const localhostAvailable = await isLocalhostAvailable();
    if (!localhostAvailable) {
      console.log("⚠️  Skipping funding: localhost blockchain not available");
      return { success: false, error: "Localhost blockchain not available" };
    }

    // Get the configured private key
    const pk = Deno.env.get("PRIVATE_KEY");
    if (!pk) {
      console.log("⚠️  Skipping funding: PRIVATE_KEY not set");
      return { success: false, error: "PRIVATE_KEY not set" };
    }

    const account = privateKeyToAccount(pk as `0x${string}`);

    // Create clients for localhost using project's ChainConfig
    const publicClient = createPublicClient({
      chain: ChainConfig["localhost"],
      transport: http(RPC_URLS["localhost"]),
    });

    // Check current balance
    const currentBalance = await publicClient.getBalance({ address: account.address });
    const minBalance = parseEther("1"); // Need at least 1 ETH for tests

    // If balance is sufficient, no need to fund
    if (currentBalance >= minBalance) {
      return {
        success: true,
        funded: false,
        balance: (Number(currentBalance) / 1e18).toFixed(4),
      };
    }

    // Fund from Hardhat's default account #0
    // This is the first account that Hardhat node creates with 10,000 ETH
    const hardhatDefaultKey = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
    const hardhatAccount = privateKeyToAccount(hardhatDefaultKey as `0x${string}`);

    const walletClient = createWalletClient({
      account: hardhatAccount,
      chain: ChainConfig["localhost"],
      transport: http(RPC_URLS["localhost"]),
    });

    // Transfer 10 ETH to the configured account
    const fundAmount = parseEther("10");
    const hash = await walletClient.sendTransaction({
      to: account.address,
      value: fundAmount,
    });

    // Wait for transaction
    await publicClient.waitForTransactionReceipt({ hash });

    // Get new balance
    const newBalance = await publicClient.getBalance({ address: account.address });

    console.log(`✅ Funded ${account.address} with 10 ETH on localhost`);
    console.log(`   New balance: ${(Number(newBalance) / 1e18).toFixed(4)} ETH`);

    return {
      success: true,
      funded: true,
      balance: (Number(newBalance) / 1e18).toFixed(4),
    };
  } catch (error) {
    console.log(`⚠️  Failed to fund account: ${error instanceof Error ? error.message : String(error)}`);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Deploy TokenFactory contract on localhost if not already deployed
 */
export async function deployTokenFactoryOnLocalhost(): Promise<{
  success: boolean;
  address?: string;
  error?: string;
}> {
  try {
    // Check if localhost is available
    const localhostAvailable = await isLocalhostAvailable();
    if (!localhostAvailable) {
      console.log("⚠️  Skipping TokenFactory deployment: localhost blockchain not available");
      return { success: false, error: "Localhost blockchain not available" };
    }

    // Get the configured private key
    const pk = Deno.env.get("PRIVATE_KEY");
    if (!pk) {
      console.log("⚠️  Skipping TokenFactory deployment: PRIVATE_KEY not set");
      return { success: false, error: "PRIVATE_KEY not set" };
    }

    const account = privateKeyToAccount(pk as `0x${string}`);

    // Create clients for localhost
    const publicClient = createPublicClient({
      chain: ChainConfig["localhost"],
      transport: http(RPC_URLS["localhost"]),
    });

    const walletClient = createWalletClient({
      account,
      chain: ChainConfig["localhost"],
      transport: http(RPC_URLS["localhost"]),
    });

    // Check if factory is already deployed via environment variable
    const existingAddress = Deno.env.get("BURNABLE_TOKEN_FACTORY_ADDRESS_LOCALHOST");
    if (existingAddress) {
      // Verify it's actually deployed and functional
      try {
        const code = await publicClient.getCode({ address: existingAddress as `0x${string}` });
        if (code && code !== "0x") {
          return {
            success: true,
            address: existingAddress,
          };
        }
      } catch {
        // Failed to get code, need to redeploy
      }
    }

    console.log("📦 Deploying BurnableTokenFactory on localhost...");

    // Load BurnableTokenFactory artifact
    const possiblePaths = [
      "hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json",
      "../../hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json",
      "../hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json",
    ];

    let artifactData: string | null = null;
    for (const path of possiblePaths) {
      try {
        artifactData = await Deno.readTextFile(path);
        break;
      } catch {
        continue;
      }
    }

    if (!artifactData) {
      const error = "Could not find BurnableTokenFactory artifact. Run 'cd hardhat && npx hardhat compile' first.";
      console.log(`⚠️  ${error}`);
      return { success: false, error };
    }

    const factoryArtifact = JSON.parse(artifactData);

    // Deploy the factory
    const hash = await walletClient.deployContract({
      abi: factoryArtifact.abi as [],
      account: walletClient.account!,
      chain: ChainConfig["localhost"],
      bytecode: factoryArtifact.bytecode as `0x${string}`,
      args: [],
    });

    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const factoryAddress = receipt.contractAddress;

    if (!factoryAddress) {
      const error = "Factory deployment failed - no address returned";
      console.log(`⚠️  ${error}`);
      return { success: false, error };
    }

    console.log(`✅ BurnableTokenFactory deployed at ${factoryAddress}`);

    // Set environment variable for this session
    Deno.env.set("BURNABLE_TOKEN_FACTORY_ADDRESS_LOCALHOST", factoryAddress);

    return {
      success: true,
      address: factoryAddress,
    };
  } catch (error) {
    console.log(`⚠️  Failed to deploy TokenFactory: ${error instanceof Error ? error.message : String(error)}`);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Check if wallet has sufficient testnet balance
 */
export async function hasTestnetBalance(network: "gnosis_chiado" = "gnosis_chiado"): Promise<{
  hasBalance: boolean;
  address?: string;
  balance?: string;
}> {
  try {
    const pk = Deno.env.get("PRIVATE_KEY");
    if (!pk) return { hasBalance: false };

    const account = privateKeyToAccount(pk as `0x${string}`);

    const client = createPublicClient({
      chain: gnosisChiado,
      transport: http("https://rpc.chiadochain.net"),
    });

    const balance = await client.getBalance({ address: account.address });
    const minBalance = parseEther("0.01");

    return {
      hasBalance: balance >= minBalance,
      address: account.address,
      balance: (Number(balance) / 1e18).toFixed(4),
    };
  } catch {
    return { hasBalance: false };
  }
}

/**
 * Skip test if localhost blockchain is not available
 * Call this at the beginning of tests that require localhost
 */
export async function skipIfNoLocalhost(testName: string = "test"): Promise<boolean> {
  const available = await isLocalhostAvailable();
  if (!available) {
    console.log(`Skipping ${testName}: localhost blockchain not available`);
    console.log("Start local blockchain with: deno task hh:node");

    // Load existing, clear memory, add this test, save
    try {
      const content = await Deno.readTextFile(SKIP_FILE);
      const existing = JSON.parse(content) as SkippedTest[];
      existing.push({
        name: testName,
        reason: "no_localhost",
      });
      await Deno.writeTextFile(SKIP_FILE, JSON.stringify(existing, null, 2));
    } catch {
      // If read fails, just write this one
      await Deno.writeTextFile(SKIP_FILE, JSON.stringify([{
        name: testName,
        reason: "no_localhost",
      }], null, 2));
    }
  }
  return available;
}

/**
 * Skip test if wallet doesn't have testnet balance
 */
export async function skipIfNoTestnetBalance(testName: string = "test", network: "gnosis_chiado" = "gnosis_chiado"): Promise<boolean> {
  const result = await hasTestnetBalance(network);
  if (!result.hasBalance) {
    console.log(`Skipping ${testName}: insufficient testnet balance`);
    if (result.address) {
      console.log(`Address ${result.address} has ${result.balance || "0"} xDAI (need 0.01+)`);
      console.log(`Get testnet tokens: https://gnosisfaucet.com`);
    }

    // Load existing, add this test, save
    try {
      const content = await Deno.readTextFile(SKIP_FILE);
      const existing = JSON.parse(content) as SkippedTest[];
      existing.push({
        name: testName,
        reason: "no_testnet_balance",
        details: result.address ? `${result.address} (${result.balance || "0"} xDAI)` : undefined,
      });
      await Deno.writeTextFile(SKIP_FILE, JSON.stringify(existing, null, 2));
    } catch {
      // If read fails, just write this one
      await Deno.writeTextFile(SKIP_FILE, JSON.stringify([{
        name: testName,
        reason: "no_testnet_balance",
        details: result.address ? `${result.address} (${result.balance || "0"} xDAI)` : undefined,
      }], null, 2));
    }
  }
  return result.hasBalance;
}

/**
 * Get all skipped tests
 */
export function getSkippedTests(): SkippedTest[] {
  return [...skippedTests];
}

/**
 * Print summary of skipped tests
 */
export async function printSkippedTestsSummary(): Promise<void> {
  // Load all skipped tests from file
  await loadSkippedTests();

  if (skippedTests.length === 0) {
    return;
  }

  console.log("\n" + "=".repeat(80));
  console.log("📊 TEST SUMMARY - Skipped Tests");
  console.log("=".repeat(80) + "\n");

  const localhostTests = skippedTests.filter(t => t.reason === "no_localhost");
  const testnetBalanceTests = skippedTests.filter(t => t.reason === "no_testnet_balance");

  if (localhostTests.length > 0) {
    console.log(`❌ ${localhostTests.length} test(s) skipped: No localhost blockchain\n`);
    console.log("These tests require a local Hardhat node running:");
    localhostTests.forEach(t => console.log(`   • ${t.name}`));
    console.log("\n💡 To run these tests:");
    console.log("   1. Start local blockchain: deno task hh:node");
    console.log("   2. Run tests again: deno task test\n");
  }

  if (testnetBalanceTests.length > 0) {
    console.log(`💰 ${testnetBalanceTests.length} test(s) skipped: Insufficient testnet balance\n`);
    console.log("These tests require testnet funds on Gnosis Chiado:");
    testnetBalanceTests.forEach(t => {
      console.log(`   • ${t.name}`);
      if (t.details) {
        console.log(`     ${t.details}`);
      }
    });
    console.log("\n💡 To run these tests:");
    console.log("   1. Get your wallet address from .env.test PRIVATE_KEY");
    console.log("   2. Get testnet xDAI from: https://gnosisfaucet.com");
    console.log("   3. Minimum required: 0.01 xDAI");
    console.log("   4. Run tests again: deno task test\n");
  }

  console.log("=".repeat(80) + "\n");
}
