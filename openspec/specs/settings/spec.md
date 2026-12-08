# Settings Specification

## Purpose

Defines the general and voice settings modals and the LocalStorage models persisting preferences, sheet selection/history, last-viewed word, and SRS data. Default values are not restated here — see the defaults table in `openspec/project.md`.

## Data Models

### General Settings (`flashcard-settings`)

- `delayTime: Number` (1–10 s, step 0.5), `fontSize: Number` (20–120 px, step 4), `displayMode: String` (`'english-first'` | `'chinese-first'` | `'mixed'`), `fontFamily: String` (font code; see Font Family Mapping)
- `delaySpeechInNormalMode: Boolean` (EN speech deferred to phase 2), `mustSpellChineseFirst: Boolean` (mixed mode: force Chinese-first for 衝刺要會拼單字 only; see `flashcard-core/spec.md`)
- `showTimerProgressBar: Boolean`, `timerProgressBarOffset: Number` (0–2000 px), `smartTimerEnabled: Boolean`, `showKKPhonetic: Boolean` (see `kk-phonetic` spec)
- `grammarAnnotationEnabled: Boolean` (automatic main-verb / auxiliary-verb / BE-verb colouring; see `grammar-annotation/spec.md`)
- `forcedReviewRatio: Number` (0–100 percent; extra difficulty-100 review words relative to the normal review count; see `review-filter/spec.md`)
- `grammarReviewRatio: Number` (0–100 percent; combined extra grammar-card and real-audio listening-card quota calculated independently from the original normal-card count; see `grammar-transformation/spec.md` and `listening-review/spec.md`)
- `grammarSpecialShare: Number` (0–100 percent, default 50; grammar share of that combined quota, with listening receiving the remainder; configured by a horizontal slider with live percentage labels)
- `kkPhoneticLearningRatio: Number` (0–100 percent; normal cards converted to phonetic-first practice without increasing the pool size; see `kk-phonetic/spec.md`)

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

The system SHALL provide a modal for configuring core carousel behaviour, grouped into `外觀設定`, `功能設定`, and `閃卡比例設定`. Appearance controls SHALL include font, visual phonetic/grammar display, and timer-bar presentation. `功能設定` SHALL group delay time, display mode (including its mixed-mode option), and smart timing. `閃卡比例設定` SHALL group `forcedReviewRatio`, `grammarReviewRatio`, `grammarSpecialShare`, and `kkPhoneticLearningRatio`.

#### Scenario: Available controls

- **WHEN** the general settings modal is open
- **THEN** it offers a delay time slider (1–10 s, step 0.5), font size slider (20–120 px, step 4, live preview), font family dropdown (9 fonts, live preview), display mode radio (English first / Chinese first / Mixed), sprint must-spell force-Chinese-first toggle (visible only in Mixed mode), smart timer toggle, KK phonetic toggle, phonetic-first learning ratio input (0–100%, default 5%), grammar-role annotation toggle, forced-review ratio input (0–100%, default 10%), combined grammar + listening review ratio input (0–100%, default 5%), a horizontal grammar share slider (0–100%, default 50%) with live 文法／聽力 percentage labels, timer progress bar toggle, and progress bar top offset input (0–2000 px, visible only when the bar is enabled)
- **AND** ratio inputs SHALL display the percentage value directly without equivalent fraction descriptions such as `1/10`
- **WHEN** any control in `閃卡比例設定` differs from its saved value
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
- **WHEN** any of `forcedReviewRatio`, `grammarReviewRatio`, `grammarSpecialShare`, or `kkPhoneticLearningRatio` changes and the user presses 儲存設定
- **THEN** the system SHALL invoke the same word-reload flow as 重新載入單字, fetching the selected worksheets again and rebuilding the round with all newly saved ratios rather than merely rearranging the currently loaded pool
- **AND** saving with none of those four ratios changed SHALL NOT trigger this word reload; unrelated appearance or functional settings SHALL retain their existing apply behaviour
- **AND** a legacy `reverseMode` boolean is silently migrated on load: `true` → `chinese-first`, `false` → `english-first`
