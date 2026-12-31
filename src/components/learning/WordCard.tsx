import { useState } from 'react';
import { Check, CheckCircle2, Flame, MoreHorizontal, Pencil, RotateCcw, Sparkles, Target } from 'lucide-react';
import { toast } from 'sonner';
import type { Difficulty, LanguageCatalogEntry, LearningStatus, LearningWord } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { useUiStore } from '@/store/useUiStore';
import { DataError } from '@/services/db';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { useAiConfigured } from '@/lib/ai';
import { AiWordInsights } from '@/components/learning/AiWordInsights';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/utils/cn';

const DIFFICULTY_META: Record<Difficulty, { labelKey: string; fallback: string; variant: 'easy' | 'medium' | 'hard'; icon: React.ReactNode }> = {
  easy: { labelKey: 'diff.easy', fallback: 'Easy', variant: 'easy', icon: <CheckCircle2 className="h-3 w-3" /> },
  medium: { labelKey: 'diff.medium', fallback: 'Medium', variant: 'medium', icon: <Target className="h-3 w-3" /> },
  hard: { labelKey: 'diff.hard', fallback: 'Hard', variant: 'hard', icon: <Flame className="h-3 w-3" /> },
};

const STATUS_META: Record<LearningStatus, { labelKey: string; fallback: string; variant: 'neutral' | 'accent' | 'success'; icon?: React.ReactNode }> = {
  not_learned: { labelKey: 'status.notLearned', fallback: 'Not learned', variant: 'neutral' },
  learning: { labelKey: 'status.learning', fallback: 'Learning', variant: 'accent' },
  learned: { labelKey: 'status.learned', fallback: 'Learned', variant: 'success', icon: <Check className="h-3 w-3" /> },
};

export interface WordCardProps {
  word: LearningWord;
  language: LanguageCatalogEntry | null;
  onEdit?: (word: LearningWord) => void;
  onReview?: (word: LearningWord) => void;
  flash?: boolean;
  showMeta?: boolean;
}

export function WordCard({ word, language, onEdit, onReview, flash = false, showMeta = false }: WordCardProps) {
  const editWord = useAppStore((s) => s.editWord);
  const deleteWord = useAppStore((s) => s.deleteWord);
  const openPlans = useUiStore((s) => s.openPlans);
  const { t } = useLocalization();
  const [confirming, setConfirming] = useState(false);
  const aiOk = useAiConfigured();
  const [aiDialog, setAiDialog] = useState<'details' | 'tip' | null>(null);
  const diff = DIFFICULTY_META[word.difficulty];
  const status = STATUS_META[word.learningStatus];
  const learned = word.learningStatus === 'learned';

  const toggleLearned = async () => {
    try {
      const next = learned ? 'learning' : 'learned';
      await editWord(word.id, { learningStatus: next });
      toast(learned
        ? t('words.backToLearningToast', '“{word}” back to learning', { word: word.word })
        : t('words.markedLearnedToast', '“{word}” marked as learned', { word: word.word }));
    } catch (err) {
      if (err instanceof DataError && err.planBlocked) { openPlans('trialEnded'); return; }
      toast.error(err instanceof Error ? err.message : t('words.couldNotUpdateToast', 'Could not update the word'));
    }
  };

  const handleDelete = async () => {
    try {
      await deleteWord(word.id);
      toast(t('words.deletedToast', 'Word deleted'));
    } catch (err) {
      if (err instanceof DataError && err.planBlocked) { openPlans('trialEnded'); return; }
      toast.error(err instanceof Error ? err.message : t('words.couldNotDeleteToast', 'Could not delete the word'));
    }
  };

  return (
    <article
      data-word-id={word.id}
      className={cn('border-b border-line py-3.5 last:border-b-0', flash && 'animate-card-flash')}
    >
      <div className="flex items-start justify-between gap-3.5 max-md:flex-col max-md:gap-2">
        <div className="min-w-0">
          <h4 className="wrap-break-word text-[18px] font-bold leading-[1.3] tracking-tight" lang={language?.code}>
            {word.word}
          </h4>
          <p className="mt-0.5 wrap-break-word text-[14px] text-fg2">{word.meaning}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-start justify-end gap-1.5 max-md:justify-start">
          <Badge variant={diff.variant} title={t('letter.badgeDifficultyTitle', 'Difficulty: {label}', { label: t(diff.labelKey, diff.fallback) })}>
            <span className="h-[7px] w-[7px] rounded-full bg-current opacity-80" aria-hidden="true" />
            {diff.icon}
            {t(diff.labelKey, diff.fallback)}
          </Badge>
          {word.isFrequentlyForgotten ? (
            <Badge variant="warning" title={t('letter.badgeForgottenTitle', 'Marked as often forgotten')}>
              <RotateCcw className="h-3 w-3" />
              {t('queue.forgotten', 'Forgotten often')}
            </Badge>
          ) : null}
          <Badge variant={status.variant} title={t('letter.badgeStatusTitle', 'Status: {label}', { label: t(status.labelKey, status.fallback) })}>
            {status.icon}
            {t(status.labelKey, status.fallback)}
          </Badge>
        </div>
      </div>

      {word.exampleSentence ? (
        <div className="mt-2.5 max-w-[640px] rounded-btn bg-surface2 px-3.5 py-2.5">
          <p className="text-[13.5px]" lang={language?.code}>“{word.exampleSentence}”</p>
          {word.sentenceTranslation ? <p className="mt-0.5 text-[12.5px] text-fg2">{word.sentenceTranslation}</p> : null}
        </div>
      ) : null}

      {word.notes ? <p className="mt-2 text-[12.5px] italic text-fg2">{word.notes}</p> : null}
      {showMeta ? (
        <p className="mt-2 text-[11.5px] text-fg3">
          {language?.mark ?? ''} · {word.cefrLevel} / {word.letterKey} · {t('letter.addedRaw', 'added {date}', { date: word.learningDate })}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="xs" variant="secondary" onClick={() => void toggleLearned()}>
          {learned ? <RotateCcw className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {learned ? t('letter.markLearning', 'Mark as learning') : t('letter.markLearned', 'Mark as learned')}
        </Button>
        {onEdit ? (
          <Button size="xs" variant="secondary" onClick={() => onEdit(word)}>
            <Pencil className="h-3.5 w-3.5" />
            {t('action.edit', 'Edit')}
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="iconSm" variant="ghost" aria-label={t('letter.moreActionsAria', 'More actions for {word}', { word: word.word })} title={t('letter.moreTitle', 'More')}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => onReview?.(word)}>
              <span className="flex text-fg2"><RotateCcw className="h-4 w-4" /></span>
              {t('letter.reviewThisWord', 'Review this word')}
            </DropdownMenuItem>
            {aiOk ? (
              <>
                <DropdownMenuItem onSelect={() => setAiDialog('details')}>
                  <span className="flex text-fg2"><Sparkles className="h-4 w-4" /></span>
                  {t('word.aiInsights', 'Word insights (AI)')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setAiDialog('tip')}>
                  <span className="flex text-fg2"><Sparkles className="h-4 w-4" /></span>
                  {t('word.aiTip', 'Remember tip (AI)')}
                </DropdownMenuItem>
              </>
            ) : (
              <>
                <DropdownMenuItem onSelect={() => toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'))}>
                  <span className="flex text-fg2"><Sparkles className="h-4 w-4" /></span>
                  {t('word.aiInsights', 'Word insights (AI)')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => toast.error(t('ai.notConfigured', 'AI assist is off — set a gateway under Settings → AI Gateway.'))}>
                  <span className="flex text-fg2"><Sparkles className="h-4 w-4" /></span>
                  {t('word.aiTip', 'Remember tip (AI)')}
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem danger onSelect={() => setConfirming(true)}>
              <span className="flex"><TrashIcon /></span>
              {t('letter.deleteWord', 'Delete word')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ConfirmDialog
        open={confirming}
        title={t('words.deleteConfirmTitle', 'Delete this word?')}
        message={t('words.deleteConfirmText', '“{word}” and its review history will be removed. This cannot be undone.', { word: word.word })}
        confirmLabel={t('letter.deleteWord', 'Delete word')}
        onOpenChange={setConfirming}
        onConfirm={() => void handleDelete()}
      />

      {aiDialog ? (
        <AiWordInsights
          open
          onOpenChange={(o) => { if (!o) setAiDialog(null); }}
          word={word}
          language={language}
          mode={aiDialog}
        />
      ) : null}
    </article>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}
