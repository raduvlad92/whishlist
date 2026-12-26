import type { ConvexReactClient } from "convex/react";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { type GetToken, readPicture } from "./pictures.ts";
import { type Entry, zip } from "./zip.ts";

const AT_ONCE = 4;
/** What stands in place of a picture that we could not fetch. */
const MISSING = "missing";

type Collected = {
  file: Blob;
  type: "json" | "zip";
  /** How many pictures should be in there and are not. */
  missing: number;
};

/**
 * Everything the organiser entered, in one file for them to keep. With pictures it is a ZIP file, in
 * which `wishlist.json` says which of them belongs to what.
 */
export async function collect(convex: ConvexReactClient, getToken: GetToken): Promise<Collected> {
  const { listIds, privateIdeas, ...rest } = await convex.query(api.owner.data.overview);
  const lists = [];
  // One after the other, because all of them together can be too much for one answer.
  for (const listId of listIds) {
    const list = await convex.query(api.owner.data.list, { listId });
    if (list) lists.push(list);
  }

  const onLists = lists.flatMap(({ title, cover, ideas }) => [{ title, picture: cover }, ...ideas]);
  const pictures = await fetchAll([...onLists, ...privateIdeas], getToken);
  const fileOf = (picture: string | null) => picture && (pictures.get(picture)?.name ?? MISSING);
  const withFile = <Idea extends { picture: string | null }>(idea: Idea) => ({
    ...idea,
    picture: fileOf(idea.picture),
  });
  const all = {
    about: m.data_about(),
    savedAt: new Date().toISOString(),
    ...rest,
    lists: lists.map(({ ideas, ...list }) => ({
      ...list,
      cover: fileOf(list.cover),
      ideas: ideas.map(withFile),
    })),
    privateIdeas: privateIdeas.map(withFile),
  };
  const text = JSON.stringify(all, null, 2);
  const files = [...pictures.values()].filter((entry) => entry !== null);
  const missing = pictures.size - files.length;
  if (files.length === 0) {
    return { file: new Blob([text], { type: "application/json" }), type: "json", missing };
  }
  const content = new TextEncoder().encode(text);
  return {
    file: zip([{ name: "wishlist.json", content }, ...files], new Date()),
    type: "zip",
    missing,
  };
}

type WithPicture = { title: string; picture: string | null };

/** The file of each picture, or null if it did not arrive. Copies share theirs. */
async function fetchAll(all: WithPicture[], getToken: GetToken) {
  const files = new Map<string, Entry | null>();
  const names = new Map<string, string>();
  for (const { picture, title } of all) {
    if (!picture || files.has(picture)) continue;
    files.set(picture, null);
    names.set(picture, pictureName(files.size, title));
  }
  const waiting = names.entries();
  const work = async () => {
    for (const [id, name] of waiting) {
      const read = () => readPicture(id, "large", getToken);
      const file = (await read()) ?? (await read());
      if (file) files.set(id, { name, content: new Uint8Array(await file.arrayBuffer()) });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return files;
}

const NAME_LENGTH = 60;

/** Starts with a number, so no two are the same, and has nothing that a system does not allow. */
export function pictureName(number: number, title: string): string {
  const allowed = title.replace(/[\p{Cc}<>:"/\\|?*]+/gu, " ").replace(/\s+/g, " ");
  const short = [...allowed.trim()].slice(0, NAME_LENGTH).join("");
  return `pictures/${`${number} ${short}`.replace(/[. ]+$/, "")}.webp`;
}
