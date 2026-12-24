import { create } from 'zustand';
import type { LearningWord } from '@/types';

/** Ephemeral UI state: fullscreen review session + drawer + Plans dialog. */
interface UiState {
  sidebarMinimized: boolean;
  toggleSidebarMinimized(): void;
  reviewSession: { words: LearningWord[]; title: string } | null;
  openReviewSession(words: LearningWord[], title?: string): void;
  closeReviewSession(): void;
  /** The in-app Plans dialog. 'trialEnded' = opened because a write hit the
   *  plan gate — the dialog leads with the trial-ended notice; 'browse' is
   *  the plain plan picker (trial strip, Profile). */
  plans: { open: boolean; reason: 'browse' | 'trialEnded' };
  openPlans(reason?: 'browse' | 'trialEnded'): void;
  closePlans(): void;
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
  plans: { open: false, reason: 'browse' },
  openPlans(reason = 'browse') {
    set({ plans: { open: true, reason } });
  },
  closePlans() {
    set({ plans: { open: false, reason: 'browse' } });
  },
}));
