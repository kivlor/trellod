#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { loadCredentials, saveCredentials, CONFIG_PATH } from "./config";
import { Trello, TrelloError, type Label, type List } from "./trello";

const HELP = `trellod - control Trello boards from the command line

Usage:
  trellod boards                                  List your open boards (to find a board ID)
  trellod lists  <boardId>                       List the open lists on a board
  trellod tasks  <boardId> [--list <name|id>]     List open tasks (cards) on a board
  trellod get    <boardId> <cardId>               Show one task
  trellod create <boardId> --name <text> [--list <name|id>] [--desc <text>] [--due <iso>] [--top]
                 [--label <name|id|color>]...     Create a task (defaults to the board's first list)
  trellod labels <boardId>                        List the labels defined on a board
  trellod label  <boardId> <cardId> [--add <label>]... [--remove <label>]...
                                                  Add or remove labels on a task
                 Labels match by ID, then name (case-insensitive), then colour for unnamed labels.
                 --create-labels makes any missing label on the board (with --color <color> if given).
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

/** Match a label by ID, then name (case-insensitive), then colour for unnamed labels. */
function findLabel(labels: Label[], ref: string): Label | undefined {
  const lower = ref.toLowerCase();
  const byId = labels.find((l) => l.id === ref);
  if (byId) return byId;
  const byName = labels.filter((l) => l.name.toLowerCase() === lower);
  if (byName.length > 1) fail(`Label name '${ref}' is ambiguous on this board; use a label ID from 'trellod labels'.`);
  if (byName[0]) return byName[0];
  const byColor = labels.filter((l) => !l.name && l.color === lower);
  if (byColor.length > 1) fail(`Colour '${ref}' matches several unnamed labels; use a label ID from 'trellod labels'.`);
  return byColor[0];
}

/** Resolve label refs to labels, creating missing ones on the board only when asked. */
async function resolveLabels(
  trello: Trello,
  boardId: string,
  refs: string[],
  opts: { create?: boolean; color?: string },
): Promise<Label[]> {
  if (refs.length === 0) return [];
  const labels = await trello.getLabels(boardId);
  const out: Label[] = [];
  for (const ref of refs) {
    let label = findLabel(labels, ref);
    if (!label) {
      if (!opts.create) {
        const known = labels.map((l) => l.name || `(${l.color})`).join(", ") || "none";
        fail(`No label '${ref}' on this board. Available: ${known}. Pass --create-labels to create it.`);
      }
      // POST /labels only accepts the full board ID, not a short link.
      const fullId = boardId.length === 24 ? boardId : (await trello.getBoard(boardId)).id;
      label = await trello.createLabel(fullId, ref, opts.color);
      labels.push(label);
    }
    if (!out.some((l) => l.id === label!.id)) out.push(label);
  }
  return out;
}

const labelView = (l: Label) => ({ id: l.id, name: l.name, color: l.color });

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
      label: { type: "string", multiple: true },
      add: { type: "string", multiple: true },
      remove: { type: "string", multiple: true },
      "create-labels": { type: "boolean" },
      color: { type: "string" },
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
      const labels = await resolveLabels(trello, boardId, values.label ?? [], {
        create: values["create-labels"],
        color: values.color,
      });
      const card = await trello.createCard({
        idList: list.id,
        name,
        desc: values.desc,
        due: values.due,
        pos: values.top ? "top" : "bottom",
        idLabels: labels.length ? labels.map((l) => l.id).join(",") : undefined,
      });
      out({ id: card.id, name: card.name, list: list.name, labels: labels.map(labelView), url: card.shortUrl });
      return;
    }

    case "labels": {
      out((await trello.getLabels(boardId)).map(labelView));
      return;
    }

    case "label": {
      const adds = values.add ?? [];
      const removes = values.remove ?? [];
      if (adds.length === 0 && removes.length === 0) fail("Give at least one --add or --remove.", 2);
      const card = await cardOnBoard(trello, boardId, need(args[1], "<cardId>"));
      const toAdd = await resolveLabels(trello, card.idBoard, adds, {
        create: values["create-labels"],
        color: values.color,
      });
      const toRemove = await resolveLabels(trello, card.idBoard, removes, {});
      const current = new Set(card.labels.map((l) => l.id));
      // Skip no-ops: Trello errors when adding a label the card already has.
      for (const l of toAdd) if (!current.has(l.id)) await trello.addLabel(card.id, l.id);
      for (const l of toRemove) if (current.has(l.id)) await trello.removeLabel(card.id, l.id);
      const after = await trello.getCard(card.id);
      out({ id: after.id, name: after.name, labels: after.labels.map(labelView) });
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
