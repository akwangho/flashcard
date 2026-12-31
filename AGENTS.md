## Project Overview

English Vocabulary Flashcard (英文單字閃卡) is a Google Apps Script web application that uses Google Sheets as a data source for English-Chinese word flashcards. It runs as a Google Web App for modern browser users learning English vocabulary. Features include auto-carousel flashcards, TTS (EN/JA/ZH), SRS spaced repetition, quiz modes, listening practice, real-recorded-audio listening review worksheets, filters, word export, and a dedicated 200-card mixed grammar-transformation worksheet with a configurable combined grammar/listening review quota (default 5%).

## Deployment

This project uses **clasp** (Command Line Apps Script Projects). All code is pushed to Google's servers — there is no local server.

| Command | Description |
|---------|-------------|
| `npm run setup` | First-time setup: install clasp, login, link Script ID |
| `npm run push` | Push code to Google Apps Script |
| `npm run deploy` | Push code, redeploy the current fixed web-app version, and open it (override with `FLASHCARD_DEPLOYMENT_ID`) |
| `npm run pull` | Pull code from GAS (overwrites local) |
| `npm run open` | Open Apps Script editor in browser |
| `npm run open:web` | Open Web App in browser |
| `npm test` | Run all Jest tests |
| `npx jest <test_file>` | Run a single test file (e.g., `npx jest test/voice.test.js`) |
| `npx clasp run seedGrammarTransformationSheet_` | Seed the 200-card grammar worksheet after pushing code; requires a linked standard GCP project (otherwise run the private function from the Apps Script editor) |
| `npx clasp run seedListeningReviewSheet_` | Seed the 100-card `聽力1` worksheet after `npm run build:listening-cards` and push; same GCP/editor requirement as the grammar seeder |

For corporate networks with SSL inspection, see the `deploy.sh` comments for CA configuration (`NODE_EXTRA_CA_CERTS` or `FLASHCARD_CA_BUNDLE`).

## Architecture

**Pattern:** Frontend-backend split via Google Apps Script HTML Service. Backend files: `code.gs` (entry point: versioning, `include()`, `doGet()`), `sheet-utils.gs` (column constants & shared utilities), `sheet-data.gs` (worksheet reads/writes & export), `duplicate-handling.gs`, `kk-phonetic-service.gs`, `grammarSheetMaintenance.gs`, `importKKFlashcards.gs`, plus generated `grammarFlashcards.gs`, `listeningFlashcards.gs`, `grammarSemanticCorrections.gs`, `kkPhoneticDictionary.gs`; frontend is 50 `.html` modules (36 script + 5 style + 8 markup + 1 vendored library) included via `<?!= include(); ?>` in `index.html`. Markup modules (`markup-*`) hold the DOM blocks (app shell / modal groups) in DOM order; `index.html` is a pure shell.

**Frontend JS Pattern:**
- All methods mounted on `FlashcardApp.prototype` (prototype-based OOP, single constructor)
- 100+ instance properties split across 7 sub-init functions
- State stored as properties on the `FlashcardApp` instance
- `APP_CONSTANTS` in `script-constants.html` centralizes all magic numbers, timeouts, SRS intervals, quiz settings, localStorage keys, etc.

**Backend:** `code.gs` and the split service files (`sheet-utils.gs`, `sheet-data.gs`, `duplicate-handling.gs`, `kk-phonetic-service.gs`, `grammarSheetMaintenance.gs`, `importKKFlashcards.gs`) plus the generated `grammarFlashcards.gs`, `listeningFlashcards.gs`, `grammarSemanticCorrections.gs`, `kkPhoneticDictionary.gs` run ES6+ on Google servers (one global namespace across `.gs` files). Runtime functions are wrapped in try-catch. Frontend calls via `google.script.run.withSuccessHandler()`. Worksheets whose names start with `聽力` are real-audio listening sources in `WordGo Data Sheet`; their column I stores the audio URL.

## Module Map

`docs/module-map.md` is a generated, per-module map (purpose + function inventory) for every `.html` module and `.gs` file. After adding/renaming modules or methods, or editing any `@module` header, regenerate it with `npm run docs:map`; `test/module-map.test.js` fails on drift. `test/setup.js` derives its script-module list from the `index.html` includes — never hardcode module filenames in tests.

## Code Contracts and Shared Helpers

Modules are linked only by string names (backend RPC names, DOM ids, prototype methods), so `test/code-contracts.test.js` checks those links with an AST scan (`scripts/lib/contract-analysis.js`). It fails when:
- the frontend calls a backend function that does not exist, or `GAS_FUNCTIONS` in `test/setup.js` differs from the real calls
- `getElementById` looks up an id that is neither in the markup nor in the test's `RUNTIME_CREATED_IDS`
- a function or method is unused (used only by tests counts as unused — delete it with its tests)
- a module's `@provides` header names something the module does not define
- a frontend function is longer than 100 lines (split it; do not raise the limit)

Reuse these before writing new wiring:
- `script-core.html`: `openModalById` / `closeModalById`, `bindClick`, `bindModalBackdrop`, `bindImeSafeEnter` (Enter that ignores IME composition), `formatSliderValue`, `setChecked`, `setElementVisible`
- Card countdowns: `_startCountdown` / `_resumeCountdown` (`script-display.html`) keep the timer and progress bar in sync; `_transitionToCard` (`script-navigation.html`) changes cards; `_speakAfterDelay` (`script-voice.html`) drops speech from a card that is no longer shown
- Review pools: `_partitionReviewWords` and `_createFilterPredicate` (`script-filter.html`) are shared by filtering, option counts, and quick review
- Tables to extend instead of adding branches: `FlashcardApp.MENU_ACTIONS`, `FlashcardApp.QUICK_MODES`, `FlashcardApp.VOICE_SELECTS`

## Browser Support and Frontend JS

The frontend targets the web platform's Baseline Widely available feature set. Modern JavaScript syntax and native browser APIs are allowed; no ES5 transpilation or compatibility polyfill layer is required.

- Prefer native HTML, CSS, and JavaScript APIs over custom compatibility workarounds.
- Use the `modern-web-guidance` skill for client-side HTML/CSS/JavaScript changes and follow the retrieved compatibility guidance.
- Existing ES5-style code may remain until it is intentionally refactored; new or changed code is not restricted to ES5 syntax.
- Feature-detect APIs with narrower support and degrade gracefully rather than restoring broad legacy-browser support.

Backend (`code.gs`) also uses modern JavaScript.

## Spec-Driven Development (OpenSpec)

Current deployed behavior is documented in `openspec/specs/<capability>/spec.md`. When changing behavior, **update the corresponding spec** to keep it in sync. Specs use RFC 2119 keywords (SHALL, SHOULD, MAY). See `openspec/AGENTS.md` for the capability index and conventions; project background lives in `openspec/project.md`.

## Versioning

Version changes live in exactly two places, and each code change should update both:
- `APP_CONSTANTS.APP_VERSION` **and** `APP_CONSTANTS.APP_BUILD_TIME` in `script-constants.html` (the build time is how the user tells builds apart on the loading screen — never leave it stale)
- `SERVER_VERSION` and `SERVER_BUILD_TIME` in `code.gs`, identical to their `script-constants.html` counterparts; `test/app-update.test.js` fails the build on drift. Deploy time needs no manual update: `recordDeployTime()` in `code.gs` stamps it automatically.

## Documentation Invariants

Documentation facts in `AGENTS.md`, `openspec/project.md`, and `skills/` (module counts, sub-init counts, npm script names, the `project.md` defaults table, skill pipeline numbers) are enforced against the code by `test/docs-sync.test.js`. When `npm test` fails on drift, fix whichever side is wrong. Text that cannot be executed — external-service workarounds and policy decisions — is intentionally kept as prose.

## Test Setup

Tests use Jest + jsdom with a custom environment (`test/environment.js`) that caches all script content to avoid repeated file I/O. `test/setup.js` builds the test DOM from the real `index.html` + `markup-*.html` expansion via `test/markup-sources.js` (no separate hand-written ID list), mocks `google.script.run` and `speechSynthesis`, loads all script modules listed in `index.html` (order preserved) by stripping `<script>` tags, and provides a `createApp()` helper. `test/backend-syntax.test.js` parses every root `.gs` file so backend syntax errors fail before push. Infra contracts live in `test/test-harness.test.js` (module-list derivation, `.gs` classification, markup expansion) and `test/module-boundaries.test.js` (no cross-module duplicate definitions; round/removal/input responsibilities); `test/backend-duplicates.test.js` keeps backend merge logic consistent with the frontend implementation.
