#!/usr/bin/env node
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

const USAGE = `claude-switch - switch between Claude Code accounts

  claude-switch                  list saved accounts
  claude-switch <name>           switch to an account
  claude-switch add <name>       save the current login as <name>
  claude-switch rm <name>        delete a saved account
  claude-switch rename <a> <b>   rename a saved account

Close every running Claude Code session before switching.`;

function staleWarning(name) {
  return `warning: ${name} was saved without its profile, Claude Code will keep showing the previous account
         switch to it, run /login, then: claude-switch add ${name}`;
}

function list(store) {
  const accounts = listAccounts(store);
  if (accounts.length === 0) {
    return "no account saved yet, log in with claude then run: claude-switch add <name>";
  }
  const active = readActive(store);
  return accounts
    .map((name) => `${name === active ? "*" : " "} ${name}${hasProfile(store, name) ? "" : "  (no profile)"}`)
    .join("\n");
}

function run([command, ...rest]) {
  const store = resolveStore();

  if (command === undefined) return list(store);
  if (["-h", "--help", "help"].includes(command)) return USAGE;

  if (command === "add") {
    const [name] = rest;
    if (!name) throw new Error("usage: claude-switch add <name>");
    const { replaced, profile } = addAccount(store, name);
    const saved = replaced ? `updated ${name}, now active` : `saved ${name}, now active`;
    return profile ? saved : `${saved}\nwarning: no profile found in ${store.config}, run claude and log in first`;
  }

  if (command === "rm") {
    const [name] = rest;
    if (!name) throw new Error("usage: claude-switch rm <name>");
    removeAccount(store, name);
    return `removed ${name}`;
  }

  if (command === "rename") {
    const [from, to] = rest;
    if (!from || !to) throw new Error("usage: claude-switch rename <old> <new>");
    renameAccount(store, from, to);
    return `renamed ${from} to ${to}`;
  }

  if (command.startsWith("-")) throw new Error(`unknown option "${command}", see claude-switch --help`);
  if (command === readActive(store)) return `${command} is already active`;

  const { from, profile } = useAccount(store, command);
  const switched = from ? `switched from ${from} to ${command}` : `switched to ${command}`;
  return profile ? switched : `${switched}\n${staleWarning(command)}`;
}

try {
  console.log(run(process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
