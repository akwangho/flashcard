# Sheets Integration Specification

## Purpose

Defines how words are loaded from Google Sheets, how the sheet and worksheets are selected, and the backend API for reading and writing word data.

## Data Model

### Google Sheet Column Layout

Row 1 is a header row; data starts from row 2.

| Column | Header (row 1) | Data rows | Required |
|--------|----------------|-----------|----------|
| A | (A1 = valid word count) | Must-spell flag: `1` = 衝刺要會拼單字 (sprint), `0.5` = 隨機要會拼單字 (random), `-1` = 看懂就好 (understand-only), empty/`0` = none; other legacy values read as `1` (see `flashcard-core/spec.md`) | No |
| B | `單字` | English word | Yes |
| C | `翻譯` | Chinese translation; MAY be blank in the dedicated `猴猴教你KK音標` worksheet | Normally yes |
| D | `不熟程度` | Difficulty -999~10, or `100` = forced-review candidate; empty = 0; values >=100 normalise to 100. In `猴猴教你KK音標`, `-100` = relatively familiar, excluded from review but retained as learned-phonetic evidence; reads legacy `*`, writes numbers | No |
| E | `圖片URL` | Image URL | No |
| F | `圖片` | Image display formula | No |
| G | `最後複習日期` | Last review date `YYYY-MM-DD` (empty = never reviewed) | No |
| H | `標籤` | Tags separated by half-width `,` or full-width `，` | No |
| I | `KK音標` | User-selected KK phonetic, optionally `<phonetic>,<HTTP(S) word-audio URL>` (written by the app; see `kk-phonetic` and `voice-tts` specs); in every worksheet whose name starts with `聽力`, this is instead the direct real-recorded audio URL (see `listening-review/spec.md`) | No |

## Requirements

### Requirement: Sheet Settings Interface

The system SHALL provide a modal for selecting the Google Sheet and individual worksheets to load.

#### Scenario: Interface and quick-select collapse

- **WHEN** the user opens the sheet-settings modal
- **THEN** it shows a list of built-in default sheets, a list of recently used non-default sheets (up to 10), a text field for a Sheet ID or full Google Sheets URL with a "Load sheet list" button, and — once a sheet is loaded — a worksheet multi-select list
- **AND** selecting a default/recent sheet or loading a sheet list hides the lists, field, and button, leaving only the worksheet selection and bottom action buttons; reopening the modal restores the full interface

### Requirement: Built-In Default Sheets

The system SHALL include pre-configured default sheets accessible without entering an ID.

#### Scenario: Default sheet entries

- **WHEN** the sheet-settings modal is opened
- **THEN** the built-in sheets listed are: `WordGo Data Sheet` (ID `1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM`) and `小學生教育部規定1200單字` (ID `1hX2Ux2__5F-jdhfegmzMBZ7bg3faOt06ARb7ezC8Yzg`)

### Requirement: Recent Sheet History

The system SHALL automatically record recently used non-default sheets.

#### Scenario: History persistence and quick access

- **WHEN** the user loads a non-default sheet
- **THEN** it is saved to LocalStorage key `flashcard-sheet-history` (up to 10 entries; each has `id`, `name`, `isDefault` always false, `lastUsed` ISO timestamp)
- **AND** clicking a history entry loads it; individual entries can be deleted

### Requirement: Sheet ID Extraction

The system SHALL automatically extract the Sheet ID from a full Google Sheets URL.

#### Scenario: URL parsing

- **WHEN** the user pastes a URL like `https://docs.google.com/spreadsheets/d/SHEET_ID/edit`
- **THEN** the Sheet ID is extracted using the pattern `/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/`

### Requirement: Worksheet Selection

The system SHALL allow selecting one or more worksheets to load simultaneously.

#### Scenario: Multi-select, bulk buttons, and exclusions

- **WHEN** a Google Sheet is loaded
- **THEN** each worksheet is listed with its name and word count (read from cell A1); selecting multiple worksheets merges their words into a single pool, and Shift+Click batch-selects/deselects the range between the last click and the current one
- **AND** "Select all" / "Deselect all" selects or clears every worksheet (label updates automatically), and "Clear" deselects all (hidden when nothing is selected)
- **AND** the worksheet named `記事` is always hidden and never loaded; every `聽力*` worksheet is listed individually and only selected listening worksheets are loaded as dedicated listening sources

### Requirement: Load Progress Bar

The system SHALL show a real progress bar during sheet loading.

#### Scenario: Two-phase progress

- **WHEN** loading sheets
- **THEN** Phase 1 shows an indeterminate animation (connecting to the Google Sheet) and Phase 2 shows a determinate percentage as each worksheet's word count is retrieved

### Requirement: Dedicated Grammar Worksheet Routing

The system SHALL include `文法句型轉換` in the effective worksheet load list only when the user selects it. Backend reads and writes for that worksheet SHALL resolve to the built-in `WordGo Data Sheet` spreadsheet, regardless of which spreadsheet the user selected for ordinary vocabulary.

#### Scenario: Grammar source follows explicit selection

- **GIVEN** the user selected a vocabulary worksheet in a different spreadsheet
- **WHEN** the app builds its effective load list without `文法句型轉換` selected
- **THEN** `文法句型轉換` is not added and contributes no cards
- **WHEN** the user explicitly selects `文法句型轉換`
- **THEN** it is loaded exactly once from `WordGo Data Sheet`, and its difficulty, property, and review-date updates are written there.

### Requirement: Dedicated Listening Worksheet Routing

The system SHALL include only the explicitly selected `聽力*` worksheet names in the effective load list, without replacing them with an automatic all-listening request. Backend reads and writes for each selected listening worksheet SHALL resolve to the built-in `WordGo Data Sheet` spreadsheet while preserving its actual source worksheet and row. See `listening-review/spec.md` for quiz and playback behaviour.

#### Scenario: Listening sources follow explicit selection

- **GIVEN** `聽力1` and `聽力2` are available in sheet settings
- **WHEN** only `聽力1` is selected
- **THEN** the effective list contains `聽力1` exactly once and contains neither `聽力2` nor an all-listening token
- **WHEN** no listening worksheet is selected
- **THEN** no listening source is loaded and no listening card enters the round.

### Requirement: Backend API

The backend SHALL expose the following functions to the frontend (via `google.script.run`).

#### Scenario: Available functions

- **WHEN** the frontend requests words or sheet data
- **THEN** word loading is provided by `getWordsFromSheets(sheetId, sheetNames) → Array<Word>` (internal loader; throws on error — no demo-data fallback), `getWordsFromSingleSheet(sheetId, sheetName) → {success, words, sheetName, wordCount}` (progressive loading), and `getWordsFromSheetsWithDuplicateDetection(sheetId, sheetNames, autoHandle) → Object` (non-initial reload; see `duplicate-handling/spec.md`)
- **AND** sheet management by `getSheetNamesOnly(sheetId) → {spreadsheetName, sheetNames, sheetCount}` and `getSheetWordCount(sheetId, sheetName) → {name, wordCount}`
- **AND** word operations by `updateWordProperties(sheetId, sheetName, rowIndex, properties) → Object` (columns A–I), `updateWordDifficulty(sheetId, sheetName, rowIndex, difficultyLevel) → {success, error?}` (column D; -999~10 or 100 forced review; 0 written as empty), `batchUpdateReviewDates(sheetId, updates) → {success, updatedCount, failedCount, failed}` (batch-write `[{sheetName, rowIndex, date}]` to column G; per-sheet single read-modify-write; partial failures surface `success:false` with the failed list so the frontend retries), and `exportWordsToSheet(words, sheetName, targetSheetId, overwrite, isFirstBatch) → Object` (see `word-export/spec.md`)
