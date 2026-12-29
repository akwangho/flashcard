# Keyboard Shortcuts Specification

## Purpose

Defines the keyboard shortcuts and touch swipe gestures for controlling the flashcard app.

## Requirements

### Requirement: Keyboard Shortcuts

The system SHALL support the following keyboard shortcuts for controlling the carousel.

#### Scenario: Available shortcuts

| Key | Action |
|-----|--------|
| `B` | Pause / resume (works in any state; highest priority — except while any modal is open, where B is ignored so the carousel cannot silently resume behind an exercise). During the large special-review count preview, B pauses/resumes that preview's independent countdown without changing the card pause state |
| Space | Click word card (show translation / mark for removal) |
| Enter / `S` / F5 | Increase difficulty; `S`/F5: a negative value jumps to 1, blocked during pending removal |
| → / ← | Next / previous word |
| `F` | Toggle fullscreen; on a real-recorded-audio `聽力*` review card, add a recording segment boundary at the current playback position instead (up to eight boundaries / nine segments) |
| `Z` / `X` / `C` / `V` | On a real-recorded-audio `聽力*` review card, play segment 1–4 at the card's selected rate (segments 5+ are pointer-only); elsewhere these keys have no binding |
| `D` | Mark as very familiar (-999); requires two presses within 3 s |
| `E` | Open edit-word modal (works even while paused) |
| `I` | Hide card text and text-bearing overlays to show the current image, while keeping the timer progress bar visible when enabled; press again to restore the text (works even while paused) |
| `H` | Progressive hint, works even while paused: Chinese-to-English cards get the sentence word hint when the answer has at least `SENTENCE_HINT_MIN_WORDS` words and the letter hint for shorter words and phrases (see the Sentence Hint requirement); `聽力*` review cards (phase 1, answer hidden) get the cloze hint (see the Listening Cloze Hint requirement) |
| `1`–`9` | On a `聽力*` review card, reveal the blank numbered 1–9 created by the cloze hint (see the Listening Cloze Hint requirement); on other cards these keys have no effect |
| `P` | Replay the whole word only (EN/JA auto-detected; skips letter spell-out even when spell-out is enabled); odd press = normal rate, even press = fixed slow rate `0.05` (not scaled by the user's voice rate; half of the previous `0.1`); sentences always use normal rate; a re-press cancels the in-flight replay (works even while paused). On a `聽力*` review card, replay the real recording at the last selected rate (`1.0`, `0.85`, `0.675`, or `0.5`) without changing it; clicking the speaker explicitly selects `1.0` |
| Escape | Close the topmost open modal (falls back to closing the menu when no modal is open) |

#### Scenario: Standard key events

- **WHEN** a keyboard shortcut is pressed
- **THEN** the system matches standard `KeyboardEvent.code` / `KeyboardEvent.key` values and does not require deprecated numeric key codes

#### Scenario: Restrictions

- **WHEN** any modal is open and focus is inside a form control, or the carousel is paused
- **THEN** shortcuts are suppressed — all of them in the modal case (`H` and `I` included, so forms are never disturbed by background card changes or answer leaks); while paused, only `B`, `E`, `F`, `H`, `I`, `K`, and `P` remain active, plus `Z`/`X`/`C`/`V` (segment playback) and `1`–`9` (cloze blanks) on a real-recorded-audio listening-review card

### Requirement: Card Text Visibility Toggle

The system SHALL let the user hide and restore all flashcard text with the `I` shortcut without changing the underlying word data or the card's image.

#### Scenario: Hide and restore text

- **WHEN** the user presses `I` while a flashcard is visible
- **THEN** the English and Chinese text, KK phonetic, grammar legend, progress text, controls, filters, and other text-bearing flashcard overlays become invisible so the current background image is unobstructed, but an enabled timer progress bar remains visible and continues following its existing timing and pause state
- **WHEN** the user presses `I` again
- **THEN** all of those elements become visible again with their existing content and state
- **AND** the change is announced to assistive technology as `卡片文字已隱藏，僅顯示圖片` or `卡片文字已顯示`.

#### Scenario: A new question restores text

- **GIVEN** the current card's text is hidden with `I`
- **WHEN** navigation starts displaying a different question, whether moving forward or backward
- **THEN** the new question's text is visible automatically and the hide-text toggle is reset.
- **AND** a same-card settings refresh or edit redisplay preserves the current hide-text state.
- **AND** pressing Next during phase 1 only reveals phase 2 of the same question and does not restore the text.

#### Scenario: Image timing remains unchanged

- **WHEN** `I` hides the text before the current card's image has appeared
- **THEN** the system does not force the image to appear early or change the normal phase-2 image timing
- **AND** a card without an image shows the normal background while hidden, with the enabled timer progress bar still visible.

### Requirement: Sentence Hint for Chinese-to-English Cards

The system SHALL provide a progressive hint (`H` shortcut) that gradually reveals the English answer while a Chinese-to-English card is asking for it, so both long sentences and shorter words or phrases stay memorable instead of overwhelming.

#### Scenario: Eligibility

- **GIVEN** the current card shows Chinese first (chinese-first mode, or a mixed-mode card drawn reversed), the English answer has not been revealed yet, and the answer contains at least one letter or digit
- **WHEN** the user presses `H` (even while paused)
- **THEN** a hint appears in the answer area: answers with at least `SENTENCE_HINT_MIN_WORDS` words use the sentence word hint, while shorter words and phrases use the letter-by-letter hint
- **WHEN** the card is English-first, a grammar-transformation or listening card, in listening mode, a KK-phonetic learning card, or the answer is already revealed
- **THEN** pressing `H` has no effect

#### Scenario: Progressive reveal order for sentences

- **GIVEN** the English answer has at least `SENTENCE_HINT_MIN_WORDS` words and is split into segments at punctuation marks (`, ; : . ! ?` and dashes)
- **WHEN** the user presses `H` repeatedly
- **THEN** the first press reveals the first word of the sentence; the next presses reveal the first word after the 1st, 2nd, 3rd … punctuation mark in order
- **AND** when every segment has shown its first word, the next press reveals the second word of the sentence, then the second word of the next segment that still has hidden words, and so on round by round until the whole sentence is revealed
- **AND** the hint keeps the punctuation between segments, shows unrevealed words as `＿` placeholders, marks not-yet-started later segments with `…`, and prefixes the line with 💡
- **AND** once the whole sentence is revealed, further presses change nothing

#### Scenario: Letter-by-letter reveal for words and phrases

- **GIVEN** the English answer has fewer than `SENTENCE_HINT_MIN_WORDS` words (an ordinary word or a phrase)
- **WHEN** the user presses `H` repeatedly
- **THEN** the first press reveals the first letter from the left, each subsequent press reveals the next letter, and so on until the whole answer is revealed
- **AND** spaces and punctuation remain visible, unrevealed letters are shown as `＿` placeholders, and the line is prefixed with 💡
- **AND** once the whole answer is revealed, further presses change nothing

#### Scenario: Hint lifecycle

- **WHEN** a new question is displayed or the answer is revealed
- **THEN** the hint state, styling, and announcement are cleared
- **AND** the hint is announced to assistive technology as `提示 N：…` with placeholders read as 空格

### Requirement: Listening Cloze Hint for Listening-Review Cards

The system SHALL provide a progressive cloze-style hint on real-recorded-audio `聽力*` review cards during phase 1 (before the answer is revealed), triggered by the `H` shortcut, so a learner can be asked which word belongs in which blank while listening.

#### Scenario: Activating the hint

- **WHEN** the user presses `H` on a `聽力*` review card before the answer is revealed
- **THEN** some words of the English answer are shown at random, the remaining words are replaced by numbered underline blanks, and every blank keeps its number for the rest of the card
- **AND** pressing `H` again reveals more words (each press reveals a larger cumulative set), never renumbering the remaining blanks

#### Scenario: Revealing a specific blank

- **GIVEN** the hint is active with numbered blanks
- **WHEN** the user presses a digit key `1`–`9` matching a blank's number, or clicks the blank with the mouse or taps it on a touch screen
- **THEN** exactly that blank is replaced by its word and all other blanks keep their numbers and positions
- **AND** clicking a blank never triggers the card's flip / answer-reveal action

#### Scenario: Hint ends with the reveal

- **WHEN** the card reaches phase 2 (answer shown) or a new card starts
- **THEN** the hint state is discarded and the full sentence is shown; pressing `H` afterwards does nothing on that card

### Requirement: Touch Swipe Gestures

The system SHALL support horizontal swipe gestures for word navigation.

#### Scenario: Swipe navigation

- **WHEN** the user swipes left / right
- **THEN** the carousel advances to the next / previous word
- **AND** a valid swipe travels ≥ 50 px (`SWIPE_THRESHOLD_PX`) in ≤ 500 ms (`SWIPE_TIME_LIMIT_MS`) with horizontal distance > vertical distance; swipes have no effect while the carousel is paused
