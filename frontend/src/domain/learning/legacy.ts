import { KNOWN_AFTER_CONSECUTIVE_CORRECT } from "./policy";

// Progress that the first GuessWord kept in the browser. These keys are only ever read.
//   guessword-study-state-v1-<client>  the state of the game
//   guessword-state-<client>           a copy of the last answer of the old server; it survives when
//                                      signing out and reloading the first version empties the state
//   guessword-session-v1               who was signed in: only the name is used, never the token
const STATE_KEYS = ["guessword-study-state-v1-", "guessword-state-"];
const SESSION_KEY = "guessword-session-v1";

/** The first catalog. The second version kept the ids of these words. */
export const LEGACY_WORDS = 600;
export const LEGACY_FILE = "guessword-progresso-v1";
export const MAX_IMPORT_BYTES = 1_000_000;

const DAY = 24 * 60 * 60 * 1000;
const MAX_INTERVAL_DAYS = 30;
const MAX_COUNT = 1_000_000;

type Json = Record<string, unknown>;
export type LegacyWord = {
  correct: number;
  incorrect: number;
  consecutiveCorrect: number;
  easeFactor: number;
  intervalDays: number;
  lastAnsweredAt: Date | null;
  nextReviewAt: Date;
};
export type LegacyProfile = {
  /** Identifies the profile in this browser, or its position in a file. */
  id: string;
  name: string | null;
  snapshots: Json[];
  wordProgress: Json;
  xp: number;
  bestStreak: number;
  attempts: number;
  correct: number;
  /** The first version kept only its last 24 answers. */
  recentAnswers: number;
};

const isObject = (value: unknown): value is Json => value !== null && typeof value === "object" && !Array.isArray(value);
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= MAX_COUNT;
const counter = (value: unknown) => isCount(value) ? value : 0;
const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function instant(value: unknown): Date | null {
  const date = typeof value === "string" ? new Date(value) : null;
  return date && date.getUTCFullYear() >= 2020 ? date : null;
}

/** `null` means unusable, and "empty" means that there was never an answer. */
function parseWord(value: unknown, now: Date): LegacyWord | "empty" | null {
  if (!isObject(value) || !isCount(value.correctAttempts) || !isCount(value.incorrectAttempts)) return null;
  const { correctAttempts: correct, incorrectAttempts: incorrect } = value;
  if (correct + incorrect === 0) return "empty";
  const last = instant(value.lastAnsweredAt);
  const next = instant(value.nextReviewAt);
  const latestReview = now.getTime() + MAX_INTERVAL_DAYS * DAY;
  return {
    correct, incorrect,
    consecutiveCorrect: Math.min(counter(value.streakCorrect), correct),
    easeFactor: typeof value.easeFactor === "number" && Number.isFinite(value.easeFactor) ? between(value.easeFactor, 1.3, 3.2) : 2.5,
    intervalDays: Math.min(counter(value.intervalDays), MAX_INTERVAL_DAYS),
    lastAnsweredAt: last && new Date(Math.min(last.getTime(), now.getTime())),
    // Without a usable date the word is simply due now.
    nextReviewAt: next ? new Date(Math.min(next.getTime(), latestReview)) : now,
  };
}

export function parseLegacyWords(wordProgress: Json, now: Date) {
  const words = new Map<number, LegacyWord>();
  let invalid = 0;
  let unknown = 0;
  for (const [key, value] of Object.entries(wordProgress)) {
    if (!/^[1-9]\d{0,9}$/.test(key)) { invalid++; continue; }
    const word = parseWord(value, now);
    if (word === "empty") continue;
    if (!word) invalid++;
    else if (Number(key) > LEGACY_WORDS) unknown++;
    else words.set(Number(key), word);
  }
  return { words, invalid, unknown };
}

type Totals = { attempts: number; correct: number };
export type StoredProgress = Totals & Pick<LegacyWord, "consecutiveCorrect" | "easeFactor" | "intervalDays" | "lastAnsweredAt"> & {
  nextReviewAt: Date | null; firstCorrectAt: Date | null; lastCorrectAt: Date | null;
};

/**
 * Every answer in this version leaves a row in study_attempts, so whatever a word has beyond them
 * came from an earlier import. Only that part is replaced, and only by a larger one: importing the
 * same data again, or an older copy of it, changes nothing.
 * Returns null when there is nothing to change.
 */
export function mergeLegacyWord(legacy: LegacyWord, stored: StoredProgress | null, answeredHere: Totals): StoredProgress | null {
  const alreadyImported = (stored?.attempts ?? 0) - answeredHere.attempts;
  if (legacy.correct + legacy.incorrect <= alreadyImported) return null;
  const totals = {
    attempts: answeredHere.attempts + legacy.correct + legacy.incorrect,
    correct: answeredHere.correct + legacy.correct,
  };
  // What was answered here is more recent, so it keeps deciding the reviews.
  if (stored && answeredHere.attempts) return { ...stored, ...totals };
  const { consecutiveCorrect, easeFactor, intervalDays, lastAnsweredAt, nextReviewAt } = legacy;
  return {
    ...totals, consecutiveCorrect, easeFactor, intervalDays, lastAnsweredAt, nextReviewAt, firstCorrectAt: null,
    lastCorrectAt: consecutiveCorrect ? lastAnsweredAt : null, // A streak means that the last answer was right.
  };
}

const answers = (value: unknown) => isObject(value) ? counter(value.correctAttempts) + counter(value.incorrectAttempts) : -1;

/** Joins the copies of one profile, keeping for each word the one with more answers. */
function profile(id: string, name: string | null, snapshots: Json[]): LegacyProfile | null {
  const wordProgress: Json = {};
  const recent = new Set<unknown>();
  for (const snapshot of snapshots) {
    for (const [key, value] of Object.entries(isObject(snapshot.wordProgress) ? snapshot.wordProgress : {})) {
      if (!Object.hasOwn(wordProgress, key) || answers(value) > answers(wordProgress[key])) wordProgress[key] = value;
    }
    for (const item of Array.isArray(snapshot.history) ? snapshot.history : []) if (isObject(item)) recent.add(item.id);
  }
  const most = (field: string) => Math.max(0, ...snapshots.map(snapshot => counter(snapshot[field])));
  const result = {
    id, name, snapshots, wordProgress, xp: most("xp"), bestStreak: most("bestStreak"),
    attempts: most("totalAttempts"), correct: most("correctAttempts"), recentAnswers: Math.min(recent.size, 24),
  };
  return Object.keys(wordProgress).length || result.attempts || recent.size ? result : null;
}

function parse(text: string): Json | null {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : null;
  } catch { return null; }
}

export type StoredEntry = [key: string, value: string];
export const isLegacyKey = (key: string) => key === SESSION_KEY || STATE_KEYS.some(prefix => key.startsWith(prefix));

/** The profiles found in a browser. Entries that cannot be read are counted, not discarded in silence. */
export function readLegacyProfiles(entries: StoredEntry[]): { profiles: LegacyProfile[]; unreadable: string[] } {
  const byClient = new Map<string, Json[]>();
  const unreadable: string[] = [];
  let session: Json | null = null;
  for (const [key, text] of entries) {
    if (key === SESSION_KEY) { session = parse(text); continue; }
    const prefix = STATE_KEYS.find(value => key.startsWith(value));
    if (!prefix) continue;
    const snapshot = parse(text);
    if (!snapshot) { unreadable.push(text); continue; }
    // The client id worked as a credential in the old API, so it stays in the browser.
    const { clientId: _client, ...state } = snapshot;
    void _client;
    const client = key.slice(prefix.length);
    byClient.set(client, [...byClient.get(client) ?? [], state]);
  }
  const profiles = [...byClient].flatMap(([client, snapshots]) => {
    const name = session?.clientId === client && typeof session.name === "string" ? session.name.slice(0, 80) : null;
    return profile(client, name, snapshots) ?? [];
  });
  return { profiles, unreadable };
}

export function legacyFile(profiles: LegacyProfile[], unreadable: string[], now: Date) {
  return JSON.stringify({
    format: LEGACY_FILE, exportedAt: now.toISOString(),
    profiles: profiles.map(({ snapshots }) => ({ snapshots })),
    ...(unreadable.length && { unreadable }),
  }, null, 2);
}

/** Accepts the exported file, or one state copied straight from the first version. */
export function readLegacyFile(text: string): LegacyProfile[] | null {
  const file = parse(text);
  if (!file) return null;
  if (isObject(file.wordProgress)) return [profile("arquivo-1", null, [file]) ?? []].flat();
  if (file.format !== LEGACY_FILE || !Array.isArray(file.profiles)) return null;
  return file.profiles.flatMap((item, index) => {
    const snapshots = isObject(item) && Array.isArray(item.snapshots) ? item.snapshots.filter(isObject) : [];
    return profile(`arquivo-${index + 1}`, null, snapshots) ?? [];
  });
}

export type ImportReport = {
  applied: boolean;
  /** Words of the first version that can be used. */
  found: number;
  /** Words that change in the account. */
  imported: number;
  /** Words whose data the account already has. */
  present: number;
  attempts: number;
  correct: number;
  known: number;
  unknown: number;
  invalid: number;
};

export const isKnownWord = (word: { consecutiveCorrect: number }) => word.consecutiveCorrect >= KNOWN_AFTER_CONSECUTIVE_CORRECT;
