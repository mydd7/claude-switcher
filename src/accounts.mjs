import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const KEYCHAIN_SERVICE = "Claude Code-credentials";
const NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,31}$/;

const PROFILE_KEYS = [
  "userID",
  "oauthAccount",
  "hasAvailableSubscription",
  "subscriptionNoticeCount",
  "penguinModeOrgEnabled",
  "orgModelDefaultCache",
  "cachedExtraUsageDisabledReason",
  "cachedUsageUtilization",
  "modelAccessCache",
  "additionalModelOptionsCache",
  "additionalModelCostsCache",
];

function usable(raw) {
  return raw.trim().length > 10 ? raw : null;
}

function readCredentials(file) {
  return fs.existsSync(file) ? usable(fs.readFileSync(file, "utf8")) : null;
}

function writeFile(file, raw) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, raw, { mode: 0o600 });
}

function writeFileAtomic(file, raw) {
  const temp = `${file}.claude-switch.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(temp, raw, { mode: 0o600 });
  fs.renameSync(temp, file);
}

function readKeychain(user) {
  try {
    const raw = execFileSync(
      "security",
      ["find-generic-password", "-a", user, "-s", KEYCHAIN_SERVICE, "-w"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return usable(raw);
  } catch {
    return null;
  }
}

function writeKeychain(user, raw) {
  execFileSync(
    "security",
    ["add-generic-password", "-U", "-a", user, "-s", KEYCHAIN_SERVICE, "-w", raw.trim()],
    { stdio: "ignore" }
  );
}

function readConfig(file) {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    throw new Error(`cannot read ${file}, it is not valid JSON`);
  }
}

function readProfile(file) {
  const config = readConfig(file);
  if (!config) return null;

  const profile = {};
  for (const key of PROFILE_KEYS) {
    if (key in config) profile[key] = config[key];
  }
  return Object.keys(profile).length > 0 ? profile : null;
}

function writeProfile(file, profile) {
  const config = readConfig(file) ?? {};
  for (const key of PROFILE_KEYS) {
    if (key in profile) config[key] = profile[key];
    else delete config[key];
  }
  writeFileAtomic(file, `${JSON.stringify(config, null, 2)}\n`);
}

export function resolveStore({ home = os.homedir(), platform = process.platform, env = process.env } = {}) {
  const claudeDir = env.CLAUDE_CONFIG_DIR ? path.resolve(env.CLAUDE_CONFIG_DIR) : path.join(home, ".claude");
  const dir = path.join(claudeDir, "accounts");
  const file = path.join(claudeDir, ".credentials.json");
  const config = env.CLAUDE_CONFIG_DIR ? path.join(claudeDir, ".claude.json") : path.join(home, ".claude.json");
  const user = platform === "darwin" ? os.userInfo().username : null;
  const keychain = user !== null && readKeychain(user) !== null;

  return {
    dir,
    config,
    marker: path.join(dir, "active"),
    source: keychain ? `the ${KEYCHAIN_SERVICE} keychain entry` : file,
    read: () => (keychain ? readKeychain(user) : readCredentials(file)),
    write: (raw) => (keychain ? writeKeychain(user, raw) : writeFile(file, raw)),
    readProfile: () => readProfile(config),
    writeProfile: (profile) => writeProfile(config, profile),
  };
}

function accountFile(store, name) {
  if (!NAME_PATTERN.test(name ?? "")) {
    throw new Error(`invalid name "${name}", use letters, digits, dot, dash or underscore`);
  }
  return path.join(store.dir, `${name}.json`);
}

function parseAccount(raw) {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { credentials: raw, profile: null };
  }

  if (data !== null && typeof data === "object" && typeof data.credentials === "string") {
    return { credentials: data.credentials, profile: data.profile ?? null };
  }
  return { credentials: raw, profile: null };
}

function serializeAccount(credentials, profile) {
  return `${JSON.stringify({ version: 2, credentials, profile }, null, 2)}\n`;
}

function saveAccount(store, name, credentials) {
  writeFile(accountFile(store, name), serializeAccount(credentials, store.readProfile()));
}

export function readActive(store) {
  if (!fs.existsSync(store.marker)) return null;
  const name = fs.readFileSync(store.marker, "utf8").trim();
  return NAME_PATTERN.test(name) ? name : null;
}

function setActive(store, name) {
  writeFile(store.marker, name);
}

export function listAccounts(store) {
  if (!fs.existsSync(store.dir)) return [];
  return fs
    .readdirSync(store.dir)
    .filter((entry) => entry.endsWith(".json"))
    .map((entry) => entry.slice(0, -5))
    .sort();
}

export function hasProfile(store, name) {
  const file = accountFile(store, name);
  return fs.existsSync(file) && parseAccount(fs.readFileSync(file, "utf8")).profile !== null;
}

export function addAccount(store, name) {
  const file = accountFile(store, name);
  const credentials = store.read();
  if (!credentials) throw new Error(`no credentials in ${store.source}, run claude and log in first`);

  const replaced = fs.existsSync(file);
  const profile = store.readProfile();
  writeFile(file, serializeAccount(credentials, profile));
  setActive(store, name);
  return { replaced, profile: profile !== null };
}

export function useAccount(store, name) {
  const file = accountFile(store, name);
  if (!fs.existsSync(file)) {
    throw new Error(`unknown account "${name}", save it with: claude-switch add ${name}`);
  }

  const from = readActive(store);
  if (from && from !== name) {
    const credentials = store.read();
    if (credentials) saveAccount(store, from, credentials);
  }

  const target = parseAccount(fs.readFileSync(file, "utf8"));
  store.write(target.credentials);
  if (target.profile) store.writeProfile(target.profile);
  setActive(store, name);
  return { from, profile: target.profile !== null };
}

export function removeAccount(store, name) {
  const file = accountFile(store, name);
  if (!fs.existsSync(file)) throw new Error(`unknown account "${name}"`);

  fs.rmSync(file);
  if (readActive(store) === name) fs.rmSync(store.marker, { force: true });
}

export function renameAccount(store, from, to) {
  const source = accountFile(store, from);
  const target = accountFile(store, to);
  if (!fs.existsSync(source)) throw new Error(`unknown account "${from}"`);
  if (fs.existsSync(target)) throw new Error(`account "${to}" already exists`);

  fs.renameSync(source, target);
  if (readActive(store) === from) setActive(store, to);
}
