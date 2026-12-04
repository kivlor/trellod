import type { Credentials } from "./config";

const BASE = "https://api.trello.com/1";

export interface List {
  id: string;
  name: string;
  closed: boolean;
  pos: number;
}

export interface Label {
  id: string;
  name: string;
  color: string | null;
}

export interface Card {
  id: string;
  name: string;
  desc: string;
  idBoard: string;
  idList: string;
  due: string | null;
  dueComplete: boolean;
  closed: boolean;
  url: string;
  shortUrl: string;
  dateLastActivity: string;
  labels: Label[];
}

const CARD_FIELDS =
  "name,desc,idBoard,idList,due,dueComplete,closed,url,shortUrl,dateLastActivity,labels";

export class TrelloError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export class Trello {
  constructor(private creds: Credentials) {}

  private async request<T>(
    method: string,
    path: string,
    params: Record<string, string | undefined> = {},
  ): Promise<T> {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);

    // Credentials go in the Authorization header, not the URL, so they never show up in logs.
    const res = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        Authorization: `OAuth oauth_consumer_key="${this.creds.key}", oauth_token="${this.creds.token}"`,
      },
    });
    const text = await res.text();
    if (!res.ok) throw new TrelloError(res.status, `Trello ${method} ${path} failed (${res.status}): ${text}`);
    return (text ? JSON.parse(text) : {}) as T;
  }

  /** Accepts a full board ID or a short link and returns the canonical board. */
  getBoard(boardId: string): Promise<{ id: string; name: string; url: string }> {
    return this.request("GET", `/boards/${boardId}`, { fields: "name,url" });
  }

  getBoards(): Promise<{ id: string; name: string; shortLink: string; closed: boolean }[]> {
    return this.request("GET", "/members/me/boards", { fields: "name,shortLink,closed", filter: "open" });
  }

  getLists(boardId: string): Promise<List[]> {
    return this.request("GET", `/boards/${boardId}/lists`, { filter: "open", fields: "name,closed,pos" });
  }

  getCards(boardId: string): Promise<Card[]> {
    return this.request("GET", `/boards/${boardId}/cards/open`, { fields: CARD_FIELDS });
  }

  getCard(cardId: string): Promise<Card> {
    return this.request("GET", `/cards/${cardId}`, { fields: CARD_FIELDS });
  }

  createCard(input: {
    idList: string;
    name: string;
    desc?: string;
    due?: string;
    pos?: string;
    idLabels?: string;
  }): Promise<Card> {
    return this.request("POST", "/cards", input);
  }

  getLabels(boardId: string): Promise<Label[]> {
    return this.request("GET", `/boards/${boardId}/labels`, { fields: "name,color", limit: "1000" });
  }

  createLabel(idBoard: string, name: string, color?: string): Promise<Label> {
    // Trello treats the string "null" as "no colour".
    return this.request("POST", "/labels", { idBoard, name, color: color ?? "null" });
  }

  addLabel(cardId: string, labelId: string): Promise<unknown> {
    return this.request("POST", `/cards/${cardId}/idLabels`, { value: labelId });
  }

  removeLabel(cardId: string, labelId: string): Promise<unknown> {
    return this.request("DELETE", `/cards/${cardId}/idLabels/${labelId}`);
  }

  deleteCard(cardId: string): Promise<unknown> {
    return this.request("DELETE", `/cards/${cardId}`);
  }

  archiveCard(cardId: string): Promise<Card> {
    return this.request("PUT", `/cards/${cardId}`, { closed: "true" });
  }
}
