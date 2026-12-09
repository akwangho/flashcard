# Grammar Transformation Flashcards Specification

## Purpose

Defines the dedicated 200-card worksheet in `WordGo Data Sheet` for practising sentence-form transformations and fill-in-the-blank questions with BE verbs (`am/is/are`), auxiliary verbs (`do/does`), third-person verb endings, and base verbs after auxiliaries. Prompts may be affirmative, negative, interrogative, or contain a blank. The worksheet also supplies grammar cards to the configurable special-review counts in normal and quick-review pools.

## Data Model

### Worksheet: `文法句型轉換`

The worksheet lives in the built-in `WordGo Data Sheet` spreadsheet (`1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM`) and remains compatible with the existing A–I vocabulary schema.

| Column | Content |
|--------|---------|
| A | `0` (no must-spell marker; the dedicated mode always shows the prompt first) |
| B | Affirmative, negative, question, or `___` fill-in prompt followed by its Chinese transformation/fill instruction |
| C | One complete correct sentence; fill-in answers repeat the full sentence rather than showing only the missing word, and no paired alternatives are shown |
| E | Public web image URL for each scenario; the four cards of a scenario share one of 50 distinct verified Commons image URLs, and images are never uploaded to Google Drive |
| H | Tags including `文法轉換` and the transformation category |
| J–L | Source words from `單字庫`, transformation category, and grammar rule (teacher reference) |

Cell A1 contains `200`.

## Requirements

### Requirement: Canonical 200-Card Mixed Dataset

The system SHALL provide exactly 200 teacher-curated cards across 50 visual scenarios, mixing retained `單字庫` scenarios with new scenarios needed for grammar contrast. Each scenario SHALL produce two sentence transformations, one BE/do/does auxiliary fill-in, and one BE/main-verb-form fill-in. The full set SHALL contain 100 transformation cards plus 100 fill-in cards, 100 BE-family plus 100 Do/Does-family cards, and 25 cards in each of the four transformation directions. Complete prompts, including their instructions, SHALL be unique. Each fill-in answer SHALL be a complete correct sentence, and each answer SHALL contain exactly one grammatical form.

The worksheet SHALL target confusion between BE and do/does, when third-person singular main verbs take `-s`/`-es` or irregular `has`, and when auxiliaries require the base verb. It SHALL include varied pronoun, singular-noun, plural-noun, and coordinated subjects. Every scenario SHALL have a direct public image URL; the canonical set SHALL use 50 distinct scenario images, each shared by its four related cards. Reseeding SHALL clear every data row's column-D difficulty and column-G last-review date.

#### Scenario: Worksheet creation and verification

- **WHEN** `seedGrammarTransformationSheet_()` is run in Apps Script
- **THEN** it creates or replaces `文法句型轉換` inside `WordGo Data Sheet`, writes the canonical 200 rows with image URLs, clears difficulty and review dates, and sets A1 to `200`
- **AND** `getGrammarTransformationSheetStatus_()` reports the worksheet name, data-row count, and A1 count for verification.

#### Scenario: Auxiliary choice and verb form are both required

- **GIVEN** the observed error of choosing `is` in `She ___ not like carrots.`
- **WHEN** the canonical worksheet is generated
- **THEN** that prompt SHALL have the complete answer `She does not like carrots.`
- **AND** a related `She ___ (like) carrots.` prompt SHALL have the complete answer `She likes carrots.`
- **AND** question/negative fill-ins after `do` or `does` SHALL require `like`, not `likes`.

### Requirement: Prompt-First Timed Reveal

The system SHALL treat grammar transformation cards as a dedicated two-phase flashcard mode. The supplied prompt SHALL appear first regardless of whether it is affirmative, negative, or interrogative; the target-form answer SHALL appear only when the phase-1 timer completes at the 50% progress point. This mode SHALL override Chinese-first, mixed, carousel-memory, and listening display behaviour so the answer cannot be shown early.

#### Scenario: Timer crosses the halfway point

- **GIVEN** a grammar transformation card such as `Is he from the USA? (轉成肯定句)`
- **WHEN** the card starts
- **THEN** the question prompt is shown while the progress bar advances from 0% to 50%
- **WHEN** phase 1 completes
- **THEN** `He is from the USA.` appears as the second side and the progress bar continues from 50% to 100%.

### Requirement: English Prompt and Answer Speech

The system SHALL read grammar transformation and fill-in prompts and answers with the English voice. Chinese transformation/fill instructions SHALL remain visible but SHALL be omitted from prompt speech. A `___` blank SHALL be spoken as `blank`; parenthesized English verb hints MAY remain audible.

#### Scenario: Speech content

- **WHEN** a grammar transformation card enters phase 1
- **THEN** only the supplied English sentence is spoken, without `(轉成否定句)`, `(轉成疑問句)`, or `(轉成肯定句)`
- **WHEN** the answer appears in phase 2
- **THEN** the English target form is spoken with the English voice.

### Requirement: Answer Grammar Annotation

When automatic grammar annotation is enabled, the system SHALL apply the same main-verb, auxiliary-verb, and BE-verb colouring to the English answer when it appears in phase 2. The answer text SHALL remain unchanged, and the annotation toggle SHALL continue to control both prompts and answers.

#### Scenario: Annotated English answer

- **GIVEN** grammar annotation is enabled and a grammar transformation card has the answer `They have finished the work.`
- **WHEN** the phase-2 answer appears
- **THEN** `have` is coloured as an auxiliary verb and `finished` is coloured as a main verb.
- **WHEN** grammar annotation is disabled
- **THEN** the answer appears as plain text without grammar-role colour spans.

### Requirement: Question-and-Answer Editing Compatibility

The system SHALL load grammar cards through the same worksheet and word-object path as other vocabulary cards. Column B SHALL represent the question/prompt and column C SHALL represent the English answer. Editing a grammar card SHALL save both values back to those columns and SHALL use question/answer labels instead of vocabulary/translation labels.

#### Scenario: Edit a grammar card

- **GIVEN** a card loaded from `文法句型轉換`
- **WHEN** the edit modal opens
- **THEN** the primary fields are labelled `題目` and `答案`, while fields irrelevant to complete sentences are hidden
- **WHEN** the edited values are saved
- **THEN** the prompt is written to column B and the English answer is written to column C using the existing sheet-update API.

### Requirement: Fresh Worksheet Reload and Priority Selection

When `文法句型轉換` is selected in sheet settings, the system SHALL reload it from `WordGo Data Sheet` whenever word data is loaded, including the initial page load and the 重新載入單字 action. When it is not selected, it SHALL NOT be loaded or contribute grammar cards. Pending review dates SHALL be flushed to selected sheets before that reload so the newly read difficulty (column D) and last-review date (column G) values are current.

Grammar cards SHALL be chosen by the same review-priority ordering as normal cards: higher `difficultyLevel` first, then older or missing `lastReviewDate`; only the configured quota is taken. Random sampling SHALL NOT decide which grammar cards appear.

#### Scenario: Least-familiar grammar cards win the quota

- **GIVEN** grammar candidates with different difficulty and last-review values
- **WHEN** the review pool selects its grammar quota
- **THEN** the cards with the highest review-priority score are selected
- **AND** a card reviewed today is not preferred over an equally difficult card that has never been reviewed.

#### Scenario: Reload uses the latest review dates

- **GIVEN** the user has just reviewed grammar cards but their dates have not yet been written back
- **WHEN** the user triggers 重新載入單字
- **THEN** the pending review dates are synced first
- **AND** the grammar worksheet is fetched again before the next pool is built.

### Requirement: Configurable Special-Review Question Counts

The system SHALL provide persisted, direct grammar and listening question counts as defined in `listening-review/spec.md`. The dedicated grammar worksheet SHALL be loaded from `WordGo Data Sheet` only when selected in sheet settings. For each carousel or quick-review pool, the requested grammar/listening cards SHALL be capped by the available selected special cards; an unselected type SHALL contribute no candidates. The forced-review quota SHALL continue to use the original normal-card count without including special cards in its calculation basis. Special cards SHALL be selected from their complete selected sources so ordinary difficulty, review-time, type, and tag filters cannot remove them, and SHALL be interleaved among normal cards. Zero grammar and listening counts SHALL exclude these extra special cards.

#### Scenario: Default counts with restrictive filters

- **GIVEN** 100 normal cards that pass the current filters, `文法句型轉換` and `聽力1` are selected, and at least five candidates of each special type are available
- **WHEN** a review pool is built with the default three grammar and two listening counts and no forced-review cards
- **THEN** 5 special cards are added, giving 105 cards in total
- **AND** the special cards appear at distributed positions rather than as one block.

#### Scenario: Forced-review and special counts remain independent

- **GIVEN** a quick review requesting 100 normal cards, a forced-review ratio of 10%, and three grammar plus two listening counts
- **WHEN** the review pool is built
- **THEN** 10 forced-review cards and 5 combined grammar/listening cards are added independently from the original 100 normal cards
- **AND** the pool contains exactly 115 cards.

#### Scenario: Quick review keeps its normal-card quantity

- **GIVEN** a quick review requesting 10 normal cards and at least five candidates of each special type
- **WHEN** the pool is built with the default special counts
- **THEN** the 10 normal-card slots are preserved and five combined grammar/listening cards are added outside those slots.
