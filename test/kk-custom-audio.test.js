/**
 * KK 欄位自訂單字音檔：<音標>,<HTTP(S) URL>
 * Specs: openspec/specs/kk-phonetic/spec.md, voice-tts/spec.md
 */
var fs = require('fs');
var path = require('path');
var app;
var realAudio;
var FakeAudio;

var AUDIO_URL = 'https://cdn.example.com/apple.mp3';

function makeWord(overrides) {
  var word = {
    id: 1,
    english: 'apple',
    chinese: '蘋果',
    difficultyLevel: 0,
    mustSpell: 0,
    tags: [],
    image: '',
    kkPhonetic: 'əˈpɛl',
    kkAudioUrl: AUDIO_URL,
    sheetName: 'Sheet1',
    originalRowIndex: 1
  };
  Object.keys(overrides || {}).forEach(function(key) { word[key] = overrides[key]; });
  return word;
}

beforeEach(function() {
  var originalInit = FlashcardApp.prototype.init;
  FlashcardApp.prototype.init = function() {};
  app = new FlashcardApp();
  FlashcardApp.prototype.init = originalInit;
  app.settings.showKKPhonetic = true;
  app.kkPhoneticCache = {};
  app.sheetSettings.sheetId = 'sheet-id';
  app.pauseTimer = jest.fn();
  app.resumeTimer = jest.fn();
  app.updatePauseButtonState = jest.fn();
  app.voiceSettings.enabled = true;
  app.voiceSettings.spellOutLetters = false;
  global.speechSynthesis.speak = jest.fn();
  global.speechSynthesis.cancel = jest.fn();
  global.speechSynthesis.speaking = false;
  global.speechSynthesis.pending = false;
  app.speechSynthesis = global.speechSynthesis;

  app.sheetWrites = [];
  google.script.run.updateWordProperties = function(sheetId, sheetName, rowIndex, properties) {
    app.sheetWrites.push({ sheetId: sheetId, sheetName: sheetName, rowIndex: rowIndex, properties: properties });
    return this;
  };

  realAudio = global.Audio;
  FakeAudio = function() {
    FakeAudio.instances.push(this);
    this.src = '';
    this.paused = true;
    this.playbackRate = 1;
    this.onerror = null;
    this.onended = null;
    this.play = jest.fn(function() {
      if (FakeAudio.rejectPlay) return Promise.reject(new Error('NotAllowedError'));
      this.paused = false;
      return Promise.resolve();
    }.bind(this));
    this.pause = jest.fn(function() { this.paused = true; }.bind(this));
    this.load = jest.fn();
  };
  FakeAudio.instances = [];
  FakeAudio.rejectPlay = false;
  global.Audio = FakeAudio;
});

afterEach(function() {
  global.Audio = realAudio;
  jest.restoreAllMocks();
});

describe('backend column-I custom audio parsing', function() {
  function backend() {
    // 欄位解析工具自 refactor 起在 sheet-utils.gs；用共用 helper 載入完整後端組合
    var source = require('./backend-sources.js').backendSources();
    return new Function(source + '\nreturn { parse: parseKKPhoneticCell, create: createWordObject, cell: kkPhoneticCellFromWord };')();
  }

  test('splits display phonetic from the complete URL without treating it as candidates', function() {
    var api = backend();
    var parsed = api.parse(' ˋæpḷ, https://cdn.example.com/a.mp3?x=1,2 ');
    expect(parsed.phonetic).toBe('ˋæpḷ');
    expect(parsed.audioUrl).toBe('https://cdn.example.com/a.mp3?x=1,2');
    expect(parsed.candidates).toEqual(['ˋæpḷ']);
  });

  test('keeps legacy comma-separated candidates and rejects non-HTTP audio syntax', function() {
    var api = backend();
    expect(api.parse('əˈpɛl,ˈæpəl').candidates).toEqual(['əˈpɛl', 'ˈæpəl']);
    expect(api.parse('əˈpɛl,javascript:alert(1)').audioUrl).toBe('');
  });

  test('word loading and export round-trip kkAudioUrl', function() {
    var api = backend();
    var row = [0, 'apple', '蘋果', 0, '', '', '', '', 'əˈpɛl,' + AUDIO_URL];
    var word = api.create(row, 1, 'Sheet1', 1);
    expect(word.kkPhonetic).toBe('əˈpɛl');
    expect(word.kkAudioUrl).toBe(AUDIO_URL);
    expect(word.kkCandidates).toEqual([]);
    expect(api.cell(word)).toBe('əˈpɛl,' + AUDIO_URL);
  });
});

describe('custom-audio phonetic display and editing', function() {
  test('shows only the phonetic with a distinct class and clears it on hide', function() {
    var el = document.getElementById('kk-phonetic-display');
    app.updateKKPhoneticDisplay(makeWord());
    app._maybeShowKKPhonetic();

    expect(el.textContent).toBe('/əˈpɛl/');
    expect(el.classList.contains('kk-has-audio')).toBe(true);
    expect(el.classList.contains('kk-needs-review')).toBe(false);
    expect(el.title).toContain('網路音檔');

    app._hideKKPhonetic();
    expect(el.classList.contains('kk-has-audio')).toBe(false);
    expect(app._kkPendingHasAudio).toBe(false);
  });

  test('also understands a raw unsplit value from local test data or legacy objects', function() {
    var word = makeWord({ kkPhonetic: 'əˈpɛl,' + AUDIO_URL });
    delete word.kkAudioUrl;
    var info = app._resolveKKDisplayInfo(word);
    expect(info).toEqual({ phonetic: 'əˈpɛl', needsReview: false, audioUrl: AUDIO_URL });
  });

  test('opening edit preserves the full value and saving unchanged does not drop the URL', function() {
    var word = makeWord();
    app.words = [word];
    app.currentWords = app.words.slice();
    app.openEditWordModal();

    expect(document.getElementById('edit-word-kk-input').value).toBe('əˈpɛl,' + AUDIO_URL);
    app.saveEditWord();

    expect(app.sheetWrites[0].properties.kkPhonetic).toBe('əˈpɛl,' + AUDIO_URL);
    expect(word.kkPhonetic).toBe('əˈpɛl');
    expect(word.kkAudioUrl).toBe(AUDIO_URL);
    expect(app.kkPhoneticCache.apple.a).toBe(AUDIO_URL);
  });

  test('manual entry saves display text, URL and cache as separate values', function() {
    var word = makeWord({ kkPhonetic: '', kkAudioUrl: '' });
    app.words = [word];
    app.currentWords = app.words.slice();
    app.openEditWordModal();
    var input = document.getElementById('edit-word-kk-input');
    input.value = ' ˋæpḷ,https://cdn.example.com/new.mp3 ';
    input.dispatchEvent(new Event('input'));
    app.saveEditWord();

    expect(app.sheetWrites[0].properties.kkPhonetic).toBe('ˋæpḷ,https://cdn.example.com/new.mp3');
    expect(word.kkPhonetic).toBe('ˋæpḷ');
    expect(word.kkAudioUrl).toBe('https://cdn.example.com/new.mp3');
    expect(app.kkPhoneticCache.apple.p).toBe('ˋæpḷ');
    expect(app.kkPhoneticCache.apple.a).toBe('https://cdn.example.com/new.mp3');
  });

  test('changing English clears both the old phonetic and custom URL', function() {
    var word = makeWord();
    app.words = [word];
    app.currentWords = app.words.slice();
    app.openEditWordModal();
    document.getElementById('edit-word-english').value = 'banana';
    app.saveEditWord();

    expect(app.sheetWrites[0].properties.kkPhonetic).toBe('');
    expect(word.kkAudioUrl).toBe('');
  });

  test('audio-only column I is not overwritten by an automatic dictionary lookup', function() {
    var word = makeWord({ kkPhonetic: '', kkAudioUrl: AUDIO_URL });
    google.script.run.queryKKPhonetic = jest.fn();
    var callback = jest.fn();

    app.currentWords = [word];
    app.currentIndex = 0;
    app.updateKKPhoneticDisplay(word);
    app.precacheUpcomingKKPhonetics(5);
    app.fetchKKPhonetic(word, {}, callback);

    expect(google.script.run.queryKKPhonetic).not.toHaveBeenCalled();
    expect(callback.mock.calls[0][0].audioUrl).toBe(AUDIO_URL);
    expect(app._kkPendingResult).toBe('');
  });

  test('refetch and candidate selection preserve the existing custom URL', function() {
    var word = makeWord();
    app.words = [word];
    app.currentWords = app.words.slice();
    google.script.run.queryKKPhonetic = function() {
      this._successHandler({ success: true, candidates: ['ˋæpḷ', 'əˈpɛl'], source: 'dict' });
      return this;
    };
    app.openEditWordModal();

    app.refetchKKPhoneticForEdit();
    expect(document.getElementById('edit-word-kk-input').value).toBe('ˋæpḷ,' + AUDIO_URL);
    app.selectKKPhoneticForEdit('əˈpɛl');
    expect(document.getElementById('edit-word-kk-input').value).toBe('əˈpɛl,' + AUDIO_URL);
  });

  test('export payload carries kkAudioUrl for backend column-I reconstruction', function() {
    var word = makeWord();
    document.getElementById('export-type-difficult').checked = false;
    app.words = [word];
    app.currentWords = [word];
    app.showExportProgress = jest.fn();
    app.startBatchExport = jest.fn();

    app.performExport(false);

    var payload = app.startBatchExport.mock.calls[0][0];
    expect(payload[0].kkPhonetic).toBe('əˈpɛl');
    expect(payload[0].kkAudioUrl).toBe(AUDIO_URL);
  });
});

describe('custom word-audio playback', function() {
  beforeEach(function() {
    app.currentWords = [makeWord()];
    app.currentIndex = 0;
    delete app._wordAudioPlayer;
    delete app._wordAudioGen;
  });

  test('automatic English pronunciation uses the URL instead of TTS or spelling', function() {
    app.voiceSettings.spellOutLetters = true;
    var spellSpy = jest.spyOn(app, 'speakEnglishLetters');
    app.speakEnglishWord('apple');

    expect(FakeAudio.instances).toHaveLength(1);
    expect(app._wordAudioPlayer.src).toBe(AUDIO_URL);
    expect(app._wordAudioPlayer.play).toHaveBeenCalled();
    expect(spellSpy).not.toHaveBeenCalled();
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('P-key replay uses the URL and applies normal then slow playback rates', function() {
    app.replayCurrentWordAudio();
    expect(app._wordAudioPlayer.src).toBe(AUDIO_URL);
    expect(app._wordAudioPlayer.playbackRate).toBe(1);

    app.replayCurrentWordAudio();
    expect(app._wordAudioPlayer.playbackRate).toBe(APP_CONSTANTS.SLOW_SPEECH_RATE);
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });

  test('media load failure falls back to ordinary English TTS once', function() {
    app.speakEnglishWord('apple');
    app._wordAudioPlayer.onerror();

    expect(global.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    expect(global.speechSynthesis.speak.mock.calls[0][0].text).toBe('apple');
  });

  test('autoplay rejection stays silent without starting TTS', function() {
    FakeAudio.rejectPlay = true;
    app.speakEnglishWord('apple');
    return Promise.resolve().then(function() {
      expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
      expect(app._speechSequenceActive).toBe(false);
    });
  });

  test('unrelated speech text does not inherit the current word URL', function() {
    app.speakEnglishWordOnly('banana');
    expect(FakeAudio.instances).toHaveLength(0);
    expect(global.speechSynthesis.speak.mock.calls[0][0].text).toBe('banana');
  });

  test('cancelling speech pauses audio and invalidates stale fallback events', function() {
    app.speakEnglishWord('apple');
    var audio = app._wordAudioPlayer;
    var staleError = audio.onerror;
    app.cancelAllSpeech();
    staleError();

    expect(audio.pause).toHaveBeenCalled();
    expect(global.speechSynthesis.speak).not.toHaveBeenCalled();
  });
});
