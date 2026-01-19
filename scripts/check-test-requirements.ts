#!/usr/bin/env -S deno run --allow-net --allow-read --allow-env

/**
 * Check if all requirements for running tests are met
 */

import { exists } from "@std/fs";
import { createPublicClient, http, parseEther } from "https://esm.sh/viem@2.21.54";
import { privateKeyToAccount } from "https://esm.sh/viem@2.21.54/accounts";
import { gnosisChiado } from "https://esm.sh/viem@2.21.54/chains";

interface Requirement {
  name: string;
  check: () => Promise<boolean>;
  fix: string;
  optional?: boolean;
}

const requirements: Requirement[] = [
  {
    name: ".env.test file exists",
    check: async () => await exists(".env.test"),
    fix: "Copy .env.example to .env.test and configure it:\n  cp .env.example .env.test",
  },
  {
    name: "Hardhat dependencies installed",
    check: async () =>
      await exists("hardhat/node_modules/@safe-global/safe-contracts"),
    fix: "Install Hardhat dependencies:\n  cd hardhat && npm install",
  },
  {
    name: "PRIVATE_KEY set in .env.test",
    check: async () => {
      try {
        const content = await Deno.readTextFile(".env.test");
        return /^PRIVATE_KEY=0x[0-9a-fA-F]{64}/m.test(content);
      } catch {
        return false;
      }
    },
    fix: "Set PRIVATE_KEY in .env.test (use Hardhat's default test key or generate one)",
  },
  {
    name: "Local blockchain reachable",
    check: async () => {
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
        return response.ok;
      } catch {
        return false;
      }
    },
    fix: "Start local Hardhat node:\n  deno task hh:node\n  (in a separate terminal)",
    optional: true,
  },
  {
    name: "Wallet has testnet balance (Gnosis Chiado)",
    check: async () => {
      try {
        const content = await Deno.readTextFile(".env.test");
        const pkMatch = content.match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})/m);
        if (!pkMatch) return false;

        const account = privateKeyToAccount(pkMatch[1] as `0x${string}`);
        const client = createPublicClient({
          chain: gnosisChiado,
          transport: http("https://rpc.chiadochain.net"),
        });

        const balance = await client.getBalance({ address: account.address });
        // Require at least 0.01 xDAI for testnet tests
        const minBalance = parseEther("0.01");
        return balance >= minBalance;
      } catch {
        return false;
      }
    },
    fix: "Fund your test wallet on Gnosis Chiado testnet:\n  1. Get your address: derive from PRIVATE_KEY in .env.test\n  2. Get testnet tokens from: https://gnosisfaucet.com\n  Minimum required: 0.01 xDAI",
    optional: true,
  },
];

console.log("🔍 Checking test requirements...\n");

let allPassed = true;
const failed: Requirement[] = [];
const optionalFailed: Requirement[] = [];

for (const req of requirements) {
  const passed = await req.check();
  const icon = passed ? "✅" : (req.optional ? "⚠️ " : "❌");
  const suffix = req.optional && !passed ? " (optional)" : "";
  console.log(`${icon} ${req.name}${suffix}`);

  if (!passed) {
    if (req.optional) {
      optionalFailed.push(req);
    } else {
      allPassed = false;
      failed.push(req);
    }
  }
}

console.log();

if (!allPassed) {
  console.log("❌ Required conditions not met:\n");
  for (const req of failed) {
    console.log(`📋 ${req.name}`);
    console.log(`   ${req.fix.replace(/\n/g, "\n   ")}\n`);
  }
  Deno.exit(1);
}

if (optionalFailed.length > 0) {
  console.log("⚠️  Optional requirements (some tests may be skipped):\n");
  for (const req of optionalFailed) {
    console.log(`📋 ${req.name}`);
    console.log(`   ${req.fix.replace(/\n/g, "\n   ")}\n`);
  }
}

console.log("✅ All required conditions met! You can run tests.");
Deno.exit(0);
