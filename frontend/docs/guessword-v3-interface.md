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

Mastery classification and password recovery remain unavailable.
