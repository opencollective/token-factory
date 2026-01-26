/**
 * Localhost development helpers for token-factory
 *
 * Provides utilities for:
 * - Starting a local Hardhat node
 * - Deploying Safe contracts at canonical addresses
 * - Checking if required contracts are deployed
 */

import { spawn, ChildProcess } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http, Address } from "viem";
import { ChainConfig, RPC_URLS } from "./blockchain.js";

// Get the directory of this module
const moduleFilename = fileURLToPath(import.meta.url);
const moduleDir = dirname(moduleFilename);
const hardhatDir = join(moduleDir, "../../hardhat");

/**
 * Canonical Safe contract addresses (Safe v1.4.1)
 * These are the default addresses used by Safe on most production networks
 */
export const SAFE_CANONICAL_ADDRESSES = {
  SAFE_PROXY_FACTORY_ADDRESS: "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67" as Address,
  SAFE_SINGLETON_ADDRESS: "0x41675C099F32341bf84BFc5382aF534df5C7461a" as Address,
  SAFE_FALLBACK_HANDLER_ADDRESS: "0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99" as Address,
} as const;

/**
 * Check if the local Hardhat node is running
 */
export async function isLocalhostRunning(): Promise<boolean> {
  try {
    const response = await fetch(RPC_URLS.localhost, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_blockNumber",
        params: [],
      }),
    });
    const data = (await response.json()) as { error?: unknown };
    return !data.error;
  } catch {
    return false;
  }
}

/**
 * Check if Safe contracts are deployed at canonical addresses
 */
export async function areSafeContractsDeployed(): Promise<boolean> {
  const client = createPublicClient({
    chain: ChainConfig.localhost,
    transport: http(RPC_URLS.localhost),
  });

  try {
    const code = await client.getCode({
      address: SAFE_CANONICAL_ADDRESSES.SAFE_SINGLETON_ADDRESS,
    });
    return code !== undefined && code !== "0x" && code.length > 2;
  } catch {
    return false;
  }
}

/**
 * Get the addresses of deployed Safe contracts
 * Returns null if contracts are not deployed
 */
export async function getSafeContractAddresses(): Promise<{
  proxyFactory: Address;
  singleton: Address;
  fallbackHandler: Address;
} | null> {
  const deployed = await areSafeContractsDeployed();
  if (!deployed) {
    return null;
  }

  // Return canonical addresses (these are the ones we deploy with --canonical)
  return {
    proxyFactory: SAFE_CANONICAL_ADDRESSES.SAFE_PROXY_FACTORY_ADDRESS,
    singleton: SAFE_CANONICAL_ADDRESSES.SAFE_SINGLETON_ADDRESS,
    fallbackHandler: SAFE_CANONICAL_ADDRESSES.SAFE_FALLBACK_HANDLER_ADDRESS,
  };
}

/**
 * Deploy Safe contracts at canonical addresses using hardhat_setCode
 * This is fast and doesn't require a transaction, but only works on Hardhat
 */
export async function deploySafeContractsCanonical(): Promise<{
  proxyFactory: Address;
  singleton: Address;
  fallbackHandler: Address;
}> {
  const running = await isLocalhostRunning();
  if (!running) {
    throw new Error(
      "Localhost node is not running. Start it first with: npm run node (in hardhat directory)"
    );
  }

  // Import the deploy script dynamically
  // This runs the Hardhat script that uses hardhat_setCode
  const { execSync } = await import("node:child_process");

  try {
    execSync("npm run deploy-safe:canonical", {
      cwd: hardhatDir,
      stdio: "inherit",
    });
  } catch (err) {
    throw new Error(`Failed to deploy Safe contracts: ${err}`);
  }

  return {
    proxyFactory: SAFE_CANONICAL_ADDRESSES.SAFE_PROXY_FACTORY_ADDRESS,
    singleton: SAFE_CANONICAL_ADDRESSES.SAFE_SINGLETON_ADDRESS,
    fallbackHandler: SAFE_CANONICAL_ADDRESSES.SAFE_FALLBACK_HANDLER_ADDRESS,
  };
}

/**
 * Start a local Hardhat node
 * Returns a handle to stop the node
 */
export async function startLocalNode(): Promise<{
  stop: () => void;
  process: ChildProcess;
}> {
  // Check if already running
  if (await isLocalhostRunning()) {
    throw new Error(
      "Localhost node is already running on port 8545. Stop it first or use the existing node."
    );
  }

  const nodeProcess = spawn("npm", ["run", "node"], {
    cwd: hardhatDir,
    stdio: "pipe",
    shell: true,
  });

  // Wait for node to be ready
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Timeout waiting for Hardhat node to start"));
    }, 30000);

    const checkReady = async () => {
      if (await isLocalhostRunning()) {
        clearTimeout(timeout);
        resolve();
      } else {
        setTimeout(checkReady, 500);
      }
    };

    nodeProcess.on("error", (err) => {
      clearTimeout(timeout);
      reject(err);
    });

    nodeProcess.on("exit", (code) => {
      if (code !== 0 && code !== null) {
        clearTimeout(timeout);
        reject(new Error(`Hardhat node exited with code ${code}`));
      }
    });

    // Start checking after a brief delay
    setTimeout(checkReady, 1000);
  });

  return {
    stop: () => {
      nodeProcess.kill();
    },
    process: nodeProcess,
  };
}

/**
 * Start a local Hardhat node with Safe contracts deployed at canonical addresses
 * This is the recommended way to start a local node for testing
 */
export async function startLocalNodeWithSafe(): Promise<{
  stop: () => void;
  process: ChildProcess;
  safeAddresses: {
    proxyFactory: Address;
    singleton: Address;
    fallbackHandler: Address;
  };
}> {
  // Start the node
  const node = await startLocalNode();

  try {
    // Deploy Safe contracts
    const safeAddresses = await deploySafeContractsCanonical();

    return {
      ...node,
      safeAddresses,
    };
  } catch (err) {
    // If deployment fails, stop the node
    node.stop();
    throw err;
  }
}

/**
 * Ensure Safe contracts are available on localhost
 * If not deployed, deploys them at canonical addresses
 */
export async function ensureSafeContracts(): Promise<{
  proxyFactory: Address;
  singleton: Address;
  fallbackHandler: Address;
}> {
  const running = await isLocalhostRunning();
  if (!running) {
    throw new Error(
      "Localhost node is not running. Start it first with: npm run node (in hardhat directory)"
    );
  }

  const existing = await getSafeContractAddresses();
  if (existing) {
    return existing;
  }

  return await deploySafeContractsCanonical();
}
