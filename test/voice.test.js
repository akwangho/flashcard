/**
 * Tests for voice/speech methods: isJapaneseText, speakEnglishLetters,
 * speakWord, speakChineseWord, toggleVoice, updateVoiceButtonState,
 * updateMutedIndicator, clearSpeechWait, waitForSpeechThenExecute
 * Spec: openspec/specs/voice-tts/spec.md
 */
var app;

beforeEach(function() {
  var origInit = FlashcardApp.prototype.init;
  FlashcardApp.prototype.init = function() {};
  app = new FlashcardApp();
  FlashcardApp.prototype.init = origInit;

  // Reset speech mocks
  global.speechSynthesis.speaking = false;
  global.speechSynthesis.speak = jest.fn();
  global.speechSynthesis.cancel = jest.fn();
  global.speechSynthesis.getVoices = jest.fn(function() { return []; });
  app.speechSynthesis = global.speechSynthesis;
});

afterEach(function() {
  // Clean up timers
  if (app._speechWaitInterval) clearInterval(app._speechWaitInterval);
  if (app._speechWaitTimeout) clearTimeout(app._speechWaitTimeout);
  jest.restoreAllMocks();
});

// ============================================================
// isJapaneseText
// ============================================================
describe('isJapaneseText', function() {

  test('detects hiragana', function() {
    expect(app.isJapaneseText('おはよう')).toBe(true);
    expect(app.isJapaneseText('さくら')).toBe(true);
  });

  test('detects katakana', function() {
    expect(app.isJapaneseText('カタカナ')).toBe(true);
    expect(app.isJapaneseText('コンピュータ')).toBe(true);
  });

  test('detects kanji', function() {
    expect(app.isJapaneseText('漢字')).toBe(true);
    expect(app.isJapaneseText('東京')).toBe(true);
  });

  test('detects mixed Japanese text', function() {
    expect(app.isJapaneseText('東京タワー')).toBe(true);
    expect(app.isJapaneseText('お寿司')).toBe(true);
  });

  test('rejects pure English text', function() {
    expect(app.isJapaneseText('hello world')).toBe(false);
    expect(app.isJapaneseText('apple')).toBe(false);
  });

  test('rejects pure numbers', function() {
    expect(app.isJapaneseText('12345')).toBe(false);
  });

  test('returns false for null/undefined/empty', function() {
    expect(app.isJapaneseText(null)).toBe(false);
    expect(app.isJapaneseText(undefined)).toBe(false);
    expect(app.isJapaneseText('')).toBe(false);
  });

  // Note: Chinese characters overlap with Japanese kanji range,
  // so Chinese text will also return true - this is expected behavior
  // since the regex checks for CJK unified ideographs
  test('detects text with CJK characters (Chinese/Japanese ambiguous)', function() {
    expect(app.isJapaneseText('中文')).toBe(true); // CJK chars in range
  });
});

// ============================================================
// speakEnglishLetters (letter spell-out) — openspec/specs/voice-tts/spec.md
// ============================================================
describe('speakEnglishLetters', function() {

  test('calls callback immediately when voice disabled', function() {
    app.voiceSettings.enabled = false;
    app.voiceSettings.spellOutLetters = true;
    var cb = jest.fn();
    app.speakEnglishLetters('hello', cb);
    expect(cb).toHaveBeenCalled();
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('calls callback immediately when spellOutLetters disabled', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = false;
    var cb = jest.fn();
    app.speakEnglishLetters('hello', cb);
    expect(cb).toHaveBeenCalled();
  });

  test('calls callback for empty text', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    var cb = jest.fn();
    app.speakEnglishLetters('', cb);
    expect(cb).toHaveBeenCalled();
  });

  test('calls callback for null text', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    var cb = jest.fn();
    app.speakEnglishLetters(null, cb);
    expect(cb).toHaveBeenCalled();
  });

  test('speaks each letter for enabled spell-out', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.speakEnglishLetters('hi', function() {});
    // Should speak 'h' first
    expect(global.speechSynthesis.speak).toHaveBeenCalled();
    var firstUtterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(firstUtterance.text).toBe('h');
  });

  test('skips non-letter characters (numbers, spaces, hyphens)', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    var cb = jest.fn();
    app.speakEnglishLetters('123', cb);
    // No letters to speak, callback should be called
    expect(cb).toHaveBeenCalled();
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('extracts only alphabetic characters', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.speakEnglishLetters('a-b', function() {});
    // Should speak 'a' as letter-name-forcing spelling ("eigh")
    var firstUtterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(firstUtterance.text).toBe('eigh');
  });

  test('speaks letter "a" with letter-name forcing (eigh, not article)', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.speakEnglishLetters('a', function() {});
    var firstUtterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(firstUtterance.text).toBe('eigh');
  });
});

// ============================================================
// _letterToSpeakable (letter-name forcing) — openspec/specs/voice-tts/spec.md
// ============================================================
describe('_letterToSpeakable', function() {

  test('maps lowercase "a" to letter-name spelling "eigh"', function() {
    expect(app._letterToSpeakable('a')).toBe('eigh');
  });

  test('maps uppercase "A" to "eigh"', function() {
    expect(app._letterToSpeakable('A')).toBe('eigh');
  });

  test('passes non-"a" letters through unchanged', function() {
    expect(app._letterToSpeakable('b')).toBe('b');
    expect(app._letterToSpeakable('z')).toBe('z');
    // "i" is spoken as the word "I" /aɪ/, which IS the letter name
    expect(app._letterToSpeakable('i')).toBe('i');
  });
});

// ============================================================
// speakEnglishLettersSpaced (must-spell single-utterance spell-out)
// ============================================================
describe('speakEnglishLettersSpaced', function() {

  beforeEach(function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
  });

  test('joins letters with spaces and forces letter-name "eigh" for a', function() {
    app.speakEnglishLettersSpaced('cat', function() {});
    var utterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(utterance.text).toBe('c eigh t');
  });

  test('substitutes every occurrence of a (banana)', function() {
    app.speakEnglishLettersSpaced('banana', function() {});
    var utterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(utterance.text).toBe('b eigh n eigh n eigh');
  });

  test('leaves words without a untouched', function() {
    app.speakEnglishLettersSpaced('cold', function() {});
    var utterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(utterance.text).toBe('c o l d');
  });
});

// ============================================================
// speakWord (EN/JA routing) — openspec/specs/voice-tts/spec.md
// ============================================================
describe('speakWord', function() {

  test('does nothing for empty text', function() {
    app.speakWord('');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('does nothing for null text', function() {
    app.speakWord(null);
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('routes Japanese text to speakJapaneseWord', function() {
    var spy = jest.spyOn(app, 'speakJapaneseWord');
    app.voiceSettings.enabled = true;
    app.speakWord('おはよう');
    expect(spy).toHaveBeenCalledWith('おはよう');
  });

  test('routes English text to speakEnglishWord', function() {
    var spy = jest.spyOn(app, 'speakEnglishWord');
    app.voiceSettings.enabled = true;
    app.speakWord('hello');
    expect(spy).toHaveBeenCalledWith('hello');
  });

  test('routes KK phonetic /.../ text to speakKKPhonetic', function() {
    var spy = jest.spyOn(app, 'speakKKPhonetic');
    app.voiceSettings.enabled = true;
    app.speakWord('/m/');
    expect(spy).toHaveBeenCalledWith('/m/');
  });
});

// ============================================================
// KK 音標發音 — openspec/specs/voice-tts/spec.md
// ============================================================
describe('isKKPhoneticText', function() {

  test('detects single-symbol KK phonetic strings', function() {
    expect(app.isKKPhoneticText('/m/')).toBe(true);
    expect(app.isKKPhoneticText('/p/')).toBe(true);
    expect(app.isKKPhoneticText('/aɪ/')).toBe(true);
    expect(app.isKKPhoneticText('/tʃ/')).toBe(true);
    expect(app.isKKPhoneticText('/θ/')).toBe(true);
  });

  test('rejects plain english words, paths and empty slashes', function() {
    expect(app.isKKPhoneticText('hello')).toBe(false);
    expect(app.isKKPhoneticText('apple')).toBe(false);
    expect(app.isKKPhoneticText('a/b/c')).toBe(false);
    expect(app.isKKPhoneticText('//')).toBe(false);
    expect(app.isKKPhoneticText('')).toBe(false);
    expect(app.isKKPhoneticText(null)).toBe(false);
  });

  test('detects all 41 KK symbols', function() {
    var syms = ['p','b','t','d','k','g','f','v','m','n','l','r','s','z','h','w','ŋ','ʃ','ʒ','tʃ','dʒ','θ','ð','j','i','ɪ','u','ʊ','o','ɔ','e','ɛ','æ','ɑ','ʌ','aɪ','aʊ','ɔɪ','ə','ɚ','ɝ'];
    for (var i = 0; i < syms.length; i++) {
      expect(app.isKKPhoneticText('/' + syms[i] + '/')).toBe(true);
    }
  });
});

describe('_kkToSpeakableText', function() {

  test('single symbol uses teacher-style pronunciation', function() {
    expect(app._kkToSpeakableText('m')).toBe('muh');
    expect(app._kkToSpeakableText('b')).toBe('buh');
    expect(app._kkToSpeakableText('θ')).toBe('thuh');
    expect(app._kkToSpeakableText('aɪ')).toBe('eye');
    expect(app._kkToSpeakableText('i')).toBe('ee');
    expect(app._kkToSpeakableText('e')).toBe('ay');
  });

  test('single-symbol map covers all 41 KK symbols', function() {
    var syms = ['p','b','t','d','k','g','f','v','m','n','l','r','s','z','h','w','ŋ','ʃ','ʒ','tʃ','dʒ','θ','ð','j','i','ɪ','u','ʊ','o','ɔ','e','ɛ','æ','ɑ','ʌ','aɪ','aʊ','ɔɪ','ə','ɚ','ɝ'];
    for (var i = 0; i < syms.length; i++) {
      expect(FlashcardApp.KK_SINGLE_SYMBOL_MAP[syms[i]]).toBeTruthy();
    }
  });

  test('multi-symbol strings use syllable-based in-word approximations', function() {
    expect(app._kkToSpeakableText('sɪŋ')).toBe('sing');
    expect(app._kkToSpeakableText('aɪ aʊ')).toBe('eye ow');
    expect(app._kkToSpeakableText('taɪm')).toBe('time');
  });

  test('builds whole-word respellings for lead and pomelo', function() {
    expect(app._kkToSpeakableText('lid')).toBe('leed');
    expect(app._kkToSpeakableText('ˋpɑməlo')).toBe('pah muh loh');
  });

  test('supports dictionary long-vowel marks and syllabic l', function() {
    expect(app._kkToSpeakableText('dɔːg')).toBe('dawg');
    expect(app._kkToSpeakableText('ˋæpḷ')).toBe('a pul');
  });

  test('rejects unsupported symbols instead of returning a partial pronunciation', function() {
    expect(app._kkToSpeakableText('li?d')).toBe('');
  });

  test('returns empty for empty input', function() {
    expect(app._kkToSpeakableText('')).toBe('');
    expect(app._kkToSpeakableText(null)).toBe('');
  });
});

describe('speakKKPhonetic', function() {

  test('does nothing when voice disabled', function() {
    app.voiceSettings.enabled = false;
    app.speakKKPhonetic('/m/');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('does nothing for empty phonetic content', function() {
    app.voiceSettings.enabled = true;
    app.speakKKPhonetic('/ /');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('does nothing for unconvertible content', function() {
    global.speechSynthesis.speak.mockClear();
    app.voiceSettings.enabled = true;
    app.speakKKPhonetic('/?/');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('does not use audio player for regular english words', function() {
    app.voiceSettings.enabled = true;
    app.speakEnglishWordOnly('apple');
    expect(global.speechSynthesis.speak).toHaveBeenCalled();
  });
});

// ============================================================
// KK 音標真人音檔播放（akwangho.github.io/kk-audio/）
// openspec/specs/voice-tts/spec.md：音檔優先，TTS 為後備
// ============================================================
describe('speakKKPhonetic audio clips', function() {
  var FakeAudio;
  var realCreateElement;

  beforeEach(function() {
    FakeAudio = function() {
      FakeAudio.instances.push(this);
      this.src = '';
      this.onended = null;
      this.onerror = null;
      var reject = FakeAudio.rejectNextPlay;
      this.play = jest.fn(function() {
        return reject ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve();
      });
    };
    FakeAudio.instances = [];
    FakeAudio.rejectNextPlay = false;
    FakeAudio.canPlayOpus = false; // 預設環境不支援 Opus → 選 .mp3
    global.Audio = FakeAudio;
    // 拦截 format 探測用 createElement('audio')，讓測試可控支援 Opus 與否
    realCreateElement = document.createElement.bind(document);
    jest.spyOn(document, 'createElement').mockImplementation(function(tag) {
      if (tag === 'audio') {
        return {
          canPlayType: jest.fn(function() { return FakeAudio.canPlayOpus ? 'probably' : ''; })
        };
      }
      return realCreateElement(tag);
    });
    delete app._kkAudioPlayer; // 重置單例，讓每個測試拿到新的 FakeAudio
    delete app._kkAudioExt; // 重置格式協商快取
    app.voiceSettings.enabled = true;
    global.speechSynthesis.speak.mockClear();
  });

  afterEach(function() {
    document.createElement = realCreateElement;
  });

  test('plays recorded clip for single phoneme instead of TTS', function() {
    app.speakKKPhonetic('/m/');
    expect(FakeAudio.instances.length).toBe(1);
    expect(decodeURIComponent(app._kkAudioPlayer.src)).toContain('/kk-audio/m.mp3');
    expect(app._kkAudioPlayer.play).toHaveBeenCalled();
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('prefers opus ogg when browser supports it', function() {
    FakeAudio.canPlayOpus = true;
    app.speakKKPhonetic('/m/');
    expect(decodeURIComponent(app._kkAudioPlayer.src)).toContain('/kk-audio/m.ogg');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('retries with mp3 when opus ogg fails to load, TTS only after mp3 also fails', function() {
    FakeAudio.canPlayOpus = true;
    app.speakKKPhonetic('/m/');
    expect(decodeURIComponent(app._kkAudioPlayer.src)).toContain('/kk-audio/m.ogg');

    app._kkAudioPlayer.onerror(); // ogg 載入失敗（宣稱支援但實際無法播放）
    expect(decodeURIComponent(app._kkAudioPlayer.src)).toContain('/kk-audio/m.mp3');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();

    app._kkAudioPlayer.onerror(); // mp3 也失敗（離線/CDN 異常）→ TTS 後備
    expect(global.speechSynthesis.speak).toHaveBeenCalled();
    expect(global.speechSynthesis.speak.mock.calls[0][0].text).toBe('muh');
  });

  test('plays single clip for diphthong aI', function() {
    app.speakKKPhonetic('/aɪ/');
    expect(decodeURIComponent(app._kkAudioPlayer.src)).toContain('/kk-audio/aɪ');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('plays single clip for diphthong aU', function() {
    app.speakKKPhonetic('/aʊ/');
    expect(decodeURIComponent(app._kkAudioPlayer.src)).toContain('/kk-audio/aʊ');
  });

  test('falls back to TTS near-speech when clip fails to load', function() {
    app.speakKKPhonetic('/m/');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();

    app._kkAudioPlayer.onerror(); // 模擬音檔載入失敗（離線/CDN 異常）
    expect(global.speechSynthesis.speak).toHaveBeenCalled();
    var utterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(utterance.text).toBe('muh');
  });

  test('does not fall back to TTS when autoplay is rejected', function() {
    FakeAudio.rejectNextPlay = true;
    app.speakKKPhonetic('/θ/');
    return Promise.resolve().then(function() {
      expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
    });
  });
});

// ============================================================
// speakEnglishWord — openspec/specs/voice-tts/spec.md
// ============================================================
describe('speakEnglishWord', function() {

  test('does nothing when voice disabled', function() {
    app.voiceSettings.enabled = false;
    app.speakEnglishWord('hello');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('calls speakEnglishLetters first when spellOutLetters enabled', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    var spy = jest.spyOn(app, 'speakEnglishLetters');
    app.speakEnglishWord('hi');
    expect(spy).toHaveBeenCalled();
  });

  test('calls speakEnglishWordOnly directly when spellOutLetters disabled', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = false;
    var spy = jest.spyOn(app, 'speakEnglishWordOnly');
    app.speakEnglishWord('hello');
    expect(spy).toHaveBeenCalledWith('hello');
  });

  test('routes must-spell words (level 1 and 0.5) to spaced spell-out', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.voiceSettings.spellOutScope = 'all';
    var spacedSpy = jest.spyOn(app, 'speakEnglishLettersSpaced');

    app.currentWords = [{ id: 0, english: 'breakfast', chinese: '早餐', mustSpell: 1 }];
    app.currentIndex = 0;
    app.speakEnglishWord('breakfast');
    expect(spacedSpy).toHaveBeenCalledWith('breakfast', expect.any(Function));

    spacedSpy.mockClear();
    app.currentWords = [{ id: 1, english: 'apple', chinese: '蘋果', mustSpell: 0.5 }];
    app.currentIndex = 0;
    app.speakEnglishWord('apple');
    expect(spacedSpy).toHaveBeenCalledWith('apple', expect.any(Function));
  });

  test('non-must-spell words use per-letter spell-out (not spaced)', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.voiceSettings.spellOutScope = 'all';
    var perLetterSpy = jest.spyOn(app, 'speakEnglishLetters');
    var spacedSpy = jest.spyOn(app, 'speakEnglishLettersSpaced');

    app.currentWords = [{ id: 0, english: 'apple', chinese: '蘋果', mustSpell: 0 }];
    app.currentIndex = 0;
    app.speakEnglishWord('apple');
    expect(perLetterSpy).toHaveBeenCalled();
    expect(spacedSpy).not.toHaveBeenCalled();
  });

  test('P-key path speaks whole word only at slow rate (skips letter spell-out)', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.voiceSettings.spellOutScope = 'all';
    app.voiceSettings.rate = 1;
    app.currentWords = [{ id: 0, english: 'cold', chinese: '冷', mustSpell: 1 }];
    app.currentIndex = 0;

    var spacedSpy = jest.spyOn(app, 'speakEnglishLettersSpaced');
    var lettersSpy = jest.spyOn(app, 'speakEnglishLetters');
    var slowRate = APP_CONSTANTS.SLOW_SPEECH_RATE;

    // Simulate P-key even press: bump playId, set slow override, speak whole word only
    app._speechPlayId = (app._speechPlayId || 0) + 1;
    app._speechRateOverride = slowRate;
    app.speakEnglishWordOnly('cold');

    expect(spacedSpy).not.toHaveBeenCalled();
    expect(lettersSpy).not.toHaveBeenCalled();
    expect(global.speechSynthesis.speak).toHaveBeenCalled();
    var utterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(utterance.text).toBe('cold');
    expect(utterance.rate).toBe(slowRate);
    expect(app._speechRateOverride).toBeNull();
  });

  test('stale spaced spell-out callback is ignored after playId bump (P interrupt)', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.voiceSettings.spellOutScope = 'all';
    app.currentWords = [{ id: 0, english: 'cold', chinese: '冷', mustSpell: 1 }];
    app.currentIndex = 0;

    app.speakEnglishWord('cold');
    var spacedUtterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(spacedUtterance.text).toBe('c o l d');

    // P key: invalidate in-flight spell-out then speak whole word
    app._speechPlayId = (app._speechPlayId || 0) + 1;
    global.speechSynthesis.speak.mockClear();
    app.speakEnglishWordOnly('cold');
    expect(global.speechSynthesis.speak.mock.calls[0][0].text).toBe('cold');

    // Stale spaced onend must NOT schedule another full-word speak
    var callsBefore = global.speechSynthesis.speak.mock.calls.length;
    spacedUtterance.onend();
    jest.advanceTimersByTime(APP_CONSTANTS.SPELL_LETTER_GAP_MS);
    expect(global.speechSynthesis.speak.mock.calls.length).toBe(callsBefore);
    jest.useRealTimers();
  });

  test('speakEnglishWordOnly consumes speech rate override', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.rate = 1;
    app._speechRateOverride = 0.5;
    app.speakEnglishWordOnly('hello');
    var utterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(utterance.rate).toBe(0.5);
    expect(app._speechRateOverride).toBeNull();
  });

  test('uses current card KK for lead and pomelo whole-word pronunciation', function() {
    app.voiceSettings.enabled = true;
    app.currentWords = [
      { english: 'lead', kkPhonetic: 'lid' },
      { english: 'pomelo', kkPhonetic: 'ˋpɑməlo' }
    ];

    app.currentIndex = 0;
    app.speakEnglishWordOnly('lead');
    expect(global.speechSynthesis.speak.mock.calls[0][0].text).toBe('leed');

    app.currentIndex = 1;
    app.speakEnglishWordOnly('pomelo');
    expect(global.speechSynthesis.speak.mock.calls[1][0].text).toBe('pah muh loh');
  });

  test('keeps original text when KK is missing or unsupported', function() {
    app.voiceSettings.enabled = true;
    app.currentWords = [{ english: 'lead', kkPhonetic: 'li?d' }];
    app.currentIndex = 0;
    app.speakEnglishWordOnly('lead');
    expect(global.speechSynthesis.speak.mock.calls[0][0].text).toBe('lead');

    app.currentWords[0].kkPhonetic = '';
    app.speakEnglishWordOnly('lead');
    expect(global.speechSynthesis.speak.mock.calls[1][0].text).toBe('lead');
  });

  test('uses active quiz and listening question KK instead of carousel card', function() {
    app.voiceSettings.enabled = true;
    app.currentWords = [{ english: 'lead', kkPhonetic: 'lɛd' }];
    app.currentIndex = 0;
    app.quizState = {
      isActive: true,
      currentQuestionIndex: 0,
      questions: [{ word: { english: 'lead', kkPhonetic: 'lid' } }]
    };
    app.speakEnglishWordOnly('lead');
    expect(global.speechSynthesis.speak.mock.calls[0][0].text).toBe('leed');

    app.quizState.isActive = false;
    app.listeningState = {
      isActive: true,
      currentQuestionIndex: 0,
      questions: [{ word: { english: 'pomelo', kkPhonetic: 'ˋpɑməlo' } }]
    };
    app.speakEnglishWordOnly('pomelo');
    expect(global.speechSynthesis.speak.mock.calls[1][0].text).toBe('pah muh loh');
  });

  test('spell-out keeps original spelling before KK-guided whole-word speech', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.voiceSettings.spellOutScope = 'all';
    app.currentWords = [{ english: 'lead', kkPhonetic: 'lid', mustSpell: 0 }];
    app.currentIndex = 0;
    jest.spyOn(app, 'speakEnglishLetters').mockImplementation(function(text, callback) {
      expect(text).toBe('lead');
      callback();
    });
    app.speakEnglishWord('lead');
    expect(global.speechSynthesis.speak.mock.calls[0][0].text).toBe('leed');
  });
});

// ============================================================
// _shouldSpellOutCurrentWord (spell-out scope) — openspec/specs/voice-tts/spec.md
// ============================================================
describe('_shouldSpellOutCurrentWord', function() {

  function setCurrent(mustSpell) {
    app.currentWords = [{ id: 0, english: 'apple', chinese: '蘋果', mustSpell: mustSpell }];
    app.currentIndex = 0;
  }

  beforeEach(function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
  });

  test('false when spell-out disabled', function() {
    app.voiceSettings.spellOutLetters = false;
    setCurrent(1);
    expect(app._shouldSpellOutCurrentWord()).toBe(false);
  });

  test('false when voice disabled', function() {
    app.voiceSettings.enabled = false;
    setCurrent(1);
    expect(app._shouldSpellOutCurrentWord()).toBe(false);
  });

  test("scope 'all' spells out every word regardless of mustSpell", function() {
    app.voiceSettings.spellOutScope = 'all';
    setCurrent(0);
    expect(app._shouldSpellOutCurrentWord()).toBe(true);
    setCurrent(0.5);
    expect(app._shouldSpellOutCurrentWord()).toBe(true);
    setCurrent(1);
    expect(app._shouldSpellOutCurrentWord()).toBe(true);
  });

  test("scope 'must-spell-all' spells out 0.5 and 1 only", function() {
    app.voiceSettings.spellOutScope = 'must-spell-all';
    setCurrent(0);
    expect(app._shouldSpellOutCurrentWord()).toBe(false);
    setCurrent(0.5);
    expect(app._shouldSpellOutCurrentWord()).toBe(true);
    setCurrent(1);
    expect(app._shouldSpellOutCurrentWord()).toBe(true);
  });

  test("scope 'must-spell-random' spells out 0.5 only", function() {
    app.voiceSettings.spellOutScope = 'must-spell-random';
    setCurrent(0);
    expect(app._shouldSpellOutCurrentWord()).toBe(false);
    setCurrent(0.5);
    expect(app._shouldSpellOutCurrentWord()).toBe(true);
    setCurrent(1);
    expect(app._shouldSpellOutCurrentWord()).toBe(false);
  });

  test("scope 'must-spell-sprint' spells out 1 only", function() {
    app.voiceSettings.spellOutScope = 'must-spell-sprint';
    setCurrent(0);
    expect(app._shouldSpellOutCurrentWord()).toBe(false);
    setCurrent(0.5);
    expect(app._shouldSpellOutCurrentWord()).toBe(false);
    setCurrent(1);
    expect(app._shouldSpellOutCurrentWord()).toBe(true);
  });

  test('missing scope defaults to spelling out (all)', function() {
    app.voiceSettings.spellOutScope = undefined;
    setCurrent(0);
    expect(app._shouldSpellOutCurrentWord()).toBe(true);
  });

  test('handles missing current word without throwing (non-all scope)', function() {
    app.voiceSettings.spellOutScope = 'must-spell-sprint';
    app.currentWords = [];
    app.currentIndex = 0;
    expect(app._shouldSpellOutCurrentWord()).toBe(false);
  });
});

// ============================================================
// speakChineseWord — openspec/specs/voice-tts/spec.md
// ============================================================
describe('speakChineseWord', function() {

  test('does nothing when chineseEnabled is false', function() {
    app.voiceSettings.chineseEnabled = false;
    app.speakChineseWord('蘋果');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('does nothing for empty text', function() {
    app.voiceSettings.chineseEnabled = true;
    app.speakChineseWord('');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('speaks directly when no other speech is playing', function() {
    app.voiceSettings.chineseEnabled = true;
    global.speechSynthesis.speaking = false;
    app.speakChineseWord('蘋果');
    expect(global.speechSynthesis.speak).toHaveBeenCalled();
  });

  test('waits when other speech is still playing', function() {
    jest.useFakeTimers();
    app.voiceSettings.chineseEnabled = true;
    global.speechSynthesis.speaking = true;
    app.speakChineseWord('蘋果');
    // Should not speak immediately
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
    // Should have set up polling interval
    expect(app.chineseWaitInterval).not.toBeNull();
    jest.useRealTimers();
  });

  test('cleans up previous wait interval before starting new one', function() {
    jest.useFakeTimers();
    app.voiceSettings.chineseEnabled = true;
    global.speechSynthesis.speaking = true;
    app.speakChineseWord('蘋果');
    var firstInterval = app.chineseWaitInterval;
    expect(firstInterval).not.toBeNull();

    // Call again
    app.speakChineseWord('香蕉');
    // Old interval should be replaced
    expect(app.chineseWaitInterval).not.toBe(firstInterval);
    jest.useRealTimers();
  });
});

// ============================================================
// speakChineseWordNow
// ============================================================
describe('speakChineseWordNow', function() {

  test('does nothing for empty text', function() {
    app.speakChineseWordNow('');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('speaks Chinese with rate 1', function() {
    app.voiceSettings.chineseLang = 'zh-TW';
    app.speakChineseWordNow('你好');
    expect(global.speechSynthesis.speak).toHaveBeenCalled();
    var utterance = global.speechSynthesis.speak.mock.calls[0][0];
    expect(utterance.rate).toBe(1);
  });
});

// ============================================================
// toggleVoice — openspec/specs/voice-tts/spec.md
// ============================================================
describe('toggleVoice', function() {

  test('toggles enabled from true to false', function() {
    app.voiceSettings.enabled = true;
    app.toggleVoice();
    expect(app.voiceSettings.enabled).toBe(false);
  });

  test('toggles enabled from false to true', function() {
    app.voiceSettings.enabled = false;
    app.toggleVoice();
    expect(app.voiceSettings.enabled).toBe(true);
  });

  test('cancels speech when disabling', function() {
    app.voiceSettings.enabled = true;
    app.toggleVoice();
    expect(global.speechSynthesis.cancel).toHaveBeenCalled();
  });

  test('does not cancel speech when enabling', function() {
    app.voiceSettings.enabled = false;
    app.toggleVoice();
    expect(global.speechSynthesis.cancel).not.toHaveBeenCalled();
  });

  test('clears speech wait when disabling', function() {
    app.voiceSettings.enabled = true;
    app._speechWaitInterval = 999;
    var spy = jest.spyOn(app, 'clearSpeechWait');
    app.toggleVoice();
    expect(spy).toHaveBeenCalled();
  });

  test('clears chinese wait interval when disabling', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.chineseWaitInterval = setInterval(function() {}, 100);
    app.toggleVoice();
    expect(app.chineseWaitInterval).toBeNull();
    jest.useRealTimers();
  });
});

// ============================================================
// updateVoiceButtonState — openspec/specs/voice-tts/spec.md
// ============================================================
describe('updateVoiceButtonState', function() {

  test('shows speaker icon when enabled', function() {
    app.voiceSettings.enabled = true;
    app.updateVoiceButtonState();
    var btn = document.getElementById('voice-toggle-btn');
    expect(btn.textContent).toBe('🔊');
    expect(btn.style.opacity).toBe('1');
  });

  test('shows muted icon when disabled', function() {
    app.voiceSettings.enabled = false;
    app.updateVoiceButtonState();
    var btn = document.getElementById('voice-toggle-btn');
    expect(btn.textContent).toBe('🔇');
    expect(btn.style.opacity).toBe('0.6');
  });
});

// ============================================================
// updateMutedIndicator — openspec/specs/voice-tts/spec.md
// ============================================================
describe('replayCurrentWordAudio (P key)', function() {
  beforeEach(function() {
    app.voiceSettings.enabled = true;
    global.speechSynthesis.speak.mockClear();
    global.speechSynthesis.cancel.mockClear();
    app._pKeyPressCount = 0;
  });

  test('plays recorded clip for KK phonetic card instead of TTS reading the text', function() {
    var instances = [];
    var RealAudio = global.Audio;
    global.Audio = function() {
      this.src = '';
      this.onerror = null;
      this.play = jest.fn(function() { return Promise.resolve(); });
      instances.push(this);
      return this;
    };
    app.currentWords = [{ english: '/m/', chinese: '' }];
    app.currentIndex = 0;

    app.replayCurrentWordAudio();

    // 走真人音檔路徑，不是 TTS 唸 /m/ 這串字
    expect(instances.length).toBe(1);
    expect(decodeURIComponent(app._kkAudioPlayer.src)).toContain('/kk-audio/m');
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();

    global.Audio = RealAudio;
    delete app._kkAudioPlayer;
    delete app._kkAudioExt;
  });

  test('normal english word still goes through TTS', function() {
    app.currentWords = [{ english: 'apple', chinese: '' }];
    app.currentIndex = 0;

    app.replayCurrentWordAudio();

    expect(global.speechSynthesis.speak).toHaveBeenCalled();
  });

  test('alternates normal and slow rate for regular words', function() {
    app.currentWords = [{ english: 'apple', chinese: '' }];
    app.currentIndex = 0;

    app.replayCurrentWordAudio();
    var firstRate = global.speechSynthesis.speak.mock.calls[0][0].rate;
    expect(firstRate).toBe(app.voiceSettings.rate); // 第 1 次：正常

    app.replayCurrentWordAudio();
    var secondRate = global.speechSynthesis.speak.mock.calls[1][0].rate;
    // 慢速 = 固定 0.05（不隨語音速率縮放）
    expect(secondRate).toBe(APP_CONSTANTS.SLOW_SPEECH_RATE); // 第 2 次：慢速
  });

  test('always uses normal rate for sentences, never the slow replay', function() {
    app.currentWords = [{ english: 'He is running to the store.', chinese: '' }];
    app.currentIndex = 0;

    app.replayCurrentWordAudio();
    expect(global.speechSynthesis.speak.mock.calls[0][0].rate).toBe(app.voiceSettings.rate);

    // 第 2、3、4 次都維持正常速度（例句放慢沒學習價值）
    app.replayCurrentWordAudio();
    app.replayCurrentWordAudio();
    app.replayCurrentWordAudio();
    expect(global.speechSynthesis.speak).toHaveBeenCalledTimes(4);
    for (var i = 1; i < 4; i++) {
      expect(global.speechSynthesis.speak.mock.calls[i][0].rate).toBe(app.voiceSettings.rate);
    }
  });

  test('does nothing when there is no current word', function() {
    app.currentWords = [];
    app.currentIndex = 0;

    app.replayCurrentWordAudio();

    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('replays after cancel takes effect instead of falling silent', function() {
    // iOS Safari 的 cancel() 是非同步的：同一 tick 直接 speak() 會被一起清掉
    jest.useFakeTimers();
    app.currentWords = [{ english: 'apple', chinese: '' }];
    app.currentIndex = 0;
    app.voiceSettings.enabled = true;
    global.speechSynthesis.speaking = true;

    app.replayCurrentWordAudio();

    // cancel 後尚未確定停下來 → 先不播
    expect(global.speechSynthesis.cancel).toHaveBeenCalled();
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();

    // 引擎回報不再播放 → 才真正重播（此時為第 1 次 → 正常速度）
    global.speechSynthesis.speaking = false;
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_RESTART_POLL_MS);
    expect(global.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    expect(global.speechSynthesis.speak.mock.calls[0][0].rate).toBe(app.voiceSettings.rate);

    app.cancelPendingSpeechRestart();
    global.speechSynthesis.speaking = false;
    jest.useRealTimers();
  });

  test('rapid double press while speaking ends up playing once at normal rate', function() {
    jest.useFakeTimers();
    app.currentWords = [{ english: 'apple', chinese: '' }];
    app.currentIndex = 0;
    app.voiceSettings.enabled = true;
    global.speechSynthesis.speaking = true;

    // 第一次：發音中
    app.replayCurrentWordAudio();
    global.speechSynthesis.speaking = false;
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_RESTART_POLL_MS);
    expect(global.speechSynthesis.speak).toHaveBeenCalledTimes(1);

    // 連按兩下（第 2 下排程、第 3 下立即）：只應播最後一次，且是正常速度
    global.speechSynthesis.speaking = true;
    app.replayCurrentWordAudio();          // 第 2 下 → 慢速（排程中）
    global.speechSynthesis.speaking = false;
    app.replayCurrentWordAudio();          // 第 3 下 → 正常速度
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_RESTART_POLL_MS * 5);

    expect(global.speechSynthesis.speak).toHaveBeenCalledTimes(2);
    expect(global.speechSynthesis.speak.mock.calls[1][0].rate).toBe(app.voiceSettings.rate);

    app.cancelPendingSpeechRestart();
    global.speechSynthesis.speaking = false;
    jest.useRealTimers();
  });

  test('falls back to timeout when the engine never reports idle', function() {
    jest.useFakeTimers();
    app.currentWords = [{ english: 'apple', chinese: '' }];
    app.currentIndex = 0;
    app.voiceSettings.enabled = true;
    global.speechSynthesis.speaking = true;

    app.replayCurrentWordAudio();
    // speaking 一直為 true → 輪詢不結束，但逾時保底一定要播
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_RESTART_MAX_WAIT_MS + APP_CONSTANTS.SPEECH_RESTART_POLL_MS);

    expect(global.speechSynthesis.speak).toHaveBeenCalledTimes(1);

    app.cancelPendingSpeechRestart();
    global.speechSynthesis.speaking = false;
    jest.useRealTimers();
  });

  test('switching word drops a pending replay', function() {
    jest.useFakeTimers();
    app.currentWords = [{ english: 'apple', chinese: '' }];
    app.currentIndex = 0;
    app.voiceSettings.enabled = true;
    global.speechSynthesis.speaking = true;

    app.replayCurrentWordAudio();
    app.cancelAllSpeech();                 // 切換單字 → _speechPlayId 失效
    global.speechSynthesis.speaking = false;
    jest.advanceTimersByTime(APP_CONSTANTS.SPEECH_RESTART_MAX_WAIT_MS + APP_CONSTANTS.SPEECH_RESTART_POLL_MS);

    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();

    global.speechSynthesis.speaking = false;
    jest.useRealTimers();
  });
});

describe('updateMutedIndicator', function() {

  test('shows muted indicator when voice disabled', function() {
    app.voiceSettings.enabled = false;
    app.updateMutedIndicator();
    var indicator = document.getElementById('muted-indicator');
    expect(indicator.style.display).toBe('flex');
  });

  test('hides muted indicator when voice enabled', function() {
    app.voiceSettings.enabled = true;
    app.updateMutedIndicator();
    var indicator = document.getElementById('muted-indicator');
    expect(indicator.style.display).toBe('none');
  });
});

// ============================================================
// clearSpeechWait (NEW - 語音等待清理)
// ============================================================
describe('clearSpeechWait', function() {

  test('clears _speechWaitInterval', function() {
    jest.useFakeTimers();
    app._speechWaitInterval = setInterval(function() {}, 100);
    app.clearSpeechWait();
    expect(app._speechWaitInterval).toBeNull();
    jest.useRealTimers();
  });

  test('clears _speechWaitTimeout', function() {
    jest.useFakeTimers();
    app._speechWaitTimeout = setTimeout(function() {}, 30000);
    app.clearSpeechWait();
    expect(app._speechWaitTimeout).toBeNull();
    jest.useRealTimers();
  });

  test('handles null values gracefully', function() {
    app._speechWaitInterval = null;
    app._speechWaitTimeout = null;
    expect(function() { app.clearSpeechWait(); }).not.toThrow();
  });

  test('does not reset _speechSequenceActive flag (only navigation resets it)', function() {
    app._speechSequenceActive = true;
    app.clearSpeechWait();
    expect(app._speechSequenceActive).toBe(true);
  });
});

// ============================================================
// _speechSequenceActive flag (字母拼讀+單字發音序列)
// ============================================================
describe('_speechSequenceActive flag', function() {

  test('speakEnglishWord sets flag when spellOutLetters enabled', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app._speechSequenceActive = false;
    app.speakEnglishWord('hi');
    expect(app._speechSequenceActive).toBe(true);
  });

  test('speakEnglishWord does not set flag when spellOutLetters disabled', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = false;
    app._speechSequenceActive = false;
    app.speakEnglishWord('hello');
    expect(app._speechSequenceActive).toBe(false);
  });

  test('waitForSpeechThenExecute waits when _speechSequenceActive is true', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    global.speechSynthesis.speaking = false;
    app.chineseWaitInterval = null;
    app._speechSequenceActive = true; // sequence still in progress
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);
    expect(cb).not.toHaveBeenCalled();
    expect(app._speechWaitInterval).not.toBeNull();
    jest.useRealTimers();
  });

  test('waitForSpeechThenExecute executes after sequence completes', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.isPaused = false;
    global.speechSynthesis.speaking = false;
    app.chineseWaitInterval = null;
    app._speechSequenceActive = true;
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);
    expect(cb).not.toHaveBeenCalled();

    // Simulate sequence completing
    app._speechSequenceActive = false;
    jest.advanceTimersByTime(200);
    jest.advanceTimersByTime(400);
    expect(cb).toHaveBeenCalled();
    jest.useRealTimers();
  });
});

// ============================================================
// waitForSpeechThenExecute (語音等待機制)
// ============================================================
describe('waitForSpeechThenExecute', function() {

  test('executes callback immediately when no speech features enabled', function() {
    app.voiceSettings.enabled = false;
    app.voiceSettings.spellOutLetters = false;
    app.voiceSettings.chineseEnabled = false;
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);
    expect(cb).toHaveBeenCalled();
  });

  test('executes callback immediately when spellOut enabled but not speaking', function() {
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    global.speechSynthesis.speaking = false;
    app.chineseWaitInterval = null;
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);
    expect(cb).toHaveBeenCalled();
  });

  test('executes callback immediately when chinese enabled but not speaking', function() {
    app.voiceSettings.enabled = false;
    app.voiceSettings.spellOutLetters = false;
    app.voiceSettings.chineseEnabled = true;
    global.speechSynthesis.speaking = false;
    app.chineseWaitInterval = null;
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);
    expect(cb).toHaveBeenCalled();
  });

  test('waits when speaking and spellOut enabled', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    global.speechSynthesis.speaking = true;
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);
    // Should NOT execute immediately
    expect(cb).not.toHaveBeenCalled();
    // Should set up interval
    expect(app._speechWaitInterval).not.toBeNull();
    expect(app._speechWaitTimeout).not.toBeNull();
    jest.useRealTimers();
  });

  test('waits when chineseWaitInterval is active', function() {
    jest.useFakeTimers();
    app.voiceSettings.chineseEnabled = true;
    global.speechSynthesis.speaking = false;
    app.chineseWaitInterval = setInterval(function() {}, 100); // simulate waiting
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);
    expect(cb).not.toHaveBeenCalled();
    expect(app._speechWaitInterval).not.toBeNull();
    jest.useRealTimers();
  });

  test('executes callback after speech finishes', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.isPaused = false;
    global.speechSynthesis.speaking = true;
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);
    expect(cb).not.toHaveBeenCalled();

    // Simulate speech finishing
    global.speechSynthesis.speaking = false;
    jest.advanceTimersByTime(200); // Trigger the polling interval
    jest.advanceTimersByTime(400); // Trigger the 300ms delay after polling detects completion
    expect(cb).toHaveBeenCalled();
    jest.useRealTimers();
  });

  test('does not execute callback if paused while waiting', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.isPaused = false;
    global.speechSynthesis.speaking = true;
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);

    // Pause the app
    app.isPaused = true;
    // Simulate speech finishing
    global.speechSynthesis.speaking = false;
    jest.advanceTimersByTime(600);
    expect(cb).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  test('safety timeout fires after 60 seconds', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    app.isPaused = false;
    global.speechSynthesis.speaking = true; // stays speaking forever
    var cb = jest.fn();
    app.waitForSpeechThenExecute(cb);

    // Should NOT fire at 30 seconds
    jest.advanceTimersByTime(30000);
    expect(cb).not.toHaveBeenCalled();

    // Should fire at 60 seconds
    jest.advanceTimersByTime(30000);
    expect(cb).toHaveBeenCalled();
    jest.useRealTimers();
  });

  test('clears previous wait before starting new one', function() {
    jest.useFakeTimers();
    app.voiceSettings.enabled = true;
    app.voiceSettings.spellOutLetters = true;
    global.speechSynthesis.speaking = true;
    var spy = jest.spyOn(app, 'clearSpeechWait');
    app.waitForSpeechThenExecute(function() {});
    expect(spy).toHaveBeenCalled();
    jest.useRealTimers();
  });
});
