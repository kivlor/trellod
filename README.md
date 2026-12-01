# trellod

A small Bun CLI that lets agents work with Trello boards without handling API keys themselves.

## Setup

    bun install
    bun link          # puts `trellod` on your PATH

Credentials are read from `TRELLO_API_KEY` and `TRELLO_API_TOKEN` (or `TRELLO_TOKEN`).
If those aren't set, it falls back to `~/.config/trellod/config.json`, written by
`trellod auth --key <key> --token <token>`.

## Commands

    trellod boards                                   # find board IDs
    trellod lists  <boardId>
    trellod tasks  <boardId> [--list <name|id>]
    trellod get    <boardId> <cardId>
    trellod create <boardId> --name <text> [--list <name|id>] [--desc <text>] [--due <iso>] [--top]
    trellod delete <boardId> <cardId> [--archive]

`<boardId>` can be the full ID or the short link from the board URL (`trello.com/b/<shortLink>/...`).
Output is JSON on stdout. Errors are `{"error": "..."}` on stderr with a non-zero exit code.
`get` and `delete` refuse to act on a card that isn't on the named board.
`create` uses the board's first list unless `--list` is given.

Build a standalone binary with `bun run build` (outputs `dist/trellod`).

## Agent skill

`.claude/skills/trellod/SKILL.md` teaches Claude Code agents to use the CLI. It loads automatically
in this repo. To make it available in every project, symlink it into your user skills:

    ln -s "$PWD/.claude/skills/trellod" ~/.claude/skills/trellod
