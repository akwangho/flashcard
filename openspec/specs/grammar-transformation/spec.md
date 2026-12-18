# Grammar Transformation Flashcards Specification

## Purpose

Defines the dedicated 200-card worksheet in `WordGo Data Sheet` for practising structurally demanding sentence transformations and fill-in-the-blank questions with BE verbs (`am/is/are`), auxiliary verbs (`do/does`), third-person verb endings, and base verbs after auxiliaries. The 50 base sentences SHALL be newly recombined from the vocabulary, sentence patterns, and images of live `單字庫` rows rather than copied from a source row. Every visible sentence SHALL stay short and simple (at most 8 words for a base sentence and 11 words for an answer), and every sentence SHALL be illustrated by its own freshly sourced web image that is not reused from the rest of `WordGo Data Sheet` and SHALL NOT use vocabulary marked 「要會認」 (`單字庫` column A = `-1`). Transformations change tense, auxiliary structure, or interrogative form rather than merely adding/removing `not` or reordering the same words. Transformation prompts do not display a translation of the current English sentence. Each transformation is judged individually, and a `改成：…` target translation is displayed only when the English prompt and instruction cannot determine the expected answer uniquely. Fill-in prompts state their meaning directly and precisely in Chinese rather than revealing an English verb hint, and their instruction does not use the phrase `依中文提示`. A fill-in prompt shows the complete English sentence with only the main verb blanked, so the learner only fills in the verb form rather than rewriting the sentence, and the answer column always shows the complete correct English sentence. The worksheet also supplies grammar cards to the configurable special-review counts in normal and quick-review pools.

## Data Model

### Worksheet: `文法句型轉換`

The worksheet lives in the built-in `WordGo Data Sheet` spreadsheet (`1jrpECEaDgtcXawdO9Rl4raHZ_sqmvnUm7x0bJ4IqfRM`) and remains compatible with the existing A–I vocabulary schema.

| Column | Content |
|--------|---------|
| A | `0` (no must-spell marker; the dedicated mode always shows the prompt first) |
| B | Simple-present transformation prompt, optionally followed by a parenthetical `改成：…` target translation only when individually required for disambiguation, then its Chinese target-form instruction; or a fill-in prompt that shows the complete English sentence with only the verb phrase replaced by a single `___` blank (a Do/Does negative prompt hides the whole `do/does + not + base verb` phrase), followed by one precise direct Chinese semantic hint and its fill instruction |
| C | One complete correct English sentence for every card, including fill-in cards; no paired alternatives are shown |
| E | Public web image URL for each scenario, inherited from one of its live `單字庫` source rows; the four cards of a scenario share one of 50 distinct source image URLs, and images are never uploaded to Google Drive |
| H | Tags including `文法轉換` and the transformation category |
| J–M | Source vocabulary from `單字庫`, transformation category, grammar rule, and the two recombined source worksheet rows (teacher reference) |

Cell A1 contains `200`, representing the canonical dataset in rows 2–201. Rows 202 onward preserve 200 legacy grammar cards; the normal worksheet loader reads the full data range, so those legacy cards remain active flashcards alongside the canonical 200 even though A1 and reseeding refer only to the canonical set.

## Requirements

### Requirement: Canonical 200-Card Mixed Dataset

The system SHALL provide exactly 200 teacher-curated cards across 50 visual scenarios. Every base sentence SHALL be a new recombination of the vocabulary and sentence patterns from two live `單字庫` worksheet rows and SHALL NOT equal any entry in the complete live `單字庫` sentence index. Each scenario SHALL retain its two source row numbers, source vocabulary tokens, and public source image URL. Each scenario SHALL produce two sentence transformations, one main-verb fill-in in question (BE family) or negative (Do/Does family) form, and one simple-present main-verb fill-in. The full set SHALL contain 100 transformation cards plus 100 fill-in cards, 100 BE-family plus 100 Do/Does-family cards, and 25 cards in each present-to-present-continuous, present-to-simple-past, present-to-future, and present-to-WH-question direction. Complete prompts, including their instructions, SHALL be unique. Every fill-in prompt SHALL contain exactly one blank, and that blank SHALL cover the verb phrase the learner must produce: a BE sentence's BE verb is itself the main verb, a simple-present card blanks the main verb (including its `-s`/`-es` ending), and a Do/Does negative card blanks the auxiliary `do`/`does`, `not`, and the base-form main verb together. Every other English word of the sentence SHALL be shown in full, so filling the single blank reproduces the complete answer sentence exactly. Every fill-in answer SHALL be the complete correct English sentence, and each answer SHALL contain exactly one grammatical form.

The 50 scenarios SHALL draw from 72 distinct source rows and cover at least 140 distinct source vocabulary words. Canonical generation SHALL reject a base sentence copied from the live source index, a base that does not use vocabulary from both of its declared source rows, less than two overlapping source-vocabulary stems per base, a base longer than 8 words, a base containing a subordinate clause, a base or answer containing 「要會認」 vocabulary, duplicate base prompts, duplicate transformation answers, duplicate fill prompts, a vocabulary concentration ratio above 1.8, or a source vocabulary word repeated more than eight times.

### Requirement: Coherent Semantic Logic and Target Consistency

Every visible English sentence SHALL have a logically compatible subject and predicate, and every Chinese target SHALL preserve the same referents, point of view, tense intent, and WH-question focus as its English answer. A bare food or mass noun SHALL NOT be used as the subject of a human-health benefit predicate such as `Fruit is healthy for our body`; the system SHALL express the action instead, for example `Eating fruit is good for our body`. Canonical generation and automated validation SHALL reject this subject-predicate mismatch. A worksheet correction SHALL update only columns B and C, SHALL preserve images, tags, difficulty, review dates, and all other cells, and SHALL abort without writing if a target row no longer matches the audited old value.

Transformation cards SHALL change tense, auxiliary structure, or interrogative form. They SHALL NOT be exercises whose only change is adding/removing `not`, or whose answer is the same words in a different order and punctuation. No transformation prompt SHALL display a translation of its current English sentence. Every transformation SHALL be judged individually: a `改成：…` target translation SHALL be present only when the answer would otherwise be underspecified or ambiguous, and SHALL use that exact label rather than `目標`. Fill-in prompts SHALL contain exactly one precise direct Chinese semantic hint and SHALL NOT contain a parenthesized English verb hint; their instructions SHALL NOT contain `依中文提示`. BE past answers SHALL use `was` with singular subjects and `were` with plural subjects. The worksheet SHALL target confusion between BE and do/does, when third-person singular main verbs take `-s`/`-es`, and when auxiliaries require the base verb. It SHALL include varied pronoun, singular-noun, plural-noun, and coordinated subjects. Every scenario SHALL have its own public web image URL served as a Wikimedia thumbnail (`thumb.wikimedia.org` with a `/thumb/` path) so the worksheet stays small; the canonical set SHALL use 50 distinct scenario images, each shared by its four related cards, and none of those images may already appear anywhere else in `WordGo Data Sheet`. Reseeding SHALL clear every data row's column-D difficulty and column-G last-review date, and SHALL NOT modify any worksheet row beyond row 201.

#### Scenario: Worksheet creation and verification

- **WHEN** `seedGrammarTransformationSheet_()` is run in Apps Script
- **THEN** it creates or replaces `文法句型轉換` inside `WordGo Data Sheet`, writes the canonical 200 rows with image URLs, clears difficulty and review dates, and sets A1 to `200`
- **AND** `getGrammarTransformationSheetStatus_()` reports the worksheet name, data-row count, and A1 count for verification.

#### Scenario: Only ambiguous transformations receive target translations

- **GIVEN** 100 transformation cards whose current English sentences must not be translated in the prompt
- **WHEN** the canonical worksheet is generated
- **THEN** `The sun is bright over the trees. (改成：昨天，太陽在樹林上方很亮。) (改成過去式)` SHALL have the answer `The sun was bright over the trees yesterday.`
- **AND** `My brother's hair is long. (改成：我哥哥的頭髮有多長？) (改成 WH 疑問句)` SHALL have the answer `How long is my brother's hair?`
- **AND** `A camel carries water at night. (改成現在進行式)` SHALL have the answer `A camel is carrying water at night.` without a target translation because the transformation is unique
- **AND** `A camel ___ water at night. (一隻駱駝不在晚上運水). (填入正確動詞形式)` SHALL have the answer `A camel does not carry water at night.`
- **AND** `My dad ___ at the gate. (我爸爸不在門口揮手). (填入正確動詞形式)` SHALL have the answer `My dad does not wave at the gate.`
- **AND** `A camel ___ water at night. (一隻駱駝在晚上運水). (填入正確動詞形式)` SHALL have the answer `A camel carries water at night.`
- **AND** `___ the snow white on the tree? (樹上的雪是白色的嗎？). (填入正確的 BE 或助動詞)` SHALL have the answer `Is the snow white on the tree?`
- **AND** `___ the basket on the chair? (籃子在椅子上嗎？). (填入正確的 BE 或助動詞)` SHALL have the answer `Is the basket on the chair?`
- **AND** no prompt SHALL contain `原文：`, `目標：`, or `依中文提示`
- **AND** every transformation SHALL change tense, auxiliary structure, or interrogative form rather than only changing `not`, word order, or punctuation.

### Requirement: Legacy Full-Sentence Fill Prompt Cleanup

The system SHALL provide an idempotent administrative migration for the preserved legacy cards in worksheet rows 202 and later. The migration SHALL remove a trailing fill-in instruction such as `(填入正確的 BE 或助動詞)` or `(填入正確動詞形式)` only when that instruction follows the complete-sentence Chinese hint, SHALL retain the Chinese hint, and SHALL NOT modify columns other than B. It SHALL NOT modify canonical rows 2–201, whose auxiliary, BE-verb, and verb-form fill prompts retain their instruction parentheses.

#### Scenario: Remove only legacy fill instructions

- **GIVEN** row 206 contains `He ___ (很生氣的). (填入正確動詞形式)` and row 207 contains `I ___ (不學中文). (填入正確的 BE 或助動詞)`
- **WHEN** the legacy prompt migration runs
- **THEN** row 206 column B becomes `He ___ (很生氣的)` and row 207 column B becomes `I ___ (不學中文)`
- **AND** the answers, images, difficulty values, review dates, tags, and teacher-reference columns remain unchanged
- **AND** running the migration again changes no additional rows.

### Requirement: Prompt-First Timed Reveal

The system SHALL treat grammar transformation cards as a dedicated two-phase flashcard mode. The supplied prompt SHALL appear first regardless of whether it is affirmative, negative, or interrogative; the target-form answer SHALL appear only when the phase-1 timer completes at the 50% progress point. This mode SHALL override Chinese-first, mixed, carousel-memory, and listening display behaviour so the answer cannot be shown early.

#### Scenario: Timer crosses the halfway point

- **GIVEN** a grammar transformation card such as `He studies math. (改成現在進行式)`
- **WHEN** the card starts
- **THEN** the source prompt is shown while the progress bar advances from 0% to 50%
- **WHEN** phase 1 completes
- **THEN** `He is studying math.` appears as the second side and the progress bar continues from 50% to 100%.

### Requirement: English Prompt and Answer Speech

The system SHALL read grammar transformation and fill-in prompts and answers with the English voice. Chinese transformation/fill instructions, any necessary `改成：…` target translation, and precise direct Chinese fill hints SHALL remain visible but SHALL be omitted from prompt speech. A `___` blank SHALL be spoken as `blank`.

#### Scenario: Speech content

- **WHEN** a grammar transformation card enters phase 1
- **THEN** only the supplied English sentence is spoken, without any `改成：…` target translation, transformation instruction, or parenthesized Chinese fill hint
- **WHEN** the answer appears in phase 2
- **THEN** the English target form is spoken with the English voice.
- **WHEN** the user presses `P` on any grammar transformation or fill-in card
- **THEN** the complete English answer from column C SHALL always be replayed with the English voice, even during phase 1; the English prompt, Chinese instructions, and Japanese voice SHALL NOT be used.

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

#### Scenario: Correct a semantic-logic defect

- **GIVEN** an audited worksheet row contains a logically incompatible subject and predicate, an inconsistent personal pronoun, or a Chinese WH target whose focus differs from the answer
- **WHEN** the semantic correction runs against the live worksheet
- **THEN** only columns B and C are replaced with the audited values
- **THEN** every other cell in the row remains unchanged
- **WHEN** a target row has been edited since the audit
- **THEN** the correction stops before writing any row and reports the conflicting row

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

The system SHALL provide persisted, direct grammar and listening question counts labelled `額外特殊題` as defined in `listening-review/spec.md`. The dedicated grammar worksheet SHALL be loaded from `WordGo Data Sheet` only when selected in sheet settings. For each carousel or quick-review pool, the requested grammar/listening cards SHALL be capped by the available selected special cards; an unselected type SHALL contribute no candidates. Special cards SHALL be selected from their complete selected sources so ordinary difficulty, review-time, type, and tag filters cannot remove them, and SHALL be interleaved among normal cards. Zero grammar and listening counts, or the disabled special-review master switch, SHALL exclude these extra special cards.

#### Scenario: Default counts with restrictive filters

- **GIVEN** 100 normal cards that pass the current filters, `文法句型轉換` and `聽力1` are selected, and at least five candidates of each special type are available
- **WHEN** a review pool is built with the default three grammar and two listening counts and no forced-review cards
- **THEN** 5 special cards are added, giving 105 cards in total
- **AND** the special cards appear at distributed positions rather than as one block.

#### Scenario: Forced-review and special counts remain independent

- **GIVEN** a quick review requesting 100 normal cards, a forced-review count of 10, and three grammar plus two listening counts
- **WHEN** the review pool is built
- **THEN** 10 forced-review cards and 5 combined grammar/listening cards are added independently from the original 100 normal cards
- **AND** the pool contains exactly 115 cards.

#### Scenario: Quick review keeps its normal-card quantity

- **GIVEN** a quick review requesting 10 normal cards and at least five candidates of each special type
- **WHEN** the pool is built with the default special counts
- **THEN** the 10 normal-card slots are preserved and five combined grammar/listening cards are added outside those slots.
