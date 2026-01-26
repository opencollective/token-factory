import { TransactionReceipt } from "viem";
import { dirname } from "node:path";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

let txCache: { [key: string]: TransactionReceipt | null } | null = null;

const CACHE_JSON_FILEPATH = "./cache/cache.json";

// Make sure the cache directory and file exist
try {
  if (!existsSync(CACHE_JSON_FILEPATH)) {
    mkdirSync(dirname(CACHE_JSON_FILEPATH), { recursive: true });
    writeFileSync(CACHE_JSON_FILEPATH, "{}");
  }
} catch (error) {
  // Ignore errors during initialization
}

export function readCache(): { [key: string]: TransactionReceipt | null } {
  if (txCache) return txCache;
  try {
    if (existsSync(CACHE_JSON_FILEPATH)) {
      const cacheJson = readFileSync(CACHE_JSON_FILEPATH, "utf8");
      txCache = JSON.parse(cacheJson) as {
        [key: string]: TransactionReceipt | null;
      };
      return txCache;
    }
  } catch {
    // ignore
  }
  txCache = {};
  return txCache;
}

export function writeCache(cache: {
  [key: string]: TransactionReceipt | null;
}) {
  try {
    if (!cache) return;
    writeFileSync(CACHE_JSON_FILEPATH, JSON.stringify(cache, null, 2), "utf8");
  } catch {
    // ignore
  }
}
