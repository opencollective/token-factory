/**
 * Token Factory Deterministic Deployment Test
 * 
 * Verifies that CREATE2 produces deterministic token addresses
 * based on deployer address, token name, and symbol.
 */

import { assertEquals, assertExists } from "jsr:@std/assert";
import { TokenFactory } from "../src/lib/factory.ts";
import { createPublicClient, http, keccak256, toHex } from "@wevm/viem";
import { privateKeyToAccount } from "@wevm/viem/accounts";
import { ChainConfig, RPC_URLS } from "../src/lib/blockchain.ts";
import type { Address } from "@wevm/viem";
import TOKEN_ABI from "../src/abis/burnable-token.abi.json" with { type: "json" };
import { beforeAll } from "@std/testing/bdd";
import { deployTokenFactoryOnLocalhost, fundAccountOnLocalhost, skipIfNoLocalhost } from "./helpers.ts";

// Test configuration - read private key from file or environment
let TEST_PRIVATE_KEY = Deno.env.get("PRIVATE_KEY")?.trim();
if (!TEST_PRIVATE_KEY) {
  try {
    TEST_PRIVATE_KEY = (await Deno.readTextFile("examples/localhost/.privatekey")).trim();
  } catch {
    console.error("❌ PRIVATE_KEY environment variable or examples/localhost/.privatekey file required");
    Deno.exit(1);
  }
}

// Validate private key format
if (!TEST_PRIVATE_KEY.startsWith("0x") || TEST_PRIVATE_KEY.length !== 66) {
  console.error(`❌ Invalid PRIVATE_KEY format. Length: ${TEST_PRIVATE_KEY.length}, Starts with 0x: ${TEST_PRIVATE_KEY.startsWith("0x")}`);
  Deno.exit(1);
}

// Use localhost testnet
Deno.env.set("CHAIN", "localhost");

beforeAll(async () => {
  // Fund account on localhost if available
  await fundAccountOnLocalhost();

  // Deploy TokenFactory on localhost if not already deployed
  await deployTokenFactoryOnLocalhost();
});

Deno.test({
  name: "TokenFactory - Same parameters produce same address (deterministic)",
  async fn() {
    if (!(await skipIfNoLocalhost("TokenFactory deterministic test"))) {
      return;
    }

    console.log("\n🧪 Testing token address determinism...\n");

    const name = "Test Token";
    const symbol = "TEST";
    const chain = "localhost";

    // Deploy token first time
    console.log("📍 Step 1: Deploying token for the first time...");
    const firstAddress = await TokenFactory.deployToken(
      name,
      symbol,
      chain,
      TEST_PRIVATE_KEY as `0x${string}`
    );
    console.log(`   First deployment: ${firstAddress}`);
    assertExists(firstAddress, "First deployment should return an address");

    // Try to deploy again with same parameters
    console.log("\n📍 Step 2: Attempting to deploy again with same parameters...");
    const secondAddress = await TokenFactory.deployToken(
      name,
      symbol,
      chain,
      TEST_PRIVATE_KEY as `0x${string}`
    );
    console.log(`   Second deployment: ${secondAddress}`);
    assertExists(secondAddress, "Second deployment should return an address");

    // Verify addresses match
    console.log("\n📍 Step 3: Verifying addresses match...");
    assertEquals(
      firstAddress.toLowerCase(),
      secondAddress.toLowerCase(),
      "❌ Same deployer + name + symbol MUST produce same address (CREATE2 determinism)"
    );
    console.log("   ✅ Addresses match - deployment is deterministic!");

    console.log("\n✅ TEST PASSED: Token deployment is deterministic\n");
  },
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
});

Deno.test({
  name: "TokenFactory - Different names produce different addresses",
  async fn() {
    if (!(await skipIfNoLocalhost("TokenFactory different names test"))) {
      return;
    }

    console.log("\n🧪 Testing that different token names produce different addresses...\n");

    const symbol = "TEST";
    const chain = "localhost";

    console.log("📍 Deploying two tokens with different names...");
    const address1 = await TokenFactory.deployToken(
      "Token One",
      symbol,
      chain,
      TEST_PRIVATE_KEY as `0x${string}`
    );
    console.log(`   Token "Token One": ${address1}`);

    const address2 = await TokenFactory.deployToken(
      "Token Two",
      symbol,
      chain,
      TEST_PRIVATE_KEY as `0x${string}`
    );
    console.log(`   Token "Token Two": ${address2}`);

    assertEquals(
      address1.toLowerCase() !== address2.toLowerCase(),
      true,
      "Different names MUST produce different addresses"
    );
    console.log("   ✅ Different names produce different addresses");

    console.log("\n✅ TEST PASSED: Name affects address\n");
  },
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
});

Deno.test({
  name: "TokenFactory - Different symbols produce different addresses",
  async fn() {
    if (!(await skipIfNoLocalhost("TokenFactory different symbols test"))) {
      return;
    }

    console.log("\n🧪 Testing that different token symbols produce different addresses...\n");

    const name = "Test Token";
    const chain = "localhost";

    console.log("📍 Deploying two tokens with different symbols...");
    const address1 = await TokenFactory.deployToken(
      name,
      "AAA",
      chain,
      TEST_PRIVATE_KEY as `0x${string}`
    );
    console.log(`   Token symbol "AAA": ${address1}`);

    const address2 = await TokenFactory.deployToken(
      name,
      "BBB",
      chain,
      TEST_PRIVATE_KEY as `0x${string}`
    );
    console.log(`   Token symbol "BBB": ${address2}`);

    assertEquals(
      address1.toLowerCase() !== address2.toLowerCase(),
      true,
      "Different symbols MUST produce different addresses"
    );
    console.log("   ✅ Different symbols produce different addresses");

    console.log("\n✅ TEST PASSED: Symbol affects address\n");
  },
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
});

Deno.test({
  name: "TokenFactory - Deployer has MINTER_ROLE on deployed token",
  async fn() {
    if (!(await skipIfNoLocalhost("TokenFactory MINTER_ROLE test"))) {
      return;
    }

    console.log("\n🧪 Testing that deployer has MINTER_ROLE on deployed token...\n");

    const name = "Role Test Token";
    const symbol = "RTT";
    const chain = "localhost";

    // Get deployer address
    const account = privateKeyToAccount(TEST_PRIVATE_KEY as `0x${string}`);
    const deployerAddress = account.address;
    console.log(`   Deployer address: ${deployerAddress}`);

    // Deploy token
    console.log("\n📍 Step 1: Deploying token via factory...");
    const tokenAddress = await TokenFactory.deployToken(
      name,
      symbol,
      chain,
      TEST_PRIVATE_KEY as `0x${string}`
    );
    console.log(`   Token deployed at: ${tokenAddress}`);
    assertExists(tokenAddress, "Token should be deployed");

    // Calculate MINTER_ROLE
    const MINTER_ROLE = keccak256(toHex("MINTER_ROLE"));
    console.log(`\n📍 Step 2: Checking if deployer has MINTER_ROLE...`);
    console.log(`   MINTER_ROLE: ${MINTER_ROLE}`);

    // Create public client to read contract state
    const publicClient = createPublicClient({
      chain: ChainConfig[chain],
      transport: http(RPC_URLS[chain]),
    });

    // Check if deployer has MINTER_ROLE
    const hasRole = await publicClient.readContract({
      address: tokenAddress as Address,
      abi: TOKEN_ABI,
      functionName: "hasRole",
      args: [MINTER_ROLE, deployerAddress],
    });

    console.log(`   Deployer has MINTER_ROLE: ${hasRole}`);

    assertEquals(
      hasRole,
      true,
      "❌ Deployer MUST have MINTER_ROLE on deployed token"
    );
    console.log("   ✅ Deployer has MINTER_ROLE!");

    console.log("\n✅ TEST PASSED: Deployer has MINTER_ROLE\n");
  },
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
});
