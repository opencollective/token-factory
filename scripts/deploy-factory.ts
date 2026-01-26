#!/usr/bin/env -S deno run --allow-all

/**
 * Deploy BurnableTokenFactory to a mainnet chain
 *
 * Usage:
 *   DEPLOYER_PRIVATE_KEY=0x... deno run --allow-all scripts/deploy-factory.ts gnosis
 *   DEPLOYER_PRIVATE_KEY=0x... deno run --allow-all scripts/deploy-factory.ts base
 *
 * After deployment, update the DEFAULT_FACTORY_ADDRESSES in src/lib/factory.ts
 */

import { createWalletClient, createPublicClient, http, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { gnosis, base, celo, polygon } from "viem/chains";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SUPPORTED_CHAINS = {
  gnosis: {
    chain: gnosis,
    rpc: "https://rpc.gnosischain.com",
    explorer: "https://gnosisscan.io",
  },
  base: {
    chain: base,
    rpc: "https://mainnet.base.org",
    explorer: "https://basescan.org",
  },
  celo: {
    chain: celo,
    rpc: "https://celo-json-rpc.stakely.io",
    explorer: "https://celoscan.io",
  },
  polygon: {
    chain: polygon,
    rpc: "https://polygon.llamarpc.com",
    explorer: "https://polygonscan.com",
  },
} as const;

type SupportedChain = keyof typeof SUPPORTED_CHAINS;

async function main() {
  const chainArg = Deno.args[0] as SupportedChain;

  if (!chainArg || !SUPPORTED_CHAINS[chainArg]) {
    console.error("Usage: DEPLOYER_PRIVATE_KEY=0x... deno run --allow-all scripts/deploy-factory.ts <chain>");
    console.error("");
    console.error("Supported chains:", Object.keys(SUPPORTED_CHAINS).join(", "));
    Deno.exit(1);
  }

  const privateKey = Deno.env.get("DEPLOYER_PRIVATE_KEY") as `0x${string}` | undefined;
  if (!privateKey) {
    console.error("Error: DEPLOYER_PRIVATE_KEY environment variable is required");
    Deno.exit(1);
  }

  const { chain, rpc, explorer } = SUPPORTED_CHAINS[chainArg];
  const account = privateKeyToAccount(privateKey);

  console.log(`\nDeploying BurnableTokenFactory to ${chainArg}...`);
  console.log(`Deployer address: ${account.address}`);

  // Create clients
  const publicClient = createPublicClient({
    chain,
    transport: http(rpc),
  });

  const walletClient = createWalletClient({
    account,
    chain,
    transport: http(rpc),
  });

  // Check balance
  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`Balance: ${formatEther(balance)} ${chain.nativeCurrency.symbol}`);

  if (balance === 0n) {
    console.error(`\nError: Deployer has no ${chain.nativeCurrency.symbol}. Please fund the wallet first.`);
    Deno.exit(1);
  }

  // Load BurnableTokenFactory artifact
  const artifactPath = join(
    Deno.cwd(),
    "hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json"
  );

  let artifactData: string;
  try {
    artifactData = readFileSync(artifactPath, "utf-8");
  } catch {
    console.error("\nError: Could not find BurnableTokenFactory artifact.");
    console.error("Please run: cd hardhat && npm run compile");
    Deno.exit(1);
  }

  const factoryArtifact = JSON.parse(artifactData);

  // Deploy the factory
  console.log("\nDeploying...");

  const hash = await walletClient.deployContract({
    abi: factoryArtifact.abi,
    account,
    chain,
    bytecode: factoryArtifact.bytecode as `0x${string}`,
    args: [],
  });

  console.log(`Transaction hash: ${hash}`);
  console.log(`Waiting for confirmation...`);

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const factoryAddress = receipt.contractAddress;

  if (!factoryAddress) {
    console.error("\nError: Deployment failed - no address returned");
    Deno.exit(1);
  }

  console.log(`\n${"=".repeat(60)}`);
  console.log(`BurnableTokenFactory deployed successfully!`);
  console.log(`${"=".repeat(60)}`);
  console.log(`\nChain:    ${chainArg}`);
  console.log(`Address:  ${factoryAddress}`);
  console.log(`Explorer: ${explorer}/address/${factoryAddress}`);
  console.log(`\nUpdate src/lib/factory.ts DEFAULT_FACTORY_ADDRESSES with:`);
  console.log(`  ${chainArg}: "${factoryAddress}",`);
  console.log(`\nOr set environment variable:`);
  console.log(`  BURNABLE_TOKEN_FACTORY_ADDRESS_${chainArg.toUpperCase()}=${factoryAddress}`);
}

main().catch((error) => {
  console.error("Deployment failed:", error.message);
  Deno.exit(1);
});
