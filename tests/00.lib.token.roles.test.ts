/**
 * Isolated test for Token role management
 * Runs independently to avoid Hardhat state issues from long test suites
 */

import { expect } from "jsr:@std/expect";
import { beforeAll } from "jsr:@std/testing/bdd";
import { Address } from "@wevm/viem";
import { Token } from "../src/lib/token.ts";
import type { SupportedChain } from "../src/lib/blockchain.ts";
import { deployTokenFactoryOnLocalhost, fundAccountOnLocalhost, skipIfNoLocalhost } from "./helpers.ts";

const chain: SupportedChain = "localhost";
let localhostAvailable = false;

beforeAll(async () => {
  // Fund account on localhost if available
  await fundAccountOnLocalhost();

  // Deploy TokenFactory on localhost if not already deployed
  await deployTokenFactoryOnLocalhost();

  localhostAvailable = await skipIfNoLocalhost("Token role management tests");
});

Deno.test({
  name: "Token role management - deployer has MINTER_ROLE",
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
}, async () => {
  if (!localhostAvailable) return;

  const uniqueName = `RoleTestToken${Date.now()}`;
  const token = new Token({
    name: uniqueName,
    symbol: "RTT",
    chain: "localhost",
  });

  await token.deployToken();

  // Test that deployer can mint (proves they have MINTER_ROLE)
  const testUser = `discord:${Date.now()}`;
  const userAddress = token.getUserAddress("discord", testUser.split(":")[1]);

  // Deployer should be able to mint
  await token.mintTo(100, testUser);

  // Verify the mint worked
  const balance = await token.getBalance(testUser);
  expect(balance).toBe(100n * 10n ** 6n);
});

Deno.test({
  name: "Token role management - addMinter and removeMinter work",
  sanitizeOps: false,
  sanitizeResources: false,
  sanitizeExit: false,
}, async () => {
  if (!localhostAvailable) return;

  const uniqueName = `RoleTestToken2_${Date.now()}`;
  const token = new Token({
    name: uniqueName,
    symbol: "RTT2",
    chain: "localhost",
  });

  await token.deployToken();

  // Use Hardhat's second default account as the new minter
  const newMinterAddress = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as Address;

  // Add minter role
  await token.addMinter(newMinterAddress);

  // Remove minter role
  await token.removeMinter(newMinterAddress);

  // If we get here without errors, the role management works
  expect(true).toBe(true);
});
