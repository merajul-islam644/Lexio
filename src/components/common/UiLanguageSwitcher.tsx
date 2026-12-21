import { useState } from 'react';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * Interface-language picker backed by Blocks Localization. Shows only the
 * languages the tenant actually has configured, current one checked. This is
 * distinct from the learning-language switcher — that one switches which
 * vocabulary the learner studies; this one switches the UI language.
 */
export function UiLanguageSwitcher() {
  const { language, languages, setLanguage, t } = useLocalization();
  const [open, setOpen] = useState(false);
  const short = (language.split('-')[0] || 'en').toUpperCase();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('lang.aria', 'Change interface language')}
          title={t('lang.menu', 'Interface language')}
          className="inline-flex h-[38px] items-center gap-1.5 rounded-btn border border-line bg-surface px-2.5 text-fg2 transition-colors hover:bg-surface2 hover:text-fg"
        >
          <Languages className="h-4 w-4" />
          <span className="text-[12px] font-bold tracking-wide">{short}</span>
          <ChevronDown className="h-3.5 w-3.5 text-fg3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="min-w-[230px]">
        <p className="px-2 pb-1.5 pt-1.5 text-[11.5px] font-bold uppercase tracking-[0.05em] text-fg3">
          {t('lang.menu', 'Interface language')}
        </p>
        <div role="menu" className="max-h-[min(60vh,320px)] overflow-y-auto overscroll-contain">
          {languages.map((l) => {
            const active = l.code === language;
            return (
              <button
                key={l.code}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="flex w-full cursor-pointer select-none items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-[13.5px] outline-none transition-colors hover:bg-surface2"
                onClick={() => {
                  if (!active) setLanguage(l.code);
                  setOpen(false);
                }}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{l.name}</span>
                  <span className="text-[11.5px] text-fg2">{l.code}</span>
                </span>
                {active ? <Check className="ml-auto h-[15px] w-[15px] text-accent-strong" /> : null}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
