# Review Filter Specification

## Purpose

Defines the filters restricting which words appear in the carousel, quiz, and listening practice: review-time, difficulty, must-spell, word-type, and tag. All active filters combine via intersection logic. Forced-review words (difficulty 100) bypass filters as candidates, but only a configurable direct count is added to each review pool while the special-review master switch is enabled.

## Requirements

### Requirement: Review Time Filter

The system SHALL allow filtering words by how long ago they were last reviewed (Sheet column G; empty = never reviewed).

#### Scenario: Filter options and review dates

- **WHEN** the user opens the review-time filter modal
- **THEN** these options are available, each showing its matching word count: All / Never reviewed (column G empty) / Not reviewed in 2+ weeks / 1+ month / 3+ months / 6+ months (G empty or date > 14 / 30 / 90 / 180 days ago)
- **AND** a word counts as reviewed only when its removal is confirmed (including the mark-as-very-familiar flow): today's date is written to column G as `YYYY-MM-DD`, batch-synced on page unload, menu open, pause, when ≤ 3 words remain in the round, or every 20 reviewed words; revealed-but-not-removed words never count
- **AND** when the backend rejects a batch or the call fails, the pending dates are kept and retried at the next sync trigger; they SHALL NOT be resent immediately

### Requirement: Difficulty Filter

The system SHALL allow filtering words by difficulty range.

#### Scenario: Filter options and default exclusion

- **WHEN** the user opens the difficulty filter modal
- **THEN** the options are All / ✓ Very familiar (mastered, -999) / ★1+ / ★3+ / ★5+ / ★7+ / ★10, each showing its matching word count; with no filter active, -999 words are excluded from the carousel and quiz while words from -1 to -998 are included normally

### Requirement: Must-Spell Filter

The system SHALL allow filtering to only words with a must-spell level (`mustSpell` semantics: see `flashcard-core/spec.md`).

#### Scenario: Toggle

- **WHEN** the user clicks the must-spell filter button in the menu
- **THEN** the filter toggles on or off with no separate modal; when enabled, only words with `mustSpell > 0` are included in the carousel

### Requirement: Word Type Filter

The system SHALL allow filtering words by grammatical type: word, phrase, or sentence.

#### Scenario: Classification and options

- **WHEN** the type filter modal is opened
- **THEN** each word is classified from its English field as sentence (ends `.`/`?`/`!` after trimming), phrase (has spaces, no sentence-ending punctuation), or word (otherwise — semicolon/slash-separated word-form lists like `swing; swung; swung` or `woman / women` count as word), shown as three checkboxes — word / phrase / sentence, each with a count — all selected by default
- **AND** at least one type must remain selected

### Requirement: Tag Filter

The system SHALL allow filtering words by tags (column H, split by `,` or `，`).

#### Scenario: OR logic and empty state

- **WHEN** the user selects one or more tags
- **THEN** a word is included if it has ANY selected tag; all unique tags from loaded words are listed sorted, each with its word count
- **AND** with no tags selected the filter is inactive (all words shown); when no loaded words have tags, the modal displays "目前沒有任何標籤"

### Requirement: Count-Based Forced Review

The system SHALL treat every word whose difficulty is 100 as a forced-review candidate that bypasses the active filters, but SHALL add only the configured direct question count (capped by available candidates). Words never reviewed or with the oldest `lastReviewDate` SHALL be selected first. Selected forced-review words SHALL be inserted at randomized positions throughout the review pool rather than always appearing first, while preserving the relative order of the normal words. A configured count of 0 or a disabled special-review master switch SHALL exclude every forced-review card, including when no ordinary card remains.

#### Scenario: Extra words beyond the filtered set

- **WHEN** 100 normal words pass the active filters and at least 10 forced-review candidates are available
- **THEN** the 100 normal words are returned plus the 10 longest-unreviewed forced-review words, for 110 words total
- **AND** the selected forced-review words occupy randomised positions throughout the 110-word pool instead of a fixed leading block
- **AND** if fewer forced-review candidates are available than the ratio requires, all available candidates are added
- **AND** if no normal words pass the filters but forced-review candidates exist and the configured count is above 0, the configured candidates are added up to availability
- **AND** disabling the special-review master switch removes all forced-review candidates without changing their saved count
- **AND** the filter-option counts (`countWordsForFilter`, `countWordsForDifficultyFilter`) and SRS statistics count normal words only, so forced-review words do not change those numbers
- **AND** the `★-` display indicates a forced-review word is excluded from statistics

### Requirement: Phonetic-First Pool Conversion

The system SHALL convert at most the configured direct count of eligible normal cards into phonetic-first learning cards without adding cards or changing the normal, forced-review, or grammar quotas. The count SHALL be capped by the normal-card count and the number of eligible cards. Forced-review and grammar cards SHALL NOT be selected. Among otherwise eligible normal cards, the difficulty criterion SHALL exclude only exactly `-999`; all other valid difficulties, including `-100`, SHALL remain eligible by that criterion.

#### Scenario: Preserve the combined review total

- **WHEN** 100 normal words, 10 forced-review cards, five combined grammar/listening cards, and 5 phonetic-first cards are configured
- **THEN** the pool remains 100 + 10 + 5 = 115 cards, with up to 5 of the original 100 normal cards displayed in phonetic-first mode
- **AND** difficulty `-100` cards from `猴猴教你KK音標` are excluded from both normal and forced-review pools but remain available as learned-phonetic evidence when selecting phonetic-first practice cards

### Requirement: Filter Combination

The system SHALL apply all active filters simultaneously using intersection logic.

#### Scenario: Combination, reordering, and no matches

- **WHEN** two or more filters are active
- **THEN** only words satisfying ALL conditions are included, reordered by review-priority score with equal scores randomised (see `srs/spec.md`), and the carousel restarts from the beginning
- **AND** if the filters yield zero words, an alert dialog is shown; the four modal filters reset the changed filter, while the must-spell toggle resets all filters (its empty pool routes through the new-round restart)
