#!/bin/bash

set -e

echo "🚀 Starting Token Factory Local Blockchain"
echo "=========================================="
echo ""

# Colors for output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Navigate to project root
cd "$(dirname "$0")/../.."

# Generate private key if it doesn't exist
if [ ! -f "examples/localhost/.privatekey" ]; then
    echo -e "${BLUE}📝 Generating new deployer private key...${NC}"
    # Use the first Hardhat test account private key
    echo "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" > examples/localhost/.privatekey
    echo -e "${GREEN}✓ Private key saved to examples/localhost/.privatekey${NC}"
else
    echo -e "${GREEN}✓ Using existing private key from examples/localhost/.privatekey${NC}"
fi

# Read the private key
PRIVATE_KEY=$(cat examples/localhost/.privatekey)

# Derive the address from the private key (Hardhat account #0)
DEPLOYER_ADDRESS="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"

echo -e "${GREEN}✓ Deployer address: ${DEPLOYER_ADDRESS}${NC}"
echo ""

# Check if hardhat node is already running
if lsof -Pi :8545 -sTCP:LISTEN -t >/dev/null 2>&1 ; then
    echo -e "${YELLOW}⚠ Hardhat node already running on port 8545${NC}"
    echo -e "${YELLOW}  Stopping existing node...${NC}"
    pkill -f "hardhat node" || true
    sleep 2
fi

# Start hardhat node in background
echo -e "${BLUE}🔧 Starting Hardhat node...${NC}"
cd hardhat
npx hardhat node > ../examples/localhost/hardhat.log 2>&1 &
HARDHAT_PID=$!
cd ..

# Wait for hardhat to be ready
echo -e "${BLUE}⏳ Waiting for Hardhat node to start...${NC}"
sleep 5

# Check if hardhat is running
if ! lsof -Pi :8545 -sTCP:LISTEN -t >/dev/null ; then
    echo -e "${RED}❌ Failed to start Hardhat node${NC}"
    echo "Check hardhat.log for details"
    exit 1
fi

echo -e "${GREEN}✓ Hardhat node running (PID: ${HARDHAT_PID})${NC}"
echo ""

# Deploy Safe contracts and TokenFactory
echo -e "${BLUE}📦 Deploying Safe contracts and TokenFactory...${NC}"

# Create deployment script
cat > examples/localhost/deploy_safe.ts << 'EOF'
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
EOF

# Run deployment script
deno run --allow-all examples/localhost/deploy_safe.ts

echo ""
echo -e "${GREEN}✓ Safe contracts and TokenFactory deployed successfully!${NC}"
echo ""

# Show summary
echo "=========================================="
echo -e "${GREEN}🎉 Local blockchain is ready!${NC}"
echo "=========================================="
echo ""
echo -e "Deployer Address: ${BLUE}${DEPLOYER_ADDRESS}${NC}"
echo -e "Balance: ${BLUE}10000 ETH${NC} (Hardhat default)"
echo -e "RPC URL: ${BLUE}http://127.0.0.1:8545${NC}"
echo -e "Chain ID: ${BLUE}31337${NC}"
echo ""
echo -e "Safe Contracts:"
grep "SAFE_" examples/localhost/.env | while read line; do
    echo -e "  ${BLUE}${line}${NC}"
done
echo ""
echo -e "Token Factory:"
grep "BURNABLE_TOKEN_FACTORY" examples/localhost/.env | while read line; do
    echo -e "  ${BLUE}${line}${NC}"
done
echo ""
echo "=========================================="
echo -e "${YELLOW}📝 Next Steps:${NC}"
echo "  1. Open a new terminal"
echo "  2. Run: cd examples/localhost"
echo "  3. Run: deno run --allow-all run.ts"
echo ""
echo -e "${YELLOW}To stop the blockchain:${NC}"
echo "  Press Ctrl+C or run: pkill -f 'hardhat node'"
echo "=========================================="
echo ""

# Keep script running and tail the logs
echo -e "${BLUE}📊 Blockchain logs (Ctrl+C to exit):${NC}"
echo ""
tail -f examples/localhost/hardhat.log
