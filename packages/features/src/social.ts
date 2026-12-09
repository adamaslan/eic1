import {
  AppError,
  DEFAULT_SLOTS,
  HANDLE_MAX,
  MAX_KEYWORDS,
  NoteSchema,
  SETTINGS_RECORD_ID,
  SettingsSchema,
  ConnectionSchema,
  type Connection,
  type Item,
  type Note,
  type Settings,
} from "@veil/core";
import type { UnlockedVault } from "@veil/vault";

export const PICKS_LIMIT = 3;

export function defaultSettings(): Settings {
  return SettingsSchema.parse({ slots: DEFAULT_SLOTS, schemaVersion: 1 });
}

/** A missing or unreadable settings record falls back to defaults; it is only rewritten on the next save. */
export async function loadSettings(vault: UnlockedVault): Promise<Settings> {
  const raw = await vault.getJson(SETTINGS_RECORD_ID);
  if (raw === null) return defaultSettings();
  const parsed = SettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : defaultSettings();
}

export function isFeatureEnabled(settings: Settings, feature: string): boolean {
  return settings.features[feature] !== false;
}

const SETTINGS_CAS_RETRIES = 5;

/**
 * Flips one feature flag without clobbering concurrent settings writes: read, merge, and
 * compare-and-swap, retrying on a conflict. An inaccessible vault fails closed via the vault's own error.
 */
export async function setFeatureEnabled(vault: UnlockedVault, feature: string, enabled: boolean): Promise<Settings> {
  for (let attempt = 0; attempt < SETTINGS_CAS_RETRIES; attempt++) {
    const raw = await vault.getJson(SETTINGS_RECORD_ID);
    const parsed = raw === null ? null : SettingsSchema.safeParse(raw);
    const current = parsed && parsed.success ? parsed.data : defaultSettings();
    const next: Settings = { ...current, features: { ...current.features, [feature]: enabled } };
    try {
      await vault.putJsonIfUnchanged("settings", SETTINGS_RECORD_ID, next, raw);
      return next;
    } catch {
      // Another writer saved settings first; retry against the fresh record.
    }
  }
  throw new AppError("Settings changed while updating. Try again.");
}

/**
 * Saves profile/settings edits without clobbering concurrent writes: the caller's fields are
 * merged over a FRESH read under compare-and-swap with retry. Feature flags are never changed
 * here (setFeatureEnabled only), so a stale form save cannot erase a flag change.
 */
export async function saveSettings(vault: UnlockedVault, settings: Settings): Promise<Settings> {
  for (let attempt = 0; attempt < SETTINGS_CAS_RETRIES; attempt++) {
    const raw = await vault.getJson(SETTINGS_RECORD_ID);
    const parsed = raw === null ? null : SettingsSchema.safeParse(raw);
    const current = parsed && parsed.success ? parsed.data : defaultSettings();
    const clean = SettingsSchema.parse({
      ...current,
      ...settings,
      features: current.features,
      keywords: normalizeKeywords(settings.keywords),
    });
    try {
      await vault.putJsonIfUnchanged("settings", SETTINGS_RECORD_ID, clean, raw);
      return clean;
    } catch {
      // Another writer saved settings first; retry against the fresh record.
    }
  }
  throw new AppError("Settings changed while saving. Try again.");
}

/**
 * Value-correct field diff: only fields whose VALUE differs from what the caller based
 * its edit on are included. Arrays compare by content, so a fresh-but-equal array (an
 * editor that rebuilds its keywords array on every submit) does not count as changed.
 */
export function changedSettingsFields(base: Settings, next: Settings): Partial<Settings> {
  const fields: Record<string, unknown> = {};
  for (const key of Object.keys(next) as (keyof Settings)[]) {
    const a = base[key];
    const b = next[key];
    if (Array.isArray(a) || Array.isArray(b)) {
      if (JSON.stringify(a) !== JSON.stringify(b)) fields[key as string] = b;
    } else if (!Object.is(b, a)) {
      fields[key as string] = b;
    }
  }
  return fields as Partial<Settings>;
}

/**
 * Applies a field patch onto the FRESH record inside each CAS attempt: fields a
 * concurrent writer saved between the editor's load and this save are never read into
 * the write at all (a merge onto a pre-load snapshot would revert them). Feature flags
 * stay owned by setFeatureEnabled. Same-field concurrent edits remain inherent
 * last-writer-wins. An optional guard may throw to abort against the fresh record.
 */
export async function saveSettingsFields(vault: UnlockedVault, fields: Partial<Settings>, guard?: (current: Settings) => void): Promise<Settings> {
  for (let attempt = 0; attempt < SETTINGS_CAS_RETRIES; attempt++) {
    const raw = await vault.getJson(SETTINGS_RECORD_ID);
    const parsed = raw === null ? null : SettingsSchema.safeParse(raw);
    const current = parsed && parsed.success ? parsed.data : defaultSettings();
    // Runs on the fresh record each attempt, so a check cannot go stale between read and write.
    guard?.(current);
    const clean = SettingsSchema.parse({
      ...current,
      ...fields,
      features: current.features,
      keywords: normalizeKeywords(fields.keywords ?? current.keywords),
    });
    try {
      await vault.putJsonIfUnchanged("settings", SETTINGS_RECORD_ID, clean, raw);
      return clean;
    } catch {
      // Another writer saved settings first; retry against the fresh record.
    }
  }
  throw new AppError("Settings changed while saving. Try again.");
}

/** Lowercases, trims, drops blanks and duplicates, and keeps at most MAX_KEYWORDS. */
export function normalizeKeywords(keywords: string[]): string[] {
  const seen = new Set<string>();
  for (const keyword of keywords) {
    const clean = keyword.trim().toLowerCase().slice(0, 40);
    if (clean) seen.add(clean);
  }
  return [...seen].slice(0, MAX_KEYWORDS);
}

/** Gives this vault a random author id the first time it needs one. */
export async function ensureAuthorId(vault: UnlockedVault, settings: Settings, newId: () => string): Promise<Settings> {
  if (settings.authorId) return settings;
  return saveSettings(vault, { ...settings, authorId: newId() });
}

/**
 * Saves the handle from inside the connect dialog, so a new person never has to leave the
 * link for the Connections page. Same rules as the Connections form: trimmed, non-empty, capped.
 */
export async function saveHandle(vault: UnlockedVault, rawHandle: string, newId: () => string): Promise<Settings> {
  const clean = rawHandle.trim();
  if (!clean) throw new AppError("Enter a handle.");
  const settings = await loadSettings(vault);
  const withId = await ensureAuthorId(vault, settings, newId);
  return saveSettings(vault, { ...withId, handle: clean.slice(0, HANDLE_MAX) });
}

/** A starting handle for a new person: short, lowercase, and easy to change. `random` is injectable for tests. */
export function suggestHandle(random: () => number = Math.random): string {
  const suffix = Math.floor(random() * 36 ** 4).toString(36).padStart(4, "0");
  return `friend-${suffix}`;
}

/**
 * Picks the listings that best match the user's categories and keywords, newest first among equals.
 * With no preferences, or when nothing matches, it falls back to the newest listings so the box is never empty.
 */
export function selectPicks(items: Item[], settings: Pick<Settings, "categories" | "keywords">, limit = PICKS_LIMIT): Item[] {
  const listings = items.filter((item) => item.type === "listing");
  const keywords = settings.keywords.map((keyword) => keyword.toLowerCase());
  const score = (item: Item): number => {
    let total = settings.categories.includes(item.category) ? 2 : 0;
    const text = `${item.title} ${item.description}`.toLowerCase();
    for (const keyword of keywords) {
      if (text.includes(keyword)) total += 1;
    }
    return total;
  };
  const time = (item: Item) => new Date(item.createdAt).getTime();
  return listings
    .map((item) => ({ item, score: score(item) }))
    .sort((a, b) => b.score - a.score || time(b.item) - time(a.item))
    .slice(0, limit)
    .map((entry) => entry.item);
}

/** Flips my like on a post and keeps the count in step. Returns the updated item. */
export async function toggleLike(vault: UnlockedVault, item: Item): Promise<Item> {
  const likedByMe = !item.likedByMe;
  const updated: Item = { ...item, likedByMe, likes: Math.max(0, item.likes + (likedByMe ? 1 : -1)) };
  await vault.putItem(updated);
  return updated;
}

export async function addNote(vault: UnlockedVault, text: string, deps: { newId: () => string; now: Date }): Promise<Note> {
  const note = NoteSchema.parse({
    id: deps.newId(),
    text: text.trim(),
    createdAt: deps.now.toISOString(),
    schemaVersion: 1,
  });
  await vault.putJson("note", note.id, note);
  return note;
}

/** Newest first. Records that no longer parse are skipped rather than failing the whole list. */
export async function listNotes(vault: UnlockedVault): Promise<Note[]> {
  const raw = await vault.listJson("note");
  return raw
    .flatMap((value) => {
      const parsed = NoteSchema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// In-flight connection record writes per unlocked-vault session. A connection-list read
// awaits the writes pending when it starts, so a screen that mounts while a
// hide/rename/remove is still committing sees committed post-write state instead of
// pre-write state. Scope and limits, deliberately narrow:
// - Registration is synchronous with the write call, so a read begun after the write call
//   began always awaits it. A read begun before a write may still return pre-write state.
// - Only updateConnection/removeConnection register. Share/chat-link import writes
//   (sharing.ts, chat-link.ts) bypass this registry; their flows show their own progress.
// - Writer-writer races (concurrent updates to the same record) keep last-commit-wins.
// - The registry is per UnlockedVault object, so writes from a previous locked session
//   can never block a new session's reads.
// - allSettled alone cannot bound a never-settling write, so the wait is time-bounded:
//   after the budget the read proceeds against committed state, which stays honest
//   because the uncommitted write has not taken effect.
const pendingConnectionWrites = new WeakMap<UnlockedVault, Set<Promise<unknown>>>();
const CONNECTION_WRITE_WAIT_MS = 5000;

function trackConnectionWrite<T>(vault: UnlockedVault, work: Promise<T>): Promise<T> {
  let pending = pendingConnectionWrites.get(vault);
  if (!pending) {
    pending = new Set();
    pendingConnectionWrites.set(vault, pending);
  }
  pending.add(work);
  const settle = () => {
    pending.delete(work);
  };
  work.then(settle, settle);
  return work;
}

async function awaitConnectionWrites(vault: UnlockedVault): Promise<void> {
  const pending = pendingConnectionWrites.get(vault);
  if (!pending || pending.size === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.allSettled([...pending]),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, CONNECTION_WRITE_WAIT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Connection values keep the author id; their vault record keys are `connection:${authorId}`. */
export async function listConnections(vault: UnlockedVault): Promise<Connection[]> {
  await awaitConnectionWrites(vault);
  const raw = await vault.listJson("connection");
  const byId = new Map<string, Connection>();
  for (const value of raw) {
    const parsed = ConnectionSchema.safeParse(value);
    if (!parsed.success) continue;
    const connection = parsed.data;
    const existing = byId.get(connection.id);
    if (!existing || Date.parse(connection.addedAt) > Date.parse(existing.addedAt)) {
      byId.set(connection.id, connection);
    }
  }
  return [...byId.values()].sort((a, b) => a.handle.localeCompare(b.handle));
}

export interface ConnectionSummary {
  connection: Connection;
  postCount: number;
}

/** Per-connection stats for the management UI: how many of their posts live in this vault. */
export function summarizeConnections(connections: Connection[], items: Item[]): ConnectionSummary[] {
  return connections.map((connection) => ({
    connection,
    postCount: items.filter((item) => item.authorId === connection.id).length,
  }));
}

async function updateConnection(vault: UnlockedVault, connectionId: string, change: (connection: Connection) => Connection): Promise<Connection> {
  return trackConnectionWrite(vault, (async () => {
    const recordId = `connection:${connectionId}`;
    const parsed = ConnectionSchema.safeParse(await vault.getJson(recordId));
    if (!parsed.success) throw new AppError("That connection does not exist.");
    const updated = ConnectionSchema.parse(change(parsed.data));
    await vault.putJson("connection", recordId, updated);
    return updated;
  })());
}

/** Sets or clears your local nickname for a connection (null clears). It never leaves this vault. */
export async function setConnectionNickname(vault: UnlockedVault, connectionId: string, nickname: string | null): Promise<Connection> {
  const clean = nickname === null ? null : nickname.trim().slice(0, HANDLE_MAX) || null;
  return updateConnection(vault, connectionId, (connection) => ({ ...connection, nickname: clean }));
}

/** Hides a connection from the list without deleting anything; their posts stay in the vault. */
export async function setConnectionHidden(vault: UnlockedVault, connectionId: string, hidden: boolean): Promise<Connection> {
  return updateConnection(vault, connectionId, (connection) => ({ ...connection, hidden }));
}

/**
 * Removes a connection. With dropPosts, their imported posts and photos are deleted too;
 * otherwise the posts stay in the vault. Likes they gave you are left as they were.
 */
export async function removeConnection(
  vault: UnlockedVault,
  connectionId: string,
  options: { dropPosts: boolean },
): Promise<{ droppedPosts: number }> {
  return trackConnectionWrite(vault, removeConnectionInner(vault, connectionId, options));
}

async function removeConnectionInner(
  vault: UnlockedVault,
  connectionId: string,
  options: { dropPosts: boolean },
): Promise<{ droppedPosts: number }> {
  const recordId = `connection:${connectionId}`;
  const parsed = ConnectionSchema.safeParse(await vault.getJson(recordId));
  if (!parsed.success) throw new AppError("That connection does not exist.");
  const ids = [recordId];
  let droppedPosts = 0;
  if (options.dropPosts) {
    const theirs = (await vault.listItems()).filter((item) => item.authorId === connectionId);
    droppedPosts = theirs.length;
    for (const item of theirs) {
      ids.push(item.id, ...item.mediaIds);
      if (item.thumbId) ids.push(item.thumbId);
    }
  }
  await vault.deleteRecords(ids);
  return { droppedPosts };
}

export interface ConnectionSyncState {
  seq: number;
  etag: string | null;
  pending: boolean;
  // Consecutive unfetchable-chunk count for the current manifest seq; omitted leaves the
  // recorded value untouched (cursor-only writes).
  retry?: number;
  exhausted?: boolean;
  // Durable user-visible outcome of the last pull ("applied" | "unchanged" | "deferred" |
  // "partial" | "failed" | "no-feed") plus a short reason. Optional so cursor-only writes
  // (etag refresh on an unchanged manifest) do not clobber the recorded outcome.
  status?: string;
  detail?: string;
}

/** Records pull-sync cursors on a connection after a feed pull. Local-only, never shared. */
export async function setConnectionSyncState(
  vault: UnlockedVault,
  connectionId: string,
  state: ConnectionSyncState,
): Promise<Connection> {
  return updateConnection(vault, connectionId, (connection) => ({
    ...connection,
    syncSeq: state.seq,
    syncEtag: state.etag,
    syncPending: state.pending,
    syncRetry: state.retry ?? connection.syncRetry,
    syncExhausted: state.exhausted ?? connection.syncExhausted,
    syncStatus: state.status ?? connection.syncStatus,
    syncDetail: state.detail ?? connection.syncDetail,
  }));
}
