/**
 * "About these targets" — explains where Lexio's per-level word targets
 * come from, so learners can read the reasoning in the product itself:
 * CEFR defines skills, not word counts, so the app follows widely used
 * curriculum estimates (1,000 new words for each of A1–B1, 1,500 for
 * B2–C1, 2,000 for C2 — 8,000 across the full ladder), alongside the
 * vocabulary focus of each level. The numbers are read from
 * CURRICULUM_LEVEL_TARGETS — the same single source the serial ladder
 * and every count/target display use.
 */
import { CEFR_ORDER, CURRICULUM_LEVEL_TARGETS } from '@/lib/levels';
import { getCefrLevel } from '@/config/languages';
import { fmt } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { CefrLevel } from '@/types';

/** The vocabulary focus of each level — the English fallback layer; the
 *  localized values live in the common dictionary (levelFocus.*). */
export const LEVEL_FOCUS: Record<CefrLevel, string> = {
  A1: 'Basic everyday words, greetings, family, food, numbers and time',
  A2: 'Daily activities, shopping, travel, health, work and hobbies',
  B1: 'Experiences, opinions, education, relationships and society',
  B2: 'Abstract concepts, professional vocabulary, discussions and arguments',
  C1: 'Academic, technical, formal, idiomatic and nuanced vocabulary',
  C2: 'Advanced expressions, rare words, idioms and contextual vocabulary',
};

export function LevelTargetsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLocalization();
  let cumulative = 0;
  const rows = CEFR_ORDER.map((level) => {
    cumulative += CURRICULUM_LEVEL_TARGETS[level];
    const meta = getCefrLevel(level);
    return {
      level,
      target: CURRICULUM_LEVEL_TARGETS[level],
      cumulative,
      focus: LEVEL_FOCUS[level],
      label: meta?.label ?? level,
    };
  });

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="lg">
        <DialogHeader
          title={t('targets.aboutTitle', 'Level targets — how they work')}
          onClose={onClose}
        />
        <DialogBody>
          <p className="text-[13.5px] leading-relaxed text-fg2">
            {t('targets.intro', 'CEFR describes what you can do at each level — it sets no official word counts. Lexio follows widely used curriculum estimates, so every level has a clear goal.')}
          </p>
          <div className="mt-3 flex flex-col divide-y divide-dashed divide-line rounded-xl border border-line">
            {rows.map((r) => (
              <div key={r.level} className="flex items-start gap-3 px-3 py-2.5">
                <span className="inline-flex h-[22px] min-w-8 shrink-0 items-center justify-center rounded-md bg-surface2 px-1.5 text-[11px] font-bold tracking-wide text-fg2">
                  {r.level}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold">{t(`level.${r.level}`, r.label)}</p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg2">
                    {t(`levelFocus.${r.level}`, r.focus)}
                  </p>
                </div>
                <div className="shrink-0 text-right max-w-[45%]">
                  <p className="text-[14px] font-bold tabular-nums">{fmt(r.target)}</p>
                  <p className="text-[11px] text-fg3">{t('targets.newAtLevel', 'new words at this level')}</p>
                  <p className="mt-0.5 text-[11.5px] tabular-nums text-fg2">
                    {t('targets.totalByLevel', '{n} in total by this level', { n: fmt(r.cumulative) })}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12.5px] leading-relaxed text-fg2">
            {t('targets.note', 'Word counts vary across research and frameworks — these are practical learning targets, not an official CEFR assessment.')}
          </p>
        </DialogBody>
        <DialogFooter className="justify-end">
          <Button onClick={onClose}>
            {t('action.gotIt', 'Got it')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
