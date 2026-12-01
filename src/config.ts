import { homedir } from "node:os";
import { join } from "node:path";
import { mkdir, chmod } from "node:fs/promises";

export interface Credentials {
  key: string;
  token: string;
}

const CONFIG_DIR = process.env.TRELLOD_CONFIG_DIR ?? join(homedir(), ".config", "trellod");
export const CONFIG_PATH = join(CONFIG_DIR, "config.json");

/** Env vars win over the config file, so CI or one-off runs can override. */
export async function loadCredentials(): Promise<Credentials> {
  const envKey = process.env.TRELLO_API_KEY;
  const envToken = process.env.TRELLO_API_TOKEN ?? process.env.TRELLO_TOKEN;
  if (envKey && envToken) return { key: envKey, token: envToken };

  const file = Bun.file(CONFIG_PATH);
  if (await file.exists()) {
    const cfg = (await file.json()) as Partial<Credentials>;
    if (cfg.key && cfg.token) return { key: cfg.key, token: cfg.token };
  }
  throw new Error(
    `No Trello credentials found. Run: trellod auth --key <KEY> --token <TOKEN>\n` +
      `(or set TRELLO_API_KEY and TRELLO_API_TOKEN)`,
  );
}

export async function saveCredentials(creds: Credentials): Promise<void> {
  await mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
  await Bun.write(CONFIG_PATH, JSON.stringify(creds, null, 2) + "\n");
  await chmod(CONFIG_PATH, 0o600);
}
