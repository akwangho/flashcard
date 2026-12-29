/** Interactive real-audio listening segments, waveform dragging, and shortcuts. */
const setup = require('./setup');

function makeListening(id = 1) {
  return {
    id,
    english: 'A longer listening sentence ' + id,
    chinese: '較長的聽力句子',
    audioUrl: 'https://example.com/' + id + '.webm',
    sheetName: '聽力1'
  };
}

function keyEvent(code) {
  const letters = { KeyZ: 'z', KeyX: 'x', KeyC: 'c', KeyV: 'v', KeyF: 'f' };
  const key = letters[code] || code.replace('Digit', '').replace('Numpad', '');
  return new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true });
}

describe('listening review segments', () => {
  let app;
  let word;
  let audio;
  let originalAudio;
  let originalFetch;
  let originalAudioContext;
  let originalWebkitAudioContext;

  beforeEach(() => {
    document.body.innerHTML = '';
    setup.createDOMElements();
    setup.setupMocks();
    app = setup.createApp();
    word = makeListening();
    app.currentWords = [word];
    app.currentIndex = 0;
    app._drawListeningWaveform = jest.fn();
    app._loadListeningReviewWaveform = jest.fn().mockResolvedValue(null);
    audio = {
      src: '',
      duration: 12.345,
      currentTime: 0,
      playbackRate: 1,
      defaultPlaybackRate: 1,
      volume: 1,
      paused: true,
      ended: false,
      play: jest.fn(function() {
        this.paused = false;
        this.ended = false;
        return Promise.resolve();
      }),
      pause: jest.fn(function() { this.paused = true; }),
      onerror: null,
      onended: null,
      onplaying: null,
      onpause: null,
      onloadedmetadata: null,
      ontimeupdate: null
    };
    originalAudio = global.Audio;
    originalFetch = global.fetch;
    originalAudioContext = window.AudioContext;
    originalWebkitAudioContext = window.webkitAudioContext;
    global.Audio = jest.fn(() => audio);
    app._listeningAudioPlayer = audio;
  });

  afterEach(() => {
    if (app._keyboardKeyHandler) document.removeEventListener('keydown', app._keyboardKeyHandler);
    app.stopListeningReviewAudio();
    global.Audio = originalAudio;
    global.fetch = originalFetch;
    window.AudioContext = originalAudioContext;
    window.webkitAudioContext = originalWebkitAudioContext;
    jest.restoreAllMocks();
  });

  function addAt(time) {
    audio.currentTime = time;
    return app.addListeningReviewSegment();
  }

  function waveformWithValley(seconds) {
    const envelope = Array(101).fill(0.9);
    envelope[Math.round(seconds * 10)] = 0.02;
    return { envelope, envelopeStep: 0.1, duration: 10 };
  }

  test('first F shows the compact clear-only panel, one boundary, and regions 1 and 2', () => {
    expect(addAt(5.25)).toBe(true);

    expect(app._listeningSegments).toEqual([5.25]);
    expect(document.getElementById('listening-segment-panel').style.display).toBe('block');
    expect(document.getElementById('listening-segment-panel').getAttribute('aria-hidden')).toBe('false');
    expect(document.getElementById('listening-segment-duration')).toBeNull();
    expect(document.getElementById('listening-segment-count')).toBeNull();
    expect(document.querySelector('#listening-segment-panel .listening-segment-header').textContent.trim()).toBe('✕ 清除');
    expect(document.querySelectorAll('.listening-segment-region')).toHaveLength(2);
    expect(document.querySelectorAll('.listening-segment-number')[0].textContent).toBe('Z');
    expect(document.querySelectorAll('.listening-segment-number')[1].textContent).toBe('X');
    expect(document.querySelectorAll('.listening-segment-marker')).toHaveLength(1);
    expect(app._loadListeningReviewWaveform).toHaveBeenCalledWith(word);
  });

  test('boundaries are sorted and renumbered, with at most nine segments', () => {
    addAt(8);
    addAt(3);
    addAt(6);
    expect(app._listeningSegments).toEqual([3, 6, 8]);
    expect(document.querySelectorAll('.listening-segment-region')).toHaveLength(4);

    app.clearListeningReviewSegments();
    for (let time = 1; time <= 8; time++) expect(addAt(time)).toBe(true);
    expect(app._listeningSegments).toHaveLength(8);
    expect(document.querySelectorAll('.listening-segment-region')).toHaveLength(9);
    expect(addAt(10)).toBe(false);
    expect(app._listeningSegments).toHaveLength(8);
    expect(document.getElementById('listening-segment-status')).toBeNull();
  });

  test('duplicate and edge boundaries do not create zero-length segments', () => {
    expect(addAt(0.05)).toBe(false);
    expect(addAt(12.3)).toBe(false);
    expect(addAt(5)).toBe(true);
    expect(addAt(5.05)).toBe(false);
    expect(app._listeningSegments).toEqual([5]);
  });

  test('number shortcut plays only that segment at the selected slow rate and stops at its end', () => {
    addAt(4);
    addAt(8);
    app._listeningPlaybackRate = APP_CONSTANTS.LISTENING_REVIEW_RATES.LARGE_TURTLE;

    expect(app.playListeningReviewSegment(2)).toBe(true);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(4);
    expect(audio.playbackRate).toBe(0.5);
    expect(app._listeningPlaybackRate).toBe(0.5);
    expect(app._listeningActiveSegment).toMatchObject({ index: 2, start: 4, end: 8 });
    expect(document.querySelector('.listening-segment-region.selected').dataset.segment).toBe('2');

    audio.currentTime = 8;
    audio.ontimeupdate();
    expect(audio.pause).toHaveBeenCalledTimes(2); // 重播前停止一次，段尾再停止一次
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(app._listeningActiveSegment).toBeNull();
    expect(app._listeningSelectedSegment).toBe(2);
  });

  test('first and last segments include the recording endpoints and invalid numbers do nothing', () => {
    addAt(4);
    app.playListeningReviewSegment(1);
    expect(app._listeningActiveSegment).toMatchObject({ index: 1, start: 0, end: 4 });
    app.playListeningReviewSegment(2);
    expect(app._listeningActiveSegment).toMatchObject({ index: 2, start: 4, end: 12.345 });
    const generation = app._listeningAudioGeneration;
    const plays = audio.play.mock.calls.length;
    expect(app.playListeningReviewSegment(3)).toBe(false);
    expect(app._listeningAudioGeneration).toBe(generation);
    expect(audio.play).toHaveBeenCalledTimes(plays);
  });

  test('whole-audio replay clears segment selection but retains boundaries', () => {
    addAt(4);
    app.playListeningReviewSegment(2);
    app.replayCurrentWordAudio();
    expect(app._listeningSelectedSegment).toBe(0);
    expect(app._listeningActiveSegment).toBeNull();
    expect(app._listeningSegments).toEqual([4]);
    expect(audio.currentTime).toBe(0);
  });

  test('listening F adds a segment, outside listening F still toggles fullscreen', () => {
    app._closeTopmostModal = () => false;
    app._anyModalOpen = () => false;
    app.setupKeyboardListeners();
    app.playListeningReviewAudio(word);
    audio.currentTime = 5;
    document.dispatchEvent(keyEvent('KeyF'));
    expect(app._listeningSegments).toEqual([5]);

    const segmentSpy = jest.spyOn(app, 'playListeningReviewSegment').mockImplementation(() => true);
    document.dispatchEvent(keyEvent('KeyX'));
    expect(segmentSpy).toHaveBeenCalledWith(2);
    document.dispatchEvent(keyEvent('KeyZ'));
    expect(segmentSpy).toHaveBeenCalledWith(1);
    document.dispatchEvent(keyEvent('KeyA'));
    document.dispatchEvent(keyEvent('KeyE'));
    document.dispatchEvent(keyEvent('Digit2'));
    document.dispatchEvent(keyEvent('Numpad1'));
    expect(segmentSpy).toHaveBeenCalledTimes(2);

    app.currentWords = [{ english: 'ordinary', chinese: '一般', sheetName: 'Vocabulary' }];
    const fullscreenSpy = jest.spyOn(app, 'toggleFullscreen').mockImplementation(() => {});
    document.dispatchEvent(keyEvent('KeyF'));
    expect(fullscreenSpy).toHaveBeenCalledTimes(1);
  });

  test('nearby low-energy valleys attract a dragged boundary', () => {
    app._listeningSegments = [5];
    app._listeningSegmentDuration = 10;
    audio.duration = 10;
    app._listeningWaveformData = {
      envelope: Array.from({ length: 101 }, (_, index) => index >= 47 && index <= 53 ? 0.05 : 0.9),
      envelopeStep: 0.1
    };
    const result = app._updateListeningSegmentBoundary(0, 4.96, true);
    expect(result.snapped).toBe(true);
    expect(result.time).toBeCloseTo(5, 5);
  });

  test('uniform loud audio does not snap and Shift permits precise dragging', () => {
    app._listeningSegments = [5];
    app._listeningSegmentDuration = 10;
    audio.duration = 10;
    app._listeningWaveformData = { envelope: Array(101).fill(1), envelopeStep: 0.1 };
    expect(app._updateListeningSegmentBoundary(0, 5.07, true).time).toBeCloseTo(5.07, 5);

    app._listeningWaveformData.envelope = Array.from({ length: 101 }, (_, index) => index === 50 ? 0 : 1);
    const track = document.getElementById('listening-segment-track');
    jest.spyOn(track, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 1000 });
    const event = { pointerId: 7, clientX: 494, shiftKey: true, preventDefault: jest.fn(), stopPropagation: jest.fn() };
    app._startListeningSegmentDrag(0, event);
    expect(app._listeningSegments[0]).toBeCloseTo(4.94, 5);
    expect(app._listeningSegmentDrag.snapped).toBe(false);
    app._endListeningSegmentDrag(event);
    expect(document.getElementById('listening-segment-panel').classList.contains('dragging')).toBe(false);
  });

  test('dragging clamps between neighbouring boundaries and exposes the waveform', () => {
    app._listeningSegments = [3, 6];
    app._listeningSegmentDuration = 10;
    audio.duration = 10;
    app._listeningSegmentPanelRequested = true;
    expect(app._updateListeningSegmentBoundary(0, -5, false).time).toBe(0.12);
    expect(app._updateListeningSegmentBoundary(0, 20, false).time).toBe(5.88);
    expect(app._listeningSegments[1]).toBe(6);

    const panel = document.getElementById('listening-segment-panel');
    const event = { pointerId: 1, clientX: 0, shiftKey: false, preventDefault: jest.fn(), stopPropagation: jest.fn() };
    app._startListeningSegmentDrag(0, event);
    expect(panel.classList.contains('dragging')).toBe(true);
    app._endListeningSegmentDrag(event);
    expect(panel.classList.contains('dragging')).toBe(false);
  });

  test('playhead disappears while dragging and stays hidden after release when paused', () => {
    addAt(3);
    app._setupListeningSegmentListeners();
    const marker = document.querySelector('.listening-segment-marker');
    const playhead = document.getElementById('listening-segment-playhead');
    const track = document.getElementById('listening-segment-track');
    jest.spyOn(track, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 1000 });
    audio.paused = false;
    audio.currentTime = 6;
    app._updateListeningPlaybackPosition();
    expect(playhead.style.display).toBe('');

    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: 250 });
    marker.dispatchEvent(down);
    expect(playhead.style.display).toBe('none');

    audio.paused = true;
    track.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: 600 }));
    expect(playhead.style.display).toBe('none');
    app._updateListeningPlaybackPosition();
    expect(playhead.style.display).toBe('none');

    audio.paused = false;
    app._updateListeningPlaybackPosition();
    expect(playhead.style.display).toBe('');
  });

  test('marker arrow keys retain focus after each precise adjustment', () => {
    addAt(3);
    addAt(6);
    app._setupListeningSegmentListeners();
    let marker = document.querySelector('.listening-segment-marker');
    marker.focus();
    marker.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', key: 'ArrowLeft', bubbles: true, cancelable: true }));
    expect(app._listeningSegments[0]).toBeCloseTo(2.98, 5);
    expect(document.activeElement.dataset.markerIndex).toBe('0');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(app._listeningSegments[0]).toBeCloseTo(3, 5);
    expect(document.activeElement.dataset.markerIndex).toBe('0');
  });


  test('speed controls replay the last clicked segment at the newly selected rate', () => {
    addAt(4);
    addAt(8);
    app.setupListeningReviewListeners();
    app.playListeningReviewSegment(2);
    expect(app._listeningSelectedSegment).toBe(2);
    audio.play.mockClear();

    document.getElementById('listening-review-turtle-large').click();
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(4);
    expect(audio.playbackRate).toBe(0.5);
    expect(app._listeningActiveSegment).toMatchObject({ index: 2, start: 4, end: 8 });
    expect(app._listeningSelectedSegment).toBe(2);

    document.getElementById('listening-review-speaker').click();
    expect(audio.currentTime).toBe(4);
    expect(audio.playbackRate).toBe(1);
    expect(app._listeningActiveSegment).toMatchObject({ index: 2, start: 4, end: 8 });
    expect(app._listeningSelectedSegment).toBe(2);
  });

  test('clicking the segment panel frame outside the waveform plays the full recording', () => {
    addAt(4);
    addAt(8);
    app.setupListeningReviewListeners();
    app._listeningPlaybackRate = APP_CONSTANTS.LISTENING_REVIEW_RATES.MEDIUM_TURTLE;
    app.playListeningReviewSegment(2);
    audio.play.mockClear();

    var header = document.querySelector('#listening-segment-panel .listening-segment-header');
    header.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(0);
    expect(audio.playbackRate).toBe(0.675);
    expect(app._listeningActiveSegment).toBeNull();
    expect(app._listeningSelectedSegment).toBe(0);

    document.getElementById('listening-review-turtle-large').click();
    expect(audio.currentTime).toBe(0);
    expect(audio.playbackRate).toBe(0.5);
    expect(app._listeningActiveSegment).toBeNull();
  });

  test('region clicks still play only that segment and clear still clears without playing', () => {
    addAt(4);
    addAt(8);
    app.setupListeningReviewListeners();
    audio.play.mockClear();

    document.querySelector('.listening-segment-region[data-segment="2"]').click();
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(4);
    expect(app._listeningActiveSegment).toMatchObject({ index: 2, start: 4, end: 8 });

    audio.play.mockClear();
    document.getElementById('listening-segment-clear').click();
    expect(audio.play).not.toHaveBeenCalled();
    expect(app._listeningSegments).toEqual([]);
  });

  test('automatic halfway replay preserves the last clicked segment for speed controls', () => {
    addAt(4);
    addAt(8);
    app.setupListeningReviewListeners();
    app.playListeningReviewSegment(2);
    audio.paused = true;
    audio.ended = true;

    app.playListeningReviewAudioAtHalfway(word);
    expect(audio.playbackRate).toBe(1);
    expect(app._listeningSelectedSegment).toBe(2);

    document.getElementById('listening-review-turtle-large').click();
    expect(audio.currentTime).toBe(4);
    expect(audio.playbackRate).toBe(0.5);
    expect(app._listeningActiveSegment).toMatchObject({ index: 2, start: 4, end: 8 });
  });

  test('F snaps immediately to the nearest valley even beyond the drag radius', () => {
    audio.duration = 10;
    app._listeningSegmentDuration = 10;
    app._listeningWaveformData = waveformWithValley(2);

    expect(addAt(2.5)).toBe(true);
    expect(app._listeningSegments).toEqual([2]);
    expect(app._loadListeningReviewWaveform).not.toHaveBeenCalled();
  });

  test('F applies a pending waveform snap when analysis finishes', async () => {
    audio.duration = 10;
    app._listeningSegmentDuration = 10;
    const analyzed = waveformWithValley(2);
    app._loadListeningReviewWaveform = jest.fn().mockImplementation(() => Promise.resolve(analyzed).then(data => {
      app._listeningWaveformData = data;
      return data;
    }));

    expect(addAt(2.5)).toBe(true);
    expect(app._listeningSegments).toEqual([2.5]);
    await Promise.resolve();
    await Promise.resolve();
    expect(app._listeningSegments).toEqual([2]);
  });

  test('pending F snap never overwrites a manual drag or recreates a deleted marker', async () => {
    audio.duration = 10;
    app._listeningSegmentDuration = 10;
    const analyzed = waveformWithValley(2);
    let finishAnalysis;
    app._loadListeningReviewWaveform = jest.fn().mockImplementation(() => new Promise(resolve => {
      finishAnalysis = () => {
        app._listeningWaveformData = analyzed;
        resolve(analyzed);
      };
    }));

    addAt(2.5);
    app._updateListeningSegmentBoundary(0, 4, false);
    finishAnalysis();
    await Promise.resolve();
    expect(app._listeningSegments).toEqual([4]);

    app._listeningWaveformData = null;
    audio.paused = false;
    addAt(6.5);
    app.deleteListeningReviewSegment(1);
    finishAnalysis();
    await Promise.resolve();
    expect(app._listeningSegments).toEqual([4]);
  });

  test('right-click Delete removes only the chosen marker and renumbers regions', () => {
    addAt(3);
    addAt(6);
    app._setupListeningSegmentListeners();
    audio.paused = false;
    const panel = document.getElementById('listening-segment-panel');
    const flashcard = document.getElementById('flashcard');
    flashcard.appendChild(panel);
    const cardClick = jest.fn();
    flashcard.addEventListener('click', cardClick);

    document.querySelector('.listening-segment-marker').dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, button: 2, clientX: 100, clientY: 50
    }));
    const menu = document.getElementById('listening-segment-context-menu');
    expect(menu.style.display).toBe('block');
    expect(app._listeningSegmentMenuIndex).toBe(0);

    document.getElementById('listening-segment-delete').click();
    expect(app._listeningSegments).toEqual([6]);
    expect(document.querySelectorAll('.listening-segment-region')).toHaveLength(2);
    expect(document.querySelectorAll('.listening-segment-number')[0].textContent).toBe('Z');
    expect(document.querySelectorAll('.listening-segment-number')[1].textContent).toBe('X');
    expect(menu.style.display).toBe('none');
    expect(audio.pause).toHaveBeenCalledTimes(1);
    expect(cardClick).not.toHaveBeenCalled();
  });

  test('right-button pointerdown on a divider opens the delete menu instead of dragging', () => {
    addAt(3);
    app._setupListeningSegmentListeners();
    const marker = document.querySelector('.listening-segment-marker');
    const dragSpy = jest.spyOn(app, '_startListeningSegmentDrag');
    const pointerdown = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, clientX: 100, clientY: 50 });
    marker.dispatchEvent(pointerdown);
    expect(dragSpy).not.toHaveBeenCalled();
    expect(app._listeningSegmentDrag).toBeNull();
    expect(pointerdown.defaultPrevented).toBe(false);

    marker.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 100, clientY: 50 }));
    const menu = document.getElementById('listening-segment-context-menu');
    expect(menu.style.display).toBe('block');
    expect(app._listeningSegmentMenuIndex).toBe(0);
    document.getElementById('listening-segment-delete').click();
    expect(app._listeningSegments).toEqual([]);
  });

  test('context menu closes outside and on Escape, and deleting the last marker hides the panel', () => {
    addAt(3);
    app._setupListeningSegmentListeners();
    const marker = document.querySelector('.listening-segment-marker');
    const menu = document.getElementById('listening-segment-context-menu');
    const deleteButton = document.getElementById('listening-segment-delete');

    app._openListeningSegmentContextMenu(0, { clientX: 10, clientY: 10, preventDefault: jest.fn(), stopPropagation: jest.fn() });
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu.style.display).toBe('none');

    marker.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    expect(menu.style.display).toBe('block');
    deleteButton.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true }));
    expect(menu.style.display).toBe('none');

    app.deleteListeningReviewSegment(0);
    expect(app._listeningSegments).toEqual([]);
    expect(document.getElementById('listening-segment-panel').style.display).toBe('none');
  });

  test('display starts waveform analysis before the first F', () => {
    app._setDisplayTimer = jest.fn();
    app.startProgressBar = jest.fn();
    app._displayListeningReviewWord(word);
    expect(app._loadListeningReviewWaveform).toHaveBeenCalledWith(word);
    expect(app._listeningSegmentPanelRequested).toBe(false);
  });

  test('PCM analysis returns normalized display peaks and a 20ms energy envelope', () => {
    const samples = new Float32Array(200);
    for (let index = 0; index < samples.length; index++) samples[index] = index < 100 ? 0.5 : -1;
    const result = app._buildListeningWaveformData({
      duration: 0.2,
      sampleRate: 1000,
      getChannelData: () => samples
    });
    expect(result.duration).toBe(0.2);
    expect(result.envelopeStep).toBe(0.02);
    expect(result.envelope).toHaveLength(10);
    expect(Math.max(...result.peaks)).toBe(1);
    expect(Math.max(...result.envelope)).toBe(1);
    expect(result.envelope[0]).toBeCloseTo(0.5, 5);
  });

  test('waveform analysis falls back from WebM to M4A and caches only compact data', async () => {
    const analyzed = { peaks: [0.2, 1], envelope: [0.2, 1], envelopeStep: 0.02, duration: 12.345 };
    const response = { ok: true, arrayBuffer: jest.fn().mockResolvedValue(new ArrayBuffer(8)) };
    global.fetch = jest.fn().mockResolvedValue(response);
    const decodeAudioData = jest.fn()
      .mockRejectedValueOnce(new Error('WebM decode unsupported'))
      .mockResolvedValueOnce({ duration: 12.345 });
    window.AudioContext = jest.fn(() => ({
      decodeAudioData,
      close: jest.fn().mockResolvedValue(undefined)
    }));
    app._listeningSegmentWord = word;
    app._buildListeningWaveformData = jest.fn().mockReturnValue(analyzed);

    const result = await FlashcardApp.prototype._loadListeningReviewWaveform.call(app, word);
    expect(result).toBe(analyzed);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch.mock.calls[0][0]).toContain('1.webm');
    expect(global.fetch.mock.calls[1][0]).toContain('1.m4a');
    expect(app._listeningWaveformCache[word.audioUrl]).toBe(analyzed);
    expect(app._listeningWaveformData).toBe(analyzed);
  });

  test('waveform API degradation preserves segment controls', async () => {
    window.AudioContext = undefined;
    window.webkitAudioContext = undefined;
    global.fetch = jest.fn();
    app._listeningSegmentWord = word;
    const result = await FlashcardApp.prototype._loadListeningReviewWaveform.call(app, word);
    expect(result).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(addAt(4)).toBe(true);
    expect(document.querySelectorAll('.listening-segment-region')).toHaveLength(2);
  });

  test('clear action and new cards reset current segment state', () => {
    addAt(4);
    app.clearListeningReviewSegments();
    expect(app._listeningSegments).toEqual([]);
    expect(app._listeningSegmentPanelRequested).toBe(false);
    expect(document.getElementById('listening-segment-panel').style.display).toBe('none');

    app._listeningAudioPlayer = audio;
    audio.duration = 12.345;
    addAt(5);
    app.currentWords.push(makeListening(2));
    app.currentIndex = 1;
    app._setDisplayTimer = jest.fn();
    app.startProgressBar = jest.fn();
    app._displayListeningReviewWord(app.currentWords[1]);
    expect(app._listeningSegments).toEqual([]);
    expect(app._listeningSegmentWord).toBeNull();
    expect(document.querySelectorAll('.listening-segment-region')).toHaveLength(0);
  });
});
