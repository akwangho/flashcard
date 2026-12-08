# UI Shell Specification

## Purpose

Application shell: loading screen, dark theme, fullscreen, image display, modal system, menu, quick-settings presets, active-filter indicator, toasts, and word search.

## Requirements

### Requirement: Loading Screen

The system SHALL show a loading screen during startup and word reload.

#### Scenario: Content

- **WHEN** the loading screen appears
- **THEN** it shows the last-viewed word from localStorage (`flashcard-last-word`; fallback "Ready / 準備好的；有準備的"), a progress bar (indeterminate → determinate 載入工作表 N/M → completion), and small grey version + build date/time text

### Requirement: Large Special-Review Count Preview

Before the first card of each new carousel or quick-review round starts, the system SHALL display a three-second large-number preview when the user has selected `文法句型轉換` or any `聽力*` worksheet, or when the round contains KK-phonetic review or phonetic-only cards. The preview SHALL show actual post-selection counts for selected grammar/listening types plus `KK 音標複習` (dedicated KK worksheet cards, excluding relatively familiar -100) and `只顯示音標` (ordinary cards selected for phonetic-first display). Both KK categories SHALL be included whenever the preview appears, including zero when appropriate; unselected grammar/listening types SHALL be omitted. `KK 音標複習` SHALL be shown as `a + b`, where `a` counts extra difficulty-100 cards and `b` counts included cards with difficulty from -999 through 10. The `只顯示音標` label, numeral, and unit, plus the KK `b` numeral, SHALL be grey to identify cards already included in the round rather than added to it; extra-card numerals SHALL retain distinct high-contrast colours. Numerals SHALL be 60% (three-fifths) of their former size. Card display, audio playback, and the card timer SHALL begin only after the preview ends. The preview SHALL provide a skip button that immediately hides it and starts the first card exactly once. It SHALL also provide a pause/resume button, with `B` as the equivalent keyboard shortcut; pausing SHALL preserve the remaining preview time indefinitely, and resuming SHALL continue from that remaining time rather than restarting the full three seconds. The overlay SHALL NOT display keyboard-shortcut instructions. With no selected grammar/listening source and no KK-review or phonetic-only cards, the round SHALL begin without this preview.

#### Scenario: Grammar and listening counts on a television

- **GIVEN** both special types are selected and the new round contains three grammar cards, two listening cards, one difficulty-100 KK card, three other included KK cards, and five phonetic-only cards
- **WHEN** the first card is about to start
- **THEN** large `3`, `2`, `1 + 3`, and `5` values identify 文法句型轉換, 聽力, KK 音標複習, and 只顯示音標 for three seconds before any card audio or timer starts, with the KK `3` and the entire phonetic-only count shown in grey
- **AND** a round without selected grammar/listening sources but with KK-review or phonetic-only cards still shows those KK categories
- **AND** a round with only 聽力1 selected shows its listening count and both KK counts while omitting grammar
- **WHEN** the user pauses with the preview button or `B`, waits, and then resumes
- **THEN** the preview remains visible without starting a card and continues from its preserved remaining time
- **WHEN** the user clicks skip while running or paused
- **THEN** the preview closes immediately and its first-card callback runs exactly once.

### Requirement: Visual Theme and Responsive Layout

The system SHALL use a dark theme with CSS variables: `--primary-color` #FFFF00, `--bg-color` #000000, `--text-color` #FFFFFF, `--gray-color` #888888, `--success-color` #00FF00, `--error-color` #FF6B6B, `--warning-color` #FFA500. The viewport SHALL preserve user zoom and use sufficiently large touch targets on touch devices.

#### Scenario: Palette and viewport

- **WHEN** the UI renders on a touch device
- **THEN** the variables above apply (yellow primary text on black, white general text), page zoom remains available, and interactive buttons keep large tap targets

### Requirement: Fullscreen Mode

#### Scenario: Toggle and iOS fallback

- **WHEN** the user presses F or the menu button
- **THEN** fullscreen toggles via the vendor-prefixed APIs (`requestFullscreen`/`webkit…`/`moz…`/`ms…`) and the label switches to Exit fullscreen
- **WHEN** on iOS (no fullscreen API)
- **THEN** an "Add to Home Screen" hint shows — or an already-standalone message when `navigator.standalone`

### Requirement: Image Display

The system SHALL show a word's image (when it has a URL) as the card background when the translation appears in phase 2, scaled `contain` (no cropping), with a semi-transparent black text backdrop for legibility.

#### Scenario: Preloading

- **WHEN** a word is displayed
- **THEN** images for the current + next 10 words are preloaded (`preloadUpcomingImages`): in-progress loads keep their image-object reference until done (WebKit cancels GC'd downloads), duplicate in-flight URLs are deduplicated, successful URLs are remembered for the session, and failed URLs are retried when they re-enter the window

### Requirement: Modal System

The system SHALL present secondary interfaces as modals: opening any modal pauses the carousel, closing resumes it unless it was already paused, and backdrop click closes. Confirmations use a custom HTML dialog (title, message with line breaks, optional warning, custom button labels) instead of native `confirm()` so fullscreen is not exited.

#### Scenario: Modal IDs

- Element IDs: `sheet-settings-modal`, `settings-modal`, `voice-settings-modal`, `export-modal`, `overwrite-confirm-modal`, `duplicate-words-modal`, `quiz-modal`, `listening-modal`, `edit-word-modal`, `difficulty-filter-modal`, `review-filter-modal`, `srs-review-modal`, `custom-confirm-modal`, `type-filter-modal`, `tag-filter-modal`, `search-word-modal`

### Requirement: Menu System

#### Scenario: Structure and behaviour

- **WHEN** the user opens the ▼ menu
- **THEN** the items are: **◂ 篩選** (⭐ Difficulty, 📅 Review time, ✍️ Must-spell, 📝 Type, 🏷️ Tags) · 📖 Quick review · **◂ 測驗** (🎯 Quick quiz 10 Q, 📝 Full quiz, 👂 聽音辨字, ✍️ 聽音拼字) · ✏️ Edit current word · 🔍 Search words · 📤 Export words · 🔄 Reload words · **◂ 快速設定** (presets) · 📋 Sheet settings · **◂ 設定** (🔊 Voice, ⚙️ General) · 📺 Fullscreen
- **AND** flyout submenus open on the left (one at a time); menu open pauses the carousel, close resumes it (unless already paused) and hides the whole toolbar until the cursor/tap re-enters the toolbar zone

### Requirement: Quick Settings Presets

The system SHALL apply one-click preset learning modes — applied immediately, saved to localStorage, menu closes, multi-line toast, current word re-displayed with reset timer; leaving carousel-memory mode auto-disables `carouselMemoryMode`:

| Preset | Applied settings |
|--------|------------------|
| 🎧 用聽的背單字 | `chinese-first`, `spellOutLetters=true` scope `all`, `chineseEnabled=true`, `delayTime=9`, smart timer + progress bar |
| 👂 用聽的認識單字 | `english-first`, spell-out off, `chineseEnabled=true`, `delayTime=4.5`, smart timer, no delayed speech |
| 📝 日常複習 | `mixed`, delayed speech, `spellOutLetters=true` scope `must-spell-all`, `chineseEnabled=false`, `delayTime=10`, smart timer + progress bar |
| 🎧 聽力訓練 | `listeningMode=true`, spell-out off, `chineseEnabled=false`, smart timer |
| 🔄 輪播記憶 | `carouselMemoryMode=true`, `english-first`, spell-out off, `chineseEnabled=false`, `delayTime=4.5`, no smart timer, no progress bar, no delayed speech |

#### Scenario: Apply a preset

- **WHEN** the user picks a preset from the 快速設定 flyout
- **THEN** its settings apply immediately, save to localStorage, the menu closes with a multi-line toast, and the current word re-displays with a reset timer

### Requirement: Active Filters Indicator

#### Scenario: Display and clear

- **WHEN** filters are active
- **THEN** a condensed summary shows above the progress area, e.g. `篩選: ⭐ ★5+ | 📅 >2週 | ✍️ 要會拼 | 📖 快速複習 (42個)`
- **WHEN** the user clicks ✕ 清除
- **THEN** all filters clear, including exiting SRS review mode

### Requirement: Toast Notifications

#### Scenario: Display

- **WHEN** a notification fires
- **THEN** a centred semi-transparent rounded toast appears, auto-dismisses after 3 s with fade-out, and is replaced by any newer notification (success = green border, info = blue)

### Requirement: Diagnostics Logging

The system SHALL suppress verbose `console.log` output in the deployed app while keeping warnings and errors visible.

#### Scenario: Debug flag

- **WHEN** the web app loads normally
- **THEN** `console.log` calls are silenced (no-op) while `console.warn`/`console.error` remain visible for troubleshooting
- **AND** appending `?debug=1` to the web app URL re-enables full `console.log` output

### Requirement: Word Search

#### Scenario: Behaviour

- **WHEN** the user searches loaded words
- **THEN** English matches case-insensitively by substring and Chinese by substring; "Complete match" restricts to exact case-insensitive English; results show sheet name, row number, preview, and an Edit button that closes search and opens the edit modal pre-filled
- **AND** the search control uses a semantic form with native submission, so Enter keeps IME candidate-confirmation semantics
- **AND** opening search from the menu keeps the carousel paused
