/** Projects (connection groups): a name on the connection, a color made from the name */

/** Colors that read well on light and dark backgrounds; environment colors stay separate */
const COLORS = ['#7c5cd6', '#2f9e8f', '#d0742c', '#c2477f', '#4f7fd8', '#8a9a2a', '#b65bc4', '#3d9bc2'];

export function projectColor(name: string): string {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

/** `2Solar` → `2S`, `legacy local docker` → `LL` */
export function projectBadge(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Connections grouped by project: named projects A–Z first, connections without a project last */
export function groupByProject<T extends { group?: string | null }>(items: T[]): { group: string | null; items: T[] }[] {
  const map = new Map<string, T[]>();
  const none: T[] = [];
  for (const it of items) {
    const g = it.group?.trim();
    if (!g) none.push(it);
    else (map.get(g) ?? map.set(g, []).get(g)!).push(it);
  }
  const named = [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([group, list]) => ({ group, items: list }));
  return none.length ? [...named, { group: null, items: none }] : named;
}

/**
 * Where a newly opened connection goes in the rail: right after the open connections of its project,
 * so a project's connections stay together (⌘1…⌘9 follow this order).
 */
export function insertGrouped(order: string[], id: string, groupOf: (id: string) => string | null | undefined): string[] {
  const rest = order.filter((o) => o !== id);
  const g = groupOf(id)?.trim() || null;
  if (!g) return [...rest, id];
  let last = -1;
  rest.forEach((o, i) => {
    if ((groupOf(o)?.trim() || null) === g) last = i;
  });
  if (last < 0) return [...rest, id];
  return [...rest.slice(0, last + 1), id, ...rest.slice(last + 1)];
}

/** A connection's project: set by the user, or guessed (`auto`) */
export interface ProjectInfo {
  name: string;
  auto: boolean;
}

/** words that name an environment, not a project */
const ENV_WORDS = new Set(['dev', 'develop', 'development', 'staging', 'stage', 'stg', 'prod', 'production', 'prd', 'live', 'local', 'localhost', 'test', 'testing', 'qa', 'uat', 'acc', 'acceptance', 'demo', 'copy', 'backup', 'old', 'new', 'db', 'mysql', 'sqlite']);

/** `2Solar-staging DB` → `2Solar`; null when the name has nothing but environment words */
export function namePrefix(name: string): string | null {
  const words = name.split(/[\s\-_./()[\]]+/).filter(Boolean);
  return words.find((w) => !ENV_WORDS.has(w.toLowerCase()) && !/^\d+$/.test(w)) ?? null;
}

interface Guessable {
  id: string;
  name: string;
  group?: string | null;
  database?: string | null;
  filePath?: string | null;
}

/** The database a connection opens: the default database, or the SQLite file name */
function databaseOf(c: Guessable): string | null {
  if (c.database?.trim()) return c.database.trim();
  const file = c.filePath?.split('/').pop()?.replace(/\.(sqlite3?|db3?|s3db)$/i, '');
  return file?.trim() || null;
}

/**
 * Projects of all connections. A project typed by the user always wins. Without one, a connection is
 * grouped (1) with others whose names start with the same word (`2solar dev`, `2Solar-prod`), or with a
 * project of that name, else (2) with others that open the same database. A guess needs at least two
 * connections; a lonely connection has no project.
 */
export function effectiveProjects(connections: Guessable[]): Map<string, ProjectInfo> {
  const out = new Map<string, ProjectInfo>();
  const explicit = new Map<string, string>(); // lower case → name as typed
  for (const c of connections) {
    const g = c.group?.trim();
    if (g) {
      // "Shop" and "shop " are one project, shown with the first spelling
      if (!explicit.has(g.toLowerCase())) explicit.set(g.toLowerCase(), g);
      out.set(c.id, { name: explicit.get(g.toLowerCase())!, auto: false });
    }
  }
  const open = connections.filter((c) => !out.has(c.id));

  // (1) first word of the name
  const byPrefix = new Map<string, Guessable[]>();
  for (const c of open) {
    const p = namePrefix(c.name)?.toLowerCase();
    if (p) (byPrefix.get(p) ?? byPrefix.set(p, []).get(p)!).push(c);
  }
  for (const [p, list] of byPrefix) {
    const joinsExplicit = explicit.has(p);
    if (list.length < 2 && !joinsExplicit) continue;
    const name = explicit.get(p) ?? namePrefix(list[0].name)!;
    for (const c of list) out.set(c.id, { name, auto: true });
  }

  // (2) same database
  const byDb = new Map<string, Guessable[]>();
  for (const c of open) {
    if (out.has(c.id)) continue;
    const db = databaseOf(c)?.toLowerCase();
    if (db) (byDb.get(db) ?? byDb.set(db, []).get(db)!).push(c);
  }
  for (const [db, list] of byDb) {
    if (list.length < 2 && !explicit.has(db)) continue;
    const name = explicit.get(db) ?? databaseOf(list[0])!;
    for (const c of list) out.set(c.id, { name, auto: true });
  }
  return out;
}

/** Two project names are the same project when they match ignoring case and surrounding spaces. */
export const projectKey = (name: string) => name.trim().toLowerCase();
export const sameProject = (a: string | null | undefined, b: string | null | undefined) => !!a?.trim() && !!b?.trim() && projectKey(a) === projectKey(b);

/** Names once each (the first spelling wins), trimmed, empty ones left out; order kept */
export function uniqueProjects(names: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of names) {
    const name = n?.trim();
    if (!name || seen.has(projectKey(name))) continue;
    seen.add(projectKey(name));
    out.push(name);
  }
  return out;
}

/**
 * The projects the user has made, kept apart from the connections: a project is otherwise only a name
 * on its connections, and would vanish with its last connection. Adds the projects typed on connections.
 */
export function addKnownProjects(names: string[], connections: { group?: string | null }[]): string[] {
  return uniqueProjects([...names, ...connections.map((c) => c.group)]);
}

/** Every project, A–Z: the saved ones and those of the connections (typed or guessed) */
export function allProjectNames(saved: string[], connections: Guessable[]): string[] {
  return uniqueProjects([...saved, ...[...effectiveProjects(connections).values()].map((p) => p.name)]).sort((a, b) => a.localeCompare(b));
}

/** Groups for the start screen: projects with connections and empty ones, A–Z; connections without a project last */
export function withEmptyProjects<T>(groups: { group: string | null; items: T[] }[], empty: string[]): { group: string | null; items: T[] }[] {
  const named = [...groups.filter((g) => g.group), ...empty.filter((n) => !groups.some((g) => sameProject(g.group, n))).map((group) => ({ group, items: [] as T[] }))];
  named.sort((a, b) => a.group!.localeCompare(b.group!));
  return [...named, ...groups.filter((g) => !g.group)];
}

/** "5 min ago", "2 h ago", "Yesterday", "3 days ago", "12 Oct" */
export function relativeTime(ts: number | undefined, now = Date.now()): string {
  if (!ts) return 'Never';
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return 'Just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Production first, then staging, dev, local: the dangerous ones stand out at the top */
export const ENV_ORDER: Record<string, number> = { prod: 0, staging: 1, dev: 2, local: 3 };

/**
 * `items` (in their default order) in the order the user dragged them into. An item that is not in `order`, such as
 * a new connection, goes right after the item before it in the default order, or first when there is none: a new
 * production connection does not end up below the local ones. `key` names an item in `order`.
 */
export function applyOrder<T>(items: T[], order: string[], key: (item: T) => string): T[] {
  const byKey = new Map(items.map((item) => [key(item), item]));
  const out: T[] = [...new Set(order)].filter((k) => byKey.has(k)).map((k) => byKey.get(k) as T);
  const placed = new Set(out);
  items.forEach((item, i) => {
    if (placed.has(item)) return;
    // the item before it is placed already, dragged or not
    out.splice(i === 0 ? 0 : out.indexOf(items[i - 1]) + 1, 0, item);
    placed.add(item);
  });
  return out;
}

/** Start screen groups in the user's project order (names any case); connections without a project stay last */
export function orderProjects<T extends { group: string | null }>(groups: T[], order: string[]): T[] {
  const keys = order.map(projectKey);
  return [...applyOrder(groups.filter((g) => g.group), keys, (g) => projectKey(g.group!)), ...groups.filter((g) => !g.group)];
}

/** A project's connections: in the user's order, the others at their place by environment (production first), then name */
export function orderConnections<T extends { id: string; name: string; environment: string }>(items: T[], order: string[]): T[] {
  const byDefault = [...items].sort((a, b) => (ENV_ORDER[a.environment] ?? 9) - (ENV_ORDER[b.environment] ?? 9) || a.name.localeCompare(b.name));
  return applyOrder(byDefault, order, (c) => c.id);
}

/** `list` with `item` moved next to `target`: before it, or after it. Unchanged when either is missing or they are the same. */
export function moveNextTo(list: string[], item: string, target: string, before: boolean): string[] {
  if (item === target || !list.includes(item) || !list.includes(target)) return list;
  const rest = list.filter((x) => x !== item);
  const i = rest.indexOf(target) + (before ? 0 : 1);
  return [...rest.slice(0, i), item, ...rest.slice(i)];
}
