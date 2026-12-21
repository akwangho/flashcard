# Grammar Annotation Specification

## Purpose

Defines the optional automatic grammar-role highlighting of English sentences: main verbs, auxiliary verbs, and BE verbs are shown in three distinct colours. Words and phrases remain unannotated.

## Data Models

### Grammar Annotation Setting (`flashcard-settings`)

- `grammarAnnotationEnabled: Boolean` — enables automatic grammar-role highlighting; defaults to `true`.

## Requirements

### Requirement: Optional Automatic Grammar Annotation

The system SHALL provide a general-settings toggle for automatic grammar-role annotation. When enabled, it SHALL colour English main verbs, auxiliary verbs, and BE verbs with three visually distinct colours while preserving the original text. The auxiliary-verb colour SHALL be clearly distinguishable from the default bright-yellow English text. It SHALL annotate complete sentences only; standalone words and phrases SHALL remain plain text.

#### Scenario: Disable annotation

- **WHEN** the user disables grammar annotation
- **THEN** English text is rendered without grammar-role colour spans and no grammar legend is shown.

#### Scenario: Auxiliary colour contrast

- **WHEN** grammar annotation is enabled
- **THEN** auxiliary verbs use a distinct purple colour that is clearly different from the default bright-yellow English text.

#### Scenario: Word or phrase card

- **WHEN** the current card contains a standalone word or phrase rather than a complete sentence
- **THEN** its English text is rendered without grammar-role colour spans and the grammar legend is hidden.

### Requirement: Annotation Timing

The system SHALL withhold annotation colours from English text that appears first and SHALL apply them only when the Chinese translation appears. The final annotation DOM SHALL be prepared before the first English text is shown, so phase 2 changes only the colour state and does not rebuild the sentence or change its line count. When Chinese appears first, English SHALL be rendered with annotation immediately when it appears.

#### Scenario: English first

- **GIVEN** the card shows English before Chinese and grammar annotation is enabled
- **WHEN** only the English side is visible
- **THEN** the English text has no visible grammar-role colours, allowing the learner to identify the verb first
- **AND** the final annotation DOM is already laid out, so the sentence's visible line count does not change later
- **WHEN** the Chinese translation appears
- **THEN** the visible English text changes to annotation colours in place without rebuilding the text DOM.

#### Scenario: Chinese first

- **GIVEN** the card shows Chinese before English and grammar annotation is enabled
- **WHEN** the English side appears
- **THEN** the English text is already annotated when it becomes visible.

### Requirement: Multi-Sentence Annotation

The system SHALL annotate every complete sentence contained in a sentence card. Each sentence SHALL be analysed with its own grammatical context, and annotation ranges SHALL retain their original character positions across sentence boundaries.

#### Scenario: Question and answer card

- **GIVEN** the English text is `Does he have a fever? No, he doesn't. He has a cough.`
- **WHEN** grammar annotation is applied
- **THEN** `Does` and `doesn't` are coloured as auxiliary verbs, while `have` and `has` are coloured as main verbs.

### Requirement: Grammar Role Classification

The system SHALL classify and colour main verbs, auxiliary verbs, and BE verbs separately. Modal, perfect, phrase, and do-support auxiliaries SHALL use the auxiliary category. BE forms SHALL use the BE category when they function as copulas and SHALL use the auxiliary category when they support a progressive or passive verb phrase. Other verbs SHALL use the main-verb category.

Classification SHALL use sentence context so predicate adjectives after BE or linking verbs are not coloured as verbs, sentence-initial and coordinated gerunds functioning as noun phrases are not coloured as main verbs, noun modifiers and reduced participles are not coloured as main verbs, compound-noun heads are not coloured as verbs, and past participles used attributively before nouns are not coloured as verbs. Progressive or passive verb forms SHALL remain verbs.

#### Scenario: Representative sentence

- **WHEN** the English text is `She has eaten.`
- **THEN** `has` is coloured as an auxiliary verb and `eaten` is coloured as a main verb.

#### Scenario: Predicate adjective

- **WHEN** the English text is `I am glad to see you here again.`
- **THEN** `am` is coloured as a BE verb, `see` is coloured as a main verb, and `glad` is not coloured as a verb.

#### Scenario: -ing predicate adjective

- **WHEN** the English text is `Eating natto and coconut is interesting.`
- **THEN** `is` is coloured as a BE verb and `interesting` is not coloured as a verb.
- **WHEN** the English text is `The class is exciting.`
- **THEN** `exciting` remains unannotated rather than being treated as a progressive verb.

#### Scenario: Gerund subject is not a main verb

- **WHEN** the English text is `Eating natto and coconut is interesting.`
- **THEN** `Eating` is not coloured as a verb because the gerund phrase is the subject, while `is` is coloured as a BE verb and `interesting` remains unannotated.
- **WHEN** the English text is `Reading and writing are fun.`
- **THEN** neither coordinated gerund is coloured as a main verb, and `are` is coloured as a BE verb.

#### Scenario: BE auxiliary by function

- **WHEN** the English text is `I am running.`
- **THEN** `am` is coloured as an auxiliary verb and `running` is coloured as a main verb.
- **WHEN** the English text is `The dog was called Tom.`
- **THEN** `was` is coloured as an auxiliary verb and `called` is coloured as a main verb.

#### Scenario: Embedded do-support

- **WHEN** the English text is `What fruit does your mom like?`
- **THEN** `does` is coloured as an auxiliary verb and `like` is coloured as a main verb.

#### Scenario: Noun modifier is not a verb

- **WHEN** the English text is `He doesn't like cold drinks.`
- **THEN** `doesn't` is coloured as an auxiliary verb, `like` is coloured as a main verb, and `drinks` is not coloured as a verb.

#### Scenario: Noun object after an object pronoun

- **WHEN** the English text is `The branch gives us shade.`
- **THEN** `gives` is coloured as a main verb and `shade` is not coloured as a verb because it is the noun object of the double-object structure; the same applies when only a prepositional phrase follows, as in `The tree gives us shade in summer.`
- **WHEN** the pronoun before the candidate word is the subject, as in `I shade my eyes from the sun.` or `They shade us.`
- **THEN** `shade` remains coloured as a main verb.

#### Scenario: Compound noun head

- **WHEN** the English text is `Check the schedule for our video call.`
- **THEN** `Check` is coloured as a main verb and `call` is not coloured as a verb because `video call` is a compound noun.
- **WHEN** the English text is `The tour guide leads a tour in Paris.`
- **THEN** `guide` is not coloured as a verb because `tour guide` is a compound noun, while `leads` is coloured as a main verb.

#### Scenario: Participial adjective before a noun

- **WHEN** the English text is `The night owl bought fried food from a street vendor.`
- **THEN** `bought` is coloured as a main verb and `fried` is not coloured as a verb.
- **WHEN** the English text is `The food was fried.`
- **THEN** `was` is coloured as an auxiliary verb and `fried` is coloured as a main verb.
