# claude-switcher

This is a small, unofficial command-line tool for managing Claude Code profiles on one computer.

## What a profile includes

A profile contains sensitive sign-in data and account details. Your projects, settings and MCP server configuration stay shared across profiles. An older profile marked `(no profile)` predates version 0.2.0 and lacks account details.

## Privacy and limitations

Treat saved profiles as private. Keep them out of source control, bug reports and shared folders. Uninstalling the package leaves saved profiles on disk.

A running Claude Code session can still write to local account state. If the displayed account looks wrong, stop and use Claude Code’s own sign-in flow.

## Reporting a problem

Include your operating system, Node.js version, package version and what you expected to see. Replace account names and email addresses with examples. Please leave out configuration files and sign-in data.

[MIT license](LICENSE)
