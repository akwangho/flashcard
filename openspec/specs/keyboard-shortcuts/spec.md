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
| `1`–`9` | On a segmented real-recorded-audio `聽力*` review card, play only the corresponding numbered segment at the card's selected rate; keys without a corresponding segment have no effect |
| `D` | Mark as very familiar (-999); requires two presses within 3 s |
| `E` | Open edit-word modal (works even while paused) |
| `H` | Hide card text and text-bearing overlays to show the current image, while keeping the timer progress bar visible when enabled; press again to restore the text (works even while paused) |
| `P` | Replay the whole word only (EN/JA auto-detected; skips letter spell-out even when spell-out is enabled); odd press = normal rate, even press = fixed slow rate `0.05` (not scaled by the user's voice rate; half of the previous `0.1`); sentences always use normal rate; a re-press cancels the in-flight replay (works even while paused). On a `聽力*` review card, replay the real recording at the last selected rate (`1.0`, `0.85`, `0.675`, or `0.5`) without changing it; clicking the speaker explicitly selects `1.0` |
| Escape | Close the topmost open modal (falls back to closing the menu when no modal is open) |

#### Scenario: Standard key events

- **WHEN** a keyboard shortcut is pressed
- **THEN** the system matches standard `KeyboardEvent.code` / `KeyboardEvent.key` values and does not require deprecated numeric key codes

#### Scenario: Restrictions

- **WHEN** any modal is open and focus is inside a form control, or the carousel is paused
- **THEN** shortcuts are suppressed — all of them in the modal case; while paused, only `B`, `E`, `F`, `H`, `K`, and `P` remain active, plus `1`–`9` when they address an existing segment on a real-recorded-audio listening-review card

### Requirement: Card Text Visibility Toggle

The system SHALL let the user hide and restore all flashcard text with the `H` shortcut without changing the underlying word data or the card's image.

#### Scenario: Hide and restore text

- **WHEN** the user presses `H` while a flashcard is visible
- **THEN** the English and Chinese text, KK phonetic, grammar legend, progress text, controls, filters, and other text-bearing flashcard overlays become invisible so the current background image is unobstructed, but an enabled timer progress bar remains visible and continues following its existing timing and pause state
- **WHEN** the user presses `H` again
- **THEN** all of those elements become visible again with their existing content and state
- **AND** the change is announced to assistive technology as `卡片文字已隱藏，僅顯示圖片` or `卡片文字已顯示`.

#### Scenario: A new question restores text

- **GIVEN** the current card's text is hidden with `H`
- **WHEN** navigation starts displaying a different question, whether moving forward or backward
- **THEN** the new question's text is visible automatically and the hide-text toggle is reset.
- **AND** a same-card settings refresh or edit redisplay preserves the current hide-text state.
- **AND** pressing Next during phase 1 only reveals phase 2 of the same question and does not restore the text.

#### Scenario: Image timing remains unchanged

- **WHEN** `H` hides the text before the current card's image has appeared
- **THEN** the system does not force the image to appear early or change the normal phase-2 image timing
- **AND** a card without an image shows the normal background while hidden, with the enabled timer progress bar still visible.

### Requirement: Touch Swipe Gestures

The system SHALL support horizontal swipe gestures for word navigation.

#### Scenario: Swipe navigation

- **WHEN** the user swipes left / right
- **THEN** the carousel advances to the next / previous word
- **AND** a valid swipe travels ≥ 50 px (`SWIPE_THRESHOLD_PX`) in ≤ 500 ms (`SWIPE_TIME_LIMIT_MS`) with horizontal distance > vertical distance; swipes have no effect while the carousel is paused
