# Listening Review Flashcards Specification

## Purpose

Defines real-recorded-audio listening flashcards loaded from dedicated worksheets and mixed with grammar-transformation cards in the normal and quick-review carousels. This is separate from the TTS-based listening exercise modal and the exercise-free listening display mode.

## Data Model

### Worksheets whose names start with `聽力`

Every worksheet in the built-in `WordGo Data Sheet` whose name starts with the two characters `聽力` SHALL be treated as a listening-review source, regardless of the user's ordinary worksheet selection. These worksheets use the existing A–I schema except column I contains a direct real-recorded audio URL instead of KK phonetics.

| Column | Content |
|--------|---------|
| A | `0` |
| B | English sentence, hidden during phase 1 |
| C | Chinese translation, hidden during phase 1 |
| D / G | Difficulty / last review date, with the same review-priority behaviour as grammar cards |
| E | Public image URL |
| H | Tags, including `聽力測驗` |
| I | Direct `.webm` audio URL |

## Requirements

### Requirement: Automatic Listening Source Loading

The system SHALL discover and load all `聽力`-prefixed worksheets from `WordGo Data Sheet` on initial load and every word reload. Reads and writes for these worksheets SHALL route to `WordGo Data Sheet`. They SHALL NOT be offered as ordinary worksheets or treated as ordinary vocabulary, and ordinary filters SHALL NOT remove their review candidates.

#### Scenario: A second listening worksheet is added

- **GIVEN** `聽力1` and `聽力2` exist in `WordGo Data Sheet`
- **WHEN** the user reloads words while using another spreadsheet for ordinary vocabulary
- **THEN** both listening worksheets are loaded from `WordGo Data Sheet` exactly once
- **AND** their audio URLs, difficulty, and review dates remain associated with the correct source rows.

### Requirement: Combined Grammar and Listening Review Quota

The existing `grammarReviewRatio` setting SHALL define the combined number of extra grammar-transformation plus real-audio listening cards, calculated independently from the original normal-card count. The system SHALL divide that total as evenly as possible between the two types. For an odd total, the extra card SHALL be assigned to grammar or listening with equal 50/50 probability. If one type has too few candidates, the other type SHALL fill the remaining quota when candidates are available. Both types SHALL use review-priority selection and be interleaved among normal cards.

#### Scenario: Five combined cards

- **GIVEN** 100 normal cards, a 5% combined ratio, and at least five candidates of each special type
- **WHEN** a review pool is built
- **THEN** exactly five special cards are added, with either three grammar plus two listening cards or two grammar plus three listening cards
- **AND** the odd-card assignment is random with equal probability rather than always favouring one type.

#### Scenario: No listening source is available

- **GIVEN** the same settings but no listening candidates
- **WHEN** a review pool is built
- **THEN** the grammar cards fill the special quota as before.

### Requirement: Audio-First Flashcard Display

A listening-review card SHALL hide both English and Chinese in phase 1 regardless of display-mode, carousel-memory, KK-phonetic-learning, or TTS-listening settings. The centre phonetic area SHALL instead show a speaker button and an adjacent turtle slow-playback toggle. The card SHALL automatically play its recorded audio on entry. When phase 1 reaches the 50% progress point, the English sentence SHALL appear in the upper text area and the Chinese translation in the lower text area; the image SHALL also follow the normal phase-2 behaviour.

#### Scenario: Halfway reveal

- **GIVEN** a listening card with an audio URL, English sentence, and Chinese translation
- **WHEN** the card starts
- **THEN** no sentence or translation is visible, the speaker controls are visible, and the real recording plays automatically
- **WHEN** phase 1 completes
- **THEN** the English sentence and Chinese translation are both visible and the timer continues through phase 2.

### Requirement: Recorded Audio Playback Controls

The speaker button SHALL replay the current card's recording. The turtle toggle SHALL select normal (`1.0`) or slow (`0.5`) playback, and every toggle click SHALL immediately replay the recording at the newly selected rate. Pressing `P` on a listening-review card SHALL behave exactly like clicking the speaker: replay at the currently selected rate without applying the ordinary TTS alternating-rate behaviour. Playback controls SHALL NOT trigger the word-card removal click.

#### Scenario: Slow playback and keyboard replay

- **GIVEN** a listening card is displayed
- **WHEN** the user enables the turtle toggle
- **THEN** the recording restarts immediately at `0.5` playback rate
- **WHEN** the user presses `P`
- **THEN** the same recording restarts at `0.5` rate and the toggle remains enabled.

### Requirement: Audio Format Fallback and Lifecycle

The source of truth in column I SHALL remain the `.webm` URL. If WebM/Opus cannot be played, the player SHOULD retry the sibling `.m4a` URL when available. An autoplay rejection SHALL leave the speaker controls available for a user-initiated replay and SHALL NOT substitute TTS or block the flashcard timer. Changing cards or clearing speech SHALL stop the old recording and invalidate stale callbacks.

#### Scenario: Browser lacks WebM support

- **GIVEN** a listening source URL ending in `.webm`
- **WHEN** the browser cannot play that resource
- **THEN** the player retries the corresponding `.m4a` URL
- **AND** a final failure leaves the text reveal and timer operational without playing synthetic speech.

### Requirement: Listening Card Editing Compatibility

Listening cards SHALL use the same English/Chinese editing fields as ordinary vocabulary. The edit modal SHALL hide the KK-phonetic controls so a listening audio URL is not overwritten by phonetic lookup or editing.

#### Scenario: Edit a listening sentence

- **GIVEN** a card loaded from `聽力1`
- **WHEN** its edit modal is opened
- **THEN** English and Chinese remain editable and the KK controls are hidden
- **AND** saving updates only the ordinary editable fields, preserving the column-I audio URL.
