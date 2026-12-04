export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

export type CefrLevel = (typeof CEFR_LEVELS)[number];

export const LEVEL_ADVANCEMENT_THRESHOLD = 0.8;

export function getKnownWordsRequired(totalWords: number): number | null {
  assertNonNegativeInteger(totalWords, "totalWords");

  if (totalWords === 0) {
    return null;
  }

  return Math.ceil(totalWords * LEVEL_ADVANCEMENT_THRESHOLD);
}

export function canAdvanceLevel(knownWords: number, totalWords: number): boolean {
  assertNonNegativeInteger(knownWords, "knownWords");

  const required = getKnownWordsRequired(totalWords);
  return required !== null && knownWords >= required;
}

export function nextCefrLevel(level: CefrLevel): CefrLevel | null {
  const index = CEFR_LEVELS.indexOf(level);
  return CEFR_LEVELS[index + 1] ?? null;
}

export function getCurrentLevel(completedLevels: ReadonlySet<CefrLevel>): CefrLevel | null {
  return CEFR_LEVELS.find((level) => !completedLevels.has(level)) ?? null;
}

function assertNonNegativeInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative integer.`);
  }
}
