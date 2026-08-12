# claude-switcher

Switch between multiple Claude Code accounts from one command.

Claude Code holds one login at a time. This saves each login under a name and swaps them back in, instead of logging out and back in.

## Setup

1. Node 18+, Claude Code logged in.

2. Install:

```
git clone https://github.com/mydd7/claude-switcher
cd claude-switcher
npm install -g .
```

3. Save the account you are logged in with:

```
claude-switch add perso
```

4. Log in with the second account (`claude`, then `/login`) and save it too:

```
claude-switch add work
```

## Usage

```
claude-switch                  list saved accounts
claude-switch <name>           switch to an account
claude-switch add <name>       save the current login as <name>
claude-switch rm <name>        delete a saved account
claude-switch rename <a> <b>   rename a saved account
```

```
$ claude-switch
* perso
  work

$ claude-switch work
switched from perso to work
```

No limit on the number of accounts. Names take letters, digits, dot, dash and underscore.

Close every running Claude Code session before switching. A live session refreshes its token on disk, and that write lands on whichever account is active at that moment.

## How it works

An account is two things. Credentials live in `~/.claude/.credentials.json`, or in the macOS keychain under the `Claude Code-credentials` service. Identity lives in `~/.claude.json`, under `oauthAccount`, `userID` and the entitlement caches next to them — that is what Claude Code reads to know whose account it is on.

Both are needed. Swapping credentials alone leaves the previous account in place, and Claude Code keeps running under it.

Saved accounts hold a copy of each, one file per account in `~/.claude/accounts/`, plus an `active` file naming the current one. Installing an account writes its credentials back and merges its identity keys into `~/.claude.json`; every other key in that file — projects, MCP servers, settings — is left untouched.

Some keys of `~/.claude.json` are already indexed by account or organisation uuid and hold every account at once. Those are left shared: swapping one would drop the entry of the account being left.

Switching first writes the current credentials and identity back into the account they came from, so a token refreshed since the last switch is kept, then installs the target account.

Tokens are copied between those locations and nowhere else. Nothing is sent out, nothing is logged.

`CLAUDE_CONFIG_DIR` is honoured if you set it, same as Claude Code.

## Accounts saved before 0.2.0

Those hold credentials only, and `claude-switch` marks them `(no profile)`. They still switch, but the identity does not follow, so Claude Code stays on the previous account. Save each one again to fix it: switch to the account, run `/login` in Claude Code, then `claude-switch add <name>`.

## Uninstall

```
npm uninstall -g claude-switcher
```

Saved accounts stay in `~/.claude/accounts/`, delete the directory to drop them.

## Tests

```
npm test
```

## License

MIT
