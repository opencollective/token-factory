import { network } from "hardhat";
import fs from "node:fs";
import path from "node:path";
import { isAddress } from "viem";

type Artifact = {
  abi: unknown;
  bytecode?: string;
  deployedBytecode?: string;
};

const CANONICAL = {
  // Matches `src/lib/safe.ts` defaults
  SAFE_PROXY_FACTORY_ADDRESS: "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67",
  SAFE_SINGLETON_ADDRESS: "0x41675C099F32341bf84BFc5382aF534df5C7461a",
  FALLBACK_HANDLER_ADDRESS: "0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99",
} as const;

function getFlag(name: string): boolean {
  // Check both argv and environment variables
  // For argv: --canonical or --canonical=true
  // For env: DEPLOY_SAFE_CANONICAL=true
  if (name === "--canonical") {
    return process.argv.includes(name) ||
           process.argv.includes("--canonical=true") ||
           process.env.DEPLOY_SAFE_CANONICAL === "true";
  }
  return process.argv.includes(name);
}

function getArgValue(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

function packageRootOfSafeContracts(): string {
  // Node ESM resolution to locate installed package root
  const pkgJsonUrl = import.meta.resolve("@safe-global/safe-contracts/package.json");
  const pkgJsonPath = new URL(pkgJsonUrl).pathname;
  return path.dirname(pkgJsonPath);
}

function walkForArtifactJson(dir: string, contractNames: string[]): string | undefined {
  const stack: string[] = [dir];
  const wanted = new Set(contractNames.map((n) => `${n}.json`));
  const maxFiles = 20_000; // safety guard
  let seen = 0;

  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      seen++;
      if (seen > maxFiles) return undefined;
      const p = path.join(current, entry.name);
      if (entry.isDirectory()) {
        // Skip very large or irrelevant dirs
        if (entry.name === "node_modules" || entry.name === ".git") continue;
        stack.push(p);
      } else if (entry.isFile() && wanted.has(entry.name)) {
        return p;
      }
    }
  }
  return undefined;
}

function loadArtifact(contractNames: string[]): Artifact {
  const pkgRoot = packageRootOfSafeContracts();

  // Common candidate locations in published packages (we still have a recursive fallback)
  const candidates: string[] = [];
  for (const name of contractNames) {
    candidates.push(
      path.join(pkgRoot, "build", "artifacts", "contracts", `${name}.sol`, `${name}.json`),
      path.join(pkgRoot, "build", "artifacts", "contracts", `${name}.json`),
      path.join(pkgRoot, "artifacts", "contracts", `${name}.sol`, `${name}.json`),
      path.join(pkgRoot, "artifacts", "contracts", `${name}.json`),
      path.join(pkgRoot, "dist", "artifacts", "contracts", `${name}.sol`, `${name}.json`),
    );
  }

  let artifactPath = candidates.find((p) => fs.existsSync(p));
  if (!artifactPath) {
    artifactPath = walkForArtifactJson(pkgRoot, contractNames);
  }
  if (!artifactPath) {
    throw new Error(
      `Could not find Safe artifact JSON for any of: ${contractNames.join(
        ", ",
      )}. Is @safe-global/safe-contracts installed?`,
    );
  }

  const raw = fs.readFileSync(artifactPath, "utf8");
  const parsed = JSON.parse(raw) as Artifact;
  if (!parsed?.abi) {
    throw new Error(`Invalid artifact at ${artifactPath}: missing abi`);
  }
  return parsed;
}

function normalizeBytecode(bytecode: string | undefined): `0x${string}` {
  if (!bytecode) throw new Error("Missing bytecode in artifact");
  const b = bytecode.startsWith("0x") ? bytecode : `0x${bytecode}`;
  return b as `0x${string}`;
}

async function main() {
  const canonical = getFlag("--canonical");
  const outPath = getArgValue("--out"); // optional JSON file path

  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [walletClient] = await viem.getWalletClients();

  // Load artifacts (contract names vary a bit across Safe versions)
  const safeSingleton = loadArtifact(["GnosisSafe", "Safe"]);
  const proxyFactory = loadArtifact(["SafeProxyFactory", "GnosisSafeProxyFactory"]);
  const fallbackHandler = loadArtifact([
    "CompatibilityFallbackHandler",
    "DefaultCallbackHandler",
  ]);

  const result: Record<string, string> = {};

  if (canonical) {
    console.log("Seeding localhost with Safe contracts at canonical addresses (Hardhat-only)...");

    const singletonCode = normalizeBytecode(
      safeSingleton.deployedBytecode ?? safeSingleton.bytecode,
    );
    const factoryCode = normalizeBytecode(
      proxyFactory.deployedBytecode ?? proxyFactory.bytecode,
    );
    const handlerCode = normalizeBytecode(
      fallbackHandler.deployedBytecode ?? fallbackHandler.bytecode,
    );

    await publicClient.request({
      method: "hardhat_setCode",
      params: [CANONICAL.SAFE_SINGLETON_ADDRESS, singletonCode],
    });
    await publicClient.request({
      method: "hardhat_setCode",
      params: [CANONICAL.SAFE_PROXY_FACTORY_ADDRESS, factoryCode],
    });
    await publicClient.request({
      method: "hardhat_setCode",
      params: [CANONICAL.FALLBACK_HANDLER_ADDRESS, handlerCode],
    });

    result.SAFE_SINGLETON_ADDRESS = CANONICAL.SAFE_SINGLETON_ADDRESS;
    result.SAFE_PROXY_FACTORY_ADDRESS = CANONICAL.SAFE_PROXY_FACTORY_ADDRESS;
    result.SAFE_FALLBACK_HANDLER_ADDRESS = CANONICAL.FALLBACK_HANDLER_ADDRESS;
  } else {
    if (!walletClient) {
      throw new Error("No wallet client available to deploy contracts");
    }

    console.log("Deploying Safe contracts to the current network...");
    console.log("Deployer:", walletClient.account.address);

    const deployAndGetAddress = async (
      label: string,
      artifact: Artifact,
      args: unknown[] = [],
    ): Promise<string> => {
      const hash = await walletClient.deployContract({
        abi: artifact.abi as any,
        bytecode: normalizeBytecode(artifact.bytecode),
        args: args as any,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (!receipt.contractAddress) {
        throw new Error(`Failed to deploy ${label}: missing contractAddress in receipt`);
      }
      return receipt.contractAddress;
    };

    const handlerAddress = await deployAndGetAddress(
      "CompatibilityFallbackHandler",
      fallbackHandler,
    );
    const singletonAddress = await deployAndGetAddress("GnosisSafe/Safe", safeSingleton);
    const factoryAddress = await deployAndGetAddress("SafeProxyFactory", proxyFactory);

    result.SAFE_FALLBACK_HANDLER_ADDRESS = handlerAddress;
    result.SAFE_SINGLETON_ADDRESS = singletonAddress;
    result.SAFE_PROXY_FACTORY_ADDRESS = factoryAddress;
  }

  // Basic validation
  for (const [k, v] of Object.entries(result)) {
    if (!isAddress(v)) {
      throw new Error(`Computed ${k} is not a valid address: ${v}`);
    }
  }

  console.log("\nSafe contract addresses:");
  for (const [k, v] of Object.entries(result)) {
    console.log(`- ${k}=${v}`);
  }

  console.log("\nTo use in tests (.env.test):");
  for (const [k, v] of Object.entries(result)) {
    console.log(`${k}=${v}`);
  }

  if (outPath) {
    const resolved = path.isAbsolute(outPath)
      ? outPath
      : path.resolve(process.cwd(), outPath);
    fs.writeFileSync(resolved, JSON.stringify(result, null, 2));
    console.log(`\nWrote ${Object.keys(result).length} addresses to ${resolved}`);
  }

  // When running with `--canonical`, the default library constants will work without env overrides.
  if (canonical) {
    console.log("\nCanonical mode enabled: Safe tests should no longer be ignored on localhost.");
  }
}

await main();


