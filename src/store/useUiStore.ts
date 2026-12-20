import { create } from 'zustand';
import type { LearningWord } from '@/types';

/** Ephemeral UI state: fullscreen review session + drawer. */
interface UiState {
  sidebarMinimized: boolean;
  toggleSidebarMinimized(): void;
  reviewSession: { words: LearningWord[]; title: string } | null;
  openReviewSession(words: LearningWord[], title?: string): void;
  closeReviewSession(): void;
}

export const useUiStore = create<UiState>((set) => ({
  sidebarMinimized: (() => {
    try { return localStorage.getItem('ll.sidebarMinimized') === '1'; } catch { return false; }
  })(),
  toggleSidebarMinimized() {
    set((s) => {
      const next = !s.sidebarMinimized;
      try { localStorage.setItem('ll.sidebarMinimized', next ? '1' : '0'); } catch {}
      return { sidebarMinimized: next };
    });
  },
  reviewSession: null,
  openReviewSession(words, title = 'Review session') {
    set({ reviewSession: { words: words.filter(Boolean), title } });
  },
  closeReviewSession() {
    set({ reviewSession: null });
  },
}));
