import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { getCefrLevel, getLanguage, isCefrLevel } from '@/config/languages';
import { useAppStore } from '@/store/useAppStore';
import { useLevelSummaries } from '@/hooks/useLetterCounts';
import { useAiConfigured } from '@/lib/ai';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { LangMark, StatChip } from '@/components/ui/badge';
import { LetterGrid } from '@/components/learning/LetterGrid';
import { AiWordImport } from '@/components/learning/AiWordImport';
import { Progress } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import NotFoundPage from './NotFoundPage';
import type { CefrLevel } from '@/types';

export default function LevelPage() {
  const { language: langParam, level: levelParam } = useParams();
  const words = useAppStore((s) => s.words);
  const activeLanguageCode = useAppStore((s) => s.activeLanguageCode);
  const settings = useAppStore((s) => s.settings);
  const { t } = useLocalization();
  const aiOk = useAiConfigured();
  const [aiTopic, setAiTopic] = useState(false);

  // Hooks must run unconditionally — validate after.
  const summaries = useLevelSummaries(words, langParam ?? '');

  const lang = getLanguage(langParam);
  const valid = Boolean(
    lang && levelParam && isCefrLevel(levelParam) && activeLanguageCode === langParam,
  );

  if (!valid || !lang || !levelParam) {
    return <NotFoundPage language={langParam} level={levelParam} />;
  }

  const level = levelParam as CefrLevel;
  const levelMeta = getCefrLevel(level);
  const summary = summaries[level];
  const target = settings.levelTargets[level] ?? 0;
  const pct = target > 0 ? Math.min(100, Math.round((summary.total / target) * 100)) : null;

  return (
    <section className="animate-page-in">
      <div className="mb-6">
        <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-fg2">
          <LangMark mark={lang.mark} small />
          {t('levelPage.personal', '{lang} · personal vocabulary', { lang: lang.name })}
        </p>
        <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">
          {level} — {t(`level.${level}`, levelMeta?.label ?? level)}
        </h1>
        <p className="mt-1 text-[14px] text-fg2">{t(`levelDesc.${level}`, levelMeta?.description ?? '')}</p>
        <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
          <StatChip><strong>{summary.total}</strong>&nbsp;{summary.total === 1 ? t('letter.savedCountOne', 'word saved') : t('letter.savedCountMany', 'words saved')}</StatChip>
          <StatChip><strong>{summary.learned}</strong>&nbsp;{t('letter.learnedTail', 'learned')}</StatChip>
          {target > 0 && pct !== null ? (
            <StatChip className="min-w-[180px] max-md:min-w-0">
              <Progress value={summary.total} max={target} className="inline-block h-1.5 w-[90px]" />
              {t('levelPage.targetPct', '{pct}% of {target} target', { pct, target })}
            </StatChip>
          ) : null}
          {aiOk ? (
            <Button variant="secondary" size="sm" onClick={() => setAiTopic(true)}>
              <Sparkles className="h-3.5 w-3.5" />
              {t('ai.topicBtn', 'Topic pack')}
            </Button>
          ) : null}
        </div>
      </div>

      <LetterGrid language={lang} level={level} summary={summary} />

      {aiTopic ? (
        <AiWordImport
          open
          onOpenChange={(o) => { if (!o) setAiTopic(false); }}
          languageCode={lang.code}
          level={level}
          letter={null}
          mode="topic"
        />
      ) : null}
    </section>
  );
}
