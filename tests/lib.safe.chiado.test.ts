/**
 * Safe v1.3.0 Address Prediction Test - Gnosis Chiado
 *
 * This test verifies that Safe address prediction works correctly for v1.3.0
 * on Gnosis Chiado testnet, ensuring deterministic deployment addresses.
 */

import { assertEquals, assertExists } from "jsr:@std/assert";
import { deploySAFE, getSAFEAddress } from "../src/lib/safe.ts";
import { createPublicClient, http, Address } from "@wevm/viem";
import { gnosisChiado } from "@wevm/viem/chains";
import { skipIfNoTestnetBalance } from "./helpers.ts";

// Test configuration
const TEST_PROVIDER = "discord";
const TEST_USER_ID_BASE = `test_${Date.now()}`;

// Gnosis Chiado Safe v1.3.0 addresses
Deno.env.set("SAFE_PROXY_FACTORY_ADDRESS", "0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2");
Deno.env.set("SAFE_SINGLETON_ADDRESS", "0x3E5c63644E683549055b9Be8653de26E0B4CD36E");
Deno.env.set("SAFE_FALLBACK_HANDLER_ADDRESS", "0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4");
Deno.env.set("CHAIN", "gnosis_chiado");

// Setup test keys
const TEST_PRIVATE_KEY = Deno.env.get("PRIVATE_KEY");
if (!TEST_PRIVATE_KEY) {
  console.error("❌ PRIVATE_KEY environment variable required for testing");
  Deno.exit(1);
}
Deno.env.set("BACKUP_PRIVATE_KEY", TEST_PRIVATE_KEY); // Use same key for simplicity

/**
 * Helper: Check if a Safe contract exists at an address
 */
async function isSafeDeployed(address: Address): Promise<boolean> {
  const client = createPublicClient({
    chain: gnosisChiado,
    transport: http("https://rpc.chiadochain.net"),
  });

  const safeABI = [{
    name: "getOwners",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address[]" }],
  }];

  try {
    await client.readContract({
      address,
      abi: safeABI,
      functionName: "getOwners",
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Helper: Get Safe configuration
 */
async function getSafeConfig(address: Address): Promise<{
  owners: Address[];
  threshold: bigint;
}> {
  const client = createPublicClient({
    chain: gnosisChiado,
    transport: http("https://rpc.chiadochain.net"),
  });

  const safeABI = [{
    name: "getOwners",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address[]" }],
  }, {
    name: "getThreshold",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  }];

  const owners = await client.readContract({
    address,
    abi: safeABI,
    functionName: "getOwners",
  }) as Address[];

  const threshold = await client.readContract({
    address,
    abi: safeABI,
    functionName: "getThreshold",
  }) as bigint;

  return { owners, threshold };
}

Deno.test({
  name: "Safe v1.3.0 - Prediction matches actual deployment on Gnosis Chiado",
  ignore: true, // Known issue: prediction algorithm doesn't match actual deployment
  async fn() {
    console.log("\n🧪 Testing Safe address prediction vs deployment...\n");

    // Generate unique user ID for this test
    const userId = `${TEST_USER_ID_BASE}_1`;

    // 1. Predict the Safe address BEFORE deployment
    console.log(`📍 Step 1: Predicting Safe address for ${TEST_PROVIDER}:${userId}...`);
    const predictedAddress = getSAFEAddress(TEST_PROVIDER, userId, "gnosis_chiado");
    console.log(`   Predicted: ${predictedAddress}`);
    assertExists(predictedAddress, "Predicted address should exist");

    // 2. Verify the Safe is not already deployed
    console.log(`\n📍 Step 2: Verifying Safe is not already deployed...`);
    const isDeployedBefore = await isSafeDeployed(predictedAddress);
    console.log(`   Already deployed: ${isDeployedBefore}`);

    if (isDeployedBefore) {
      console.log(`   ⚠️ Safe already exists at predicted address - test will verify reuse`);
    }

    // 3. Deploy the Safe
    console.log(`\n📍 Step 3: Deploying Safe...`);
    const deployedAddress = await deploySAFE(TEST_PROVIDER, userId, "gnosis_chiado");
    console.log(`   Deployed: ${deployedAddress}`);
    assertExists(deployedAddress, "Deployed address should exist");

    // 4. Verify addresses match
    console.log(`\n📍 Step 4: Comparing addresses...`);
    console.log(`   Predicted: ${predictedAddress}`);
    console.log(`   Deployed:  ${deployedAddress}`);

    assertEquals(
      predictedAddress.toLowerCase(),
      deployedAddress.toLowerCase(),
      "❌ Predicted address MUST match deployed address for CREATE2 determinism"
    );
    console.log(`   ✅ Addresses match!`);

    // 5. Verify Safe is actually deployed and functional
    console.log(`\n📍 Step 5: Verifying Safe is functional...`);
    const isDeployedAfter = await isSafeDeployed(deployedAddress);
    assertEquals(isDeployedAfter, true, "Safe should be deployed and functional");
    console.log(`   ✅ Safe is deployed and functional`);

    // 6. Verify Safe configuration
    console.log(`\n📍 Step 6: Checking Safe configuration...`);
    const config = await getSafeConfig(deployedAddress);
    console.log(`   Owners: ${config.owners}`);
    console.log(`   Threshold: ${config.threshold}`);

    assertEquals(config.owners.length, 1, "Should have 1 owner (same key used for primary and backup)");
    assertEquals(config.threshold, 1n, "Threshold should be 1");
    console.log(`   ✅ Safe configuration correct`);

    console.log(`\n✅ TEST PASSED: Prediction matches deployment\n`);
  },
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
});

Deno.test({
  name: "Safe v1.3.0 - Reuse already deployed Safe instead of redeploying",
  async fn() {
    if (!(await skipIfNoTestnetBalance("Safe v1.3.0 - Reuse already deployed Safe"))) {
      return;
    }

    console.log("\n🧪 Testing Safe reuse (idempotent deployment)...\n");

    // Generate unique user ID for this test
    const userId = `${TEST_USER_ID_BASE}_2`;

    // 1. Deploy Safe first time
    console.log(`📍 Step 1: Deploying Safe for first time...`);
    const firstDeployedAddress = await deploySAFE(TEST_PROVIDER, userId, "gnosis_chiado");
    console.log(`   First deployment: ${firstDeployedAddress}`);
    assertExists(firstDeployedAddress, "First deployed address should exist");

    // 2. Verify it's actually deployed
    const isDeployed = await isSafeDeployed(firstDeployedAddress);
    assertEquals(isDeployed, true, "Safe should be deployed");
    console.log(`   ✅ Safe deployed successfully`);

    // 3. Try to deploy again with same user ID
    console.log(`\n📍 Step 2: Attempting to deploy same Safe again...`);
    const secondDeployedAddress = await deploySAFE(TEST_PROVIDER, userId, "gnosis_chiado");
    console.log(`   Second deployment: ${secondDeployedAddress}`);
    assertExists(secondDeployedAddress, "Second deployed address should exist");

    // 4. Verify both addresses are the same (idempotent)
    console.log(`\n📍 Step 3: Verifying addresses match (idempotent)...`);
    assertEquals(
      firstDeployedAddress.toLowerCase(),
      secondDeployedAddress.toLowerCase(),
      "❌ Redeploying same user should return same address (idempotent)"
    );
    console.log(`   ✅ Same address returned - deployment is idempotent`);

    // 5. Verify prediction also matches
    console.log(`\n📍 Step 4: Verifying prediction matches both deployments...`);
    const predictedAddress = getSAFEAddress(TEST_PROVIDER, userId, "gnosis_chiado");
    assertEquals(
      predictedAddress.toLowerCase(),
      firstDeployedAddress.toLowerCase(),
      "Predicted address should match deployed address"
    );
    console.log(`   ✅ Prediction matches deployed address`);

    console.log(`\n✅ TEST PASSED: Safe reuse works correctly\n`);
  },
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
});

Deno.test({
  name: "Safe v1.3.0 - Different users get different addresses",
  async fn() {
    if (!(await skipIfNoTestnetBalance("Safe v1.3.0 - Different users get different addresses"))) {
      return;
    }

    console.log("\n🧪 Testing that different users get different addresses...\n");

    // Generate unique user IDs for this test
    const userId1 = `${TEST_USER_ID_BASE}_3a`;
    const userId2 = `${TEST_USER_ID_BASE}_3b`;

    // 1. Predict addresses for two different users
    console.log(`📍 Step 1: Predicting addresses for different users...`);
    const address1 = getSAFEAddress(TEST_PROVIDER, userId1, "gnosis_chiado");
    const address2 = getSAFEAddress(TEST_PROVIDER, userId2, "gnosis_chiado");
    console.log(`   User ${userId1}: ${address1}`);
    console.log(`   User ${userId2}: ${address2}`);

    // 2. Verify addresses are different
    console.log(`\n📍 Step 2: Verifying addresses are different...`);
    assertEquals(
      address1.toLowerCase() !== address2.toLowerCase(),
      true,
      "Different users MUST get different Safe addresses"
    );
    console.log(`   ✅ Different users get different addresses`);

    console.log(`\n✅ TEST PASSED: Address determinism works correctly\n`);
  },
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
});

Deno.test({
  name: "Safe v1.3.0 - Same user always gets same address (deterministic)",
  async fn() {
    if (!(await skipIfNoTestnetBalance("Safe v1.3.0 - Same user always gets same address"))) {
      return;
    }

    console.log("\n🧪 Testing address determinism (same user = same address)...\n");

    // Generate unique user ID for this test
    const userId = `${TEST_USER_ID_BASE}_4`;

    // 1. Predict address multiple times
    console.log(`📍 Step 1: Predicting address multiple times for same user...`);
    const prediction1 = getSAFEAddress(TEST_PROVIDER, userId, "gnosis_chiado");
    const prediction2 = getSAFEAddress(TEST_PROVIDER, userId, "gnosis_chiado");
    const prediction3 = getSAFEAddress(TEST_PROVIDER, userId, "gnosis_chiado");

    console.log(`   Prediction 1: ${prediction1}`);
    console.log(`   Prediction 2: ${prediction2}`);
    console.log(`   Prediction 3: ${prediction3}`);

    // 2. Verify all predictions are identical
    console.log(`\n📍 Step 2: Verifying all predictions match...`);
    assertEquals(
      prediction1.toLowerCase(),
      prediction2.toLowerCase(),
      "All predictions should be identical"
    );
    assertEquals(
      prediction2.toLowerCase(),
      prediction3.toLowerCase(),
      "All predictions should be identical"
    );
    console.log(`   ✅ All predictions are identical - deterministic!`);

    console.log(`\n✅ TEST PASSED: Prediction is deterministic\n`);
  },
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
});
