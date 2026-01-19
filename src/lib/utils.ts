import { join } from "@std/path";
import { GuildSettings, RoleSetting } from "../types.ts";
import { ensureDir } from "@std/fs/ensure-dir";

type MessageAction = {
  type: "burn" | "mint";
  amount: string;
  currency: string;
  description: string;
  txHash: string;
  discordUserId: string;
  accountAddress: string;
};
export function parseMessageContent(
  messageContent: string,
): MessageAction | null {
  const result: MessageAction = {
    type: "burn",
    amount: "0",
    currency: "CHT",
    description: "",
    txHash: "",
    discordUserId: "",
    accountAddress: "",
  };

  const matches = messageContent.match(
    /(Burned|Minted) ([0-9]+) ([A-Z]{2,5}) [a-z]+.*<@([0-9]+)>(?: for (.*))?.*\(\[.*\/tx\/(0x.{64})(?:.*\/address\/(0x.{40})*)?/im,
  );
  if (matches) {
    result.type = matches[1] === "Burned" ? "burn" : "mint";
    result.amount = matches[2];
    result.currency = matches[3];
    result.discordUserId = matches[4];
    result.description = (matches[5] || "").trim();
    result.txHash = matches[6];
    result.accountAddress = matches[7];
  } else {
    return null;
  }
  return result;
}

export function getEnv(key: string): string | undefined {
  try {
    if (typeof Deno !== "undefined" && Deno.env?.get) return Deno.env.get(key);
  } catch {
    // ignore
  }
  if (typeof process !== "undefined") return process.env[key];
  return undefined;
}

export async function loadGuildFile(
  guildId: string,
  filename: string,
): Promise<GuildSettings | null> {
  try {
    const path = join(Deno.cwd(), "data", guildId, filename);
    const content = await Deno.readTextFile(path);
    return JSON.parse(content);
  } catch (error) {
    console.error(`Error loading guild settings for guild ${guildId}:`, error);
    return null;
  }
}
export async function loadGuildSettings(guildId: string): Promise<GuildSettings | null> {
  return await loadGuildFile(guildId, "settings.json");
}

// File system helpers
async function getDataPath(guildId: string, filename: string): Promise<string> {
  const dirPath = `./data/${guildId}`;
  await ensureDir(dirPath);
  return `${dirPath}/${filename}`;
}

export async function saveGuildSettings(guildId: string, settings: GuildSettings): Promise<void> {
  const path = await getDataPath(guildId, "settings.json");
  await Deno.writeTextFile(path, JSON.stringify(settings, null, 2));
}

export async function loadRoles(guildId: string): Promise<RoleSetting[]> {
  const data = await loadGuildFile(guildId, "roles.json");
  if (Array.isArray(data)) {
    return data as RoleSetting[];
  }
  return [];
}

export async function saveRoles(guildId: string, roles: RoleSetting[]): Promise<void> {
  const path = await getDataPath(guildId, "roles.json");
  await Deno.writeTextFile(path, JSON.stringify(roles, null, 2));
}

/**
 * Load private key from .privatekey file, or generate a new one if it doesn't exist
 * @returns Private key as 0x-prefixed hex string
 */
export async function loadPrivateKey(): Promise<`0x${string}`> {
  const privateKeyPath = join(Deno.cwd(), ".privatekey");

  try {
    // Try to read existing private key
    const existingKey = await Deno.readTextFile(privateKeyPath);
    const trimmedKey = existingKey.trim();

    // Validate format
    if (trimmedKey.match(/^0x[0-9a-fA-F]{64}$/)) {
      return trimmedKey as `0x${string}`;
    }

    console.warn("Invalid private key format in .privatekey file, generating new key");
  } catch {
    // File doesn't exist or can't be read, will generate new key
  }

  // Generate new private key (32 random bytes)
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);

  // Convert to hex string with 0x prefix
  const privateKey = `0x${Array.from(randomBytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')}` as `0x${string}`;

  // Save to file
  await Deno.writeTextFile(privateKeyPath, privateKey);
  console.log(`Generated new private key and saved to ${privateKeyPath}`);

  return privateKey;
}
