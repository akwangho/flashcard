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

The persisted `specialReviewGrammarCount` and `specialReviewListeningCount` settings SHALL directly define the requested numbers of extra grammar-transformation and real-audio listening cards. Both counts SHALL be editable as integers through number inputs and paired draggable sliders in the unified special-review controls; no percentage control or percentage label SHALL be used. If one type has too few candidates, the other type SHALL fill the remaining combined grammar/listening quota when candidates are available. Both types SHALL use review-priority selection and be interleaved among normal cards. Within each special type, cards with an equal review-priority score SHALL be shuffled randomly instead of following a fixed alphabetical order, and grammar cards SHALL be drawn round-robin across transformation types (the tags beyond `文法轉換`) so one selection does not concentrate on a single sentence pattern; staler and less-familiar cards SHALL still be drawn ahead of fresher cards within the same type.

#### Scenario: Equal-priority candidates are randomised

- **GIVEN** more never-reviewed grammar candidates than the configured grammar count
- **WHEN** the special-review pool is built repeatedly
- **THEN** the selected grammar cards are not always the same alphabetical cluster.

#### Scenario: Transformation types are mixed

- **GIVEN** candidates from several transformation types and a grammar count smaller than the candidate pool
- **WHEN** the special-review pool is built
- **THEN** the selected grammar cards come from different transformation types before any type contributes a second card.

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

A listening-review card SHALL hide both English and Chinese in phase 1 regardless of display-mode, carousel-memory, KK-phonetic-learning, or TTS-listening settings. The centre phonetic area SHALL instead show a normal-speed speaker button and large, medium, and small turtle buttons representing three slow playback rates. Each newly displayed listening-review card SHALL reset the selected playback rate to normal (`1.0`), mark the normal-speed control as selected, and wait 0.5 seconds before automatically playing its recorded audio at that normal rate, so the learner is not caught off guard by an immediate start and can catch the first words. The pending automatic playback SHALL be cancelled when the card changes or when the user starts playback manually. When phase 1 reaches the 50% progress point, the English sentence SHALL appear in the upper text area and the Chinese translation in the lower text area; the image SHALL also follow the normal phase-2 behaviour. At that same reveal, the card SHALL request one normal-speed (`1.0`) replay. If the current recording is still playing, the replay SHALL wait for its `ended` event and then start without interrupting it; otherwise the normal-speed replay SHALL start immediately. When the phase-2 delay expires, automatic navigation SHALL wait for the current recording and any queued halfway replay to finish, using the existing speech-wait safety timeout rather than cancelling unfinished audio. Changing cards through another navigation action or manually replaying SHALL cancel a queued halfway replay. The automatic normal-speed replay SHALL NOT replace the user's manually selected playback rate for `P` on the same card.

#### Scenario: Halfway reveal

- **GIVEN** a listening card with an audio URL, English sentence, and Chinese translation
- **WHEN** the card starts
- **THEN** no sentence or translation is visible, the speaker controls are visible, and the real recording plays automatically 0.5 seconds later at normal speed
- **WHEN** phase 1 completes
- **THEN** the English sentence and Chinese translation are both visible and the timer continues through phase 2
- **AND** normal-speed playback starts immediately if the first recording has ended, or is queued until the still-playing recording ends
- **AND** the card remains displayed after its phase-2 delay until both recordings finish, while `P` still uses the turtle rate manually selected on that same card.

#### Scenario: Slow speed resets on the next card

- **GIVEN** the user selected the large turtle on one listening card
- **WHEN** the user switches to a new listening card
- **THEN** the new card's recording starts automatically 0.5 seconds later at normal speed (`1.0`)
- **AND** the normal-speed control is selected while no turtle remains selected.

#### Scenario: Image-only hide mode

- **GIVEN** a listening-review card is displaying its speaker, turtle, or segment controls
- **WHEN** the user presses `H` to hide card text and controls for image viewing
- **THEN** those controls and the segment timeline are visually hidden while the current recording continues according to its existing playback rules and an enabled timer progress bar remains visible
- **WHEN** the user presses `H` again or navigation displays a different card
- **THEN** the controls and timeline return according to the listening card's normal phase and playback state.

### Requirement: Halfway Playback Control Visibility

The speaker and all turtle buttons SHALL be hidden when the English sentence and Chinese translation appear at the halfway point. Hiding the controls SHALL NOT stop the current recording or cancel its queued normal-speed replay. When the user presses `B` to pause during phase 2, the controls SHALL reappear for manual replay; resuming SHALL hide them again. Pausing during phase 1 SHALL leave the controls visible.

#### Scenario: Pause after the halfway reveal

- **GIVEN** a listening card has revealed its sentence and translation and its playback controls are hidden
- **WHEN** the user presses `B`
- **THEN** the timer pauses and the speaker and turtle controls reappear without restarting the recording
- **WHEN** the user presses `B` again
- **THEN** the timer resumes and the controls are hidden again.

### Requirement: Recorded Audio Playback Controls

The speaker button SHALL select normal (`1.0`) playback and the large, medium, and small turtle buttons SHALL respectively select `0.5`, `0.675`, and `0.85` playback. Each speed control SHALL immediately replay the last played sound at its rate: when the last user-selected playback was a segment (a clicked region or `Z`/`X`/`C`/`V`), it SHALL replay only that segment at the newly selected rate and keep that segment selected; otherwise it SHALL replay the full recording at that rate. The automatic halfway normal-speed replay SHALL NOT replace the last user-selected segment target. They are direct speed actions, not a normal/slow toggle: clicking the same turtle again SHALL replay at the same slow rate. A manually selected slow rate MAY persist for manual replay within the current card, but SHALL NOT carry over to the next card; every new listening-review card SHALL automatically select and play at normal speed. Pressing `P` on a listening-review card SHALL replay the full recording at the rate selected on that card without changing it or applying the ordinary TTS alternating-rate behaviour. Playback controls SHALL NOT trigger the word-card removal click. From left to right, the controls SHALL be the speaker, small turtle (`0.85`), medium turtle (`0.675`), and large turtle (`0.5`).

#### Scenario: Three slow speeds and selected-speed keyboard replay

- **GIVEN** a listening card is displayed
- **WHEN** the user clicks the large, medium, or small turtle
- **THEN** the last played sound restarts immediately at `0.5`, `0.675`, or `0.85` respectively, and that turtle is marked as the selected speed
- **WHEN** the user clicks the same turtle again
- **THEN** the same sound restarts at the same rate rather than toggling back to normal
- **WHEN** the user presses `P` after selecting the large turtle
- **THEN** the full recording restarts at the last selected `0.5` rate and that turtle remains selected
- **WHEN** the user clicks the speaker
- **THEN** the last played sound restarts at `1.0` and no slow turtle remains selected
- **WHEN** the user then switches to a new listening card
- **THEN** that card also starts at `1.0` with the normal-speed control selected.

#### Scenario: Switching speed after playing a segment

- **GIVEN** a segmented listening card and the user has played segment 2 by clicking its region or pressing `X`
- **WHEN** the user clicks a turtle or the speaker
- **THEN** only segment 2 replays at the newly selected rate and remains the selected segment
- **WHEN** the user plays the full recording through the segment panel frame and then clicks a turtle
- **THEN** the full recording replays at the turtle's rate and no segment remains selected.

### Requirement: Interactive Recording Segments

On a real-recorded-audio listening-review card, `F` SHALL add a segment boundary at the closest qualifying low-energy valley to the recording's current playback position instead of toggling fullscreen; outside these cards, `F` SHALL retain its fullscreen action. Waveform analysis SHALL begin when the card appears so the first boundary can snap immediately. If analysis is still pending, the boundary SHALL be placed provisionally and corrected when analysis finishes without overwriting a subsequent manual drag or recreating a deleted boundary. If analysis is unavailable, the current playback position SHALL remain the fallback. The first boundary SHALL open a visual timeline with segments labeled from left to right: segments 1–4 SHALL display `Z`, `X`, `C`, `V` (matching their playback keys) and segments 5–9 SHALL display plain numerals. For projector readability, the panel SHALL NOT display total-duration text, segment-count text, keyboard instructions, or transient status sentences; its only persistent textual control SHALL be `✕ 清除`; the separate `刪除` context action appears only when explicitly requested on a marker. Right-clicking a boundary marker (or pressing the ContextMenu key or Shift+F10 while it is focused) SHALL open a context menu whose `刪除` action removes only that boundary and renumbers the remaining segments; non-primary mouse buttons SHALL NOT start a boundary drag or playback. Region labels (Z/X/C/V for segments 1–4, numerals 5–9 beyond), the waveform, playhead, and boundary markers remain visual. The playhead SHALL be visible only during active playback; it SHALL disappear while dragging a boundary and remain hidden after release unless playback continues. Each additional boundary SHALL be inserted in chronological order, and the card SHALL support at most nine segments (eight interior boundaries). The keys `Z`, `X`, `C`, `V` SHALL play segments 1 through 4 from their start to their end at the card's currently selected playback rate, without replaying the following segment or invoking ordinary TTS; segments beyond the fourth have no keyboard shortcut and remain pointer-only. These keys have no other binding, so no existing shortcut is shadowed on listening cards. Segment definitions SHALL reset when the card changes. The digit keys `1`–`9` instead reveal the numbered blanks of the cloze hint (see the Listening Cloze Hint requirement).

#### Scenario: Add boundaries and play numbered segments

- **GIVEN** a listening-review recording is playing at a known duration
- **WHEN** the user presses `F` at two different positions
- **THEN** the timeline displays two draggable boundaries and three regions labeled `Z`, `X`, `C` in chronological order
- **WHEN** the user presses `X` after selecting a turtle rate
- **THEN** only the audio between the first and second boundaries plays at that selected rate
- **WHEN** eight boundaries already exist and the user presses `F` again
- **THEN** no additional boundary is added and the nine existing segments remain available.

### Requirement: Listening Cloze Hint (H)

On a listening-review card in phase 1 (before the answer is revealed), pressing `H` SHALL start a cloze-style hint on the hidden English sentence, so a learner can be asked which word belongs in which numbered blank while listening.

Rules:

- The first `H` press SHALL reveal a random minority of the words; every other word SHALL become an underline blank carrying a fixed number, assigned in reading order at creation and never renumbered afterwards.
- Each subsequent `H` press SHALL reveal additional words (never fewer than one, and cumulatively strictly more), keeping the remaining blanks and their numbers stable.
- Pressing a digit key `1`–`9` SHALL reveal exactly the blank with that number; blanks numbered above 9 (possible in very long sentences) can be revealed only by further `H` presses.
- Blanks SHALL render as buttons that can be clicked (or activated via keyboard), which SHALL reveal exactly that blank — equivalent to pressing its digit — and SHALL NOT trigger the card's flip.
- The blanks SHALL render as underscores with their number beneath each blank.
- The hint SHALL be available only during phase 1; once the answer is revealed or the card changes, the hint state SHALL reset.
- After the hint becomes active, `A`–`E` still play segments 1–5, and `F` still adds a segment boundary.

#### Scenario: Progressive reveal with stable numbers

- **GIVEN** a listening card whose English sentence is hidden in phase 1
- **WHEN** the user presses `H`
- **THEN** some words appear and the remaining words become numbered blanks in reading order
- **WHEN** the user presses `3`
- **THEN** only the blank numbered `3` is replaced by its word and all other blanks keep their numbers
- **WHEN** the user presses `H` repeatedly
- **THEN** more words appear each press while the remaining blanks keep their numbers

### Requirement: Draggable Waveform Boundaries with Valley Snapping

The segment timeline SHALL display a full-recording amplitude waveform when the audio can be fetched and decoded, and SHALL keep numbered segment playback available if waveform analysis is unavailable. Interior boundaries SHALL be draggable with a mouse or touch pointer while preserving a short non-zero duration for every segment. During dragging, the waveform SHALL be visually emphasized and a nearby low-energy local minimum SHALL attract the boundary to help align it with a natural pause. Holding `Shift` SHALL temporarily disable snapping for precise manual placement. Adjustment feedback SHALL remain visual rather than adding small status text. A visible clear action SHALL remove all boundaries from the current card. Clicking the segment panel frame outside the waveform timeline (the panel area containing `✕ 清除`, excluding the clear control itself, the timeline, and the delete menu) SHALL play the full recording at the card's selected rate and clear the selected segment highlight, so the complete sentence remains playable after segmentation; clicking the clear control still clears without playing and clicking a region still plays only that segment. Segment controls SHALL NOT trigger flashcard removal.

#### Scenario: Drag a boundary toward a pause

- **GIVEN** two segments have been created and the recording's waveform is available
- **WHEN** the user drags the interior boundary near a low-energy valley between louder speech
- **THEN** the waveform becomes more prominent and the boundary snaps to the nearby valley within the configured radius
- **WHEN** the user repeats the drag while holding `Shift`
- **THEN** the boundary follows the pointer without snapping and the segment numbers remain ordered.

### Requirement: Delete an Individual Boundary

Right-clicking an interior boundary marker SHALL open a small context menu with a `刪除` action. Choosing it SHALL remove only that boundary, merge its two adjacent regions, and renumber all remaining regions chronologically; the `✕ 清除` action SHALL remain the separate remove-all action. Deleting a boundary SHALL stop any active segment playback whose saved range is no longer valid, close the menu, and leave other boundaries unchanged. The menu SHALL close on outside interaction, on `Escape`, and when the card or segment state resets. Deleting the last boundary SHALL close the empty timeline. Context-menu interaction SHALL NOT trigger flashcard removal.

#### Scenario: Delete one of two boundaries

- **GIVEN** two interior boundaries divide a recording into regions `1`, `2`, and `3`
- **WHEN** the user right-clicks the first marker and chooses `刪除`
- **THEN** only that marker is removed, the former first two regions are merged, the remaining regions are renumbered `1` and `2`, and the second original boundary remains at the same time.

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
