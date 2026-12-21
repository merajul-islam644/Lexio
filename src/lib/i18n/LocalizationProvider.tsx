/**
 * Localization (i18n) — consumes SELISE Blocks Localization entirely through
 * the SDK's `localization` namespace (blocks-localization-implementation
 * pattern, one shared `blocksClient` singleton → one shared dictionary cache):
 *
 *   1. `languages()` discovers the tenant's configured cultures (public
 *      methods work with the `x-blocks-key` alone; the hosted-login flow
 *      holds no locally readable token).
 *   2. `load(language, modules)` merges the module dictionaries on every
 *      language change — loading populates that language's cache entries.
 *   3. `t(key, fallback, vars)` reads loaded cloud values over the build-time
 *      English defaults (`dictionary.ts`), then the caller fallback, then the
 *      key — so a missing key or a failed load can never break the UI.
 *
 * The choice persists in localStorage (`ll.uiLang`) and `<html lang>` follows.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { blocksClient } from '@/lib/blocks/client';
import { DEFAULT_DICTIONARY, I18N_MODULES } from './dictionary';

const STORAGE_KEY = 'll.uiLang';
const FALLBACK_LANGUAGE = 'en-US';

/** Placeholder the Localization service writes for keys whose culture value
 * is not (yet) in the generated UILM file. Treat as absent so the English
 * default/fallback layers take over instead of rendering the marker. */
const MISSING_PLACEHOLDER = '[ KEY MISSING ]';

function stripPlaceholders(dict: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(dict)) {
    if (v && v !== MISSING_PLACEHOLDER) out[k] = v;
  }
  return out;
}

export interface UiLanguage {
  code: string;
  name: string;
  isDefault: boolean;
}

interface LocalizationContextValue {
  language: string;
  languages: UiLanguage[];
  setLanguage(code: string): void;
  t(key: string, fallback?: string, vars?: Record<string, string | number>): string;
}

const LocalizationContext = createContext<LocalizationContextValue | null>(null);

export function LocalizationProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<string>(() => {
    try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; }
  });
  const [languages, setLanguages] = useState<UiLanguage[]>([]);
  const [dictionary, setDictionary] = useState<Record<string, string>>({});

  // Discover the tenant's languages once; resolve an unset or stale stored
  // choice to the tenant default (skill: preselect `isDefault`, prefer the
  // persisted user choice when it is still configured).
  useEffect(() => {
    let cancelled = false;
    blocksClient.localization.languages()
      .then((list) => {
        if (cancelled || !Array.isArray(list)) return;
        const clean: UiLanguage[] = list
          .filter((l) => typeof l.languageCode === 'string' && l.languageCode)
          .map((l) => ({
            code: l.languageCode as string,
            name: String(l.languageName ?? l.code ?? l.languageCode),
            isDefault: Boolean(l.isDefault),
          }));
        if (clean.length === 0) return;
        setLanguages(clean);
        setLanguage((current) => {
          if (current && clean.some((l) => l.code === current)) return current;
          return (clean.find((l) => l.isDefault) ?? clean[0]).code;
        });
      })
      .catch(() => {
        // Service unreachable — the picker still shows English; loads fall
        // through to the build-time defaults anyway.
        if (!cancelled) setLanguages([{ code: FALLBACK_LANGUAGE, name: 'English', isDefault: true }]);
      });
    return () => { cancelled = true; };
  }, []);

  // Load this language's module dictionaries on every language change.
  useEffect(() => {
    const target = language || FALLBACK_LANGUAGE;
    let cancelled = false;
    blocksClient.localization.load(target, [...I18N_MODULES])
      .then((dict) => { if (!cancelled) setDictionary(stripPlaceholders(dict ?? {})); })
      .catch(() => { if (!cancelled) setDictionary({}); });
    try { localStorage.setItem(STORAGE_KEY, target); } catch { /* private mode */ }
    document.documentElement.lang = target;
    return () => { cancelled = true; };
  }, [language]);

  const value = useMemo<LocalizationContextValue>(() => ({
    language: language || FALLBACK_LANGUAGE,
    languages,
    setLanguage,
    t(key, fallback, vars) {
      let text = dictionary[key] ?? DEFAULT_DICTIONARY[key] ?? fallback ?? key;
      if (vars) {
        for (const [name, v] of Object.entries(vars)) {
          text = text.split(`{${name}}`).join(String(v));
        }
      }
      return text;
    },
  }), [language, languages, dictionary]);

  return <LocalizationContext.Provider value={value}>{children}</LocalizationContext.Provider>;
}

export function useLocalization(): LocalizationContextValue {
  const ctx = useContext(LocalizationContext);
  if (!ctx) throw new Error('useLocalization must be used inside <LocalizationProvider>');
  return ctx;
}
