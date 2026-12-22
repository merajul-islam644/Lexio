import { useEffect } from 'react';
import { useAppStore } from '@/store/useAppStore';

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

/**
 * Applies the theme preference to <html data-theme>, following the system
 * while "system" is selected. The pre-paint script in index.html has already
 * set the attribute; this keeps it in sync afterwards. localStorage stores
 * the learner's preference (light/dark/system) — never the resolved value —
 * so the app's light default survives untouched browsers.
 */
export function useTheme() {
  const theme = useAppStore((s) => s.settings.theme);
  const applyTheme = useAppStore((s) => s.applyTheme);

  useEffect(() => {
    const resolved = theme === 'system' ? (media?.matches ? 'dark' : 'light') : theme;
    document.documentElement.dataset.theme = resolved;
    try { localStorage.setItem('ll.theme', theme); } catch {}
    const onChange = () => {
      if ((useAppStore.getState().settings.theme) === 'system') {
        applyTheme('system');
      }
    };
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
  }, [theme, applyTheme]);
}
