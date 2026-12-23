export const STUDY_TIMER_SECONDS = 20;
export const MASTERY_MIN_HISTORY_DAYS = 90;
export const KNOWN_AFTER_CONSECUTIVE_CORRECT = 2;

export type ReviewState = {
  consecutiveCorrect: number;
  intervalDays: number;
  easeFactor: number;
};

export type ReviewSchedule = ReviewState & {
  nextReviewAt: Date;
};

export function nextConsecutiveCorrect(current: number, correct: boolean): number {
  if (!Number.isSafeInteger(current) || current < 0) {
    throw new RangeError("current must be a non-negative integer.");
  }

  return correct ? current + 1 : 0;
}

export function isKnown(consecutiveCorrect: number): boolean {
  if (!Number.isSafeInteger(consecutiveCorrect) || consecutiveCorrect < 0) {
    throw new RangeError("consecutiveCorrect must be a non-negative integer.");
  }

  return consecutiveCorrect >= KNOWN_AFTER_CONSECUTIVE_CORRECT;
}

export function normalizeAnswer(answer: string): string {
  return answer
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z]/g, "");
}

export function isAnswerCorrect(answer: string, expectedWord: string): boolean {
  return normalizeAnswer(answer) === normalizeAnswer(expectedWord);
}

export function updateReviewSchedule(
  previous: ReviewState | null,
  correct: boolean,
  now: Date,
): ReviewSchedule {
  const state = previous ?? {
    consecutiveCorrect: 0,
    intervalDays: 0,
    easeFactor: 2.5,
  };
  const consecutiveCorrect = nextConsecutiveCorrect(state.consecutiveCorrect, correct);

  if (!correct) {
    return {
      consecutiveCorrect,
      intervalDays: 0,
      easeFactor: Math.max(1.3, state.easeFactor - 0.25),
      nextReviewAt: new Date(now.getTime() + 10 * 60 * 1000),
    };
  }

  const easeFactor = Math.min(
    3.2,
    state.easeFactor + (consecutiveCorrect >= 2 ? 0.15 : 0.05),
  );
  const intervalDays = consecutiveCorrect <= 1
    ? 1
    : consecutiveCorrect === 2
      ? 3
      : Math.min(30, Math.max(4, Math.ceil(Math.max(1, state.intervalDays) * easeFactor)));

  return {
    consecutiveCorrect,
    intervalDays,
    easeFactor,
    nextReviewAt: new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000),
  };
}

export type ChallengeWord = {
  word: string;
  definitionPt: string | null;
  definition?: string;
};

export type ChallengeMode = "typed_with_hints" | "typed_without_hints";
export type StudyQueue = "current_level" | "due_reviews";
export const STUDY_SOURCES = ["current_level", "known_words", "missed_words"] as const;
export const STUDY_SESSION_SIZES = [5, 10, 20, 30, 50] as const;
export type StudySource = typeof STUDY_SOURCES[number];
export type StudySessionSize = typeof STUDY_SESSION_SIZES[number];

export type PublicChallenge = {
  challengeId: string;
  mode: ChallengeMode;
  queue: StudyQueue;
  level: string;
  startedAt: string;
  expiresAt: string;
  timerSeconds: number;
  batch?: { size: number; position: number; source: StudySource };
  prompt?: {
    definitionPt: string | null;
    definitionEn?: string;
    wordLength: number;
    revealedLetters: Array<{ position: number; letter: string }>;
  };
};

export function createPublicChallenge(input: {
  challengeId: string;
  mode: ChallengeMode;
  queue: StudyQueue;
  level: string;
  startedAt: Date;
  expiresAt: Date;
  word: ChallengeWord;
}): PublicChallenge {
  const { challengeId, mode, queue, level, startedAt, expiresAt, word } = input;
  const challenge: PublicChallenge = {
    challengeId,
    mode,
    queue,
    level,
    startedAt: startedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    timerSeconds: STUDY_TIMER_SECONDS,
  };

  if (mode === "typed_with_hints") {
    const characters = Array.from(word.word);
    const answer = word.word.toLocaleLowerCase("en-US");
    const givesAway = word.definitionPt?.toLocaleLowerCase("en-US").includes(answer) ?? false;
    const definitionPt = givesAway ? null : word.definitionPt;
    // Prefix match on word starts, so inflections of the answer are also withheld.
    const startsWithAnswer = new RegExp(`(^|[^a-z])${answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
    const definitionEn = !definitionPt && word.definition && !startsWithAnswer.test(word.definition)
      ? word.definition : undefined;
    challenge.prompt = {
      definitionPt,
      ...(definitionEn && { definitionEn }),
      wordLength: characters.length,
      revealedLetters: characters.length > 1
        ? [{ position: 0, letter: characters[0] }]
        : [],
    };
  }

  return challenge;
}

export function createSecondLetterHint(word: string): { position: number; letter: string } | null {
  const characters = Array.from(word);
  const secondLetter = characters.length > 2 ? characters[1] : undefined;

  return secondLetter ? { position: 1, letter: secondLetter } : null;
}

export function learningLabel(progress: { known: boolean; incorrectAttempts: number; attempts: number }) {
  if (progress.known) return "Conhecida";
  if (progress.incorrectAttempts > 0) return "Perdida";
  return progress.attempts ? "Em estudo" : "Ainda não estudada";
}
