import type { LucideIcon } from 'lucide-react';
import {
  CircleHelp, Hourglass, Layers, LetterText, Library, NotebookText, SpellCheck,
} from 'lucide-react';

/** Grammar section catalog — the sidebar sub-menu, /grammar/:topic routes and
 *  the chapter reader all derive from this one list; adding a topic or a
 *  chapter here adds it everywhere. Mirrors grammer.md (7 parts, 92 chapters). */

export interface GrammarChapter {
  /** URL slug, unique within its topic. */
  id: string;
  /** 1-based chapter number within the part. */
  number: number;
  /** German chapter title. */
  de: string;
  /** English title (grammer.md's naming; Bengali arrives with the content). */
  en: string;
}

export interface GrammarTopic {
  /** URL slug and i18n key suffix (grammar.topic.<id>). */
  id: string;
  /** English fallback label. */
  label: string;
  icon: LucideIcon;
  chapters: GrammarChapter[];
}

export const GRAMMAR_TOPICS: GrammarTopic[] = [
  {
    id: 'basic-foundation',
    label: 'Basic Foundation',
    icon: Layers,
    chapters: [
      { number: 1, id: 'german-alphabet', de: 'Das Alphabet', en: 'German Alphabet' },
      { number: 2, id: 'german-pronunciation', de: 'Aussprache', en: 'German Pronunciation' },
      { number: 3, id: 'nouns', de: 'Das Nomen / Substantiv', en: 'Nouns' },
      { number: 4, id: 'pronouns', de: 'Das Pronomen', en: 'Pronouns' },
      { number: 5, id: 'verbs', de: 'Das Verb', en: 'Verbs' },
      { number: 6, id: 'articles', de: 'Der Artikel', en: 'Articles' },
      { number: 7, id: 'grammatical-gender', de: 'Das grammatische Geschlecht', en: 'Grammatical Gender' },
      { number: 8, id: 'singular-and-plural', de: 'Singular und Plural', en: 'Singular and Plural' },
      { number: 9, id: 'definite-articles', de: 'Bestimmter Artikel', en: 'Definite Articles' },
      { number: 10, id: 'indefinite-articles', de: 'Unbestimmter Artikel', en: 'Indefinite Articles' },
      { number: 11, id: 'personal-pronouns', de: 'Personalpronomen', en: 'Personal Pronouns' },
      { number: 12, id: 'possessive-pronouns', de: 'Possessivpronomen', en: 'Possessive Pronouns' },
      { number: 13, id: 'verb-conjugation', de: 'Verbkonjugation', en: 'Verb Conjugation' },
      { number: 14, id: 'regular-verbs', de: 'Regelmäßige Verben', en: 'Regular Verbs' },
      { number: 15, id: 'irregular-verbs', de: 'Unregelmäßige Verben', en: 'Irregular Verbs' },
      { number: 16, id: 'auxiliary-verbs', de: 'Hilfsverben', en: 'Auxiliary Verbs' },
      { number: 17, id: 'separable-verbs', de: 'Trennbare Verben', en: 'Separable Verbs' },
      { number: 18, id: 'inseparable-verbs', de: 'Untrennbare Verben', en: 'Inseparable Verbs' },
    ],
  },
  {
    id: 'sentence-formation',
    label: 'Sentence Formation',
    icon: LetterText,
    chapters: [
      { number: 1, id: 'subject', de: 'Das Subjekt', en: 'Subject' },
      { number: 2, id: 'predicate', de: 'Das Prädikat', en: 'Predicate' },
      { number: 3, id: 'object', de: 'Das Objekt', en: 'Object' },
      { number: 4, id: 'sentence-structure', de: 'Satzstruktur', en: 'Sentence Structure' },
      { number: 5, id: 'word-order', de: 'Wortstellung', en: 'Word Order' },
      { number: 6, id: 'main-clause', de: 'Hauptsatz', en: 'Main Clause' },
      { number: 7, id: 'inversion', de: 'Inversion', en: 'Inversion' },
      { number: 8, id: 'verb-position', de: 'Verbposition', en: 'Verb Position' },
      { number: 9, id: 'subject-verb-agreement', de: 'Subjekt-Verb-Kongruenz', en: 'Subject-Verb Agreement' },
      { number: 10, id: 'direct-object', de: 'Akkusativobjekt', en: 'Direct Object' },
      { number: 11, id: 'indirect-object', de: 'Dativobjekt', en: 'Indirect Object' },
      { number: 12, id: 'types-of-sentences', de: 'Satzarten', en: 'Types of Sentences' },
    ],
  },
  {
    id: 'basic-grammar',
    label: 'Basic Grammar',
    icon: SpellCheck,
    chapters: [
      { number: 1, id: 'adjectives', de: 'Das Adjektiv', en: 'Adjectives' },
      { number: 2, id: 'adverbs', de: 'Das Adverb', en: 'Adverbs' },
      { number: 3, id: 'prepositions', de: 'Die Präposition', en: 'Prepositions' },
      { number: 4, id: 'conjunctions', de: 'Die Konjunktion', en: 'Conjunctions' },
      { number: 5, id: 'negation', de: 'Die Verneinung', en: 'Negation' },
      { number: 6, id: 'negation-with-nicht', de: 'Nicht-Verneinung', en: 'Negation with nicht' },
      { number: 7, id: 'negation-with-kein', de: 'Kein-Verneinung', en: 'Negation with kein' },
      { number: 8, id: 'coordinating-conjunctions', de: 'Nebenordnende Konjunktionen', en: 'Coordinating Conjunctions' },
      { number: 9, id: 'adjective-declension', de: 'Adjektivdeklination', en: 'Adjective Declension' },
      { number: 10, id: 'comparative', de: 'Komparativ', en: 'Comparative' },
      { number: 11, id: 'superlative', de: 'Superlativ', en: 'Superlative' },
      { number: 12, id: 'german-cases', de: 'Die Fälle', en: 'German Cases' },
      { number: 13, id: 'nominative', de: 'Nominativ', en: 'Nominative Case' },
      { number: 14, id: 'accusative', de: 'Akkusativ', en: 'Accusative Case' },
      { number: 15, id: 'dativ', de: 'Dativ', en: 'Dative Case' },
      { number: 16, id: 'genitive', de: 'Genitiv', en: 'Genitive Case' },
      { number: 17, id: 'two-way-prepositions', de: 'Wechselpräpositionen', en: 'Two-way Prepositions' },
      { number: 18, id: 'reflexive-verbs', de: 'Reflexive Verben', en: 'Reflexive Verbs' },
    ],
  },
  {
    id: 'tense',
    label: 'Tense',
    icon: Hourglass,
    chapters: [
      { number: 1, id: 'present-tense', de: 'Präsens', en: 'Present Tense' },
      { number: 2, id: 'simple-past', de: 'Präteritum', en: 'Simple Past' },
      { number: 3, id: 'present-perfect', de: 'Perfekt', en: 'Present Perfect' },
      { number: 4, id: 'past-perfect', de: 'Plusquamperfekt', en: 'Past Perfect' },
      { number: 5, id: 'future-i', de: 'Futur I', en: 'Future I' },
      { number: 6, id: 'future-ii', de: 'Futur II', en: 'Future II' },
      { number: 7, id: 'tense-formation', de: 'Zeitformenbildung', en: 'Tense Formation' },
      { number: 8, id: 'auxiliary-verbs-in-tenses', de: 'Hilfsverben in Zeitformen', en: 'Auxiliary Verbs in Tenses' },
    ],
  },
  {
    id: 'question-formation',
    label: 'Question Formation',
    icon: CircleHelp,
    chapters: [
      { number: 1, id: 'w-questions', de: 'W-Fragen', en: 'W-Questions' },
      { number: 2, id: 'yes-no-questions', de: 'Ja/Nein-Fragen', en: 'Yes/No Questions' },
      { number: 3, id: 'question-words', de: 'Fragewörter', en: 'Question Words' },
      { number: 4, id: 'question-sentence-structure', de: 'Fragesatz', en: 'Question Sentence Structure' },
      { number: 5, id: 'indirect-questions', de: 'Indirekte Fragen', en: 'Indirect Questions' },
      { number: 6, id: 'questions-with-prepositions', de: 'Präpositionale Fragen', en: 'Questions with Prepositions' },
    ],
  },
  {
    id: 'intermediate-grammar',
    label: 'Intermediate Grammar',
    icon: NotebookText,
    chapters: [
      { number: 1, id: 'modal-verbs', de: 'Modalverben', en: 'Modal Verbs' },
      { number: 2, id: 'passive-voice', de: 'Passiv', en: 'Passive Voice' },
      { number: 3, id: 'conditional-sentences', de: 'Konditionalsätze', en: 'Conditional Sentences' },
      { number: 4, id: 'relative-clauses', de: 'Relativsätze', en: 'Relative Clauses' },
      { number: 5, id: 'subordinate-clauses', de: 'Nebensätze', en: 'Subordinate Clauses' },
      { number: 6, id: 'indirect-speech', de: 'Indirekte Rede', en: 'Indirect Speech' },
      { number: 7, id: 'konjunktiv-ii', de: 'Konjunktiv II', en: 'Subjunctive II' },
      { number: 8, id: 'konjunktiv-i', de: 'Konjunktiv I', en: 'Subjunctive I' },
      { number: 9, id: 'infinitive-with-zu', de: 'Infinitiv mit zu', en: 'Infinitive with zu' },
      { number: 10, id: 'infinitive-without-zu', de: 'Infinitiv ohne zu', en: 'Infinitive without zu' },
      { number: 11, id: 'participles', de: 'Partizipien', en: 'Participles' },
      { number: 12, id: 'reflexive-constructions', de: 'Reflexive Konstruktionen', en: 'Reflexive Constructions' },
      { number: 13, id: 'genitive-prepositions', de: 'Genitivpräpositionen', en: 'Genitive Prepositions' },
      { number: 14, id: 'verbs-with-prepositions', de: 'Verben mit Präpositionen', en: 'Verbs with Prepositions' },
      { number: 15, id: 'advanced-adjective-declension', de: 'Adjektivdeklination', en: 'Advanced Adjective Declension' },
    ],
  },
  {
    id: 'advanced-grammar',
    label: 'Advanced Grammar',
    icon: Library,
    chapters: [
      { number: 1, id: 'complex-sentences', de: 'Komplexe Sätze', en: 'Complex Sentences' },
      { number: 2, id: 'advanced-subordinate-clauses', de: 'Erweiterte Nebensätze', en: 'Advanced Subordinate Clauses' },
      { number: 3, id: 'advanced-tenses', de: 'Erweiterte Zeitformen', en: 'Advanced Tenses' },
      { number: 4, id: 'advanced-passive', de: 'Erweitertes Passiv', en: 'Advanced Passive' },
      { number: 5, id: 'advanced-konjunktiv', de: 'Erweiterter Konjunktiv', en: 'Advanced Konjunktiv' },
      { number: 6, id: 'advanced-relative-clauses', de: 'Erweiterte Relativsätze', en: 'Advanced Relative Clauses' },
      { number: 7, id: 'participle-constructions', de: 'Partizipialkonstruktionen', en: 'Participle Constructions' },
      { number: 8, id: 'nominalization', de: 'Nominalisierung', en: 'Nominalization' },
      { number: 9, id: 'idiomatic-expressions', de: 'Redewendungen', en: 'Idiomatic Expressions' },
      { number: 10, id: 'advanced-word-order', de: 'Erweiterte Wortstellung', en: 'Advanced Word Order' },
      { number: 11, id: 'sentence-connectors', de: 'Satzverbindungen', en: 'Sentence Connectors' },
      { number: 12, id: 'complex-prepositions', de: 'Komplexe Präpositionen', en: 'Complex Prepositions' },
      { number: 13, id: 'ellipse', de: 'Ellipse', en: 'Ellipsis' },
      { number: 14, id: 'stylistic-grammar', de: 'Stilistische Grammatik', en: 'Stylistic Grammar' },
      { number: 15, id: 'advanced-syntax', de: 'Fortgeschrittene Syntax', en: 'Advanced Syntax' },
    ],
  },
];

export function getGrammarTopic(id: string | null | undefined): GrammarTopic | null {
  return GRAMMAR_TOPICS.find((topic) => topic.id === id) ?? null;
}

/** Approximate CEFR level per part — a hint for content generation. */
export const TOPIC_LEVEL_HINT: Record<string, string> = {
  'basic-foundation': 'A1',
  'sentence-formation': 'A1-A2',
  'basic-grammar': 'A2',
  'tense': 'A2-B1',
  'question-formation': 'A2',
  'intermediate-grammar': 'B1',
  'advanced-grammar': 'B2-C1',
};

export function getGrammarChapter(topicId: string, chapterId: string | null | undefined): GrammarChapter | null {
  const topic = getGrammarTopic(topicId);
  return topic?.chapters.find((chapter) => chapter.id === chapterId) ?? null;
}
