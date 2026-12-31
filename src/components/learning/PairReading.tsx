/** The saved opposite pairs as a readable book page — the same quiet
 *  reading feel as the day reading: serif typesetting, rule-bounded pair
 *  headings, and a recall pass that hides the meanings once the pairs feel
 *  familiar. Nothing here edits anything — it is a page to read. */
import { useEffect, useState } from 'react';
import { ArrowLeftRight, Equal, Eye, EyeOff, Plus, X } from 'lucide-react';
import type { CefrLevel, LanguageCatalogEntry, OppositePairRecord } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogPrimitive } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export interface PairReadingProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The saved pairs of the active language, in display order. */
  pairs: OppositePairRecord[];
  language: LanguageCatalogEntry;
  title: string;
}

export function PairReading({ open, onOpenChange, pairs, language, title }: PairReadingProps) {
  const { t } = useLocalization();
  const openWordForm = useAppStore((s) => s.openWordForm);
  const [showMeanings, setShowMeanings] = useState(true);

  /** Add a word without leaving the reading flow — the shared word form
   *  opens on top in pool mode (like the day reading): the captured entry
   *  waits in My words and the next generated lesson places it. Defaults
   *  follow the pairs on this page; both stay editable in the form. */
  const openAddWord = () => {
    const first = pairs[0];
    const hint = first ? (first.word.replace(/^[^\p{L}\p{N}]+/u, '')[0] ?? '').toUpperCase() : '';
    openWordForm({
      languageCode: language.code,
      level: (first?.cefrLevel || 'A1') as CefrLevel,
      letterKey: language.alphabet.find((l) => l.key.toUpperCase() === hint)?.key
        ?? language.alphabet[0]?.key
        ?? 'A',
      pool: true,
      origin: 'reading',
    });
  };

  // Re-open starts fresh: meanings visible.
  useEffect(() => {
    if (open) setShowMeanings(true);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The page rides the app's own surface tokens, so it always matches
          the theme; the book feel comes from the typesetting alone. */}
      <DialogContent size="lg">
        <div className="relative px-7 pb-4 pt-5 text-center">
          <div className="flex min-h-[30px] flex-wrap items-center justify-end gap-1.5">
            <Button
              size="xs"
              variant={showMeanings ? 'secondary' : 'default'}
              aria-pressed={!showMeanings}
              title={showMeanings
                ? t('read.hideTitle', 'Hide the meanings and read again — how many do you already know?')
                : undefined}
              onClick={() => setShowMeanings((v) => !v)}
            >
              {showMeanings ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showMeanings
                ? t('read.hide', 'Hide meanings')
                : t('read.show', 'Show meanings')}
            </Button>
            <Button size="xs" onClick={openAddWord}>
              <Plus className="h-3.5 w-3.5" />
              {t('letter.addWord', 'Add word')}
            </Button>
            <DialogPrimitive.Close
              aria-label="Close dialog"
              title={t('action.close', 'Close')}
              className="flex h-[30px] w-[30px] items-center justify-center rounded-btn text-fg2 transition-colors hover:bg-surface2 hover:text-fg"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <DialogPrimitive.Title className="m-0 font-serif text-[26px] font-bold leading-[1.25] tracking-tight text-fg">
            {title}
          </DialogPrimitive.Title>
          <p className="mt-1.5 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-fg3">
            {language.name} · {pairs.length === 1
              ? t('opposites.pairCountOne', '{n} pair', { n: pairs.length })
              : t('opposites.pairCount', '{n} pairs', { n: pairs.length })}
          </p>
          <p className="mx-auto mt-3 max-w-[54ch] font-serif text-[13px] italic leading-relaxed text-fg2">
            {t('opposites.readHint', 'Read each pair top to bottom, a few times — say both words out loud before you memorize them.')}
          </p>
        </div>
        {/* Classic book double rule under the chapter heading. */}
        <div aria-hidden="true" className="mx-7 border-b-[3px] border-double border-line2" />

        <DialogBody className="px-7 pb-7">
          <article className="mx-auto max-w-[64ch] py-2 font-serif">
            {pairs.map((pair, i) => (
              <section key={pair.id}>
                {/* The pair stretches edge to edge, joined by a rule the way
                    the saved list draws it — both words at the two ends, the
                    connector carrying the eye between them. */}
                <div className="pt-6">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 wrap-break-word text-[18px] font-bold tracking-tight text-fg" lang={language.code}>{pair.word}</span>
                    <span aria-hidden="true" className="relative h-px min-w-10 flex-1 bg-line2">
                      {pair.kind === 'synonym'
                        ? <Equal className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 bg-surface px-px text-fg3" />
                        : <ArrowLeftRight className="absolute left-1/2 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 bg-surface px-px text-fg3" />}
                    </span>
                    <span className="min-w-0 wrap-break-word text-[18px] font-bold tracking-tight text-fg" lang={language.code}>{pair.opposite}</span>
                  </div>
                  {showMeanings ? (
                    <div className="mt-0.5 flex items-center gap-3 text-[13px] italic text-fg2">
                      <span className="min-w-0 truncate">{pair.wordMeaning}</span>
                      <span aria-hidden="true" className="h-px min-w-10 flex-1 bg-line" />
                      <span className="min-w-0 truncate text-right">{pair.oppositeMeaning}</span>
                    </div>
                  ) : null}
                </div>
                {pair.wordExample ? (
                  <p className="mt-1.5 text-center text-[15px] leading-relaxed text-fg">
                    <span className="italic" lang={language.code}>“{pair.wordExample}”</span>
                    {showMeanings && pair.wordExampleTranslation ? (
                      <span className="text-fg2"> — {pair.wordExampleTranslation}</span>
                    ) : null}
                  </p>
                ) : null}
                {pair.oppositeExample ? (
                  <p className="mt-1 text-center text-[15px] leading-relaxed text-fg">
                    <span className="italic" lang={language.code}>“{pair.oppositeExample}”</span>
                    {showMeanings && pair.oppositeExampleTranslation ? (
                      <span className="text-fg2"> — {pair.oppositeExampleTranslation}</span>
                    ) : null}
                  </p>
                ) : null}
                {i === pairs.length - 1 ? (
                  <p aria-hidden="true" className="pb-2 pt-5 text-center text-[16px] tracking-[0.6em] text-fg3">
                    ⁂
                  </p>
                ) : null}
              </section>
            ))}
          </article>
        </DialogBody>
        {/* Same footer affordance as the day reading and the lesson gate. */}
        <DialogFooter className="justify-end">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t('action.cancel', 'Cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
