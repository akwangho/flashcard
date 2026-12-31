# Project: 英文單字閃卡應用程式

## Overview

英文單字閃卡 is a Google Apps Script + Google Sheets flashcard app for zh-TW learners: auto-carousel flashcards, EN/JA/ZH TTS, SRS, quizzes, listening practice, real-recorded-audio listening review, difficulty marking, filters, word export, and dedicated grammar/listening sources with direct special-review counts and a unified master switch. The frontend targets modern Baseline Widely available browser features.

## Architecture

| Layer | Technology |
|-------|------------|
| Backend | Google Apps Script (`code.gs` entry + `sheet-utils.gs`, `sheet-data.gs`, `duplicate-handling.gs`, `kk-phonetic-service.gs`, `grammarSheetMaintenance.gs`, `importKKFlashcards.gs`; generated `grammarFlashcards.gs`, `listeningFlashcards.gs`, `grammarSemanticCorrections.gs`, `kkPhoneticDictionary.gs`); ES6 allowed; runtime functions try-catch wrapped |
| Frontend | Modern JavaScript; prototype-based OOP — all methods on `FlashcardApp.prototype`; 100+ state properties initialised via 7 sub-init fns (`_initCoreState`, `_initVoiceState`, `_initSettingsState`, `_initFilterState`, `_initScreenAwakeState`, `_initQuizState`, `_initKKPhoneticState`) |
| Markup / CSS | HTML5 via GAS HTML Service templates (`<?!= include(); ?>`); CSS modules use native variables, Grid, and Flexbox |
| Voice | Web Speech API (EN/JA/ZH) + `HTMLAudioElement` for real WebM/M4A listening recordings |
| Data | Google Sheets via `SpreadsheetApp`; frontend calls backend via `google.script.run.withSuccessHandler()` |
| Persistence | LocalStorage for user preferences |

### Startup and word-load flows

- `new FlashcardApp()` (7 sub-inits) → `init()`: `loadSettings()` + `loadSheetSettings()` + `loadSrsData()` → `setupEventListeners()` (core / menu / modal / keyboard / swipe / progress); saved sheet → `loadWords(true)`, otherwise `openSheetSettings()`
- **Initial load:** `loadWordsProgressively()` → effective sheet list (the user's exact worksheet selections plus the KK source; grammar/listening sources are included only when selected) → parallel `getWordsFromSingleSheet()` per sheet (progress bar) → `finishProgressiveLoading()` (reassign ids → duplicate auto-handle → notification) → `handleLoadingComplete()` → `startNewRound()` → large selected-special-count preview when applicable
- **Reload:** `getWordsFromSheetsWithDuplicateDetection()` (backend auto-handles duplicates; see `duplicate-handling/spec.md`) → notification / duplicate modal / proceed

## File Structure

- `code.gs` — backend entry (versioning, `include()`, `doGet()`); `sheet-utils.gs` — sheet column constants & shared utilities; `sheet-data.gs` — worksheet reads/writes & export; `duplicate-handling.gs` — backend duplicate processing; `kk-phonetic-service.gs` — KK phonetic query service; `grammarSheetMaintenance.gs` — grammar worksheet maintenance helpers; `importKKFlashcards.gs` — manual KK flashcard worksheet importer; `grammarFlashcards.gs` — generated 200-card grammar worksheet seeder; `listeningFlashcards.gs` — generated 100-card real-audio `聽力1` seeder; `grammarSemanticCorrections.gs` — generated grammar semantic correction manifest; `kkPhoneticDictionary.gs` — generated fixed 170,129-word KK dictionary with no runtime Sheet dependency; `index.html` — main HTML (app shell; all modals)
- CSS: `style-base` · `style-flashcard` · `style-modal` · `style-sheets` · `style-quiz` (`.html`)
- Markup: `markup-start` (tap-to-start overlay) · `markup-app` (#app: loading / error / flashcard) · `markup-modals-settings` (sheet / general / voice) · `markup-modals-export` (export / overwrite / duplicates) · `markup-modals-word` (edit / search) · `markup-modals-filters` (difficulty / type / tag / review) · `markup-modals-quiz` (SRS / quiz / listening) · `markup-confirm` (custom confirm) — DOM blocks in DOM order; `index.html` is a pure shell
- JS: `script-runtime` (production logging controls) · `vendor-compromise` (grammar tagger) · `script-constants` (`APP_CONSTANTS`) · `script-core` (constructor, 7 sub-inits, shared helpers, init) · `script-settings` (settings & sheet-history data layer) · `script-word-load` (word loading pipeline, client-side duplicates) · `script-grammar-data` (grammar annotation word tables) · `script-grammar` (verb role annotation) · `script-round` (round lifecycle & card display) · `script-events` (core event listeners, menu, custom confirm) · `script-modal-events` (modal listeners) · `script-input` (keyboard, swipe, fullscreen) · `script-settings-modal` · `script-difficulty` · `script-display` (timer, card text, hints, preload, notification) · `script-removal` (click / removal / undo / very-familiar) · `script-navigation` (next/prev, restart, pause button) · `script-progress-bar` · `script-voice` (speech playback engine) · `script-voice-settings` (voice settings modal UI) · `script-export` · `script-sheets` · `script-duplicates` · `script-filter` (filter engine & persistence) · `script-filter-modals` (filter modal UI) · `script-edit-word` · `script-kk-phonetic` (lookup, cache & display) · `script-kk-phonetic-edit` (edit-word modal KK UI) · `script-search-word` · `script-srs` · `script-app-update` (version check / loading-screen version) · `script-screen-awake` · `script-quiz` · `script-listening` · `script-listening-review` · `script-listening-segments` · `script-bootstrap`
- Tooling: `appsscript.json` · `.clasp.json` · `.claspignore` · `package.json` · `jest.config.js` · `deploy.sh` · `clasp-node-ca.sh` · `deploy.local.sh.example` · `scripts/run-clasp.sh`
- Grammar data: `data/grammar-source-sentences.json` (72 live `單字庫` source rows used for recombination) · `data/grammar-live-source-index.json` (complete live source-sentence index for no-copy validation) · `data/grammar-hard-words.json` (「要會認」 / column A = -1 exclusion list) · `data/grammar-source-bases.mjs` (50 short, simple recombined bases) · `data/grammar-transformation-cards.json` (canonical 200 cards) · `scripts/generate-grammar-transformation-cards.mjs` (reproducible mixed-card generator) · `scripts/build-grammar-transformation-seed.mjs` (validation + `grammarFlashcards.gs` generator)
- Listening data: `data/listening-review-cards.json` (100 bilingual cards + WebM/WebP URLs) · `data/listening-image-scenes.json` (100 reviewed visual scenes) · `scripts/build-listening-review-seed.mjs` · `scripts/generate-listening-images.mjs` (local ComfyUI MiniMax-H3 image-edit generation)
- Generated docs: `docs/module-map.md` (per-module purpose + function inventory; regenerate with `npm run docs:map`, enforced by `test/module-map.test.js`) · `scripts/generate-module-map.js`
- Tests: `test/environment.js` (caches script content) · `test/setup-env.js` · `test/setup.js` (DOM built from real `index.html` + `markup-*.html` via `test/markup-sources.js`, `google.script.run` + `speechSynthesis` mocks, `createApp()`; script modules derived from `index.html` includes) · `test/backend-syntax.test.js` (parses every root `.gs`) · `test/code-contracts.test.js` (RPC names, DOM ids, unused code, `@provides`, function length; uses `scripts/lib/contract-analysis.js`) · `test/*.test.js`

## Deployment (clasp)

`bash deploy.sh setup|push|pull|open|web` · `npm run push` · `npm run push:watch` · `npm run deploy` (push + redeploy the fixed Web App version + open it). SSL-inspected corporate networks: copy `deploy.local.sh.example` → `deploy.local.sh` and set `NODE_EXTRA_CA_CERTS` or `FLASHCARD_CA_BUNDLE` (or drop a `.node-extra-ca.pem` in the project root).

## Browser Support (frontend)

The frontend targets Baseline Widely available browser features. Modern JavaScript syntax and native CSS/HTML APIs are allowed; no ES5 transpilation or compatibility polyfill layer is required.

- Prefer native Grid/Flexbox, CSS variables, forms, and keyboard events over legacy workarounds.
- Feature-detect APIs with narrower support and degrade gracefully rather than restoring broad legacy-browser support.
- Consult the `modern-web-guidance` skill for client-side HTML/CSS/JavaScript changes.

## Error Handling & Performance

- Word-load failure → `getDemoWords()` fallback; network error → error screen with reload button; voice failure never blocks flashcards
- Image preload: current + next 10 words; export batches of 15 (`EXPORT_BATCH_SIZE`); voice playback queued; `_setDisplayTimer`/`_clearDisplayTimer` run main-thread + Web Worker timers in parallel — first to fire runs the callback and cancels the other

## Default Configuration (source of truth — specs reference this table)

| Setting | Default |
|---------|---------|
| Delay time / font size / font family | 4.5 s / 96 px / system default |
| Display mode | `english-first` |
| `mustSpellChineseFirst` (mixed mode) | `true` |
| Delayed speech | off |
| EN/JA voice / voice speed | on / 0.8 |
| Letter spell-out / scope | off / `all` (所有單字) |
| Chinese voice / locales (zh / en / ja) | off / zh-TW · en-US · ja-JP |
| Sheet history limit / quick quiz questions | 10 / 10 |
| Export batch size / Keep-Alive interval / review-date sync threshold | 15 / 30 s / every 20 reviewed words |
| Review-time filter / difficulty filter / must-spell filter | all / 0 (only −999 words hidden by default) / off |
| Type filter / tag filter | all (word/phrase/sentence) / empty |
| Timer progress bar / offset | on (`showTimerProgressBar: true`) / 0 px |
| Smart timer / carousel memory mode | off (`smartTimerEnabled: false`) / off (`carouselMemoryMode: false`) |
| KK phonetic | **on** (`showKKPhonetic: true`) |
| KK dictionary | Fixed source-code `kkPhoneticDictionary.gs` generated by `scripts/build-kk-dictionary-source.mjs` from `data/kk-phonetics.json` · 170,129 words / 179,196 candidates exported from the former `KK音標字庫` worksheet · no runtime worksheet reads or writes |
| Grammar role annotation | **on** (`grammarAnnotationEnabled: true`) |
| Grammar transformation worksheet | `文法句型轉換` in `WordGo Data Sheet` · 200 canonical cards in rows 2-201 (preserved legacy cards from row 202 onward stay active; reseeding rewrites only rows 2-201) · built from 50 short, simple recombined bases using 72 live `單字庫` source rows with no direct source-sentence copy · cleared difficulty/review dates on reseed — full authoring and repair constraints: `openspec/specs/grammar-transformation/spec.md`; canonical data: `data/grammar-transformation-cards.json` |
| Special-review master switch | **on** (`specialReviewEnabled: true`); off disables phonetic-first conversion, dedicated KK review, grammar, listening, and forced review while retaining all configured counts |
| Special-review counts (forced / phonetic / grammar / listening) | **10 / 5 / 3 / 2 questions** (`forcedReviewCount: 10`, `specialReviewPhoneticCount: 5`, `specialReviewGrammarCount: 3`, `specialReviewListeningCount: 2`; configured total 20; phonetic is included, the other three add cards) |
| Listening review sources / playback | Individually selected `聽力*` worksheets in `WordGo Data Sheet` · real WebM with M4A fallback · speaker 1.0 / large, medium, small turtles 0.5, 0.675, 0.85 (larger turtle = slower) · 0.5-second initial lead-in · `F` creates up to nine numbered segments snapped to the nearest pause valley, with `1`–`9` segment replay, draggable waveform boundaries, and right-click deletion of individual markers · recorded-audio gain 1.125 |
| Forced-review count | **10 questions** (`forcedReviewCount: 10`; legacy `forcedReviewRatio` is migration-only) |
| KK phonetic-first learning | **5 questions** (included in the special-review total above; converted normal cards only, no extra cards) |
