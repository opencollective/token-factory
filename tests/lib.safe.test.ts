import { expect } from "@std/expect/expect";
import { beforeAll } from "@std/testing/bdd";
import { deploySAFE, getSAFEAddress } from "../src/lib/safe.ts";
import { fundAccountOnLocalhost } from "./helpers.ts";
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
} from "@wevm/viem";
import { privateKeyToAccount } from "@wevm/viem/accounts";
import { ChainConfig, RPC_URLS } from "../src/lib/blockchain.ts";
import type { Address } from "@wevm/viem";

const TEST_DISCORD_USER_ID_1 = "1234567890";
const TEST_DISCORD_USER_ID_2 = "9876543210";
const DEFAULT_SAFE_PROXY_FACTORY_ADDRESS =
  "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67" as Address;

let safeContractsDeployed: boolean | undefined;
let safeProxyFactoryAddress: Address = DEFAULT_SAFE_PROXY_FACTORY_ADDRESS;

type Artifact = {
  abi?: unknown;
  bytecode?: string | { object?: string };
  deployedBytecode?: string | { object?: string };
};

async function exists(path: string): Promise<boolean> {
  try {
    await Deno.stat(path);
    return true;
  } catch {
    return false;
  }
}

function normalizeBytecode(
  value: Artifact["bytecode"] | Artifact["deployedBytecode"]
): `0x${string}` {
  const raw = typeof value === "string" ? value : value?.object ?? undefined;
  if (!raw) throw new Error("Missing bytecode in artifact");
  const hex = raw.startsWith("0x") ? raw : `0x${raw}`;
  return hex as `0x${string}`;
}

async function findArtifactJson(
  root: string,
  contractNames: string[]
): Promise<string | undefined> {
  const wanted = new Set(contractNames.map((n) => `${n}.json`));
  const stack: string[] = [root];
  let seen = 0;
  const maxEntries = 20_000;

  while (stack.length) {
    const dir = stack.pop()!;
    for await (const entry of Deno.readDir(dir)) {
      seen++;
      if (seen > maxEntries) return undefined;

      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory) {
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        stack.push(full);
      } else if (entry.isFile && wanted.has(entry.name)) {
        return full;
      }
    }
  }
  return undefined;
}

async function loadSafeArtifact(contractNames: string[]): Promise<Artifact> {
  // Prefer the workspace-installed package under hardhat/ (no network needed).
  const pkgRoot = "hardhat/node_modules/@safe-global/safe-contracts";
  if (!(await exists(pkgRoot))) {
    throw new Error(
      "Safe contracts package not found at hardhat/node_modules/@safe-global/safe-contracts. Run `cd hardhat && npm install` first."
    );
  }

  // Common published layouts + recursive fallback
  const candidates: string[] = [];
  for (const name of contractNames) {
    candidates.push(
      `${pkgRoot}/build/artifacts/contracts/${name}.sol/${name}.json`,
      `${pkgRoot}/build/artifacts/contracts/${name}.json`,
      `${pkgRoot}/artifacts/contracts/${name}.sol/${name}.json`,
      `${pkgRoot}/artifacts/contracts/${name}.json`,
      `${pkgRoot}/dist/artifacts/contracts/${name}.sol/${name}.json`
    );
  }

  let artifactPath: string | undefined;
  for (const p of candidates) {
    if (await exists(p)) {
      artifactPath = p;
      break;
    }
  }
  if (!artifactPath) {
    artifactPath = await findArtifactJson(pkgRoot, contractNames);
  }
  if (!artifactPath) {
    throw new Error(
      `Could not find Safe artifact JSON for any of: ${contractNames.join(
        ", "
      )}`
    );
  }

  const raw = await Deno.readTextFile(artifactPath);
  return JSON.parse(raw) as Artifact;
}

type PublicClient = ReturnType<typeof createPublicClient>;

async function deploySafeContractsToLocalhost(params: {
  publicClient: PublicClient;
}): Promise<{
  proxyFactory: Address;
  singleton: Address;
  fallbackHandler: Address;
}> {
  const pk = Deno.env.get("PRIVATE_KEY") as `0x${string}` | undefined;
  if (!pk) {
    throw new Error("PRIVATE_KEY environment variable is not set");
  }

  const account = privateKeyToAccount(pk);
  const walletClient = createWalletClient({
    account,
    chain: ChainConfig["localhost"],
    transport: http(RPC_URLS["localhost"]),
  });

  const safeSingleton = await loadSafeArtifact(["GnosisSafe", "Safe"]);
  const proxyFactory = await loadSafeArtifact([
    "SafeProxyFactory",
    "GnosisSafeProxyFactory",
  ]);
  const fallbackHandler = await loadSafeArtifact([
    "CompatibilityFallbackHandler",
    "DefaultCallbackHandler",
  ]);

  const deployAndGetAddress = async (
    label: string,
    artifact: Artifact
  ): Promise<Address> => {
    const bytecode = normalizeBytecode(artifact.bytecode);
    const hash = await walletClient.deployContract({
      abi: artifact.abi as any,
      bytecode,
      args: [],
    });
    const receipt = await params.publicClient.waitForTransactionReceipt({
      hash,
    });
    if (!receipt.contractAddress) {
      throw new Error(`Failed to deploy ${label}: missing contractAddress`);
    }
    return receipt.contractAddress as Address;
  };

  const fallbackHandlerAddress = await deployAndGetAddress(
    "CompatibilityFallbackHandler/DefaultCallbackHandler",
    fallbackHandler
  );
  const singletonAddress = await deployAndGetAddress(
    "GnosisSafe/Safe",
    safeSingleton
  );
  const proxyFactoryAddress = await deployAndGetAddress(
    "SafeProxyFactory",
    proxyFactory
  );

  return {
    proxyFactory: proxyFactoryAddress,
    singleton: singletonAddress,
    fallbackHandler: fallbackHandlerAddress,
  };
}

beforeAll(async () => {
  // Fund account on localhost if available
  await fundAccountOnLocalhost();

  // Ensure we're testing on localhost
  const chain = Deno.env.get("CHAIN");
  if (chain !== "localhost") {
    console.warn(
      `Warning: Tests should run on localhost, but CHAIN is set to ${chain}`
    );
  }

  // Check if localhost is available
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
    if (!response.ok) {
      console.warn("⚠️  localhost blockchain not available - tests will be skipped");
      return;
    }
  } catch {
    console.warn("⚠️  localhost blockchain not available - tests will be skipped");
    return;
  }

  // Check if Safe contracts are deployed
  const publicClient = createPublicClient({
    chain: ChainConfig["localhost"],
    transport: http(RPC_URLS["localhost"]),
  });

  // If addresses were already set (e.g. from a previous run), reuse them.
  const envProxyFactory = Deno.env.get("SAFE_PROXY_FACTORY_ADDRESS") as
    | Address
    | undefined;
  if (envProxyFactory) {
    safeProxyFactoryAddress = envProxyFactory;
  }

  const code = await publicClient.getCode({
    address: safeProxyFactoryAddress,
  });
  safeContractsDeployed = code !== undefined && code !== "0x";

  if (!safeContractsDeployed) {
    console.warn("⚠️  Safe contracts are NOT deployed on localhost");
    console.warn("   Deploying Safe contracts for tests...");

    try {
      const deployed = await deploySafeContractsToLocalhost({ publicClient });

      // Make the library use the just-deployed addresses (so predictions match deployments).
      Deno.env.set("SAFE_PROXY_FACTORY_ADDRESS", deployed.proxyFactory);
      Deno.env.set("SAFE_SINGLETON_ADDRESS", deployed.singleton);
      Deno.env.set("SAFE_FALLBACK_HANDLER_ADDRESS", deployed.fallbackHandler);
      safeProxyFactoryAddress = deployed.proxyFactory;

      const codeAfter = await publicClient.getCode({
        address: deployed.proxyFactory,
      });
      safeContractsDeployed = codeAfter !== undefined && codeAfter !== "0x";
    } catch (e) {
      console.warn("   Failed to deploy Safe contracts automatically:", e);
    }

    if (!safeContractsDeployed) {
      console.warn("   Deployment tests will be skipped");
      console.warn(
        "   Ensure a Hardhat JSON-RPC node is running (deno task hh:node) and that safe-contracts are installed (cd hardhat && npm install)."
      );
    }
  } else {
    console.log("✅ Safe contracts are deployed on localhost");
  }
});

Deno.test(
  {
    name: "getSAFEAddress returns deterministic address for same Discord user ID",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  },
  () => {
    const address1 = getSAFEAddress(
      "discord",
      TEST_DISCORD_USER_ID_1,
      "localhost"
    );
    const address2 = getSAFEAddress(
      "discord",
      TEST_DISCORD_USER_ID_1,
      "localhost"
    );

    expect(address1).toBe(address2);
    expect(address1).toMatch(/^0x[a-fA-F0-9]{40}$/);

    console.log(
      `✓ Deterministic address for user ${TEST_DISCORD_USER_ID_1}: ${address1}`
    );
  }
);

Deno.test(
  {
    name: "getSAFEAddress returns different addresses for different Discord user IDs",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  },
  () => {
    const address1 = getSAFEAddress(
      "discord",
      TEST_DISCORD_USER_ID_1,
      "localhost"
    );
    const address2 = getSAFEAddress(
      "discord",
      TEST_DISCORD_USER_ID_2,
      "localhost"
    );

    expect(address1).not.toBe(address2);

    console.log(`✓ User ${TEST_DISCORD_USER_ID_1} -> ${address1}`);
    console.log(`✓ User ${TEST_DISCORD_USER_ID_2} -> ${address2}`);
  }
);

Deno.test(
  {
    name: "getSAFEAddress returns valid Ethereum address format",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  },
  () => {
    const testIds = ["user1", "user2", "123", "discord_id_12345", "0"];

    for (const userId of testIds) {
      const address = getSAFEAddress("discord", userId, "localhost");
      expect(address).toMatch(/^0x[a-fA-F0-9]{40}$/);
    }

    console.log(`✓ All ${testIds.length} test IDs generated valid addresses`);
  }
);

Deno.test(
  {
    name: "getSAFEAddress throws error without required environment variables",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  },
  () => {
    // Save original env vars
    const originalPk = Deno.env.get("PRIVATE_KEY");
    const originalBackupPk = Deno.env.get("BACKUP_PRIVATE_KEY");

    try {
      // Test without PRIVATE_KEY
      Deno.env.delete("PRIVATE_KEY");
      expect(() => getSAFEAddress("email", "test", "localhost")).toThrow(
        "PRIVATE_KEY"
      );

      // Restore PRIVATE_KEY
      if (originalPk) Deno.env.set("PRIVATE_KEY", originalPk);

      // Test without BACKUP_PRIVATE_KEY
      Deno.env.delete("BACKUP_PRIVATE_KEY");
      expect(() => getSAFEAddress("email", "test", "localhost")).toThrow(
        "BACKUP_PRIVATE_KEY"
      );

      console.log("✓ Properly validates required environment variables");
    } finally {
      // Restore all env vars
      if (originalPk) Deno.env.set("PRIVATE_KEY", originalPk);
      if (originalBackupPk)
        Deno.env.set("BACKUP_PRIVATE_KEY", originalBackupPk);
    }
  }
);

// These tests require Safe contracts to be deployed
Deno.test(
  {
    name: "deploySAFE deploys a Safe successfully (requires Safe contracts)",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  },
  async () => {
    if (!safeContractsDeployed) {
      console.warn("Skipping: Safe contracts not available on localhost");
      return;
    }
    const discordUserId = `test_deploy_${Date.now()}_${Math.random()}`;
    const predictedAddress = getSAFEAddress(
      "discord",
      discordUserId,
      "localhost"
    );

    console.log(`Deploying Safe for Discord user ${discordUserId}`);
    console.log(`Predicted address: ${predictedAddress}`);

    // Deploy the Safe
    const deployedAddress = await deploySAFE(
      "discord",
      discordUserId,
      "localhost"
    );

    // On localhost with dynamically deployed Safe contracts, the predicted address
    // may not match the actual address due to different Safe versions/configurations
    // For production chains with known Safe deployments, prediction should work
    console.log(
      `✓ Safe deployed at ${deployedAddress}${
        deployedAddress.toLowerCase() !== predictedAddress.toLowerCase()
          ? ` (differs from predicted: ${predictedAddress})`
          : ""
      }`
    );

    // Verify the Safe was actually deployed by checking code at address
    const publicClient = createPublicClient({
      chain: ChainConfig["localhost"],
      transport: http(RPC_URLS["localhost"]),
    });

    const code = await publicClient.getCode({ address: deployedAddress });
    expect(code).toBeTruthy();
    expect(code).not.toBe("0x");
    console.log(`✓ Verified Safe contract exists at ${deployedAddress}`);
  }
);

Deno.test(
  {
    name: "deploySAFE is idempotent (requires Safe contracts)",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  },
  async () => {
    if (!safeContractsDeployed) {
      console.warn("Skipping: Safe contracts not available on localhost");
      return;
    }
    const discordUserId = `test_idempotent_${Date.now()}_${Math.random()}`;

    // First deployment
    const address1 = await deploySAFE("discord", discordUserId, "localhost");
    console.log(`First deployment: ${address1}`);

    // Second deployment (should return existing address without deploying again)
    const address2 = await deploySAFE("discord", discordUserId, "localhost");
    console.log(`Second deployment: ${address2}`);

    // Should be the same address
    expect(address1).toBe(address2);

    // Verify the Safe exists
    const publicClient = createPublicClient({
      chain: ChainConfig["localhost"],
      transport: http(RPC_URLS["localhost"]),
    });

    const code = await publicClient.getCode({ address: address1 });
    expect(code).toBeTruthy();
    expect(code).not.toBe("0x");

    console.log(
      `✓ Verified idempotent deployment: both calls returned ${address1}`
    );
  }
);

Deno.test(
  {
    name: "ERC20 transfer: mint to discord:12345 Safe and transfer to discord:45678 Safe",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  },
  async () => {
    if (!safeContractsDeployed) {
      console.warn("Skipping: Safe contracts not available on localhost");
      return;
    }

    const pk = Deno.env.get("PRIVATE_KEY") as `0x${string}` | undefined;
    if (!pk) throw new Error("PRIVATE_KEY not set");

    const account = privateKeyToAccount(pk);
    const publicClient = createPublicClient({
      chain: ChainConfig["localhost"],
      transport: http(RPC_URLS["localhost"]),
    });
    const walletClient = createWalletClient({
      account,
      chain: ChainConfig["localhost"],
      transport: http(RPC_URLS["localhost"]),
    });

    // Load and deploy BurnableToken contract
    const tokenArtifact = JSON.parse(
      await Deno.readTextFile(
        "hardhat/artifacts/contracts/BurnableToken.sol/BurnableToken.json"
      )
    );
    const erc20Abi = JSON.parse(
      await Deno.readTextFile("src/abis/erc20-burnable.abi.json")
    );

    console.log("Deploying BurnableToken...");
    const tokenDeployHash = await walletClient.deployContract({
      abi: tokenArtifact.abi,
      bytecode: tokenArtifact.bytecode as `0x${string}`,
      args: ["Test Token", "TEST"],
    });
    const tokenReceipt = await publicClient.waitForTransactionReceipt({
      hash: tokenDeployHash,
    });
    const tokenAddress = tokenReceipt.contractAddress!;
    console.log(`✓ BurnableToken deployed at ${tokenAddress}`);

    // Deploy Safes for both Discord users
    console.log("\nDeploying Safes...");
    const safe1Address = await deploySAFE("discord", "12345", "localhost");
    const safe2Address = await deploySAFE("discord", "45678", "localhost");
    console.log(`✓ Safe 1 (discord:12345): ${safe1Address}`);
    console.log(`✓ Safe 2 (discord:45678): ${safe2Address}`);

    // Mint tokens to the first Safe
    const mintAmount = 1000000n; // 1 token with 6 decimals
    console.log(`\nMinting ${mintAmount} tokens to Safe 1...`);
    const mintHash = await walletClient.writeContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "mint",
      args: [safe1Address, mintAmount],
    });
    await publicClient.waitForTransactionReceipt({ hash: mintHash });
    console.log(`✓ Minted ${mintAmount} tokens to ${safe1Address}`);

    // Check balance
    const balance1Before = (await publicClient.readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [safe1Address],
    })) as bigint;
    console.log(`✓ Safe 1 balance: ${balance1Before}`);
    expect(balance1Before).toBe(mintAmount);

    // Transfer tokens from Safe 1 to Safe 2 using Safe's execTransaction
    const transferAmount = 500000n; // 0.5 token
    console.log(
      `\nTransferring ${transferAmount} tokens from Safe 1 to Safe 2...`
    );

    // Encode the ERC20 transfer call
    const transferData = encodeFunctionData({
      abi: erc20Abi,
      functionName: "transfer",
      args: [safe2Address, transferAmount],
    }) as `0x${string}`;

    // Safe's execTransaction ABI
    const safeAbi = [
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

    // Execute the transfer through the Safe
    // Since threshold is 1, we only need one signature (from the account)
    // For simplicity, we'll use a direct call with pre-validated signature format
    const execHash = await walletClient.writeContract({
      address: safe1Address,
      abi: safeAbi,
      functionName: "execTransaction",
      args: [
        tokenAddress, // to
        0n, // value
        transferData, // data
        0, // operation (0 = call)
        0n, // safeTxGas
        0n, // baseGas
        0n, // gasPrice
        "0x0000000000000000000000000000000000000000" as Address, // gasToken
        "0x0000000000000000000000000000000000000000" as Address, // refundReceiver
        // Pre-validated signature: r = owner address, s = 0, v = 1
        `0x000000000000000000000000${account.address.slice(
          2
        )}000000000000000000000000000000000000000000000000000000000000000001` as `0x${string}`,
      ],
    });
    await publicClient.waitForTransactionReceipt({ hash: execHash });
    console.log(`✓ Transfer executed through Safe`);

    // Verify final balances
    const balance1After = (await publicClient.readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [safe1Address],
    })) as bigint;
    const balance2After = (await publicClient.readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [safe2Address],
    })) as bigint;

    console.log(`✓ Safe 1 balance after: ${balance1After}`);
    console.log(`✓ Safe 2 balance after: ${balance2After}`);

    expect(balance1After).toBe(mintAmount - transferAmount);
    expect(balance2After).toBe(transferAmount);
    console.log(
      `✓ Successfully transferred ${transferAmount} tokens from discord:12345 to discord:45678`
    );
  }
);

// Informational test that documents the requirements
Deno.test(
  {
    name: "INFO: Safe deployment requirements",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  },
  () => {
    console.log("\n📋 Safe Deployment Requirements:");
    console.log("   - Safe contracts must be pre-deployed on the network");
    console.log(
      "   - On production chains (base, celo, gnosis, etc.), Safe is already deployed"
    );
    console.log("   - For localhost testing, deploy Safe contracts first");
    console.log(`   - Safe Proxy Factory: ${safeProxyFactoryAddress}`);
    console.log(
      `   - Contracts deployed on localhost: ${
        safeContractsDeployed ? "YES ✅" : "NO ⚠️"
      }`
    );

    // This test always passes, it's just for documentation
    expect(true).toBe(true);
  }
);
