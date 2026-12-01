---
name: trellod
description: Read, create and delete Trello tasks (cards) on a board using the local `trellod` CLI. Use whenever the user asks to check, add, list, look up or remove Trello tasks or cards, mentions a Trello board or a trello.com/b/... link, or wants work tracked on Trello. Prefer this over calling the Trello API directly or using a Trello MCP connector.
---

# trellod

`trellod` is a CLI on the PATH that talks to Trello with the user's credentials already configured.
Never ask the user for API keys and never call the Trello REST API yourself — run `trellod` instead.

## Board IDs

Every task command takes a board ID first. Either form works:
- the short link from a board URL: `https://trello.com/b/4cKNafh3/develop` → `4cKNafh3`
- the full 24-character ID

If you don't know the board, run `trellod boards` and pick by name. If more than one board could match, ask the user.

## Commands

```bash
trellod boards                                     # [{id, name, shortLink}]
trellod lists  <boardId>                           # [{id, name}] open lists (columns), in board order
trellod tasks  <boardId> [--list <name|id>]        # [{id, name, list, due, labels, url}] open cards
trellod get    <boardId> <cardId>                  # full card, including desc and list name
trellod create <boardId> --name "<title>" [--list <name|id>] [--desc "<text>"] [--due <ISO 8601>] [--top]
                                                   # → {id, name, list, url}
trellod delete <boardId> <cardId> [--archive]      # → {deleted|archived, name}
```

- List names match case-insensitively (`--list "in progress"` works).
- `create` without `--list` adds to the board's first list, at the bottom (`--top` puts it at the top).
- `--desc` accepts Markdown. Use `$'...'` or a heredoc for multi-line text.

## Output and errors

stdout is always JSON. On failure, stderr gets `{"error": "..."}` and the exit code is non-zero
(1 for Trello or lookup errors, 2 for bad usage). Read the error before retrying. For example,
"No open list 'X' on this board. Available: ..." tells you the valid list names.

## Deleting

`delete` is **permanent**. Unless the user explicitly asked to delete:
- prefer `--archive`, which can be undone in Trello
- confirm with the user before deleting more than one card

`get` and `delete` refuse a card that isn't on the board you passed. If you get that error, recheck the
board, not the command.

## Typical flows

Find and remove a task by name:
```bash
trellod tasks 4cKNafh3 --list "To Do"     # find the card id by name
trellod delete 4cKNafh3 <cardId> --archive
```

Add a task to a specific column:
```bash
trellod lists 4cKNafh3                    # check the column names
trellod create 4cKNafh3 --list "Doing" --name "Write release notes" --desc "For v0.2"
```

When you report back to the user, include each card's `url`.
