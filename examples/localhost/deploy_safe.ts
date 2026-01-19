import { createPublicClient, createWalletClient, http, defineChain } from "@wevm/viem";
import { privateKeyToAccount } from "@wevm/viem/accounts";

const pk = await Deno.readTextFile("examples/localhost/.privatekey");
const account = privateKeyToAccount(pk.trim() as `0x${string}`);

// Define localhost chain with correct chainId
const localhost = defineChain({
  id: 31337,
  name: "Localhost",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["http://127.0.0.1:8545"] },
  },
});

const walletClient = createWalletClient({
  account,
  chain: localhost,
  transport: http("http://127.0.0.1:8545"),
});

const publicClient = createPublicClient({
  chain: localhost,
  transport: http("http://127.0.0.1:8545"),
});

console.log("Deploying Safe contracts...");

// Load Safe contract artifacts (from hardhat/node_modules)
const safeL2Artifact = JSON.parse(
  await Deno.readTextFile(
    "hardhat/node_modules/@safe-global/safe-contracts/build/artifacts/contracts/SafeL2.sol/SafeL2.json"
  )
);

const safeProxyFactoryArtifact = JSON.parse(
  await Deno.readTextFile(
    "hardhat/node_modules/@safe-global/safe-contracts/build/artifacts/contracts/proxies/SafeProxyFactory.sol/SafeProxyFactory.json"
  )
);

const compatibilityFallbackHandlerArtifact = JSON.parse(
  await Deno.readTextFile(
    "hardhat/node_modules/@safe-global/safe-contracts/build/artifacts/contracts/handler/CompatibilityFallbackHandler.sol/CompatibilityFallbackHandler.json"
  )
);

// Deploy SafeL2 (singleton)
console.log("  Deploying SafeL2 singleton...");
const singletonHash = await walletClient.deployContract({
  abi: safeL2Artifact.abi,
  bytecode: safeL2Artifact.bytecode as `0x${string}`,
});
const singletonReceipt = await publicClient.waitForTransactionReceipt({
  hash: singletonHash,
});
const singletonAddress = singletonReceipt.contractAddress!;
console.log(`  ✓ SafeL2 singleton: ${singletonAddress}`);

// Deploy CompatibilityFallbackHandler
console.log("  Deploying CompatibilityFallbackHandler...");
const fallbackHash = await walletClient.deployContract({
  abi: compatibilityFallbackHandlerArtifact.abi,
  bytecode: compatibilityFallbackHandlerArtifact.bytecode as `0x${string}`,
});
const fallbackReceipt = await publicClient.waitForTransactionReceipt({
  hash: fallbackHash,
});
const fallbackAddress = fallbackReceipt.contractAddress!;
console.log(`  ✓ CompatibilityFallbackHandler: ${fallbackAddress}`);

// Deploy SafeProxyFactory
console.log("  Deploying SafeProxyFactory...");
const proxyFactoryHash = await walletClient.deployContract({
  abi: safeProxyFactoryArtifact.abi,
  bytecode: safeProxyFactoryArtifact.bytecode as `0x${string}`,
});
const proxyFactoryReceipt = await publicClient.waitForTransactionReceipt({
  hash: proxyFactoryHash,
});
const proxyFactoryAddress = proxyFactoryReceipt.contractAddress!;
console.log(`  ✓ SafeProxyFactory: ${proxyFactoryAddress}`);

// Load TokenFactory artifact
const tokenFactoryArtifact = JSON.parse(
  await Deno.readTextFile(
    "hardhat/artifacts/contracts/BurnableTokenFactory.sol/BurnableTokenFactory.json"
  )
);

// Deploy BurnableTokenFactory
console.log("  Deploying BurnableTokenFactory...");
const tokenFactoryHash = await walletClient.deployContract({
  abi: tokenFactoryArtifact.abi,
  bytecode: tokenFactoryArtifact.bytecode as `0x${string}`,
});
const tokenFactoryReceipt = await publicClient.waitForTransactionReceipt({
  hash: tokenFactoryHash,
});
const tokenFactoryAddress = tokenFactoryReceipt.contractAddress!;
console.log(`  ✓ BurnableTokenFactory: ${tokenFactoryAddress}`);

// Write to .env.localhost
const envContent = `PRIVATE_KEY=${pk.trim()}
BACKUP_PRIVATE_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
CHAIN=localhost
ACCOUNT_ADDRESS=${account.address}
SAFE_SINGLETON_ADDRESS=${singletonAddress}
SAFE_FALLBACK_HANDLER_ADDRESS=${fallbackAddress}
SAFE_PROXY_FACTORY_ADDRESS=${proxyFactoryAddress}
BURNABLE_TOKEN_FACTORY_ADDRESS_LOCALHOST=${tokenFactoryAddress}
`;

await Deno.writeTextFile("examples/localhost/.env", envContent);
console.log("\n✓ Environment file created: examples/localhost/.env");
