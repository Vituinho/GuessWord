import { normalizeWordKey } from "@/domain/vocabulary/seed";
import original from "@/lib/vocabulary-data.json";
import type { CatalogEntry } from "./seed-vocabulary";

export const PROJECT = "long-band-55477868";
export const DATABASE = "neondb";
export const PRODUCTION_BRANCH = "br-twilight-scene-b60nxwsh";
export const DEVELOPMENT_BRANCH = "br-holy-shape-b6jokil2";

/** Safe to print: never carries connection details. */
export class PublishError extends Error {}

/** The only accepted target. The operator still types it, so a run is never pointed at production by default. */
export function assertBranchArgument(branch: string | undefined): asserts branch is string {
  if (branch === DEVELOPMENT_BRANCH) throw new PublishError("Refused: this is the development branch.");
  if (branch !== PRODUCTION_BRANCH) throw new PublishError("Refused: pass the exact ID of the production branch with --branch.");
}

/** Checked before connecting. The development connection comes from .env.local, only to be refused. */
export function assertConnection(url: string | undefined, development: (string | undefined)[]): asserts url is string {
  const endpoint = (value: string) => new URL(value).hostname.replace("-pooler.", ".");
  if (!url || !URL.canParse(url)) throw new PublishError("The production connection is missing or invalid.");
  const { hostname } = new URL(url);
  if (!hostname.endsWith(".neon.tech")) throw new PublishError("Refused: the connection is not a Neon host.");
  if (hostname.includes("-pooler.")) throw new PublishError("Use the direct connection, without the pooler.");
  if (development.some(value => value && URL.canParse(value) && endpoint(value) === endpoint(url))) {
    throw new PublishError("Refused: this connection reaches the development database.");
  }
}

export type Target = { project: string | null; branch: string | null; database: string };

/** Checked against what the server itself reports, inside every transaction. */
export function assertTarget(target: Target | undefined, branch: string) {
  assertBranchArgument(branch);
  if (target?.project !== PROJECT || target.branch !== branch || target.database !== DATABASE) {
    throw new PublishError("Refused: the server reports a different project, branch or database.");
  }
}

/**
 * Words 1 to 600 keep the V1 numbering, which progress saved in V1 browsers refers to.
 * The others follow in the order of the approved catalog.
 */
export function numberCatalog(entries: CatalogEntry[]) {
  const position = new Map(original.map((row, index) => [normalizeWordKey(row.word), index + 1]));
  let next = original.length;
  return entries.map(entry => ({ ...entry, id: position.get(entry.word_key) ?? ++next })).sort((a, b) => a.id - b.id);
}
