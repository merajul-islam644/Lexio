import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { LANGUAGE_CATALOG, getLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { LangMark } from '@/components/ui/badge';
import type { LanguageCatalogEntry } from '@/types';

/**
 * Learning-language picker: shows the full language catalog in one list —
 * the active language checked, the rest one click away (clicking a language
 * that is not in the workspace adds it, then switches). This is distinct
 * from the Topbar's interface-language switcher, which changes UI strings.
 */
export function LanguageSwitcher() {
  const languages = useAppStore((s) => s.languages);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const addLanguage = useAppStore((s) => s.addLanguage);
  const switchLanguage = useAppStore((s) => s.switchLanguage);
  const lang = getLanguage(activeLanguageCode);
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLocalization();
  const [open, setOpen] = useState(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const choose = async (entry: LanguageCatalogEntry) => {
    if (busyCode) return;
    setOpen(false);
    const isAdded = languages.some((m) => m.languageCode === entry.code);
    if (entry.code === activeLanguageCode) return;
    setBusyCode(entry.code);
    try {
      if (!isAdded) await addLanguage(entry.code);
      await switchLanguage(entry.code);
      toast(isAdded
        ? t('lang.switchedToast', 'Switched to {name}', { name: entry.name })
        : t('lang.addedToast', '{name} added', { name: entry.name }));
      // Stay on the current page — every non-language route (Overview,
      // Search, Grammar, …) reads the active language from the store and
      // just re-renders. Only /language/... routes must follow the switch:
      // their pages render NotFound when the URL's language is not the
      // active one, so there the URL keeps the same level — and the same
      // letter when the new alphabet has it — instead of jumping to A1.
      const segments = location.pathname.split('/').filter(Boolean);
      if (segments[0] === 'language') {
        const level = segments[2];
        const letter = segments[3] ? decodeURIComponent(segments[3]) : '';
        const letterOk = letter !== '' && entry.alphabet.some((l) => l.key === letter);
        if (letterOk) {
          navigate(`/language/${entry.code}/${level}/${encodeURIComponent(letter)}`);
        } else {
          navigate(`/language/${entry.code}/${level ?? 'A1'}`);
        }
      }
    } catch {
      toast.error(t('settings.couldNotSave', 'Could not save'));
    } finally {
      setBusyCode(null);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('lang.learningAria', 'Switch learning language')}
          className="inline-flex h-[38px] items-center gap-2 rounded-btn border border-line bg-surface px-3 text-[13.5px] font-medium text-fg2 transition-colors hover:bg-surface2 hover:text-fg max-md:min-w-[120px] max-md:justify-between max-md:px-4"
        >
          <LangMark mark={lang?.mark ?? '?'} />
          <span className="hidden md:inline">{lang?.name ?? 'Language'}</span>
          <ChevronDown className="h-3.5 w-3.5 text-fg3" />
        </button>
      </PopoverTrigger>
      <PopoverContent collisionPadding={16} className="min-w-[240px] max-sm:w-[calc(100vw-32px)]">
        <div className="flex items-center justify-between gap-2 pl-2 pr-1.5 pt-1.5">
          <p className="text-[11.5px] font-bold uppercase tracking-[0.05em] text-fg3">
            {t('lang.learningTitle', 'Learning languages')}
          </p>
          <button
            type="button"
            aria-label={t('action.close', 'Close')}
            title={t('action.close', 'Close')}
            onClick={() => setOpen(false)}
            className="flex h-6 w-6 items-center justify-center rounded-btn text-fg3 transition-colors hover:bg-surface2 hover:text-fg"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div role="menu" className="max-h-[min(60vh,380px)] overflow-y-auto overscroll-contain">
          {LANGUAGE_CATALOG.map((entry) => {
            const isActive = entry.code === activeLanguageCode;
            const isAdded = languages.some((m) => m.languageCode === entry.code);
            return (
              <button
                key={entry.code}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={busyCode === entry.code}
                className="flex w-full cursor-pointer select-none items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-[13.5px] outline-none transition-colors hover:bg-surface2 disabled:opacity-60"
                onClick={() => void choose(entry)}
              >
                <LangMark mark={entry.mark} />
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{entry.name}</span>
                  <span className="text-[11.5px] text-fg2">{entry.nativeName}</span>
                </span>
                {isActive ? (
                  <Check className="ml-auto h-[15px] w-[15px] shrink-0 text-accent-strong" />
                ) : !isAdded ? (
                  <Plus className="ml-auto h-[15px] w-[15px] shrink-0 text-fg3" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
