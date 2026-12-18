# KK Phonetic Specification

## Purpose

KK phonetic (KK 音標) feature: default-on settings toggle, centred card display, GAS query API backed by a fixed source-code dictionary, pre-cache, and multi-candidate confirmation via the edit modal. Column I (`KK音標`) of each word sheet stores the selected phonetic. The dictionary is generated from the complete `WordGo Data Sheet / KK音標字庫` export captured before that worksheet was removed; runtime lookups SHALL NOT require or recreate it.

## Requirements

### Requirement: KK Phonetic Toggle

The system SHALL control the feature with the `showKKPhonetic` setting, **enabled by default**.

#### Scenario: Toggle via shortcut or settings

- **WHEN** the user presses K (also while paused)
- **THEN** the choice persists to localStorage, the checkbox stays in sync, a toast confirms the new state, and the current word updates immediately: an already-resolved phonetic fades in on enable; the phonetic is hidden and cleared on disable
- **WHEN** the user toggles the settings-modal checkbox and saves
- **THEN** the choice persists to localStorage and the checkbox stays in sync, but no toast fires and the current card does not refresh (it re-displays only when display mode or font family also changed)

### Requirement: Column I Storage

The system SHALL store each word's phonetic in column I (`KK音標`): a single value is human-confirmed; comma-joined values (`KK_PHONETIC_DELIMITER`, half-width comma) are unconfirmed candidates whose first entry is the tentative display value. As an exception, when the text after a comma is an HTTP(S) URL, the cell SHALL be interpreted as `<display phonetic>,<word audio URL>` rather than as candidates. The URL SHALL remain intact, including any commas in its query or fragment.

#### Scenario: Column I already has a value

- **WHEN** a word is displayed and column I is non-empty
- **THEN** the stored phonetic (first candidate if comma-joined) is displayed immediately with no GAS API call

#### Scenario: Column I has a custom word-audio URL

- **WHEN** column I contains `ˋæpḷ,https://example.com/apple.mp3`
- **THEN** only `ˋæpḷ` is displayed, the cell is not marked as a multi-candidate result, and the full URL remains available for pronunciation, editing, saving, reloading, and export

#### Scenario: Column I is empty

- **WHEN** eligible word or phrase content (not a sentence, within the pronounceable-unit limit or the three-part semicolon word-form exception) is displayed and column I is empty
- **THEN** the phonetic is fetched from the GAS API, the first candidate is displayed, and all found candidates are written back comma-joined (a single candidate stored as-is)

### Requirement: Word and Phrase Content

The system SHALL restrict display, fetching, and pre-caching to words and phrases, never sentences, and SHALL normally cap content at **two pronounceable units** (`KK_PHONETIC_MAX_UNITS` = 2; a unit = one word, where a hyphenated compound such as `mother-in-law` is one unit, and `;`/`/` word-form lists count one unit per segment). Word-form lists (`woman / women`) and hyphenated compounds (`twenty-five`) count as words. Exactly three single English word forms separated by two semicolons, such as `hear; heard; heard`, SHALL be exempt from that cap as a base-word / past-tense / past-participle list; slash-separated three-part lists and entries containing multi-word segments remain excluded. Phrases (space-separated single-word tokens) are resolved per token and yield a phonetic only if **every** token resolves (combined space-joined; no partial phonetics). Other content with three or more units (two or more spaces, e.g. `steamed pear with rock sugar`) is never displayed or queried — the phonetic would be too long and clutter the card; a stored column-I value for such content is ignored for display, and the backend's combination step enforces the same cap and semicolon exception.

#### Scenario: Sentence excluded

- **WHEN** the displayed content is a sentence
- **THEN** no phonetic is displayed, fetched, or pre-cached

#### Scenario: Other content with three or more units excluded

- **WHEN** the displayed content has more than two pronounceable units and is not the three-part semicolon word-form exception (e.g. `steamed pear with rock sugar`)
- **THEN** no phonetic is displayed, fetched, or pre-cached, even if column I or the cache already holds a value
- **AND** the edit-modal refetch explains the content does not get a phonetic (manual entry remains available)

#### Scenario: Three semicolon-separated word forms included

- **WHEN** the displayed content is `hear; heard; heard` or another exactly three-part list of single English words separated by two semicolons
- **THEN** every form is resolved and the combined phonetic is displayed, fetched, and pre-cached like other eligible word-form lists
- **AND** a three-part slash-separated list or any list containing a multi-word segment remains excluded

### Requirement: Learned Phonetic Source and Familiarity Levels

The system SHALL always load `猴猴教你KK音標` from the WordGo Data Sheet as phonetic-learning evidence, including rows whose Chinese translation is blank. Difficulty 100 SHALL remain a forced-review candidate. Difficulty -100 SHALL mean relatively familiar: it SHALL be preserved through reads and writes and excluded from normal and forced-review pools, but SHALL still qualify as learned evidence when selecting phonetic-first practice cards. For phonetic-learning evidence, only difficulty exactly `-999` means not learned; every other valid difficulty qualifies as learned.

#### Scenario: Relatively familiar phonetic cards

- **WHEN** `/p/` has difficulty -100 and `/tʃ/` has difficulty 100
- **THEN** both `/p/` and `/tʃ/` are learned symbols available to phonetic-first selection, but only `/tʃ/` MAY appear in the forced-review quota; `/p/` is not added to either review pool

### Requirement: Phonetic-First Learning Quota

The system SHALL provide `specialReviewPhoneticCount`, a direct non-negative question-count input labelled `內含特殊題` with a paired draggable slider in the unified special-review controls; 0 disables the feature. For each normal carousel or quick-review pool, it SHALL randomly convert up to that exact number of eligible normal cards, capped by the original normal-card count and eligible availability, without changing card order, total count, or forced/grammar/listening quotas. Quiz and listening question pools SHALL NOT receive this conversion. The phonetic count is part of `specialReviewTotal`, even though these are converted cards rather than extra cards. Disabling `specialReviewEnabled` SHALL clear all phonetic-first selections and exclude dedicated `猴猴教你KK音標` review cards as well, while retaining that worksheet as learned-symbol evidence and leaving ordinary KK display unaffected.

Eligibility SHALL require an already-resolved column-I or cached phonetic and content eligible under the existing word/phrase rules. The difficulty criterion SHALL exclude a normal target card only when its own difficulty is exactly `-999`. The phonetic SHALL be segmented using the complete KK inventory with multi-character symbols matched as units (for example `tʃ` and `aɪ`); stress marks and whitespace are ignored. Every segmented symbol SHALL occur on a `猴猴教你KK音標` row whose difficulty is not `-999`. Missing phonetics, unknown symbols, or any `-999` symbol make the card ineligible.

#### Scenario: Combined quotas do not increase total

- **WHEN** 100 normal cards are reviewed with a forced-review count of 10, three grammar plus two listening counts, a phonetic-first count of 5, and at least 5 eligible normal cards
- **THEN** exactly 5 of the original normal cards are marked phonetic-first and the total remains 100 + 10 + 5 = 115

#### Scenario: Insufficient eligible cards or unlearned combination

- **WHEN** fewer eligible cards exist than the calculated quota, or a phonetic contains an unlearned symbol
- **THEN** only the eligible cards are converted, with no backfill from ineligible, forced-review, or grammar cards
- **AND** an unlearned combination such as `/tʃ/` SHALL NOT be split into separately learned `/t/` and `/ʃ/` to gain eligibility

#### Scenario: Reload words and reselect phonetic-first cards

- **WHEN** the user chooses 「重新載入單字」 and the Sheet data or KK-symbol difficulties have changed
- **THEN** stale phonetic-first selections SHALL be cleared, the loaded difficulty values SHALL be re-evaluated to identify exactly which target cards and KK symbols are `-999`, and the normal or quick-review pool SHALL be rebuilt with a fresh phonetic-first selection
- **AND** the configured count SHALL be applied again to the newly loaded eligible normal-card pool

### Requirement: Phonetic-First Card Display

A selected learning card SHALL show only its KK phonetic during phase 1, then show English and Chinese together at the normal phase boundary while keeping the phonetic visible. This behaviour SHALL override ordinary English/Chinese display order, carousel-memory, and listening display modes, and SHALL remain effective when the ordinary `showKKPhonetic` toggle is off. Existing phase-2 delay, early reveal, next-card, and pause/resume behaviour SHALL be preserved.

#### Scenario: Practise reading before revealing the answer

- **GIVEN** an eligible normal card is selected for phonetic-first learning
- **WHEN** phase 1 begins
- **THEN** only the KK phonetic is visible, with no English, Chinese, or automatic English speech revealing the answer
- **WHEN** the first timer expires
- **THEN** English and Chinese appear together, the KK phonetic remains visible, and the normal phase-2 timer starts

### Requirement: Centre Display

The system SHALL display the phonetic centred on the card — exactly midway between the English and Chinese sections — wrapped in slashes (`/faɪr/`), fading in over 0.5 s. Short phonetics SHALL remain on one line. Over-length phrase phonetics SHALL retain the normal phonetic font size and wrap at word boundaries instead of shrinking.

#### Scenario: Phase-2 reveal

- **WHEN** phase 2 begins (second language revealed; in carousel memory mode, together with the card)
- **THEN** the phonetic fades in — never during phase 1, so it leaks no extra hint — is shown at most once per card, and disappears with the card on transition

#### Scenario: Over-length phrase phonetic

- **WHEN** a phrase phonetic exceeds the long-phonetic threshold (for example `floating market`)
- **THEN** it uses the normal phonetic font size, wraps at the space between the phrase words, and is not reduced to a smaller font

#### Scenario: Needs-review colour

- **WHEN** the displayed phonetic is an unconfirmed first candidate of a multi-candidate cell
- **THEN** it renders in the needs-review colour (`kk-needs-review`, light blue vs. normal amber), persisting across reloads and devices until confirmed
- **WHEN** column I holds a single confirmed phonetic
- **THEN** it renders in the normal colour even if a stale candidate list remains cached

#### Scenario: Custom-audio colour

- **WHEN** the displayed phonetic has a custom HTTP(S) word-audio URL after the comma
- **THEN** it renders in the distinct custom-audio colour (`kk-has-audio`, teal) rather than the normal amber or needs-review blue, and that state clears when the card is hidden or the URL is removed

### Requirement: Fetching and Pre-Cache

The system SHALL fetch phonetics through a GAS endpoint without disturbing the flashcard flow: concurrent requests for the same word are deduplicated (one GAS call), failures are logged only, cached results (including "not found") are reused, and current + upcoming words are pre-fetched in the background, skipping sentences and already-resolved words. A response arriving after the user moved on is never shown on the wrong card but is still written back keyed to the original word (word object, cache, and column I — comma-joined for multi-candidate results).

#### Scenario: Flow never blocked

- **WHEN** a fetch fails or pre-caching runs
- **THEN** the flashcard flow is never blocked or broken; failures are logged only

### Requirement: REST API

The system SHALL expose `queryKKPhonetic(word)` (and `doGet` with `?action=kk&word=`) returning `{ success, word, candidates: [string], source, error? }` with `source` one of `dict`, `web`, `none`.

#### Scenario: Lookup order

- **WHEN** a query is made
- **THEN** the source-code dictionary in `kkPhoneticDictionary.gs` is searched first by lowercase word key, preserving every candidate from the 170,129-word / 179,196-candidate live export, including ordinary words named `constructor` or `prototype`
- **AND** lookup SHALL NOT open, create, clear, or write any dictionary spreadsheet or worksheet
- **AND** word-form lists and phrases missing from the dictionary are resolved per segment/token (capped at two units except for exactly three semicolon-separated single-word forms, matching the display rule), requiring every part to resolve
- **AND** misses query external APIs server-side in order: Free Dictionary API (IPA converted to KK), then moedict; web results remain transient in the backend and are not appended to the fixed source-code dictionary, while the frontend's existing cache and column-I confirmation flow remain unchanged

### Requirement: Candidate Confirmation

The system SHALL treat multi-candidate results as tentative until the user confirms a choice in the edit modal.

#### Scenario: Confirm a candidate

- **WHEN** the user opens the edit modal (E key) — the chooser renders immediately from the stored column-I candidates, no refetch — picks a candidate or types a phonetic, and saves
- **THEN** column I is replaced with the single value, in-memory/cached candidate lists are cleared, the needs-review highlight clears, and the value propagates to the word object, `words`/`currentWords`, the cache, and column I
- **AND** saving without a selection (and without an English change) keeps the comma-joined list (still needs-review)

#### Scenario: Refetch and edge rules

- **WHEN** the user clicks 重新抓取 KK 音標
- **THEN** the API is queried bypassing cache and column I; results (multiple candidates: selectable buttons, first pre-selected) fill the manual-entry field and are stored only on save; a typed value always wins
- **AND** refetching or selecting a candidate for the same English word preserves its custom audio URL, while changing the English word drops the old URL; manually deleting the URL also removes it
- **AND** saving an empty field clears the phonetic in column I, the word object, and the cache entry (so the card cannot resurrect it); changing the English word without a valid refetch or typed value clears column I and the old word's cached phonetic, so the new word cannot inherit it
