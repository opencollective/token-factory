#!/usr/bin/env -S deno run --allow-read --allow-write

/**
 * Print summary of skipped tests after test run
 */

import { printSkippedTestsSummary } from "../tests/helpers.ts";

// Print the summary
await printSkippedTestsSummary();

// Clean up the skip file for next run
try {
  await Deno.writeTextFile("tests/.skipped-tests.json", "[]");
} catch {
  // Ignore cleanup errors
}
