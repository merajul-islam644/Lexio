import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { LANGUAGE_CATALOG, getLanguage } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { LangMark } from '@/components/ui/badge';

export function LanguageSwitcher() {
  const languages = useAppStore((s) => s.languages);
  // One entry per language code even if the store ever holds duplicate rows.
  const uniqueLanguages = languages.filter((l, i) => languages.findIndex((x) => x.languageCode === l.languageCode) === i);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const switchLanguage = useAppStore((s) => s.switchLanguage);
  const lang = getLanguage(activeLanguageCode);
  const navigate = useNavigate();

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Switch learning language"
          className="inline-flex h-[38px] items-center gap-2 rounded-btn border border-line bg-surface px-3 text-[13.5px] font-medium text-fg2 transition-colors hover:bg-surface2 hover:text-fg"
        >
          <LangMark mark={lang?.mark ?? '?'} />
          <span className="hidden md:inline">{lang?.name ?? 'Language'}</span>
          <ChevronDown className="h-3.5 w-3.5 text-fg3" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="min-w-[240px]">
        <p className="px-2 pb-1.5 pt-1.5 text-[11.5px] font-bold uppercase tracking-[0.05em] text-fg3">
          Learning languages
        </p>
        <div role="menu">
          {uniqueLanguages.map((rec) => {
            const entry = getLanguage(rec.languageCode);
            if (!entry) return null;
            const isActive = rec.languageCode === activeLanguageCode;
            return (
              <button
                key={rec.languageCode}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="flex w-full cursor-pointer select-none items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-[13.5px] outline-none transition-colors hover:bg-surface2"
                onClick={() => {
                  if (isActive) return;
                  void switchLanguage(rec.languageCode).then(() => {
                    toast(`Switched to ${entry.name}`);
                    navigate(`/language/${rec.languageCode}/A1`);
                  });
                }}
              >
                <LangMark mark={entry.mark} />
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{entry.name}</span>
                  <span className="text-[11.5px] text-fg2">{entry.nativeName}</span>
                </span>
                {isActive ? <Check className="ml-auto h-[15px] w-[15px] text-accent-strong" /> : null}
              </button>
            );
          })}
        </div>
        <div className="my-1.5 h-px bg-line" role="separator" />
        <AddLanguageItem />
      </PopoverContent>
    </Popover>
  );
}

function AddLanguageItem() {
  const [open, setOpen] = useState(false);
  const languages = useAppStore((s) => s.languages);
  // One entry per language code even if the store ever holds duplicate rows.
  const uniqueLanguages = languages.filter((l, i) => languages.findIndex((x) => x.languageCode === l.languageCode) === i);
  const addLanguage = useAppStore((s) => s.addLanguage);
  const switchLanguage = useAppStore((s) => s.switchLanguage);
  const options = LANGUAGE_CATALOG.filter((l) => !languages.some((m) => m.languageCode === l.code));

  const add = async (code: string, name: string) => {
    await addLanguage(code);
    await switchLanguage(code);
    setOpen(false);
    toast(`${name} added`);
    window.location.hash = `#/language/${code}/A1`;
  };

  return (
    <>
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        className="flex w-full cursor-pointer select-none items-center gap-2.5 rounded-btn px-2.5 py-2 text-left text-[13.5px] outline-none transition-colors hover:bg-surface2"
        onClick={() => setOpen(!open)}
      >
        <span className="flex text-fg2"><Plus className="h-4 w-4" /></span>
        <span>Add a language</span>
      </button>
      {open ? (
        <div className="mt-1.5 flex flex-col gap-2 rounded-xl border border-line bg-surface p-3">
          {options.length === 0 ? (
            <p className="text-[13px] text-fg2">Every available language is already in your workspace.</p>
          ) : null}
          {options.map((lang) => (
            <div key={lang.code} className="flex items-center gap-3">
              <LangMark mark={lang.mark} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold">{lang.name} · {lang.nativeName}</p>
                <p className="text-[12.5px] text-fg2">{lang.description}</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void add(lang.code, lang.name)}>
                Add
              </Button>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
