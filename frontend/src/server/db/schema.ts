import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { CEFR_LEVELS } from "@/domain/vocabulary/levels";
import type { StudySource } from "@/domain/learning/policy";

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const cefrLevel = pgEnum("cefr_level", [...CEFR_LEVELS]);
export const studyMode = pgEnum("study_mode", ["typed_with_hints", "typed_without_hints"]);
export const studyQueue = pgEnum("study_queue", ["current_level", "due_reviews"]);

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  nationality: text("nationality"),
  dailyGoal: integer("daily_goal").notNull().default(0),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, table => [check("users_daily_goal_check", sql`${table.dailyGoal} in (0,5,10,15,20)`)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: instant("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (table) => [index("sessions_user_id_idx").on(table.userId)]);

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: instant("access_token_expires_at"),
  refreshTokenExpiresAt: instant("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [
  index("accounts_user_id_idx").on(table.userId),
  uniqueIndex("accounts_provider_account_unique").on(table.providerId, table.accountId),
]);

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: instant("expires_at").notNull(),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [index("verifications_identifier_idx").on(table.identifier)]);

export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/** Recovery requests waiting for delivery. Written for any address, so it never holds a token or an account id. */
export const passwordResetRequests = pgTable("password_reset_requests", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  status: text("status").notNull(),
  attempts: integer("attempts").notNull(),
  nextAttemptAt: instant("next_attempt_at").notNull(),
  createdAt: instant("created_at").notNull(),
}, (table) => [index("password_reset_requests_due_idx").on(table.status, table.nextAttemptAt)]);

/** Single-use codes to recover an account without e-mail. Only hashes; a row is deleted when its code is used. */
export const recoveryCodes = pgTable("recovery_codes", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull().unique(),
  createdAt: instant("created_at").notNull(),
}, (table) => [index("recovery_codes_user_id_idx").on(table.userId)]);

export const words = pgTable("words", {
  id: serial("id").primaryKey(),
  word: text("word").notNull(),
  wordKey: text("word_key").notNull().unique(),
  level: cefrLevel("level").notNull(),
  definition: text("definition").notNull(),
  definitionPt: text("definition_pt"),
  example: text("example").notNull(),
  exampleTranslation: text("example_translation"),
  partOfSpeech: text("part_of_speech"),
  phonetic: text("phonetic"),
  audioUrl: text("audio_url"),
  metadata: jsonb("metadata"),
  sourceRecord: jsonb("source_record").notNull(),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [
  index("words_level_word_idx").on(table.level, table.wordKey),
]);

export const userWordProgress = pgTable("user_word_progress", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  wordId: integer("word_id").notNull().references(() => words.id, { onDelete: "cascade" }),
  attempts: integer("attempts").notNull().default(0),
  correctAttempts: integer("correct_attempts").notNull().default(0),
  incorrectAttempts: integer("incorrect_attempts").notNull().default(0),
  consecutiveCorrect: integer("consecutive_correct").notNull().default(0),
  intervalDays: integer("interval_days").notNull().default(0),
  easeFactor: real("ease_factor").notNull().default(2.5),
  isFavorite: boolean("is_favorite").notNull().default(false),
  firstCorrectAt: instant("first_correct_at"),
  lastCorrectAt: instant("last_correct_at"),
  lastAnsweredAt: instant("last_answered_at"),
  nextReviewAt: instant("next_review_at"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [
  primaryKey({ name: "user_word_progress_pk", columns: [table.userId, table.wordId] }),
  index("user_word_progress_review_idx").on(table.userId, table.nextReviewAt),
  check("user_word_progress_attempts_nonnegative", sql`${table.attempts} >= 0`),
  check("user_word_progress_correct_nonnegative", sql`${table.correctAttempts} >= 0`),
  check("user_word_progress_incorrect_nonnegative", sql`${table.incorrectAttempts} >= 0`),
  check("user_word_progress_streak_nonnegative", sql`${table.consecutiveCorrect} >= 0`),
  check(
    "user_word_progress_attempts_consistent",
    sql`${table.attempts} = ${table.correctAttempts} + ${table.incorrectAttempts}`,
  ),
]);

export const userLevelProgress = pgTable("user_level_progress", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  level: cefrLevel("level").notNull(),
  unlockedAt: instant("unlocked_at").notNull(),
  completedAt: instant("completed_at"),
}, (table) => [
  primaryKey({ name: "user_level_progress_pk", columns: [table.userId, table.level] }),
  index("user_level_progress_user_idx").on(table.userId),
]);

export const studySessions = pgTable("study_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  wordId: integer("word_id").notNull().references(() => words.id, { onDelete: "restrict" }),
  level: cefrLevel("level").notNull(),
  mode: studyMode("mode").notNull(),
  queue: studyQueue("queue").notNull(),
  batchId: uuid("batch_id"),
  batchPosition: integer("batch_position"),
  batchSize: integer("batch_size"),
  practiceSource: text("practice_source").$type<StudySource>(),
  startedAt: instant("started_at").notNull(),
  expiresAt: instant("expires_at").notNull(),
  secondHintAt: instant("second_hint_at"),
  submittedAt: instant("submitted_at"),
  createdAt: instant("created_at").notNull().defaultNow(),
}, (table) => [
  index("study_sessions_user_started_idx").on(table.userId, table.startedAt),
  index("study_sessions_expiration_idx").on(table.expiresAt),
  uniqueIndex("study_sessions_batch_position_unique").on(table.userId, table.batchId, table.batchPosition),
  uniqueIndex("study_sessions_batch_word_unique").on(table.userId, table.batchId, table.wordId),
  check("study_sessions_batch_check", sql`
    (${table.batchId} is null and ${table.batchPosition} is null and ${table.batchSize} is null and ${table.practiceSource} is null)
    or (${table.batchId} is not null and ${table.batchPosition} is not null and ${table.batchSize} is not null and ${table.practiceSource} is not null
      and ${table.batchPosition} between 1 and ${table.batchSize} and ${table.batchSize} between 1 and 50
      and ${table.practiceSource} in ('current_level','known_words','missed_words')
      and (${table.queue} = 'current_level' or ${table.practiceSource} = 'current_level'))
  `),
]);

export const studyAttempts = pgTable("study_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  sessionId: uuid("session_id").notNull().references(() => studySessions.id, { onDelete: "cascade" }).unique(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  wordId: integer("word_id").notNull().references(() => words.id, { onDelete: "restrict" }),
  answer: text("answer").notNull(),
  correct: boolean("correct").notNull(),
  timedOut: boolean("timed_out").notNull().default(false),
  secondsSpent: integer("seconds_spent").notNull(),
  hintsUsed: boolean("hints_used").notNull().default(false),
  mode: studyMode("mode").notNull(),
  createdAt: instant("created_at").notNull().defaultNow(),
}, (table) => [
  index("study_attempts_user_created_idx").on(table.userId, table.createdAt),
  index("study_attempts_user_word_created_idx").on(table.userId, table.wordId, table.createdAt),
]);

export const vocabularyLists = pgTable("vocabulary_lists", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 80 }).notNull(),
  description: varchar("description", { length: 500 }),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [index("vocabulary_lists_user_created_idx").on(table.userId, table.createdAt)]);

export const vocabularyListItems = pgTable("vocabulary_list_items", {
  listId: uuid("list_id").notNull().references(() => vocabularyLists.id, { onDelete: "cascade" }),
  wordId: integer("word_id").notNull().references(() => words.id, { onDelete: "cascade" }),
  addedAt: instant("added_at").notNull().defaultNow(),
}, (table) => [
  primaryKey({ name: "vocabulary_list_items_pk", columns: [table.listId, table.wordId] }),
  index("vocabulary_list_items_word_idx").on(table.wordId),
]);

export const authSchema = {
  user: users,
  session: sessions,
  account: accounts,
  verification: verifications,
  rateLimit: rateLimits,
  passwordResetRequest: passwordResetRequests,
  recoveryCode: recoveryCodes,
};

export const schema = {
  users,
  sessions,
  accounts,
  verifications,
  rateLimits,
  passwordResetRequests,
  recoveryCodes,
  words,
  userWordProgress,
  userLevelProgress,
  studySessions,
  studyAttempts,
  studyQueue,
  vocabularyLists,
  vocabularyListItems,
};
