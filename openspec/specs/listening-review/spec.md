# Listening Review Flashcards Specification

## Purpose

Defines real-recorded-audio listening flashcards loaded from dedicated worksheets and mixed with grammar-transformation cards in the normal and quick-review carousels. This is separate from the TTS-based listening exercise modal and the exercise-free listening display mode.

## Data Model

### Worksheets whose names start with `聽力`

Every worksheet in the built-in `WordGo Data Sheet` whose name starts with the two characters `聽力` SHALL be treated as a listening-review source. Each source SHALL appear as an individually selectable worksheet in sheet settings, and SHALL be loaded only when the user selects it. These worksheets use the existing A–I schema except column I contains a direct real-recorded audio URL instead of KK phonetics.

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

### Requirement: Explicit Listening Worksheet Selection

The sheet-settings list SHALL show every `聽力`-prefixed worksheet from the currently opened spreadsheet. The system SHALL load exactly the listening worksheets selected by the user, on initial load and every word reload; an unselected listening worksheet SHALL contribute no cards. Reads and writes for selected listening worksheets SHALL route to `WordGo Data Sheet`. Their cards SHALL remain dedicated listening cards rather than ordinary vocabulary, and ordinary filters SHALL NOT remove their review candidates.

#### Scenario: Only one of two listening worksheets is selected

- **GIVEN** `聽力1` and `聽力2` exist in `WordGo Data Sheet`
- **WHEN** the user selects `聽力1` but not `聽力2` and loads words
- **THEN** `聽力1` is loaded from `WordGo Data Sheet` exactly once and `聽力2` is not loaded
- **AND** audio URLs, difficulty, and review dates remain associated with the correct selected source rows
- **WHEN** the user later adds `聽力3`
- **THEN** it appears after reloading the sheet-settings list and remains inactive until selected.

### Requirement: Combined Grammar and Listening Review Quota

The persisted `specialReviewGrammarCount` and `specialReviewListeningCount` settings SHALL directly define the requested numbers of extra grammar-transformation and real-audio listening cards. Both counts SHALL be editable as integers through number inputs and paired draggable sliders in the unified special-review controls; no percentage control or percentage label SHALL be used. If one type has too few candidates, the other type SHALL fill the remaining combined grammar/listening quota when candidates are available. Both types SHALL use review-priority selection and be interleaved among normal cards.

#### Scenario: Five combined cards

- **GIVEN** at least five candidates of each special type and configured counts of three grammar plus two listening cards
- **WHEN** a review pool is built
- **THEN** exactly three grammar and two listening cards are added
- **WHEN** the counts are changed to one grammar plus four listening cards
- **THEN** the next pool follows those exact targets when enough candidates are available.

#### Scenario: No listening source is selected

- **GIVEN** the same settings and selected grammar cards, but no selected listening worksheet
- **WHEN** a review pool is built
- **THEN** no listening card is loaded or added, and the selected grammar cards fill the special quota.

### Requirement: Audio-First Flashcard Display

A listening-review card SHALL hide both English and Chinese in phase 1 regardless of display-mode, carousel-memory, KK-phonetic-learning, or TTS-listening settings. The centre phonetic area SHALL instead show a normal-speed speaker button and large, medium, and small turtle buttons representing three slow playback rates. Each newly displayed listening-review card SHALL reset the selected playback rate to normal (`1.0`), mark the normal-speed control as selected, and wait one second before automatically playing its recorded audio at that normal rate, so the learner is not caught off guard by an immediate start and can catch the first words. The pending automatic playback SHALL be cancelled when the card changes or when the user starts playback manually. When phase 1 reaches the 50% progress point, the English sentence SHALL appear in the upper text area and the Chinese translation in the lower text area; the image SHALL also follow the normal phase-2 behaviour. At that same reveal, the card SHALL request one normal-speed (`1.0`) replay. If the current recording is still playing, the replay SHALL wait for its `ended` event and then start without interrupting it; otherwise the normal-speed replay SHALL start immediately. When the phase-2 delay expires, automatic navigation SHALL wait for the current recording and any queued halfway replay to finish, using the existing speech-wait safety timeout rather than cancelling unfinished audio. Changing cards through another navigation action or manually replaying SHALL cancel a queued halfway replay. The automatic normal-speed replay SHALL NOT replace the user's manually selected playback rate for `P` on the same card.

#### Scenario: Halfway reveal

- **GIVEN** a listening card with an audio URL, English sentence, and Chinese translation
- **WHEN** the card starts
- **THEN** no sentence or translation is visible, the speaker controls are visible, and the real recording plays automatically one second later at normal speed
- **WHEN** phase 1 completes
- **THEN** the English sentence and Chinese translation are both visible and the timer continues through phase 2
- **AND** normal-speed playback starts immediately if the first recording has ended, or is queued until the still-playing recording ends
- **AND** the card remains displayed after its phase-2 delay until both recordings finish, while `P` still uses the turtle rate manually selected on that same card.

#### Scenario: Slow speed resets on the next card

- **GIVEN** the user selected the large turtle on one listening card
- **WHEN** the user switches to a new listening card
- **THEN** the new card's recording starts automatically one second later at normal speed (`1.0`)
- **AND** the normal-speed control is selected while no turtle remains selected.

### Requirement: Halfway Playback Control Visibility

The speaker and all turtle buttons SHALL be hidden when the English sentence and Chinese translation appear at the halfway point. Hiding the controls SHALL NOT stop the current recording or cancel its queued normal-speed replay. When the user presses `B` to pause during phase 2, the controls SHALL reappear for manual replay; resuming SHALL hide them again. Pausing during phase 1 SHALL leave the controls visible.

#### Scenario: Pause after the halfway reveal

- **GIVEN** a listening card has revealed its sentence and translation and its playback controls are hidden
- **WHEN** the user presses `B`
- **THEN** the timer pauses and the speaker and turtle controls reappear without restarting the recording
- **WHEN** the user presses `B` again
- **THEN** the timer resumes and the controls are hidden again.

### Requirement: Recorded Audio Playback Controls

The speaker button SHALL select normal (`1.0`) playback and immediately replay the current card's recording. The large, medium, and small turtle buttons SHALL respectively select `0.5`, `0.675`, and `0.85` playback and immediately replay at that rate. They are direct speed actions, not a normal/slow toggle: clicking the same turtle again SHALL replay at the same slow rate. A manually selected slow rate MAY persist for manual replay within the current card, but SHALL NOT carry over to the next card; every new listening-review card SHALL automatically select and play at normal speed. Pressing `P` on a listening-review card SHALL replay at the rate selected on that card without changing it or applying the ordinary TTS alternating-rate behaviour. Playback controls SHALL NOT trigger the word-card removal click. From left to right, the controls SHALL be the speaker, small turtle (`0.85`), medium turtle (`0.675`), and large turtle (`0.5`).

#### Scenario: Three slow speeds and selected-speed keyboard replay

- **GIVEN** a listening card is displayed
- **WHEN** the user clicks the large, medium, or small turtle
- **THEN** the recording restarts immediately at `0.5`, `0.675`, or `0.85` respectively, and that turtle is marked as the selected speed
- **WHEN** the user clicks the same turtle again
- **THEN** the same recording restarts at the same rate rather than toggling back to normal
- **WHEN** the user presses `P` after selecting the large turtle
- **THEN** the recording restarts at the last selected `0.5` rate and that turtle remains selected
- **WHEN** the user clicks the speaker
- **THEN** the recording restarts at `1.0` and no slow turtle remains selected
- **WHEN** the user then switches to a new listening card
- **THEN** that card also starts at `1.0` with the normal-speed control selected.

### Requirement: Mastered Eighteen-Decibel Recording Volume

Listening-review recordings SHALL be mastered from their original source audio with `7.943282` amplitude gain (`+18 dB`) before publication. The listening player SHALL use media-element volume `1` without an additional recording gain, so playback, replay, and playback-rate changes do not apply the boost twice. KK recordings and synthesized speech SHALL follow the separate two-step macOS boost behaviour in `voice-tts`.

#### Scenario: Mastered listening audio without double gain

- **GIVEN** published audio for `聽力1` or `聽力2` was rebuilt from its original WAV with `7.943282` (`+18 dB`) gain
- **WHEN** the recording plays normally, replays, or switches to a turtle rate
- **THEN** the mastered file supplies the `+18 dB` increase and the player does not apply another recording gain.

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
