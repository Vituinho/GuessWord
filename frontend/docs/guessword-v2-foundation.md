# GuessWord 2.0 foundation

This document covers the new full-stack foundation in `frontend/`. The Laravel backend and its API remain in place and are not changed by this phase. The previous page is kept at `/legacy`, which only answers in development or with `GUESSWORD_ENABLE_LEGACY=1`. This document records the foundation; the root [README](../../README.md) describes the current product.

## Runtime and stack

- Node.js 24.x is pinned in `.nvmrc` and `package.json` and is supported by Vercel Functions. Next.js 16 requires Node.js 20.9 or newer.
- Next.js 16 App Router, React 19, TypeScript, and Tailwind CSS 4.
- Neon PostgreSQL with Drizzle ORM and Better Auth.
- Vitest for domain tests and Playwright for a browser smoke test.

Use Node.js 24.x locally (`nvm use` where nvm is installed). Copy `v2.env.example` to `.env.local`, fill in the Neon pooled and direct connection strings and a unique Better Auth secret, then run:

```powershell
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed -- --dry-run
npm run db:seed
npm run dev
```

`db:migrate` uses `DATABASE_URL_UNPOOLED` and creates the schema. Legacy learning history is outside that migration. The vocabulary seed uses `DATABASE_URL`, verifies the designated Neon development branch ID, and publishes `src/lib/vocabulary-data-v2.json`. [Vocabulary seed guide](vocabulary-seed.md).

## Database driver and transactions

The database client uses `Pool` from `@neondatabase/serverless` with Drizzle's `neon-serverless` driver. It uses the WebSocket-backed pool rather than the Neon HTTP driver so `db.transaction()` can run interactive transactions. This is needed for the attempt, word progress, review schedule, and level unlock to commit or roll back as one operation. Use the Neon pooled connection URL for the Vercel serverless runtime. The pool is limited to one connection per function instance and reused during local development.

Better Auth's Drizzle adapter is configured with `transaction: true`; its rate-limit records are stored in PostgreSQL rather than per-instance memory. `DATABASE_URL`, `BETTER_AUTH_URL`, and `BETTER_AUTH_SECRET` are required. Google OAuth variables are optional and must be configured as a pair. Keep production and preview credentials in their respective Vercel environment scopes; do not commit `.env.local`.

## Data model and import

The initial schema contains:

- Better Auth users, sessions, accounts, verifications, and persistent rate limits.
- The imported word catalog with a normalized unique key and the complete original JSON record in `source_record`.
- Per-user word counters, consecutive correct answers, review scheduling, and favorites.
- Per-user level unlocks/completions, challenge sessions, and immutable attempt records.
- User-owned vocabulary lists and list items.

`db:seed` is transactional and idempotent: it inserts in batches and does nothing on a normalized-word conflict. It does not overwrite a row that was already imported. The catalog now holds 1,000 words, applied by the editorial operations described in [the 1,000-word notes](catalog-1000-compatibility.md). The import preparation test checks the full 600-row base source, level distribution, and source-record preservation. No historical attempts or progress are synthesized. No SQLite file or recoverable database backup was found in the checked-out repository/history; this does not establish that no external copy exists.

## Domain rules and server boundary

- The server obtains the user ID from the validated Better Auth session. Study request bodies accept only the requested mode, queue, or answer; client IDs, levels, progress, and word IDs are rejected.
- Challenge creation reveals only the first letter and a meaning prompt in hinted mode (the English definition when the Portuguese one contains the answer). Without hints, it returns neither the answer nor definitions/examples that could disclose it. The correct word and contextual feedback are returned only after an attempt is submitted.
- Each challenge is tied to its authenticated user and stored in PostgreSQL. Submission locks the user's row and challenge row, updates the attempt, per-word progress, review schedule, and level progress in one transaction. A unique attempt per challenge makes retries idempotent.
- A word is known at two or more consecutive correct answers. An error resets the streak and removes its known classification.
- Level progression is calculated from the actual catalog count: `ceil(totalWords * 0.80)` known words. Unlock/completion is persisted; later errors update word classification but do not relock an already released level.
- The study API provides a current-level queue and a queue for reviews whose `nextReviewAt` is due. Review scheduling preserves the old Laravel intervals as a starting point and can be revised separately after product review.
- The 90-day mastery horizon is recorded as a domain constant, and the raw attempt history is retained. A mastered classification is deliberately not assigned yet: the effect of an error on that classification needs an agreed policy, and no learning history is fabricated.

## API foundation

- `GET /api/auth/[...all]`, `POST /api/auth/[...all]`: Better Auth endpoints.
- `GET /api/health`: process health check.
- `POST /api/study/challenges`: create a challenge from `mode` and optional `queue` (`current_level` by default, or `due_reviews`).
- `POST /api/study/challenges/:challengeId/hint`: reveal the second letter after the midpoint in hinted mode.
- `POST /api/study/challenges/:challengeId/submit`: submit an `answer`; repeated submissions return the stored attempt result.

Challenge creation is limited to 150 per user per minute.

## Migrations and checks

Schema changes live in `src/server/db/schema.ts`. Generate and review migrations with `npm run db:generate`; apply them only to an explicitly selected database with `npm run db:migrate`. The current migration is committed under `drizzle/migrations/`.

Run the checks with:

```powershell
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
```

Without `GUESSWORD_NEON_INTEGRATION=1`, Playwright skips the database suites and does not connect to Neon.

### Neon integration test

Use the isolated `guessword-v2-dev` branch reserved for validation. Set the pooled `DATABASE_URL` and direct `DATABASE_URL_UNPOOLED` in `.env.local`. Apply the migration with the direct connection and seed with the pooled connection. Before writing, the integration suite verifies the database name and Neon branch ID. It creates two synthetic accounts and removes only those accounts by their exact generated email addresses. Foreign keys cascade the cleanup to the associated test records.

```powershell
$env:GUESSWORD_NEON_INTEGRATION = '1'
npm run test:e2e -- neon.integration.spec.ts
Remove-Item Env:GUESSWORD_NEON_INTEGRATION
```

The test also covers library filters, paginated history, personal progress, favorite idempotency, private list mutations, and cross-account access. Database fixtures set up the threshold and exercise states without changing the catalog. The default Playwright run skips this test.

### Vocabulary data

Server Components can call the functions in `src/server/vocabulary/library.ts` and `lists.ts` with the authenticated server session user ID. The session-protected `/api/vocabulary` routes support client interactions such as filtering, pagination, and list editing. Personal results are marked `no-store`.

| Operation | Route |
|---|---|
| Browse and filter | `GET /api/vocabulary?view=current&search=…&partOfSpeech=…&limit=20&offset=0` |
| Word and personal state | `GET /api/vocabulary/words/:wordId` |
| Overall and per-level metrics | `GET /api/vocabulary/progress` |
| History | `GET /api/vocabulary/history?order=desc&limit=20&offset=0` |
| Add or remove favorite | `PUT` or `DELETE /api/vocabulary/favorites/:wordId` |
| Read or create lists | `GET` or `POST /api/vocabulary/lists` |
| Read, replace editable fields, or delete a list | `GET`, `PATCH`, or `DELETE /api/vocabulary/lists/:id` |
| Add or remove a list word | `PUT` or `DELETE /api/vocabulary/lists/:id/:wordId` |

The library defaults to the server-calculated current level. The `catalog` view browses the full catalog. The authenticated library page combines a CEFR browse filter with the personal views `studied`, `known`, `lost`, `favorites`, and `due`. The browse filter leaves the active study level under server control. The `mastered` view reports `available: false` until that classification exists. Create and edit accept `name` and an optional `description`. All pages return `nextOffset`, which is null on the final page.

Opening a word detail creates no study record and views are not tracked. A word is studied after a recorded attempt, known after two consecutive correct answers, and lost if it has an incorrect attempt and is currently not known. Accuracy is correct attempts divided by attempts, or null before the first attempt. Pending reviews use the stored due date. A list reports the studied and known counts among its items using the owner's global word progress.

Migration `0001_vocabulary_list_description.sql` adds an optional description to existing lists. Existing composite keys provide uniqueness for favorites and list membership.
