import { create } from 'zustand';
import type { LearningWord } from '@/types';

/** Ephemeral UI state: fullscreen review session + drawer. */
interface UiState {
  reviewSession: { words: LearningWord[]; title: string } | null;
  openReviewSession(words: LearningWord[], title?: string): void;
  closeReviewSession(): void;
}

export const useUiStore = create<UiState>((set) => ({
  reviewSession: null,
  openReviewSession(words, title = 'Review session') {
    set({ reviewSession: { words: words.filter(Boolean), title } });
  },
  closeReviewSession() {
    set({ reviewSession: null });
  },
}));
