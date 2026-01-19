#!/usr/bin/env -S deno run --allow-all

/**
 * Token Factory - Base Sepolia Example
 *
 * This example demonstrates the complete Token Factory workflow on Base Sepolia testnet:
 * 1. Check deployer balance (exit if insufficient)
 * 2. Deploy a new ERC20 token
 * 3. Mint tokens to a user
 * 4. Transfer tokens between users
 * 5. Burn tokens
 * 6. Display final balances
 */

import { Token } from "../../src/lib/token.ts";
import { formatUnits } from "@wevm/viem";
import { getNativeBalance } from "../../src/lib/blockchain.ts";
import { loadPrivateKey } from "../../src/lib/utils.ts";
import { privateKeyToAccount } from "@wevm/viem/accounts";

console.log("🏭 Token Factory - Base Sepolia Example");
console.log("=========================================\n");

// Load private key
let privateKey: `0x${string}`;
try {
  // Try to read from .privatekey file in examples/base_sepolia/
  privateKey = (
    await Deno.readTextFile("examples/base_sepolia/.privatekey")
  ).trim() as `0x${string}`;
  console.log("✓ Loaded private key from examples/base_sepolia/.privatekey\n");
} catch {
  // Fallback to root .privatekey or generate new one
  console.log("ℹ No private key found in examples/base_sepolia/.privatekey");
  console.log("  Checking root .privatekey...\n");
  privateKey = await loadPrivateKey();
}

// Get deployer address
const account = privateKeyToAccount(privateKey);
const deployerAddress = account.address;

console.log("👤 Deployer Information:");
console.log(`  Address: ${deployerAddress}`);

// Check balance
console.log(`\n⏳ Checking balance on Base Sepolia...`);
const balance = await getNativeBalance("base_sepolia", deployerAddress);
const balanceEth = formatUnits(balance, 18);

console.log(`  Balance: ${balanceEth} ETH\n`);

// Check if balance is sufficient (need at least 0.005 ETH for this example)
const MIN_BALANCE = 5000000000000000n; // 0.005 ETH
if (balance < MIN_BALANCE) {
  console.log("❌ Insufficient balance!");
  console.log("=====================================");
  console.log(`Current balance: ${balanceEth} ETH`);
  console.log(`Required: ~0.005 ETH (recommended: 0.01 ETH)\n`);
  console.log("📝 To get Base Sepolia ETH:");
  console.log(
    "Visit: https://portal.cdp.coinbase.com/products/faucet?token=ETH&network=base-sepolia"
  );
  console.log("\n");
  console.log(`🔑 Your deployer address: ${deployerAddress}\n`);
  console.log("After funding, run this script again.");
  console.log("=====================================\n");
  Deno.exit(1);
}

console.log("✅ Balance check passed!\n");

// Set environment for Base Sepolia
Deno.env.set("PRIVATE_KEY", privateKey);
Deno.env.set("BACKUP_PRIVATE_KEY", privateKey); // Using same key for simplicity in example
Deno.env.set("CHAIN", "base_sepolia");

// Create token instance
const token = new Token({
  name: "Community Token",
  symbol: "CT",
  chain: "base_sepolia",
  deployerPrivateKey: privateKey,
});

console.log("📋 Token Configuration:");
console.log(`  Name: Community Token`);
console.log(`  Symbol: CT`);
console.log(`  Chain: Base Sepolia (Chain ID: 84532)`);
console.log(`  Decimals: 6\n`);

// Step 1: Deploy token
console.log("📦 Step 1: Deploying token on Base Sepolia...");
console.log("  ⏳ This may take 10-30 seconds...");
const tokenAddress = await token.deployToken();
console.log(`  ✓ Token deployed at: ${tokenAddress}`);
console.log(
  `  🔗 View on BaseScan: https://sepolia.basescan.org/address/${tokenAddress}\n`
);

// Define users
const user1 = "discord:12345";
const user2 = "discord:6789";

// Get their Safe addresses (deterministic, not deployed yet)
const user1Address = token.getUserAddress("discord", "12345");
const user2Address = token.getUserAddress("discord", "6789");

console.log("👥 Users:");
console.log(`  User 1: ${user1}`);
console.log(`    Safe address: ${user1Address}`);
console.log(`    🔗 https://sepolia.basescan.org/address/${user1Address}`);
console.log(`  User 2: ${user2}`);
console.log(`    Safe address: ${user2Address}`);
console.log(`    🔗 https://sepolia.basescan.org/address/${user2Address}\n`);

// Step 2: Mint tokens to user1
console.log("💰 Step 2: Minting 10 tokens to user1 (discord:12345)...");
console.log("  ⏳ Waiting for confirmation...");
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
console.log("  ⏳ Waiting for confirmation (may take 10-20 seconds)...");
const transferHash = await token.transfer(user1, user2, 5);
console.log(`  ✓ Transfer successful`);
console.log(`  🔗 https://sepolia.basescan.org/tx/${transferHash}\n`);

// Check balances after transfer
const user1BalanceAfterTransfer = await token.getBalance(user1);
const user2BalanceAfterTransfer = await token.getBalance(user2);
console.log(
  `  ✓ User 1 balance: ${formatUnits(user1BalanceAfterTransfer, 6)} CT`
);
console.log(
  `  ✓ User 2 balance: ${formatUnits(user2BalanceAfterTransfer, 6)} CT\n`
);

// Check if Safes are deployed
const user1DeployedAfterTransfer = await token.isDeployed(user1);
const user2DeployedAfterTransfer = await token.isDeployed(user2);
console.log(`  ℹ User 1 Safe deployed: ${user1DeployedAfterTransfer}`);
console.log(`  ℹ User 2 Safe deployed: ${user2DeployedAfterTransfer}`);
console.log(
  `  ℹ Note: User 2's Safe is not deployed (can receive without Safe)\n`
);

// Step 4: Burn remaining tokens from user1
console.log("🔥 Step 4: Burning remaining 5 tokens from user1...");
console.log("  ⏳ Waiting for confirmation...");
await token.burnFrom(5, user1);
const user1BalanceAfterBurn = await token.getBalance(user1);
console.log(`  ✓ Burn successful`);
console.log(
  `  ✓ User 1 balance: ${formatUnits(user1BalanceAfterBurn, 6)} CT\n`
);

// Get final balance
const finalBalance = await getNativeBalance("base_sepolia", deployerAddress);
const finalBalanceEth = formatUnits(finalBalance, 18);
const gasSpent = balance - finalBalance;
const gasSpentEth = formatUnits(gasSpent, 18);

// Step 5: Display final summary
console.log("=========================================");
console.log("📊 Final Summary");
console.log("=========================================\n");

console.log("🪙 Token Information:");
console.log(`  Address: ${tokenAddress}`);
console.log(`  Name: Community Token`);
console.log(`  Symbol: CT`);
console.log(`  Decimals: 6`);
console.log(`  Network: Base Sepolia`);
console.log(
  `  🔗 BaseScan: https://sepolia.basescan.org/token/${tokenAddress}\n`
);

console.log("👥 Account Balances:");
console.log(`  User 1 (${user1}):`);
console.log(`    Address: ${user1Address}`);
console.log(`    Safe Deployed: ${user1DeployedAfterTransfer ? "✓" : "✗"}`);
console.log(`    Balance: ${formatUnits(user1BalanceAfterBurn, 6)} CT`);
console.log(`    🔗 https://sepolia.basescan.org/address/${user1Address}\n`);

console.log(`  User 2 (${user2}):`);
console.log(`    Address: ${user2Address}`);
console.log(`    Safe Deployed: ${user2DeployedAfterTransfer ? "✓" : "✗"}`);
console.log(`    Balance: ${formatUnits(user2BalanceAfterTransfer, 6)} CT`);
console.log(`    🔗 https://sepolia.basescan.org/address/${user2Address}\n`);

// Calculate total supply
const totalSupply = user1BalanceAfterBurn + user2BalanceAfterTransfer;
console.log("📈 Token Metrics:");
console.log(`  Total Supply: ${formatUnits(totalSupply, 6)} CT`);
console.log(`  Total Minted: 10 CT`);
console.log(`  Total Burned: 5 CT`);
console.log(`  Net Supply: ${formatUnits(totalSupply, 6)} CT\n`);

console.log("⛽ Gas Usage:");
console.log(`  Starting Balance: ${balanceEth} ETH`);
console.log(`  Final Balance: ${finalBalanceEth} ETH`);
console.log(`  Gas Spent: ${gasSpentEth} ETH\n`);

console.log("=========================================");
console.log("✅ Example completed successfully!");
console.log("=========================================\n");

console.log("💡 What happened:");
console.log("  1. Checked deployer balance on Base Sepolia");
console.log("  2. Deployed a new ERC20 token (Community Token)");
console.log("  3. Minted 10 tokens to discord:12345");
console.log("  4. Transferred 5 tokens to discord:6789");
console.log("     → This auto-deployed discord:12345's Safe wallet");
console.log("  5. Burned the remaining 5 tokens from discord:12345");
console.log(
  "  6. Final state: discord:6789 has 5 tokens, discord:12345 has 0\n"
);

console.log("🔗 Key Concepts:");
console.log("  • Safe wallets have deterministic addresses (CREATE2)");
console.log(
  "  • Safes are deployed automatically when needed (lazy deployment)"
);
console.log("  • All gas is paid by the deployer (centralized model)");
console.log("  • Users are identified by discord:id or email:address");
console.log("  • Transactions are publicly visible on BaseScan\n");

console.log("📚 Next Steps:");
console.log("  • View your transactions on BaseScan using the links above");
console.log("  • Try modifying this script to test different scenarios");
console.log("  • Deploy on Base Mainnet when ready (change chain to 'base')");
console.log("  • Read the full documentation in README.md\n");

console.log(
  "🎉 Congratulations! You've successfully used Token Factory on a real testnet!"
);
