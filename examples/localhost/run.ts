#!/usr/bin/env -S deno run --allow-all

/**
 * Token Factory - Localhost Example
 *
 * This example demonstrates the complete Token Factory workflow:
 * 1. Deploy a new ERC20 token
 * 2. Mint tokens to a user
 * 3. Transfer tokens between users
 * 4. Burn tokens
 * 5. Display final balances
 */

import { Token } from "../../src/lib/token.ts";
import { formatUnits } from "@wevm/viem";

// Load environment from .env file (handle both running from project root or examples/localhost)
let envContent: string;
try {
  envContent = await Deno.readTextFile(".env");
} catch {
  try {
    envContent = await Deno.readTextFile("examples/localhost/.env");
  } catch {
    console.error("❌ Error: .env file not found!");
    console.error("\nPlease run the start_localchain.sh script first:");
    console.error("  cd examples/localhost");
    console.error("  ./start_localchain.sh\n");
    Deno.exit(1);
  }
}

for (const line of envContent.split("\n")) {
  if (line.trim() && !line.startsWith("#")) {
    const [key, value] = line.split("=");
    if (key && value) {
      Deno.env.set(key.trim(), value.trim());
    }
  }
}

console.log("🏭 Token Factory - Localhost Example");
console.log("=====================================\n");

// Create token instance
const token = new Token({
  name: "Community Token",
  symbol: "CT",
  chain: "localhost",
});

console.log("📋 Token Configuration:");
console.log(`  Name: Community Token`);
console.log(`  Symbol: CT`);
console.log(`  Chain: localhost`);
console.log(`  Decimals: 6\n`);

// Step 1: Deploy token
console.log("📦 Step 1: Deploying token...");
const tokenAddress = await token.deployToken();
console.log(`  ✓ Token deployed at: ${tokenAddress}\n`);

// Define users
const user1 = "discord:12345";
const user2 = "discord:6789";

// Get their Safe addresses (deterministic, not deployed yet)
const user1Address = token.getUserAddress("discord", "12345");
const user2Address = token.getUserAddress("discord", "6789");

console.log("👥 Users:");
console.log(`  User 1: ${user1}`);
console.log(`    Safe address: ${user1Address}`);
console.log(`  User 2: ${user2}`);
console.log(`    Safe address: ${user2Address}\n`);

// Step 2: Mint tokens to user1
console.log("💰 Step 2: Minting 10 tokens to user1 (discord:12345)...");
await token.mintTo(10, user1);
const balanceAfterMint = await token.getBalance(user1);
console.log(`  ✓ Minted successfully`);
console.log(`  ✓ User 1 balance: ${formatUnits(balanceAfterMint, 6)} CT\n`);

// Check if user1's Safe is deployed (should be false, mint doesn't deploy Safe)
const user1DeployedAfterMint = await token.isDeployed(user1);
console.log(`  ℹ User 1 Safe deployed: ${user1DeployedAfterMint}`);
console.log(`  ℹ Note: Safe is deployed on-demand when transferring\n`);

// Step 3: Transfer half of tokens from user1 to user2
console.log("↔️  Step 3: Transferring 5 tokens from user1 to user2...");
console.log("  ⏳ This will auto-deploy user1's Safe wallet...");
const transferHash = await token.transfer(user1, user2, 5);
console.log(`  ✓ Transfer successful (tx: ${transferHash})`);

// Check balances after transfer
const user1BalanceAfterTransfer = await token.getBalance(user1);
const user2BalanceAfterTransfer = await token.getBalance(user2);
console.log(`  ✓ User 1 balance: ${formatUnits(user1BalanceAfterTransfer, 6)} CT`);
console.log(`  ✓ User 2 balance: ${formatUnits(user2BalanceAfterTransfer, 6)} CT\n`);

// Check if Safes are deployed
const user1DeployedAfterTransfer = await token.isDeployed(user1);
const user2DeployedAfterTransfer = await token.isDeployed(user2);
console.log(`  ℹ User 1 Safe deployed: ${user1DeployedAfterTransfer}`);
console.log(`  ℹ User 2 Safe deployed: ${user2DeployedAfterTransfer}`);
console.log(`  ℹ Note: User 2's Safe is not deployed (can receive without Safe)\n`);

// Step 4: Burn remaining tokens from user1
console.log("🔥 Step 4: Burning remaining 5 tokens from user1...");
await token.burnFrom(5, user1);
const user1BalanceAfterBurn = await token.getBalance(user1);
console.log(`  ✓ Burn successful`);
console.log(`  ✓ User 1 balance: ${formatUnits(user1BalanceAfterBurn, 6)} CT\n`);

// Step 5: Display final summary
console.log("=====================================");
console.log("📊 Final Summary");
console.log("=====================================\n");

console.log("🪙 Token Information:");
console.log(`  Address: ${tokenAddress}`);
console.log(`  Name: Community Token`);
console.log(`  Symbol: CT`);
console.log(`  Decimals: 6\n`);

console.log("👥 Account Balances:");
console.log(`  User 1 (${user1}):`);
console.log(`    Address: ${user1Address}`);
console.log(`    Safe Deployed: ${user1DeployedAfterTransfer ? "✓" : "✗"}`);
console.log(`    Balance: ${formatUnits(user1BalanceAfterBurn, 6)} CT\n`);

console.log(`  User 2 (${user2}):`);
console.log(`    Address: ${user2Address}`);
console.log(`    Safe Deployed: ${user2DeployedAfterTransfer ? "✓" : "✗"}`);
console.log(`    Balance: ${formatUnits(user2BalanceAfterTransfer, 6)} CT\n`);

// Calculate total supply
const totalSupply = user1BalanceAfterBurn + user2BalanceAfterTransfer;
console.log("📈 Token Metrics:");
console.log(`  Total Supply: ${formatUnits(totalSupply, 6)} CT`);
console.log(`  Total Minted: 10 CT`);
console.log(`  Total Burned: 5 CT`);
console.log(`  Net Supply: ${formatUnits(totalSupply, 6)} CT\n`);

console.log("=====================================");
console.log("✅ Example completed successfully!");
console.log("=====================================\n");

console.log("💡 What happened:");
console.log("  1. Deployed a new ERC20 token (Community Token)");
console.log("  2. Minted 10 tokens to discord:12345");
console.log("  3. Transferred 5 tokens to discord:6789");
console.log("     → This auto-deployed discord:12345's Safe wallet");
console.log("  4. Burned the remaining 5 tokens from discord:12345");
console.log("  5. Final state: discord:6789 has 5 tokens, discord:12345 has 0\n");

console.log("🔗 Key Concepts:");
console.log("  • Safe wallets have deterministic addresses (CREATE2)");
console.log("  • Safes are deployed automatically when needed (lazy deployment)");
console.log("  • All gas is paid by the deployer (centralized model)");
console.log("  • Users are identified by discord:id or email:address\n");

console.log("📚 Next Steps:");
console.log("  • Try modifying this script to test different scenarios");
console.log("  • Check out the base_sepolia example for testnet deployment");
console.log("  • Read the full documentation in README.md\n");
