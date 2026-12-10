# Voice TTS Specification

## Purpose

Text-to-speech for English, Japanese, and Chinese: playback timing, KK phonetic recordings, letter spell-out, the voice-wait mechanism, and voice activation gates for legacy/iPadOS browsers.

## Requirements

### Requirement: English TTS

The system SHALL read English words aloud via SpeechSynthesis when the English text appears (phase 1 in `english-first`, phase 2 in `chinese-first`). With delayed speech enabled and `english-first`, English TTS instead plays together with the phase-2 Chinese translation.

#### Scenario: Voice selection

- **WHEN** the user opens voice settings
- **THEN** a dropdown lists all system English voices (default locale `en-US`)

### Requirement: KK-Guided English Pronunciation

When an English flashcard has a confirmed `kkPhonetic` value, whole-word TTS SHALL use a speakable English respelling derived from that value instead of submitting the original spelling to the speech engine. This SHALL apply consistently to carousel playback, listening practice, quiz feedback, and P-key replay. Letter spell-out SHALL continue to use the original spelling. Since Web Speech does not accept KK/IPA directly, the result is a best-effort pronunciation guide whose exact realization MAY vary by browser and selected voice.

#### Scenario: Annotated and unannotated words

- **WHEN** a word has KK annotation (for example `lead` with `lid`, or `pomelo` with `ˋpɑməlo`)
- **THEN** the whole-word utterance uses the KK-derived respelling (for example `leed`, or `pah muh loh`) rather than the original spelling
- **WHEN** a word has no usable KK annotation or its symbols cannot be converted
- **THEN** whole-word TTS falls back to the original English text without throwing or blocking playback

### Requirement: KK Phonetic TTS

When `speakWord` receives a KK phonetic string (`/.../`), the system SHALL stream a real human recording from `https://akwangho.github.io/kk-audio/<symbol>.mp3` or `.ogg` (41 symbols, one dedicated clip each) instead of TTS.

#### Scenario: Format negotiation and failure

- **WHEN** the browser reports Opus support (`canPlayType('audio/ogg; codecs="opus"')`, probed once per session), `.ogg` is used; otherwise `.mp3` directly
- **AND** an `.ogg` load failure switches the session to `.mp3` and retries the clip; TTS fallback happens only if `.mp3` also fails
- **AND** autoplay-policy rejections (e.g. iOS before first gesture) fail silently without TTS; when `voiceSettings.enabled` is false nothing plays; when `Audio` is unavailable the caller falls back to TTS instead of throwing; cancelling all speech (card switch, mute, navigation) also pauses a playing recording so it cannot bleed into the next card

#### Scenario: Preload and replay

- **WHEN** a word list containing phonetic cards loads
- **THEN** `preloadUpcomingKKAudio` preloads every phonetic card in the round (plus resolved phonetics in the pre-cache window) via hidden `Audio` elements, deduplicated by symbol, never blocking rendering
- **WHEN** the user presses P on a phonetic card
- **THEN** the recorded clip replays; normal and Japanese words keep whole-word TTS with alternating normal/slow rate

#### Scenario: TTS approximation fallback

- **WHEN** a clip errors (offline, CDN down)
- **THEN** a single symbol converts via `KK_SINGLE_SYMBOL_MAP` (teacher-style: `m`→"muh", `aɪ`→"eye", `θ`→"thuh") and is spoken via `speakEnglishWordOnly` with the user's voice/rate
- **AND** multi-symbol content uses longest-match-first tokenization and syllable-based respellings via `KK_INWORD_MAP` (`ŋ`→"ng", `ɪ`→"i", `ʌ`→"uh"); unsupported symbols or empty results are skipped silently; plain English (`hello`, `a/b/c`) never matches `isKKPhoneticText`

### Requirement: Japanese TTS

The system SHALL detect Japanese content (English field matching `[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF\u3000-\u303F]`) and read it with a Japanese voice.

#### Scenario: Detection

- **WHEN** a word's English field contains kana or kanji
- **THEN** it is read with a Japanese voice instead of English

### Requirement: Chinese TTS

The system SHALL optionally play the Chinese translation when it appears in phase 2, waiting (100 ms poll) for any EN/JA audio to finish first, always at rate 1 (not the user's EN/JA rate).

#### Scenario: Timing and rate

- **WHEN** Chinese TTS is enabled and the translation appears in phase 2
- **THEN** playback starts once EN/JA audio finishes (100 ms poll), always at rate 1

### Requirement: Letter Spell-Out

The system SHALL optionally spell out letters (a–z/A–Z; spaces and hyphens skipped) then read the full word, shortening the initial speech delay from 500 ms to 50 ms. Spell-out belongs to the flashcard carousel only: quiz feedback and listening-practice audio never letter-spell, regardless of the setting or the word behind the modal.

#### Scenario: Must-spell single-utterance and scope

- **WHEN** spell-out runs for a must-spell word (level 1 衝刺 or 0.5 隨機)
- **THEN** letters are joined with single spaces (`breakfast` → `b r e eigh k f eigh s t`) and spoken as ONE utterance at rate 1, then the full word; other words (level 0 / -1) use the per-letter sequence
- **AND** the `spellOutScope` selector (shown only while spell-out is enabled) picks: `all` 所有單字 · `must-spell-all` 所有要會拼單字 (0.5/1) · `must-spell-random` 隨機要會拼單字 (0.5) · `must-spell-sprint` 衝刺要會拼單字 (1); out-of-scope words read normally with the standard 500 ms delay

#### Scenario: Stable letter-name pronunciation

- **WHEN** spell-out speaks the letter `a` (per-letter or single-utterance path)
- **THEN** the spoken text uses the letter-name-forcing spelling from `LETTER_SPEAKABLE_MAP` (`a` → `eigh`, the eight/weigh vowel) so no voice reads it as the article /ə/ ("一個"); all other letters pass through unchanged, because only `a` is also an English word

### Requirement: Voice Wait Mechanism

The system SHALL hold the carousel at timer expiry while any voice (EN/JA/ZH/spell-out) is still playing (max 60 s), tracking `_speechSequenceActive` so the gap between the last letter and the full word is not treated as "speech complete". A listening-review card in phase 2 SHALL also hold automatic advancement while its current recording or queued halfway replay is active, even when TTS voices are muted or unavailable; phase-1 reveal remains on schedule. Manual next/previous bypasses the wait and cancels in-progress voice.

#### Scenario: Wait and bypass

- **WHEN** the phase timer expires while a voice is playing
- **THEN** advancement waits (max 60 s) for the voice to finish; manual next/previous advances immediately and cancels the voice

#### Scenario: Interrupt-safe restart on iOS

- **WHEN** a voice is triggered while another is still playing (Japanese card TTS, manual replay, or voice preview in settings)
- **THEN** the new utterance waits for the engine to actually stop (iOS `cancel()` is asynchronous; a same-tick `speak()` gets swallowed) with a bounded max wait, instead of playing silence
- **AND** the EN→ZH hand-off polls for completion with a bounded deadline (10 s), so a stuck `speaking` state cannot block the Chinese voice or card navigation forever

### Requirement: Listening Mastering and Two-Step Audio Volume Boost

Listening-review recordings SHALL receive a `+18 dB` increase once during media mastering and SHALL NOT receive a second playback gain, as specified in `listening-review`. KK recordings and SpeechSynthesis SHALL apply the equivalent of two standard macOS volume-key increments (`2/16 = +0.125`). KK recordings SHALL use a shared Web Audio gain of `1.125` with media-element volume `1` when Web Audio is available, falling back to media-element volume `1` without interrupting playback when unavailable. SpeechSynthesis utterances SHALL add `0.125` to their configured volume and clamp to the browser maximum of `1`. Intentionally silent keep-alive audio SHALL NOT be amplified.

#### Scenario: Recorded and synthesized playback

- **WHEN** a KK recording plays with Web Audio support
- **THEN** its media element is routed once through a gain node set to `1.125`, without multiplying the gain again on replay
- **WHEN** a mastered listening-review recording plays
- **THEN** its media element uses volume `1` and no additional recording gain
- **WHEN** a speech utterance has a configured volume below `0.875`
- **THEN** `0.125` is added; configured values at or above `0.875` use the maximum `1`.

### Requirement: Mute / Unmute

The system SHALL toggle voice with the voice button or the Muted indicator, showing 🔊 (active) or 🔇 (muted) plus a Muted indicator.

#### Scenario: Toggle

- **WHEN** the user clicks the voice button or the Muted indicator
- **THEN** voice mutes/unmutes with 🔊/🔇 icon and a Muted indicator while muted

### Requirement: Voice Activation Gates

The system SHALL gate first-use voice on iPadOS Safari with a fullscreen 輕觸畫面以開始 overlay before data loads, because iPadOS Safari permanently breaks the speech engine if `speechSynthesis.speak()` runs before the first user gesture. Other supported modern platforms SHALL start voice without a separate legacy-browser unlock screen.

#### Scenario: iPadOS detection and overlay

- **WHEN** the page loads on iPad (UA contains `iPad`, or `Macintosh`/`Mac OS X` with multi-touch (`maxTouchPoints > 1` or `ontouchstart`), or legacy `platform === 'MacIntel'` + multi-touch)
- **THEN** the overlay appears and swallows taps (`preventDefault` + `stopPropagation`); iPhone/Android/desktop never trigger it
- **WHEN** the user taps anywhere
- **THEN** `_userGestureSeen = true`, the overlay hides, a silent utterance unlocks SpeechSynthesis, and any deferred `startNewRound` proceeds; pre-gesture speak calls are skipped with a console log
