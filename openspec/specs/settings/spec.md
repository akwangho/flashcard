# Settings Specification

## Purpose

Defines the general and voice settings modals and the LocalStorage models persisting preferences, sheet selection/history, last-viewed word, and SRS data. Default values are not restated here — see the defaults table in `openspec/project.md`.

## Data Models

### General Settings (`flashcard-settings`)

- `delayTime: Number` (1–10 s, step 0.5), `fontSize: Number` (20–120 px, step 4; applies to the English and Chinese card text AND the centred KK phonetic display), `displayMode: String` (`'english-first'` | `'chinese-first'` | `'mixed'`), `fontFamily: String` (font code; see Font Family Mapping)
- `delaySpeechInNormalMode: Boolean` (EN speech deferred to phase 2), `mustSpellChineseFirst: Boolean` (mixed mode: force Chinese-first for 衝刺要會拼單字 only; see `flashcard-core/spec.md`)
- `showTimerProgressBar: Boolean`, `timerProgressBarOffset: Number` (0–2000 px), `smartTimerEnabled: Boolean`, `showKKPhonetic: Boolean` (see `kk-phonetic` spec)
- `grammarAnnotationEnabled: Boolean` (automatic main-verb / auxiliary-verb / BE-verb colouring; see `grammar-annotation/spec.md`)
- `specialReviewEnabled: Boolean` (master switch for every special-review type, including forced review and dedicated KK review cards; configured counts are retained while disabled)
- `forcedReviewCount: Number` (non-negative integer; exact requested number of extra difficulty-100 review words, capped by availability; legacy `forcedReviewRatio` is migration-only)
- `specialReviewTotal: Number` (non-negative integer; sum of the four configured special-review counts, including forced review)
- `specialReviewPhoneticCount: Number` (non-negative integer; normal cards converted to phonetic-first practice without increasing the pool size; see `kk-phonetic/spec.md`)
- `specialReviewGrammarCount: Number` and `specialReviewListeningCount: Number` (non-negative integers; extra grammar and real-audio listening cards; see `grammar-transformation/spec.md` and `listening-review/spec.md`)
- `specialReviewCountsVersion: Number` (count-based settings schema version; legacy percentage fields are read only for migration and are no longer displayed or edited)

### Voice Settings (`flashcard-voice-settings`)

- `enabled: Boolean` (EN/JA voice), `rate: Number` (0.1–1.0, step 0.1), `pitch: Number` and `volume: Number` (defaults 1), `spellOutLetters: Boolean`
- `lang: String` + `voiceURI: String` (English voice), `japaneseLang: String` + `japaneseVoiceURI: String` (Japanese voice)
- `spellOutScope: String` (`'all'` | `'must-spell-all'` | `'must-spell-random'` | `'must-spell-sprint'`)
- `chineseEnabled: Boolean`, `chineseLang: String`, `chineseVoiceURI: String` (Chinese voice)

### Other LocalStorage Keys

- `flashcard-sheet-settings`: `{ sheetId: String, selectedSheets: Array }` — Google Sheet ID + selected worksheet names
- `flashcard-sheet-history`: `[{ id, name, isDefault: false, lastUsed: ISO timestamp }]` — max 10 entries, default sheet excluded
- `flashcard-last-word`: `{ english, chinese }` — saved on every word transition, shown on the loading screen at startup
- `flashcard-srs`: SRS box data keyed by `sheetName:rowIndex`, device-local (see `srs/spec.md`)

## Requirements

### Requirement: General Settings Modal

The system SHALL provide a modal for configuring core carousel behaviour, grouped into `外觀設定`, `功能設定`, and `複習題數設定`. Appearance controls SHALL include font, visual phonetic/grammar display, and timer-bar presentation. `功能設定` SHALL group delay time, display mode (including its mixed-mode option), and smart timing. `複習題數設定` SHALL contain one unified special-review panel with a master switch and forced-review, phonetic, grammar, and listening count controls. Phonetic practice SHALL be labelled `內含特殊題` because it converts existing cards; forced review, grammar, and listening SHALL be labelled `額外特殊題` because they add cards.

#### Scenario: Available controls

- **WHEN** the general settings modal is open
- **THEN** it offers the existing appearance and functional controls, a special-review master switch, and direct non-negative integer inputs plus paired draggable sliders for forced-review, phonetic, grammar, and listening question counts
- **AND** the phonetic, grammar, and listening rows SHALL have distinct 🔤, 📝, and 🎧 icons respectively
- **AND** the special-review controls SHALL NOT display or accept percentages; their slider scale SHALL use the filtered normal-card count from before any temporary removals as its reference while direct number entry MAY exceed that scale
- **WHEN** the user changes the master switch or any special-review count
- **THEN** a read-only summary SHALL immediately show the projected final flashcard total after availability caps, the included phonetic count, and a visually highlighted extra-card count with its forced/grammar/listening breakdown; there SHALL be no final-total input or slider
- **AND** ordinary-card totals, included-card calculations, and special-card availability SHALL be calculated from the original filtered round before temporary removals, so editing counts midway through a round does not shrink the calculation base
- **WHEN** the master switch is off
- **THEN** all four count values SHALL be retained but their controls SHALL be disabled, and the projected final total SHALL contain ordinary cards only
- **AND** if no ordinary cards remain, the round SHALL show the empty-pool notification rather than repeatedly starting another round
- **WHEN** legacy percentage settings exist without count-based settings
- **THEN** opening the panel SHALL show equivalent integer counts calculated from the current normal-card count, and saving SHALL persist only the count-based model
- **WHEN** any control in `複習題數設定` differs from its saved value
- **THEN** a nearby hint SHALL explain that saving will reload words to apply the new allocation; cancelling or returning the control to its saved value SHALL clear the hint.

### Requirement: Voice Settings Modal

The system SHALL provide a modal for configuring text-to-speech behaviour.

#### Scenario: Available controls

- **WHEN** the voice settings modal is open
- **THEN** it offers an enable EN/JA voice toggle, speech rate slider (0.1–1.0, step 0.1), English and Japanese voice dropdowns (dynamically populated from system voices), delayed speech toggle, spell out letters toggle with scope dropdown (所有單字 / 所有要會拼單字 / 隨機要會拼單字 / 衝刺要會拼單字), enable Chinese voice toggle, and Chinese voice dropdown

### Requirement: Font Family Mapping

The system SHALL support the following font family codes.

#### Scenario: Available fonts

| Code | Display name | CSS font-family |
|------|-------------|----------------|
| `system-default` | 系統預設 | `'Microsoft JhengHei', 'PingFang TC', 'Helvetica Neue', Arial, sans-serif` |
| `microsoft-yahei` | 微軟正黑體 | `'Microsoft JhengHei', 'Microsoft YaHei', 'SimHei', 'Arial Unicode MS', Arial, sans-serif` |
| `songti` | 宋體 | `'STSong', 'SimSun', 'Times New Roman', serif` |
| `kaiti` | 楷體 | `'STKaiti', 'KaiTi', 'BiauKai', 'Times New Roman', serif` |
| `arial` | Arial | `Arial, 'Helvetica Neue', Helvetica, sans-serif` |
| `helvetica` | Helvetica | `'Helvetica Neue', Helvetica, Arial, sans-serif` |
| `times` | Times New Roman | `'Times New Roman', Times, serif` |
| `courier` | Courier New | `'Courier New', Courier, monospace` |
| `verdana` | Verdana | `Verdana, Geneva, sans-serif` |

### Requirement: Settings Persistence

The system SHALL persist all settings to LocalStorage and apply them on startup.

#### Scenario: Save, load, migrate

- **WHEN** the user changes any setting and presses 儲存設定
- **THEN** the settings are written to their LocalStorage key and applied; closing or canceling the modal discards unsaved changes; on startup saved settings are read and applied before the carousel begins
- **WHEN** `specialReviewEnabled`, `forcedReviewCount`, or any of the three other special-review counts changes and the user presses 儲存設定
- **THEN** the system SHALL invoke the same word-reload flow as 重新載入單字, fetching the selected worksheets again and rebuilding the round with all newly saved values rather than merely rearranging the currently loaded pool
- **AND** saving with none of those values changed SHALL NOT trigger this word reload; unrelated appearance or functional settings SHALL retain their existing apply behaviour
- **AND** a legacy `reverseMode` boolean is silently migrated on load: `true` → `chinese-first`, `false` → `english-first`
- **AND** a legacy forced-review percentage SHALL continue to determine the effective count until settings are saved, at which time the equivalent integer count for the current normal-card count is persisted and the percentage field is removed
