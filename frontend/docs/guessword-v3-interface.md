# GuessWord interface

The signed-in layout provides desktop navigation, a mobile disclosure menu, and an account entry. The home page reads progress and recent attempts from the server with the authenticated Better Auth session. Login and registration use the existing Better Auth client and cookies.

## Design system

Tokens live in `src/app/globals.css`. The main palette uses navy `#080D20`, blue-gray `#34466C`, accent blue `#5268A5`, canvas `#F5F6F9`, and white `#FFFFFF`. Muted copy, borders and feedback colors have separate tokens. Body text uses the system sans-serif stack. The authentication example uses Georgia so the English word reads like a dictionary entry. The layout breakpoint is 52rem, and layouts that need a single column adopt it at 38rem. Reduced motion disables component transitions and skeleton animations.

`src/components/ui` contains buttons, labeled inputs, select fields, progress, badges, tables, pagination, empty and loading states, feedback, dialogs, and tooltips. Navigation and the account menu use semantic links and native disclosure. The old experience is kept at `/legacy` with scoped styles.

## OpenUI

`src/features/dashboard/openui-dashboard.tsx` registers the level, review, and metric components and renders them with the OpenUI React runtime. The server composes a fixed OpenUI Lang program from the authenticated user's metrics. No model request or Gateway key is required for that program. Authentication, navigation, and direct server reads remain ordinary Next.js components.

## Vocabulary and practice

The library opens at the level determined by the server and includes personal views for studied, known, lost, favorite, and due words. Search and pagination retain their filters when returning from a word detail. Opening a detail reads the catalog and progress without recording a study attempt. Favorites and list changes use the authenticated vocabulary routes.

Private lists support creation, editing, deletion, search for additions from the current level or previously studied words, item removal, and personal coverage. Reviews retain the server order and show the due date and error count. The study screen requests the second hint at the midpoint and leaves its authorization to the server. It renders the answer, definitions, and example from the submission response.

Mastery classification remains unavailable. Password recovery exists in the code and works only where an e-mail provider is configured (see [account and learning](account-and-learning.md)).

## Learning analytics

`/progresso` combines the existing level and word progress service with server-side PostgreSQL aggregates. The page requires a Better Auth session and accepts only display filters. It is rendered per request. OpenUI remains on the home dashboard.

- Studied words are distinct word IDs in recorded attempts. Study days are distinct calendar dates in `America/Sao_Paulo`.
- Recorded attempts include submitted timeouts as incorrect, consistently with the study service. Accuracy is correct attempts divided by recorded attempts. An empty denominator displays no rate.
- Known, lost, pending review, and completed levels come from existing progress rules. Level coverage is known divided by available words. The advancement target uses the existing server domain rule.
- The 7, 30, and 90 day periods include today and the preceding calendar days. All time begins at the first recorded study day. Only charts and modality totals use the selected period. The summary is lifetime and the paginated history has its own filters.
- The vocabulary curve counts the first recorded attempt for each word, including the cumulative baseline before the selected period. A historical known curve requires confidence that the complete sequence of attempts is available.
- A session's recorded review queue separates reviews from the two hint modes. Difficulty uses recorded error counts, while the attention queue uses existing overdue and lost states.
- The daily aggregate, first-attempt aggregate, and modality breakdown are computed in SQL. History uses bounded pages and a stable date and ID sort. No new tables, indexes, or dependencies are required.
