#!/usr/bin/env -S deno run --allow-all

/**
 * Test runner that checks requirements before running tests
 */

import { exists } from "@std/fs";

// Check requirements first
const checkResult = await new Deno.Command("deno", {
  args: [
    "run",
    "--allow-net",
    "--allow-read",
    "--allow-env",
    "scripts/check-test-requirements.ts",
  ],
  stdout: "inherit",
  stderr: "inherit",
}).output();

if (!checkResult.success) {
  console.log("\n⚠️  Fix the requirements above before running tests.");
  Deno.exit(1);
}

// Get test file argument if provided
const testFile = Deno.args[0];
const extraArgs = Deno.args.slice(1);

console.log("\n🧪 Running tests...\n");

const args = [
  "test",
  "--allow-run",
  "--allow-net",
  "--allow-env",
  "--env-file=.env.test",
  "--allow-read",
  "--allow-write",
];

if (testFile) {
  args.push(testFile);
} else {
  args.push("tests/");
}

// Add any extra arguments (like --filter)
args.push(...extraArgs);

// Clear the skipped tests file before running tests
try {
  await Deno.writeTextFile("tests/.skipped-tests.json", "[]");
} catch {
  // Ignore if file doesn't exist
}

const testResult = await new Deno.Command("deno", {
  args,
  stdout: "inherit",
  stderr: "inherit",
}).output();

// Print summary of skipped tests
await new Deno.Command("deno", {
  args: [
    "run",
    "--allow-read",
    "--allow-write",
    "scripts/print-test-summary.ts",
  ],
  stdout: "inherit",
  stderr: "inherit",
}).output();

Deno.exit(testResult.code);
