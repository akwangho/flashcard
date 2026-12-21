/**
 * Tests for automatic grammar-role annotation.
 * Spec: openspec/specs/grammar-annotation/spec.md
 */

var fs = require('fs');
var path = require('path');
var setup = require('./setup');

describe('grammar annotation', function() {
  var app;

  beforeEach(function() {
    setup.bootstrapApp();
    app = setup.createApp();
  });

  function annotationsFor(text, word) {
    var annotations = app.getGrammarAnnotations(text);
    var matches = [];
    for (var i = 0; i < annotations.length; i++) {
      if (annotations[i].text.toLowerCase() === word.toLowerCase()) {
        matches.push(annotations[i]);
      }
    }
    return matches;
  }

  function annotationFor(text, word) {
    var matches = annotationsFor(text, word);
    return matches.length ? matches[0] : null;
  }

  test('is enabled by default', function() {
    expect(app.settings.grammarAnnotationEnabled).toBe(true);
  });

  test('uses a distinct purple colour for auxiliary verbs', function() {
    var css = fs.readFileSync(
      path.join(__dirname, '..', 'style-flashcard.html'),
      'utf8'
    );

    function grammarColor(className) {
      var match = css.match(new RegExp(
        '\\.' + className + '\\s*\\{[^}]*color:\\s*(#[0-9a-fA-F]{6})'
      ));
      return match ? match[1].toLowerCase() : null;
    }

    var verbColor = grammarColor('grammar-verb');
    var auxiliaryColor = grammarColor('grammar-auxiliary');
    var beColor = grammarColor('grammar-be');

    // 預設英文是亮黃色 (#FFFF00)；助動詞改用高辨識度紫色。
    expect(auxiliaryColor).toBe('#845ef7');
    expect(auxiliaryColor).not.toBe('#ffff00');
    expect(auxiliaryColor).not.toBe(verbColor);
    expect(auxiliaryColor).not.toBe(beColor);
  });

  test('pending annotations keep the normal text colour until phase two', function() {
    var css = fs.readFileSync(
      path.join(__dirname, '..', 'style-flashcard.html'),
      'utf8'
    );

    expect(css).toMatch(/\.word\.grammar-annotation-pending\s+\.grammar-verb/);
    expect(css).toMatch(/\.word\.grammar-annotation-pending\s+\.grammar-auxiliary/);
    expect(css).toMatch(/\.word\.grammar-annotation-pending\s+\.grammar-be/);
    expect(css).toMatch(/\.word\.grammar-annotation-pending[^}]*color:\s*inherit/);
  });

  test('classifies main verbs, auxiliary verbs, and BE verbs separately', function() {
    expect(annotationFor('She has eaten.', 'has').role).toBe('auxiliary');
    expect(annotationFor('She has eaten.', 'eaten').role).toBe('verb');
    expect(annotationFor('They will go.', 'will').role).toBe('auxiliary');
    expect(annotationFor('They will go.', 'go').role).toBe('verb');
    expect(annotationFor('He is a good boy.', 'is').role).toBe('be');
    expect(annotationFor('I am running.', 'am').role).toBe('auxiliary');
    expect(annotationFor('I am running.', 'running').role).toBe('verb');
  });

  test('does not mark predicate adjectives such as glad as verbs', function() {
    var sentence = 'I am glad to see you here again.';
    expect(annotationFor(sentence, 'am').role).toBe('be');
    expect(annotationFor(sentence, 'see').role).toBe('verb');
    expect(annotationFor(sentence, 'glad')).toBeNull();
    expect(annotationFor('I am happy to help.', 'happy')).toBeNull();
    expect(annotationFor('He is ready to go.', 'ready')).toBeNull();
    expect(annotationFor('They are willing to try.', 'willing')).toBeNull();
  });

  test('does not mark -ing predicate adjectives as progressive verbs', function() {
    var sentence = 'Eating natto and coconut is interesting.';
    expect(annotationFor(sentence, 'is').role).toBe('be');
    expect(annotationFor(sentence, 'interesting')).toBeNull();
    expect(annotationFor('Is she interesting?', 'is').role).toBe('be');
    expect(annotationFor('Is she interesting?', 'interesting')).toBeNull();

    expect(annotationFor('The movie was boring.', 'boring')).toBeNull();
    expect(annotationFor('The news is surprising.', 'surprising')).toBeNull();
    expect(annotationFor('The trip was tiring.', 'tiring')).toBeNull();
    expect(annotationFor('The problem is confusing.', 'confusing')).toBeNull();
    expect(annotationFor('The class is exciting.', 'exciting')).toBeNull();
  });

  test('does not mark sentence-initial or coordinated gerund subjects as main verbs', function() {
    var sentence = 'Eating natto and coconut is interesting.';
    expect(annotationFor(sentence, 'Eating')).toBeNull();
    expect(annotationFor(sentence, 'is').role).toBe('be');
    expect(annotationFor(sentence, 'interesting')).toBeNull();

    expect(annotationFor('Reading books is fun.', 'Reading')).toBeNull();
    expect(annotationFor('Reading books is fun.', 'is').role).toBe('be');
    expect(annotationFor('Swimming every day keeps me healthy.', 'Swimming')).toBeNull();
    expect(annotationFor('Swimming every day keeps me healthy.', 'keeps').role).toBe('verb');
    expect(annotationFor('Reading and writing are fun.', 'Reading')).toBeNull();
    expect(annotationFor('Reading and writing are fun.', 'writing')).toBeNull();
    expect(annotationFor('Reading and writing are fun.', 'are').role).toBe('be');
    expect(annotationFor('Flying planes is dangerous.', 'Flying')).toBeNull();
    expect(annotationFor('Running, she won the race.', 'Running')).toBeNull();
    expect(annotationFor('Running, she won the race.', 'won').role).toBe('verb');
  });

  test('keeps progressive and passive participles as verbs', function() {
    expect(annotationFor('I am running.', 'running').role).toBe('verb');
    expect(annotationFor('She is eating dinner.', 'is').role).toBe('auxiliary');
    expect(annotationFor('She is eating dinner.', 'eating').role).toBe('verb');
    expect(annotationFor('The food is eaten.', 'eaten').role).toBe('verb');
    expect(annotationFor('The dog was called Tom.', 'called').role).toBe('verb');
    expect(annotationFor('Was she jogging?', 'was').role).toBe('auxiliary');
    expect(annotationFor('Was she jogging?', 'jogging').role).toBe('verb');
  });

  test('does not mark phrasal-verb particles as verbs', function() {
    expect(annotationFor('I look forward to seeing you.', 'look').role).toBe('verb');
    expect(annotationFor('I look forward to seeing you.', 'forward')).toBeNull();
    expect(annotationFor('Please give up the bag.', 'give').role).toBe('verb');
    expect(annotationFor('Please give up the bag.', 'up')).toBeNull();
  });

  test('recognises do-support and contractions', function() {
    expect(annotationFor('Do you like it?', 'do').role).toBe('auxiliary');
    expect(annotationFor('Do you like it?', 'like').role).toBe('verb');
    expect(annotationFor('Do you really like it?', 'like').role).toBe('verb');
    expect(annotationFor("I've finished.", "I've").role).toBe('auxiliary');
    expect(annotationFor("I've finished.", 'finished').role).toBe('verb');
    expect(annotationFor("I'm happy.", "I'm").role).toBe('be');
  });

  test('distinguishes BE verbs from BE auxiliaries by function', function() {
    expect(annotationFor('I am glad to see you.', 'am').role).toBe('be');
    expect(annotationFor('I am running.', 'am').role).toBe('auxiliary');
    expect(annotationFor('What are you thinking about?', 'are').role).toBe('auxiliary');
    expect(annotationFor('What are you thinking about?', 'thinking').role).toBe('verb');
    expect(annotationFor('She was jogging.', 'was').role).toBe('auxiliary');
    expect(annotationFor('She was jogging.', 'jogging').role).toBe('verb');
    expect(annotationFor('The dog was called Tom.', 'was').role).toBe('auxiliary');
    expect(annotationFor('The animal is stuck in the tree.', 'is').role).toBe('be');
    expect(annotationFor('The animal is stuck in the tree.', 'stuck')).toBeNull();
  });

  test('recognises embedded do-support in wh-questions', function() {
    expect(annotationFor('What fruit does your mom like?', 'does').role).toBe('auxiliary');
    expect(annotationFor('What fruit does your mom like?', 'like').role).toBe('verb');
    expect(annotationFor('How many oranges do you need?', 'do').role).toBe('auxiliary');
    expect(annotationFor('How many oranges do you need?', 'need').role).toBe('verb');

    var twoDos = annotationsFor('What do you do when your hair is dirty?', 'do');
    expect(twoDos.length).toBe(2);
    expect(twoDos[0].role).toBe('auxiliary');
    expect(twoDos[1].role).toBe('verb');
  });

  test('does not mark nouns or adjectives as verbs in noun phrases', function() {
    expect(annotationFor("He doesn't like cold drinks.", 'drinks')).toBeNull();
    expect(annotationFor('We need enough books.', 'books')).toBeNull();
    expect(annotationFor("I'm going to buy this Christmas tree.", 'Christmas')).toBeNull();
    expect(annotationFor('What summer plans do you have?', 'plans')).toBeNull();
    expect(annotationFor('I can make a plane with blocks.', 'blocks')).toBeNull();
    expect(annotationFor("The more you speak, the better you'll get.", 'better')).toBeNull();
    expect(annotationFor('I got nothing to do.', 'do')).toBeNull();
    expect(annotationFor("Let's meet at the floating market.", 'market')).toBeNull();
    expect(annotationFor('We found a flea during the treasure hunt.', 'hunt')).toBeNull();
    expect(annotationFor('Is the tide low enough for the firework show?', 'show')).toBeNull();
    expect(annotationFor('We rent shared bikes to get around.', 'shared')).toBeNull();
    expect(annotationFor('We rent shared bikes to get around.', 'bikes')).toBeNull();
    expect(annotationFor('There is a well-known symbol here.', 'known')).toBeNull();
    expect(annotationFor("I can't wait to go whale watching.", 'watching')).toBeNull();
    expect(annotationFor('All my teammates are cool.', 'all')).toBeNull();
    expect(annotationFor('Soon, the cat left the barn.', 'soon')).toBeNull();
    expect(annotationFor('Nice shot.', 'shot')).toBeNull();
    expect(annotationFor('The branch gives us shade.', 'shade')).toBeNull();
    expect(annotationFor('The branch gives us shade.', 'gives').role).toBe('verb');
    expect(annotationFor('The branch gives us shade.', 'branch')).toBeNull();
    expect(annotationFor('The tree gives us shade in summer.', 'shade')).toBeNull();
    expect(annotationFor('There are many items made of bamboo.', 'made')).toBeNull();
    expect(annotationFor('Computers connect us in a way called the Internet.', 'called')).toBeNull();
  });

  test('keeps real verb uses of shade after pronoun subjects', function() {
    expect(annotationFor('I shade my eyes from the sun.', 'shade').role).toBe('verb');
    expect(annotationFor('They shade us.', 'shade').role).toBe('verb');
  });

  test('treats compound noun heads as nouns instead of verbs', function() {
    var sentence = 'Check the schedule for our video call.';
    expect(annotationFor(sentence, 'Check').role).toBe('verb');
    expect(annotationFor(sentence, 'call')).toBeNull();

    expect(annotationFor('The video call starts at noon.', 'call')).toBeNull();
    expect(annotationFor('We made a phone call yesterday.', 'call')).toBeNull();
    expect(annotationFor('I watched our video call recording.', 'call')).toBeNull();
    expect(annotationFor('Our very important video call starts at noon.', 'call')).toBeNull();

    var tourSentence = 'The tour guide leads a tour in Paris.';
    expect(annotationFor(tourSentence, 'guide')).toBeNull();
    expect(annotationFor(tourSentence, 'leads').role).toBe('verb');

    // 真正的動詞用法不受複合名詞規則影響。
    expect(annotationFor('Call the doctor tomorrow.', 'Call').role).toBe('verb');
    expect(annotationFor('They guide visitors through Paris.', 'guide').role).toBe('verb');
  });

  test('does not mark participial adjectives before nouns as verbs', function() {
    var sentence = 'The night owl bought fried food from a street vendor.';
    expect(annotationFor(sentence, 'bought').role).toBe('verb');
    expect(annotationFor(sentence, 'fried')).toBeNull();

    expect(annotationFor('She bought baked goods.', 'baked')).toBeNull();
    expect(annotationFor('The owl bought freshly fried food.', 'fried')).toBeNull();
    expect(annotationFor('The fried food was delicious.', 'fried')).toBeNull();
    expect(annotationFor('The report mentioned written instructions.', 'written')).toBeNull();

    // 有限動詞、被動式與助動詞結構必須保留動詞角色。
    expect(annotationFor('She cooked dinner.', 'cooked').role).toBe('verb');
    expect(annotationFor('They have cooked food.', 'cooked').role).toBe('verb');
    expect(annotationFor('The food was fried.', 'fried').role).toBe('verb');
    expect(annotationFor('They bought and fried food.', 'fried').role).toBe('verb');
  });

  test('recognises a main verb that compromise labels as a noun', function() {
    expect(annotationFor('Computers connect us in a way called the Internet.', 'connect').role).toBe('verb');
  });

  test('recognises imperative and quoted verbs', function() {
    expect(annotationFor('Mark the new landmark.', 'Mark').role).toBe('verb');
    expect(annotationFor('Circle the word "soccer".', 'Circle').role).toBe('verb');
    expect(annotationFor('Slice the fresh basil.', 'Slice').role).toBe('verb');
    expect(annotationFor('The clerk says, "Welcome!"', 'Welcome').role).toBe('verb');
    expect(annotationFor('The lazy animal let the hammer slip.', 'let').role).toBe('verb');
  });

  test('recognises verbs that compromise labels as prepositions', function() {
    expect(annotationFor('I like to ride my bicycle.', 'like').role).toBe('verb');
    expect(annotationFor('What would you like to eat?', 'like').role).toBe('verb');
    expect(annotationFor('What was the weather like when she came?', 'like')).toBeNull();
  });

  test('annotates every sentence in a multi-sentence card', function() {
    var sentence = 'Does he have a fever? No, he doesn\'t. He has a cough.';
    var annotations = app.getGrammarAnnotations(sentence);
    var roles = {};
    for (var i = 0; i < annotations.length; i++) {
      roles[annotations[i].text.toLowerCase()] = annotations[i].role;
      expect(sentence.substring(annotations[i].start, annotations[i].end)).toBe(annotations[i].text);
    }

    expect(roles.does).toBe('auxiliary');
    expect(roles.have).toBe('verb');
    expect(roles["doesn't"]).toBe('auxiliary');
    expect(roles.has).toBe('verb');
    expect(annotations.length).toBe(4);

    var element = document.getElementById('english-word');
    app.renderGrammarAnnotations(element, sentence);
    expect(element.textContent).toBe(sentence);
    expect(element.querySelectorAll('.grammar-auxiliary').length).toBe(2);
    expect(element.querySelectorAll('.grammar-verb').length).toBe(2);
  });

  test('keeps sentence contexts separate in multi-sentence cards', function() {
    var sentence = 'He goes home. She comes back.';
    var annotations = app.getGrammarAnnotations(sentence);
    var verbs = [];
    for (var i = 0; i < annotations.length; i++) {
      if (annotations[i].role === 'verb') verbs.push(annotations[i].text);
    }
    expect(verbs).toEqual(['goes', 'comes']);
  });

  test('renders coloured spans without changing the visible text', function() {
    var element = document.getElementById('english-word');
    app.renderGrammarAnnotations(element, 'She has eaten.');

    expect(element.textContent).toBe('She has eaten.');
    expect(element.querySelectorAll('.grammar-auxiliary').length).toBe(1);
    expect(element.querySelectorAll('.grammar-verb').length).toBe(1);
    expect(element.querySelector('.grammar-auxiliary').textContent).toBe('has');
    expect(element.querySelector('.grammar-verb').textContent).toBe('eaten');
  });

  test('does not annotate when the setting is disabled', function() {
    var element = document.getElementById('english-word');
    app.settings.grammarAnnotationEnabled = false;
    app.setGrammarAnnotatedText(element, 'She has eaten.');

    expect(element.textContent).toBe('She has eaten.');
    expect(element.querySelectorAll('.grammar-verb, .grammar-auxiliary, .grammar-be').length).toBe(0);
  });

  test('annotates sentences only, not words or phrases', function() {
    var element = document.getElementById('english-word');

    app.setGrammarAnnotatedText(element, 'run');
    expect(element.querySelectorAll('.grammar-verb, .grammar-auxiliary, .grammar-be').length).toBe(0);

    app.setGrammarAnnotatedText(element, 'run quickly');
    expect(element.querySelectorAll('.grammar-verb, .grammar-auxiliary, .grammar-be').length).toBe(0);

    app.setGrammarAnnotatedText(element, 'I run.');
    expect(element.querySelectorAll('.grammar-verb').length).toBe(1);
    expect(element.querySelector('.grammar-verb').textContent).toBe('run');
  });

  test('shows the legend only for the current sentence', function() {
    var legend = document.getElementById('grammar-legend');
    app.currentWords = [{ english: 'run', chinese: '跑' }];
    app.currentIndex = 0;
    app.updateGrammarLegendVisibility();
    expect(legend.classList.contains('show')).toBe(false);

    app.currentWords = [{ english: 'I run.', chinese: '我跑。' }];
    app.updateGrammarLegendVisibility();
    expect(legend.classList.contains('show')).toBe(true);
  });

  test('saves the setting and updates the legend', function() {
    var toggle = document.getElementById('grammar-annotation-setting');
    var legend = document.getElementById('grammar-legend');
    toggle.checked = false;
    app.redisplayCurrentWord = jest.fn();

    app.saveSettingsAndClose();

    expect(app.settings.grammarAnnotationEnabled).toBe(false);
    expect(JSON.parse(localStorage.getItem(APP_CONSTANTS.STORAGE_KEYS.SETTINGS)).grammarAnnotationEnabled).toBe(false);
    expect(legend.classList.contains('show')).toBe(false);
    expect(app.redisplayCurrentWord).toHaveBeenCalled();
  });

  test('English-first prepares stable annotation DOM before Chinese is revealed', function() {
    var word = { english: 'She has eaten.', chinese: '她吃過了。' };
    var englishElement = document.getElementById('english-word');
    var chineseElement = document.getElementById('chinese-word');

    app.settings.displayMode = 'english-first';
    app.currentWords = [word];
    app.currentIndex = 0;
    app.prepareGrammarAnnotatedText(englishElement, word.english);

    // 最終 DOM 在 Phase 1 已建立，但角色色暫不顯示；文字外觀仍是普通英文。
    expect(englishElement.querySelectorAll('.grammar-auxiliary').length).toBe(1);
    expect(englishElement.querySelectorAll('.grammar-verb').length).toBe(1);
    expect(englishElement.classList.contains('grammar-annotation-pending')).toBe(true);
    var preparedHtml = englishElement.innerHTML;

    app._revealSecondPart(word);

    expect(chineseElement.textContent).toBe('她吃過了。');
    expect(englishElement.querySelectorAll('.grammar-auxiliary').length).toBe(1);
    expect(englishElement.querySelectorAll('.grammar-verb').length).toBe(1);
    expect(englishElement.classList.contains('grammar-annotation-pending')).toBe(false);
    // Phase 2 只切換顏色 class，不替換文字節點，因此瀏覽器不會重新換行。
    expect(englishElement.innerHTML).toBe(preparedHtml);
  });

  test('Chinese-first English is annotated immediately when it appears', function() {
    var word = { english: 'She has eaten.', chinese: '她吃過了。' };
    var englishElement = document.getElementById('english-word');
    var chineseElement = document.getElementById('chinese-word');

    app.settings.displayMode = 'chinese-first';
    app.currentWords = [word];
    app.currentIndex = 0;
    app.setCardText(englishElement, word.chinese);

    app._revealSecondPart(word);

    expect(chineseElement.textContent).toBe('She has eaten.');
    expect(chineseElement.querySelectorAll('.grammar-auxiliary').length).toBe(1);
    expect(chineseElement.querySelectorAll('.grammar-verb').length).toBe(1);
  });
});
