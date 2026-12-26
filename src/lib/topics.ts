/** Topic organizing — pure helpers behind "Words by topic". The AI scan
 *  (TopicsPage) assigns each saved word a short topic label; these helpers
 *  tidy those labels and group the active language's words for display. */
import type { LearningWord } from '@/types';

/** Clamp and tidy an AI-proposed topic label: trimmed, single-spaced, hard
 *  32-char cap so one verbose model answer cannot stretch a chip. Empty
 *  after tidying means "rejected" — the caller skips the word. */
export function normalizeTopicLabel(raw: string): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 32).trim();
}

/** The grouping identity of a topic: its tidied label, lowercased — so
 *  "Abstract concepts" and "Abstract Concepts" (the model's casing drifts
 *  between chunks) land in ONE group. The displayed label is chosen
 *  separately as the variant the learner's words use the most. */
export function topicKey(label: string): string {
  return normalizeTopicLabel(label).toLowerCase();
}

export interface TopicGroup {
  topic: string;
  words: LearningWord[];
}

/** Group the language's topic-bearing words by topicKey — casing variants
 *  merge into one group whose display label is the variant used most (ties
 *  alphabetical). Rows run alphabetically by displayed name and each
 *  group's words alphabetically by word text — a dictionary order the
 *  learner can rely on. Words without a topic are left out — the page
 *  shows them as its own trailing group. */
export function buildTopicGroups(words: LearningWord[], languageCode: string): TopicGroup[] {
  const byTopic = new Map<string, { variants: Map<string, number>; words: LearningWord[] }>();
  for (const w of words) {
    if (w.languageCode !== languageCode) continue;
    const label = normalizeTopicLabel(w.topic ?? '');
    if (!label) continue;
    const key = topicKey(label);
    const entry = byTopic.get(key);
    if (!entry) {
      byTopic.set(key, { variants: new Map([[label, 1]]), words: [w] });
    } else {
      entry.variants.set(label, (entry.variants.get(label) ?? 0) + 1);
      entry.words.push(w);
    }
  }
  return [...byTopic.entries()]
    .map(([key, entry]) => ({
      topic: [...entry.variants.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
      words: [...entry.words].sort((a, b) => a.word.localeCompare(b.word)),
    }))
    .sort((a, b) => a.topic.localeCompare(b.topic));
}
