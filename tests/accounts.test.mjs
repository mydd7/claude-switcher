import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  addAccount,
  hasProfile,
  listAccounts,
  readActive,
  removeAccount,
  renameAccount,
  resolveStore,
  useAccount,
} from "../src/accounts.mjs";

function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "claude-switcher-"));
  const store = resolveStore({ home, platform: "linux", env: {} });
  const config = () => JSON.parse(fs.readFileSync(store.config, "utf8"));
  const login = (token) => {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(home, ".claude", ".credentials.json"), JSON.stringify({ accessToken: token }));
    fs.writeFileSync(
      store.config,
      JSON.stringify({
        ...(fs.existsSync(store.config) ? config() : {}),
        userID: `id-${token}`,
        oauthAccount: { emailAddress: `${token}@example.com` },
      })
    );
  };
  return { store, login, config, credentials: () => store.read() };
}

test("no account to list on a fresh install", () => {
  const { store } = setup();
  assert.deepEqual(listAccounts(store), []);
  assert.equal(readActive(store), null);
});

test("CLAUDE_CONFIG_DIR overrides the home directory", () => {
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "claude-switcher-"));
  const store = resolveStore({ home: "/home/user", env: { CLAUDE_CONFIG_DIR: elsewhere } });

  assert.equal(store.dir, path.join(elsewhere, "accounts"));
  assert.equal(store.config, path.join(elsewhere, ".claude.json"));
});

test("saving without being logged in fails", () => {
  const { store } = setup();
  assert.throws(() => addAccount(store, "perso"), /log in first/);
});

test("saved account becomes the active one", () => {
  const { store, login } = setup();
  login("perso");
  assert.equal(addAccount(store, "perso").replaced, false);
  assert.deepEqual(listAccounts(store), ["perso"]);
  assert.equal(readActive(store), "perso");
});

test("saving twice reports a replacement", () => {
  const { store, login } = setup();
  login("perso");
  addAccount(store, "perso");
  assert.equal(addAccount(store, "perso").replaced, true);
});

test("switching installs the target credentials", () => {
  const { store, login, credentials } = setup();
  login("perso");
  addAccount(store, "perso");
  login("work");
  addAccount(store, "work");

  assert.equal(useAccount(store, "perso").from, "work");
  assert.match(credentials(), /perso/);
  assert.equal(readActive(store), "perso");
});

test("a token refreshed since the last switch is kept", () => {
  const { store, login, credentials } = setup();
  login("perso");
  addAccount(store, "perso");
  login("work");
  addAccount(store, "work");
  login("work-refreshed");

  useAccount(store, "perso");
  useAccount(store, "work");
  assert.match(credentials(), /work-refreshed/);
});

test("switching installs the target profile", () => {
  const { store, login, config } = setup();
  login("perso");
  addAccount(store, "perso");
  login("work");
  addAccount(store, "work");

  assert.equal(useAccount(store, "perso").profile, true);
  assert.equal(config().userID, "id-perso");
  assert.deepEqual(config().oauthAccount, { emailAddress: "perso@example.com" });
});

test("switching leaves the rest of the config alone", () => {
  const { store, login, config } = setup();
  login("perso");
  addAccount(store, "perso");
  login("work");
  addAccount(store, "work");

  fs.writeFileSync(store.config, JSON.stringify({ ...config(), projects: { "/tmp/app": { allowedTools: [] } } }));
  useAccount(store, "perso");

  assert.deepEqual(config().projects, { "/tmp/app": { allowedTools: [] } });
});

test("a profile key the target does not have is cleared", () => {
  const { store, login, config } = setup();
  login("perso");
  addAccount(store, "perso");

  login("work");
  fs.writeFileSync(store.config, JSON.stringify({ ...config(), hasAvailableSubscription: true }));
  addAccount(store, "work");

  useAccount(store, "perso");
  assert.equal("hasAvailableSubscription" in config(), false);
});

test("a cache holding every account at once is left shared", () => {
  const { store, login, config } = setup();
  const shared = { "org-perso": { eligible: true }, "org-work": { eligible: false } };
  login("perso");
  addAccount(store, "perso");
  login("work");
  fs.writeFileSync(store.config, JSON.stringify({ ...config(), passesEligibilityCache: shared }));
  addAccount(store, "work");

  useAccount(store, "perso");
  assert.deepEqual(config().passesEligibilityCache, shared);
});

test("an account saved before profiles existed still switches", () => {
  const { store, login, credentials } = setup();
  login("perso");
  addAccount(store, "perso");

  const legacy = path.join(store.dir, "legacy.json");
  fs.writeFileSync(legacy, JSON.stringify({ accessToken: "legacy-token" }));

  assert.equal(hasProfile(store, "legacy"), false);
  assert.equal(useAccount(store, "legacy").profile, false);
  assert.match(credentials(), /legacy-token/);
});

test("a config that is not valid JSON is refused, not overwritten", () => {
  const { store, login } = setup();
  login("perso");
  addAccount(store, "perso");
  login("work");
  addAccount(store, "work");

  fs.writeFileSync(store.config, "{ broken");
  assert.throws(() => useAccount(store, "perso"), /not valid JSON/);
  assert.equal(fs.readFileSync(store.config, "utf8"), "{ broken");
});

test("switching to an unknown account fails", () => {
  const { store } = setup();
  assert.throws(() => useAccount(store, "ghost"), /unknown account/);
});

test("names cannot escape the accounts directory", () => {
  const { store, login } = setup();
  login("perso");
  for (const name of ["", ".", "../escape", "a/b", "a b", "x".repeat(33)]) {
    assert.throws(() => addAccount(store, name), /invalid name/, name);
  }
});

test("removing the active account leaves nothing active", () => {
  const { store, login } = setup();
  login("perso");
  addAccount(store, "perso");
  removeAccount(store, "perso");

  assert.deepEqual(listAccounts(store), []);
  assert.equal(readActive(store), null);
});

test("renaming follows the active account", () => {
  const { store, login } = setup();
  login("perso");
  addAccount(store, "perso");
  renameAccount(store, "perso", "personal");

  assert.deepEqual(listAccounts(store), ["personal"]);
  assert.equal(readActive(store), "personal");
});

test("renaming onto an existing account fails", () => {
  const { store, login } = setup();
  login("perso");
  addAccount(store, "perso");
  login("work");
  addAccount(store, "work");

  assert.throws(() => renameAccount(store, "perso", "work"), /already exists/);
});

test("credentials are written for the owner only", { skip: process.platform === "win32" }, () => {
  const { store, login } = setup();
  login("perso");
  addAccount(store, "perso");

  const mode = fs.statSync(path.join(store.dir, "perso.json")).mode & 0o777;
  assert.equal(mode, 0o600);
});
