import type { LucideIcon } from 'lucide-react';
import {
  CircleHelp, Hourglass, Layers, LetterText, Library, NotebookText, SpellCheck,
} from 'lucide-react';

/** Grammar section catalog — the sidebar sub-menu and /grammar/:topic routes
 *  both derive from this one list; adding a topic here adds it everywhere.
 *  Each topic carries its own icon so the sidebar row and the page header
 *  stay in lockstep. */
export interface GrammarTopic {
  /** URL slug and i18n key suffix (grammar.topic.<id>). */
  id: string;
  /** English fallback label. */
  label: string;
  icon: LucideIcon;
}

export const GRAMMAR_TOPICS: GrammarTopic[] = [
  { id: 'basic-foundation', label: 'Basic Foundation', icon: Layers },
  { id: 'sentence-formation', label: 'Sentence Formation', icon: LetterText },
  { id: 'basic-grammar', label: 'Basic Grammar', icon: SpellCheck },
  { id: 'tense', label: 'Tense', icon: Hourglass },
  { id: 'question-formation', label: 'Question Formation', icon: CircleHelp },
  { id: 'intermediate-grammar', label: 'Intermediate Grammar', icon: NotebookText },
  { id: 'advanced-grammar', label: 'Advanced Grammar', icon: Library },
];

export function getGrammarTopic(id: string | null | undefined): GrammarTopic | null {
  return GRAMMAR_TOPICS.find((topic) => topic.id === id) ?? null;
}
