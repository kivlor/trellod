#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { loadCredentials, saveCredentials, CONFIG_PATH } from "./config";
import { Trello, TrelloError, type List } from "./trello";

const HELP = `trellod - control Trello boards from the command line

Usage:
  trellod boards                                  List your open boards (to find a board ID)
  trellod lists  <boardId>                       List the open lists on a board
  trellod tasks  <boardId> [--list <name|id>]     List open tasks (cards) on a board
  trellod get    <boardId> <cardId>               Show one task
  trellod create <boardId> --name <text> [--list <name|id>] [--desc <text>] [--due <iso>] [--top]
                                                  Create a task (defaults to the board's first list)
  trellod delete <boardId> <cardId> [--archive]   Delete a task permanently (or archive it)
  trellod auth   --key <key> --token <token>      Save credentials to ${CONFIG_PATH}

Credentials come from TRELLO_API_KEY + TRELLO_API_TOKEN, falling back to the saved config.
Output is JSON on stdout. Errors are JSON on stderr with a non-zero exit code.
Every card command takes the board ID and refuses to touch a card on a different board.
`;

function out(data: unknown) {
  console.log(JSON.stringify(data, null, 2));
}

function fail(message: string, code = 1): never {
  console.error(JSON.stringify({ error: message }));
  process.exit(code);
}

function need(value: string | undefined, what: string): string {
  if (!value) fail(`Missing ${what}. Run 'trellod --help' for usage.`, 2);
  return value;
}

/** Match a list by ID first, then by name (case-insensitive). */
function resolveList(lists: List[], ref: string): List {
  const hit =
    lists.find((l) => l.id === ref) ?? lists.find((l) => l.name.toLowerCase() === ref.toLowerCase());
  if (!hit) fail(`No open list '${ref}' on this board. Available: ${lists.map((l) => l.name).join(", ")}`);
  return hit;
}

/** Fetch a card and confirm it lives on the board the caller named. */
async function cardOnBoard(trello: Trello, boardId: string, cardId: string) {
  const [board, card] = await Promise.all([trello.getBoard(boardId), trello.getCard(cardId)]);
  if (card.idBoard !== board.id) fail(`Card ${cardId} is not on board ${boardId} (${board.name}).`);
  return card;
}

async function main() {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: {
      list: { type: "string", short: "l" },
      name: { type: "string", short: "n" },
      desc: { type: "string", short: "d" },
      due: { type: "string" },
      top: { type: "boolean" },
      archive: { type: "boolean" },
      key: { type: "string" },
      token: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });

  const [command, ...args] = positionals;
  if (!command || values.help || command === "help") {
    console.log(HELP);
    return;
  }

  if (command === "auth") {
    await saveCredentials({ key: need(values.key, "--key"), token: need(values.token, "--token") });
    out({ saved: CONFIG_PATH });
    return;
  }

  const trello = new Trello(await loadCredentials());

  if (command === "boards") {
    out((await trello.getBoards()).map(({ id, name, shortLink }) => ({ id, name, shortLink })));
    return;
  }

  const boardId = need(args[0], "<boardId>");

  switch (command) {
    case "lists": {
      const lists = await trello.getLists(boardId);
      out(lists.map(({ id, name }) => ({ id, name })));
      return;
    }

    case "tasks": {
      const [lists, cards] = await Promise.all([trello.getLists(boardId), trello.getCards(boardId)]);
      const listName = new Map(lists.map((l) => [l.id, l.name]));
      const filter = values.list ? resolveList(lists, values.list).id : undefined;
      out(
        cards
          .filter((c) => !filter || c.idList === filter)
          .map((c) => ({
            id: c.id,
            name: c.name,
            list: listName.get(c.idList) ?? c.idList,
            due: c.due,
            labels: c.labels.map((l) => l.name || l.color),
            url: c.shortUrl,
          })),
      );
      return;
    }

    case "get": {
      const card = await cardOnBoard(trello, boardId, need(args[1], "<cardId>"));
      const lists = await trello.getLists(card.idBoard);
      out({ ...card, list: lists.find((l) => l.id === card.idList)?.name ?? null });
      return;
    }

    case "create": {
      const name = need(values.name, "--name");
      const lists = await trello.getLists(boardId);
      if (lists.length === 0) fail(`Board ${boardId} has no open lists to add a task to.`);
      const list = values.list ? resolveList(lists, values.list) : lists[0]!;
      const card = await trello.createCard({
        idList: list.id,
        name,
        desc: values.desc,
        due: values.due,
        pos: values.top ? "top" : "bottom",
      });
      out({ id: card.id, name: card.name, list: list.name, url: card.shortUrl });
      return;
    }

    case "delete": {
      const card = await cardOnBoard(trello, boardId, need(args[1], "<cardId>"));
      if (values.archive) {
        await trello.archiveCard(card.id);
        out({ archived: card.id, name: card.name });
      } else {
        await trello.deleteCard(card.id);
        out({ deleted: card.id, name: card.name });
      }
      return;
    }

    default:
      fail(`Unknown command '${command}'. Run 'trellod --help' for usage.`, 2);
  }
}

main().catch((err) => {
  if (err instanceof TrelloError && err.status === 401) fail("Trello rejected the credentials (401).");
  fail(err instanceof Error ? err.message : String(err));
});
