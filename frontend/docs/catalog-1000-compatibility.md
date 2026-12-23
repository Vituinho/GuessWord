# GuessWord development catalog integration

The first read-only audit confirmed `neondb` on Neon branch `br-holy-shape-b6jokil2` and found 600 vocabulary rows. All 600 matched the repository's legacy seed identities and content. The branch held five study sessions, four attempts, four word progress records and two level progress records. It held zero favorites, lists or list memberships at the time of the audit.

The [313-row level change register](catalog-1000-level-changes.csv) lists affected keys, historical and editorial levels, and sources. The new catalog has 833 source-listed and 167 explicitly estimated classifications.

| Level | Old words | Integrated words | Old 80% threshold | Integrated 80% threshold |
| --- | ---: | ---: | ---: | ---: |
| A1 | 105 | 254 | 84 | 204 |
| A2 | 99 | 183 | 80 | 147 |
| B1 | 97 | 167 | 78 | 134 |
| B2 | 99 | 166 | 80 | 133 |
| C1 | 100 | 135 | 80 | 108 |
| C2 | 100 | 95 | 80 | 76 |

## Compatibility

- Vocabulary requests, challenge selection, level coverage, favorite and list services, analytics, and review queues in V2 read PostgreSQL. The older Laravel and V1 routes and fixtures have their own entry points.
- Word progress, favorites, attempts and list memberships refer to the stable word ID. The upsert keeps each ID and storage key. The progress table retains attempts, streaks, known status, review dates and intervals. Saved assignments stay with the same word.
- Current catalog reports group by the reviewed level. A known word counts toward its new level, so per-level coverage can change. Account-wide attempts, correctness and history stay intact. History filters use the level recorded in each study session.
- Existing completed and unlocked level records are kept in place. Future eligibility continues to use the existing 80% rule against the integrated catalog. Import does not create progress or retroactively grant completions.
- The legacy storage keys `columns`, `consoles` and `criteria` are mapped to the editorial headwords `column`, `console` and `criterion`. New challenges use the singular form. The import waits for active challenges to finish before applying changes. History retains the display word used at the time.

The schema already has typed learning fields and JSONB metadata. Historical level, CEFR source, confidence, source-listed or estimated status, editorial cohort, approval and attribution fit under the existing `metadata.curation` field. There is no schema migration.

## Development runbook

Use a new backup file in a private local directory outside Git. The backup carries vocabulary and learning rows, including user identifiers and answers. It does not include credentials or account authentication records. Treat it as development user data.

```powershell
# Run from frontend with the approved Neon development connection in .env.local.
npm run db:seed -- --editorial-backup $backup
npm run db:seed -- --editorial-rehearse $backup
npm run db:seed -- --editorial-apply $backup
npm run db:seed -- --editorial-apply $backup
npm run db:seed -- --editorial-verify
```

The rehearsal checks the backup against the locked target, stages the upsert with temporary ID values inside one transaction, confirms all 1,000 rows and references, and rolls back. A fresh read must match the original vocabulary and protected learning tables before it records a receipt. Applying a changed plan requires that receipt and a matching live snapshot. If data changed or challenges are still open, start with a fresh snapshot when clients are idle. Before commit, the database rolls back the entire transaction on error. After commit, use the retained snapshot for recovery planning. A restore that rewrites or removes rows after new learning has occurred would require a separate plan that preserves that learning.

The development run inserted 400 entries and updated the editorial content of all 600 legacy entries, including 313 level changes. The original ID/key digest and every protected learning table fingerprint matched. The second run inserted zero rows, updated zero, and kept the fingerprint of all 1,000 rows.

The V2 vocabulary detail page identifies estimated classifications. Learning attempt results still record correctness and review state against the same word ID. Advancement evaluates the current level using the current catalog, and a completed level remains completed if later errors reduce its known-word count.

## Validation results

- The live session test completed 5, 10, 20, 30 and 50-word sessions through Better Auth and Neon. It counted exactly 115 new attempts across the five sessions and removed the isolated fixture afterward. A clock-controlled browser test independently verified the one-second feedback delay, inline input, backspace, accents and timeouts.
- Chromium integration tests passed for current-level selection across all six levels, real correct and incorrect submissions, due reviews, known-word recovery, concurrent submissions, the updated 80% threshold, preserved unlocks, private lists and favorites, and historical CEFR filters.
- Compatibility checks passed in Chromium, Firefox and WebKit. WebKit on the Windows test host did not expose the Speech Synthesis API. The test exercised the application's unavailable state.
- TypeScript, the optimized build, 29 Vitest tests and 12 Python pipeline tests passed. ESLint reported zero errors and five pre-existing warnings. The optional screenshot suite was skipped.
- The optimized build served `http://127.0.0.1:3000`. A temporary test account passed registration, logout, login, catalog access and real answer submission on that server.
