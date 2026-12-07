/** Two-step macOS-equivalent volume boost for recordings and TTS. */
var testSetup = require('./setup');
var app;
var originalAudio = global.Audio;
var originalAudioContext = window.AudioContext;
var originalWebkitAudioContext = window.webkitAudioContext;

beforeEach(function() {
  app = testSetup.createApp();
  global.speechSynthesis.speak = jest.fn();
  global.speechSynthesis.getVoices = jest.fn(function() { return []; });
  app.speechSynthesis = global.speechSynthesis;
});

afterEach(function() {
  global.Audio = originalAudio;
  if (originalAudioContext === undefined) delete window.AudioContext;
  else window.AudioContext = originalAudioContext;
  if (originalWebkitAudioContext === undefined) delete window.webkitAudioContext;
  else window.webkitAudioContext = originalWebkitAudioContext;
  jest.restoreAllMocks();
});

test('adds two macOS volume steps to TTS and clamps at the browser maximum', function() {
  expect(APP_CONSTANTS.AUDIO_VOLUME_BOOST).toBe(0.125);
  expect(app.getBoostedSpeechVolume(0.5)).toBe(0.625);
  expect(app.getBoostedSpeechVolume(0.75)).toBe(0.875);
  expect(app.getBoostedSpeechVolume(0.9)).toBe(1);
  expect(app.getBoostedSpeechVolume(1)).toBe(1);
  expect(app.getBoostedSpeechVolume('invalid')).toBe(1);
});

test('English utterances receive the boosted configured volume', function() {
  app.voiceSettings.volume = 0.5;
  app.speakEnglishWordOnly('hello');
  var utterance = global.speechSynthesis.speak.mock.calls[0][0];
  expect(utterance.volume).toBe(0.625);
});

test('routes each media element through a single 1.125 gain node without stacking on replay', function() {
  var source = { connect: jest.fn() };
  var gain = { gain: { value: 1 }, connect: jest.fn() };
  var context = {
    state: 'running',
    destination: {},
    createMediaElementSource: jest.fn(function() { return source; }),
    createGain: jest.fn(function() { return gain; })
  };
  window.AudioContext = jest.fn(function() { return context; });
  var audio = { volume: 0.5 };

  expect(app.applyAudioVolumeBoost(audio)).toBe(true);
  expect(app.applyAudioVolumeBoost(audio)).toBe(true);
  expect(audio.volume).toBe(1);
  expect(audio.crossOrigin).toBe('anonymous');
  expect(gain.gain.value).toBe(1.125);
  expect(window.AudioContext).toHaveBeenCalledTimes(1);
  expect(context.createMediaElementSource).toHaveBeenCalledTimes(1);
  expect(context.createMediaElementSource).toHaveBeenCalledWith(audio);
  expect(context.createGain).toHaveBeenCalledTimes(1);
  expect(source.connect).toHaveBeenCalledWith(gain);
  expect(gain.connect).toHaveBeenCalledWith(context.destination);
});

test('falls back to maximum media volume without Web Audio', function() {
  delete window.AudioContext;
  delete window.webkitAudioContext;
  var audio = { volume: 0.4 };
  expect(app.applyAudioVolumeBoost(audio)).toBe(false);
  expect(audio.volume).toBe(1);
});

test('mastered listening audio avoids a second boost while KK keeps the shared boost', function() {
  global.Audio = jest.fn(function() {
    return {
      src: '', volume: 0.5, playbackRate: 1, defaultPlaybackRate: 1,
      play: jest.fn(function() { return Promise.resolve(); }), pause: jest.fn()
    };
  });
  app.applyAudioVolumeBoost = jest.fn();
  app.playListeningReviewAudio({ sheetName: '聽力1', audioUrl: 'listening.webm' });

  expect(app._listeningAudioPlayer.volume).toBe(1);
  expect(app.applyAudioVolumeBoost).not.toHaveBeenCalled();

  app._kkAudioExt = '.mp3';
  app._playKKAudioClips('m');
  expect(app.applyAudioVolumeBoost).toHaveBeenCalledTimes(1);
  expect(app.applyAudioVolumeBoost).toHaveBeenCalledWith(app._kkAudioPlayer);
});
