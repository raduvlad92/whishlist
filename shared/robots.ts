/** What we call ourselves when we ask a shop for something. */
export const USER_AGENT = "LinkPreview/1.0";
const OUR_NAME = "linkpreview";

type Rule = { isAllowed: boolean; pattern: string };

/**
 * Whether a shop's robots.txt lets us read a page, by the rules of RFC 9309. An empty one allows
 * everything.
 */
export function mayRead(robots: string, address: string): boolean {
  const { pathname, search } = new URL(address);
  const matching = rulesFor(robots).filter(({ pattern }) => matches(pattern, pathname + search));
  // The most precise one counts. If two are as precise, the standard wants the friendlier one.
  const most = Math.max(...matching.map(({ pattern }) => pattern.length));
  const strongest = matching.filter(({ pattern }) => pattern.length === most);
  return strongest.length === 0 || strongest.some(({ isAllowed }) => isAllowed);
}

/** Those for us, or those for everyone if there are none. */
function rulesFor(robots: string): Rule[] {
  const rules = new Map<string, Rule[]>();
  let names: string[] = [];
  let isNaming = false;
  for (const line of robots.split(/[\r\n]+/)) {
    const [, key, value] = /^\s*([a-z-]+)\s*:\s*([^#]*?)\s*(?:#.*)?$/i.exec(line) ?? [];
    const word = key?.toLowerCase();
    if (word === "user-agent") {
      const name = value!.toLowerCase().split("/")[0]!;
      names = isNaming ? [...names, name] : [name];
      if (!rules.has(name)) rules.set(name, []);
      isNaming = true;
    } else if (word === "allow" || word === "disallow") {
      isNaming = false;
      // Without a path, it says nothing.
      const rule = { isAllowed: word === "allow", pattern: value! };
      if (value) for (const name of names) rules.get(name)!.push(rule);
    }
  }
  return rules.get(OUR_NAME) ?? rules.get("*") ?? [];
}

/** "*" stands for anything, and "$" for the end. Without it, whatever comes after is fine. */
function matches(pattern: string, path: string): boolean {
  const isWhole = pattern.endsWith("$");
  const [start, ...others] = (isWhole ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(start!)) return false;
  let at = start!.length;
  const end = isWhole ? others.pop() : undefined;
  for (const part of others) {
    const found = path.indexOf(part, at);
    if (found === -1) return false;
    at = found + part.length;
  }
  if (!isWhole) return true;
  return end === undefined
    ? at === path.length
    : path.length - end.length >= at && path.endsWith(end);
}
