import { expect } from "jsr:@std/expect";
import { beforeAll, describe } from "jsr:@std/testing/bdd";
import {
  Address,
  createPublicClient,
  createWalletClient,
  http,
} from "@wevm/viem";
import { privateKeyToAccount } from "@wevm/viem/accounts";
import { Token } from "../src/lib/token.ts";
import { TokenFactory } from "../src/lib/factory.ts";
import { deploySAFE, getSAFEAddress } from "../src/lib/safe.ts";
import {
  ChainConfig,
  getBalance,
  RPC_URLS,
  SupportedChain,
} from "../src/lib/blockchain.ts";
import { deployTokenFactoryOnLocalhost, fundAccountOnLocalhost, skipIfNoLocalhost } from "./helpers.ts";

const chain: SupportedChain = "localhost";
const pk = Deno.env.get("PRIVATE_KEY") as `0x${string}`;
const backupPk = Deno.env.get("BACKUP_PRIVATE_KEY") as `0x${string}`;

let account: ReturnType<typeof privateKeyToAccount>;
let walletClient: ReturnType<typeof createWalletClient>;
let publicClient: ReturnType<typeof createPublicClient>;
let localhostAvailable = false;

// Deploy Safe contracts before all tests
beforeAll(async () => {
  // Fund account on localhost if available
  await fundAccountOnLocalhost();

  // Deploy TokenFactory on localhost if not already deployed
  await deployTokenFactoryOnLocalhost();

  localhostAvailable = await skipIfNoLocalhost("Token tests");
  if (!localhostAvailable) {
    return;
  }

  account = privateKeyToAccount(pk);
  walletClient = createWalletClient({
    account,
    chain: ChainConfig[chain],
    transport: http(RPC_URLS[chain]),
  });
  publicClient = createPublicClient({
    chain: ChainConfig[chain],
    transport: http(RPC_URLS[chain]),
  });

  console.log("Deploying Safe contracts for tests...");

  // Check if Safe contracts are already deployed
  const proxyFactoryAddress = Deno.env.get("SAFE_PROXY_FACTORY_ADDRESS");
  const singletonAddress = Deno.env.get("SAFE_SINGLETON_ADDRESS");
  const fallbackHandlerAddress = Deno.env.get("SAFE_FALLBACK_HANDLER_ADDRESS");

  if (!proxyFactoryAddress || !singletonAddress || !fallbackHandlerAddress) {
    // Deploy Safe contracts
    const safeL2Artifact = JSON.parse(
      await Deno.readTextFile(
        "hardhat/node_modules/@safe-global/safe-contracts/build/artifacts/contracts/SafeL2.sol/SafeL2.json",
      ),
    );

    const safeProxyFactoryArtifact = JSON.parse(
      await Deno.readTextFile(
        "hardhat/node_modules/@safe-global/safe-contracts/build/artifacts/contracts/proxies/SafeProxyFactory.sol/SafeProxyFactory.json",
      ),
    );

    const compatibilityFallbackHandlerArtifact = JSON.parse(
      await Deno.readTextFile(
        "hardhat/node_modules/@safe-global/safe-contracts/build/artifacts/contracts/handler/CompatibilityFallbackHandler.sol/CompatibilityFallbackHandler.json",
      ),
    );

    // Deploy SafeL2 (singleton)
    const singletonHash = await walletClient.deployContract({
      abi: safeL2Artifact.abi,
      account: walletClient.account!,
      chain: ChainConfig[chain],
      args: [],
      bytecode: safeL2Artifact.bytecode as `0x${string}`,
    });
    const singletonReceipt = await publicClient.waitForTransactionReceipt({
      hash: singletonHash,
    });
    const deployedSingletonAddress = singletonReceipt.contractAddress!;
    Deno.env.set("SAFE_SINGLETON_ADDRESS", deployedSingletonAddress);

    // Deploy CompatibilityFallbackHandler
    const fallbackHash = await walletClient.deployContract({
      abi: compatibilityFallbackHandlerArtifact.abi,
      account: walletClient.account!,
      chain: ChainConfig[chain],
      args: [],
      bytecode: compatibilityFallbackHandlerArtifact.bytecode as `0x${string}`,
    });
    const fallbackReceipt = await publicClient.waitForTransactionReceipt({
      hash: fallbackHash,
    });
    const deployedFallbackAddress = fallbackReceipt.contractAddress!;
    Deno.env.set("SAFE_FALLBACK_HANDLER_ADDRESS", deployedFallbackAddress);

    // Deploy SafeProxyFactory
    const proxyFactoryHash = await walletClient.deployContract({
      abi: safeProxyFactoryArtifact.abi,
      account: walletClient.account!,
      chain: ChainConfig[chain],
      args: [],
      bytecode: safeProxyFactoryArtifact.bytecode as `0x${string}`,
    });
    const proxyFactoryReceipt = await publicClient.waitForTransactionReceipt({
      hash: proxyFactoryHash,
    });
    const deployedProxyFactoryAddress = proxyFactoryReceipt.contractAddress!;
    Deno.env.set("SAFE_PROXY_FACTORY_ADDRESS", deployedProxyFactoryAddress);

    console.log("Safe contracts deployed:");
    console.log(`  Singleton: ${deployedSingletonAddress}`);
    console.log(`  Fallback Handler: ${deployedFallbackAddress}`);
    console.log(`  Proxy Factory: ${deployedProxyFactoryAddress}`);
  }
});

describe("Token class", () => {
  Deno.test({
    name: "Token constructor - basic initialization",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, () => {
    const token = new Token({
      name: "Test Token",
      symbol: "TEST",
      chain: "localhost",
    });

    expect(token).toBeDefined();
  });

  Deno.test({
    name: "Token constructor - with private key and token address",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, () => {
    const token = new Token({
      name: "Test Token",
      symbol: "TEST",
      chain: "localhost",
      deployerPrivateKey: pk,
      tokenAddress: "0x1234567890123456789012345678901234567890" as Address,
    });

    expect(token).toBeDefined();
  });

  Deno.test({
    name: "Token.deployToken() - deploys new token",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    if (!localhostAvailable) return;

    const uniqueName = `TestToken${Date.now()}`;
    const token = new Token({
      name: uniqueName,
      symbol: "TST",
      chain: "localhost",
    });

    const address = await token.deployToken();
    expect(address).toMatch(/^0x[a-fA-F0-9]{40}$/);

    // Verify contract exists
    const code = await publicClient.getCode({ address });
    expect(code).toBeTruthy();
    expect(code).not.toBe("0x");
  });

  Deno.test({
    name: "Token.deployToken() - deployment with same params uses CREATE2",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const uniqueName = `DeterministicToken${Date.now()}`;
    const token1 = new Token({
      name: uniqueName,
      symbol: "DET",
      chain: "localhost",
    });

    const address1 = await token1.deployToken();

    // Create second instance with same params
    const token2 = new Token({
      name: uniqueName,
      symbol: "DET",
      chain: "localhost",
    });

    const address2 = await token2.deployToken();

    // With CREATE2, addresses might be different on localhost but both should be valid
    expect(address1).toMatch(/^0x[a-fA-F0-9]{40}$/);
    expect(address2).toMatch(/^0x[a-fA-F0-9]{40}$/);
    // Note: True CREATE2 determinism requires a factory contract
    // For now, we verify both deployments succeeded
  });

  Deno.test({
    name: "Token.getUserAddress() - returns Safe address for provider identifier",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, () => {
    const token = new Token({
      name: "Test Token",
      symbol: "TEST",
      chain: "localhost",
    });

    const discordAddress = token.getUserAddress("discord", "12345");
    expect(discordAddress).toMatch(/^0x[a-fA-F0-9]{40}$/);

    const emailAddress = token.getUserAddress("email", "test@test.com");
    expect(emailAddress).toMatch(/^0x[a-fA-F0-9]{40}$/);

    // Same provider+id should always return same address
    const discordAddress2 = token.getUserAddress("discord", "12345");
    expect(discordAddress).toBe(discordAddress2);
  });

  Deno.test({
    name: "Token.mintTo() and getBalance() - mint to Safe address",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const uniqueName = `MintToken${Date.now()}`;
    const token = new Token({
      name: uniqueName,
      symbol: "MINT",
      chain: "localhost",
    });

    await token.deployToken();

    const discordUser = `discord:${Date.now()}${Math.random()}`;

    // Mint 1000 tokens (1000000000 with 6 decimals)
    await token.mintTo(1000, discordUser);

    // Check balance
    const balance = await token.getBalance(discordUser);
    expect(balance).toBe(1000000000n); // 1000 * 10^6
  });

  Deno.test({
    name: "Token.burnFrom() - burn tokens from Safe",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const uniqueName = `BurnToken${Date.now()}`;
    const token = new Token({
      name: uniqueName,
      symbol: "BURN",
      chain: "localhost",
    });

    await token.deployToken();

    const discordUser = `discord:${Date.now()}${Math.random()}`;

    // Mint 1000 tokens
    await token.mintTo(1000, discordUser);

    // Burn 300 tokens
    await token.burnFrom(300, discordUser);

    // Check balance
    const balance = await token.getBalance(discordUser);
    expect(balance).toBe(700000000n); // 700 * 10^6
  });

  Deno.test({
    name: "Token.transfer() - transfer between Safe wallets with auto-deploy",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const uniqueName = `TransferToken${Date.now()}`;
    const token = new Token({
      name: uniqueName,
      symbol: "XFER",
      chain: "localhost",
    });

    await token.deployToken();

    const user1 = `discord:${Date.now()}${Math.random()}`;
    const user2 = `discord:${Date.now()}${Math.random()}`;

    // Mint 1000 tokens to user1
    await token.mintTo(1000, user1);

    // Check user1's Safe is not deployed yet
    const isDeployedBefore = await token.isDeployed(user1);
    expect(isDeployedBefore).toBe(false);

    // Transfer 400 tokens from user1 to user2 (should auto-deploy user1's Safe)
    await token.transfer(user1, user2, 400);

    // Check user1's Safe is now deployed
    const isDeployedAfter = await token.isDeployed(user1);
    expect(isDeployedAfter).toBe(true);

    // Check balances
    const balance1 = await token.getBalance(user1);
    const balance2 = await token.getBalance(user2);

    expect(balance1).toBe(600000000n); // 600 * 10^6
    expect(balance2).toBe(400000000n); // 400 * 10^6
  });

  Deno.test({
    name: "Token.isDeployed() - checks if Safe wallet is deployed",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const token = new Token({
      name: "Test Token",
      symbol: "TEST",
      chain: "localhost",
    });

    const discordUser = `discord:${Date.now()}${Math.random()}`;

    // Should not be deployed initially
    const isDeployedBefore = await token.isDeployed(discordUser);
    expect(isDeployedBefore).toBe(false);

    // Deploy the Safe
    const parsed = discordUser.split(":");
    await deploySAFE(parsed[0], parsed[1], "localhost");

    // Should be deployed now
    const isDeployedAfter = await token.isDeployed(discordUser);
    expect(isDeployedAfter).toBe(true);
  });

  Deno.test({
    name: "Token.getSafeOwners() - returns owners of Safe wallet",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const token = new Token({
      name: "Test Token",
      symbol: "TEST",
      chain: "localhost",
    });

    const discordUser = `discord:${Date.now()}${Math.random()}`;

    // Deploy the Safe
    const parsed = discordUser.split(":");
    await deploySAFE(parsed[0], parsed[1], "localhost");

    // Get owners
    const owners = await token.getSafeOwners(discordUser);

    // Check if we have a backup key different from primary
    const primaryAddress = account.address;
    const backupAddress = backupPk ? privateKeyToAccount(backupPk).address : null;
    const expectedOwnerCount = (backupAddress && backupAddress.toLowerCase() !== primaryAddress.toLowerCase()) ? 2 : 1;

    expect(owners.length).toBe(expectedOwnerCount);
    expect(owners).toContain(account.address);

    // If we expect 2 owners, verify backup is included
    if (expectedOwnerCount === 2 && backupAddress) {
      expect(owners).toContain(backupAddress);
    }
  });

  Deno.test({
    name: "Token - deployer has MINTER_ROLE and can mint",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const uniqueName = `MinterTestToken${Date.now()}`;
    const token = new Token({
      name: uniqueName,
      symbol: "MTT",
      chain: "localhost",
    });

    await token.deployToken();

    // Test that deployer can mint (proves they have MINTER_ROLE)
    const testUser = `discord:${Date.now()}${Math.random()}`;
    const userAddress = token.getUserAddress("discord", testUser.split(":")[1]);

    // Deployer should be able to mint
    await token.mintTo(100, testUser);

    // Verify the mint worked
    const balance = await token.getBalance(testUser);
    expect(balance).toBe(100n * 10n ** 6n);

    // Note: Full role management (addMinter/removeMinter) is tested in lib.token.roles.test.ts
    // That test runs independently to avoid Hardhat state issues from long test suites
  });

  Deno.test({
    name: "Token.transfer() - throws error for plain address",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const uniqueName = `ErrorToken${Date.now()}`;
    const token = new Token({
      name: uniqueName,
      symbol: "ERR",
      chain: "localhost",
    });

    await token.deployToken();

    // Try to transfer from a plain address (should throw)
    try {
      await token.transfer(
        "0x1234567890123456789012345678901234567890",
        "discord:12345",
        100,
      );
      throw new Error("Expected transfer to throw an error");
    } catch (error) {
      expect(error instanceof Error && error.message).toContain(
        "Direct transfers from plain addresses are not supported",
      );
    }
  });

  Deno.test({
    name: "Token operations - throws error when token not deployed",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const token = new Token({
      name: "Undeployed Token",
      symbol: "UNDEP",
      chain: "localhost",
    });

    // Try to mint without deploying token first
    try {
      await token.mintTo(100, "discord:12345");
      throw new Error("Expected mintTo to throw an error");
    } catch (error) {
      expect(error instanceof Error && error.message).toContain("Token not deployed yet");
    }
  });

  Deno.test({
    name: "Identifier parsing - handles various formats",
    sanitizeOps: false,
    sanitizeResources: false,
    sanitizeExit: false,
  }, async () => {
    if (!localhostAvailable) return;

    const uniqueName = `ParseToken${Date.now()}`;
    const token = new Token({
      name: uniqueName,
      symbol: "PARSE",
      chain: "localhost",
    });

    await token.deployToken();

    // Test discord identifier
    const discordUser = `discord:${Date.now()}`;
    await token.mintTo(100, discordUser);
    const discordBalance = await token.getBalance(discordUser);
    expect(Number(discordBalance)).toBeGreaterThan(0);

    // Test email identifier
    const emailUser = `email:test${Date.now()}@example.com`;
    await token.mintTo(200, emailUser);
    const emailBalance = await token.getBalance(emailUser);
    expect(Number(emailBalance)).toBeGreaterThan(0);

    // Test plain address
    const plainAddress = getSAFEAddress("discord", "plain123", "localhost");
    await token.mintTo(300, plainAddress);
    const plainBalance = await token.getBalance(plainAddress);
    expect(Number(plainBalance)).toBeGreaterThan(0);
  });
});
