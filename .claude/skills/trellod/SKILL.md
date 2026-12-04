---
name: trellod
description: Read, create, label and delete Trello tasks (cards) on a board using the local `trellod` CLI. Use whenever the user asks to check, add, list, look up, label/tag or remove Trello tasks or cards, mentions a Trello board or a trello.com/b/... link, or wants work tracked on Trello. Prefer this over calling the Trello API directly or using a Trello MCP connector.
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
               [--label <label>]...                # → {id, name, list, labels, url}
trellod labels <boardId>                           # [{id, name, color}] labels defined on the board
trellod label  <boardId> <cardId> [--add <label>]... [--remove <label>]...
                                                   # → {id, name, labels} the card's labels afterwards
trellod delete <boardId> <cardId> [--archive]      # → {deleted|archived, name}
```

- List names match case-insensitively (`--list "in progress"` works).
- `create` without `--list` adds to the board's first list, at the bottom (`--top` puts it at the top).
- `--label`, `--add` and `--remove` can be repeated. A label matches by ID, then name (case-insensitive),
  then colour for unnamed labels (e.g. `--add red`). Adding a label the card already has, or removing one
  it doesn't have, is a harmless no-op.
- A label that doesn't exist on the board is an error listing the ones that do. Add `--create-labels`
  (optionally with `--color <green|yellow|orange|red|purple|blue|sky|lime|pink|black>`) to create it, but
  only when the user wants a new label — otherwise pick from the existing ones.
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

Label a task:
```bash
trellod labels 4cKNafh3                   # see which labels exist
trellod label 4cKNafh3 <cardId> --add "Bug" --add red --remove "Needs triage"
```

When you report back to the user, include each card's `url`.
