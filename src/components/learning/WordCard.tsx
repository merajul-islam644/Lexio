import { useState } from 'react';
import { Check, CheckCircle2, Flame, MoreHorizontal, Pencil, RotateCcw, Target } from 'lucide-react';
import { toast } from 'sonner';
import type { Difficulty, LanguageCatalogEntry, LearningStatus, LearningWord } from '@/types';
import { useAppStore } from '@/store/useAppStore';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/utils/cn';

const DIFFICULTY_META: Record<Difficulty, { label: string; variant: 'easy' | 'medium' | 'hard'; icon: React.ReactNode }> = {
  easy: { label: 'Easy', variant: 'easy', icon: <CheckCircle2 className="h-3 w-3" /> },
  medium: { label: 'Medium', variant: 'medium', icon: <Target className="h-3 w-3" /> },
  hard: { label: 'Hard', variant: 'hard', icon: <Flame className="h-3 w-3" /> },
};

const STATUS_META: Record<LearningStatus, { label: string; variant: 'neutral' | 'accent' | 'success'; icon?: React.ReactNode }> = {
  not_learned: { label: 'Not learned', variant: 'neutral' },
  learning: { label: 'Learning', variant: 'accent' },
  learned: { label: 'Learned', variant: 'success', icon: <Check className="h-3 w-3" /> },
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
  const [confirming, setConfirming] = useState(false);
  const diff = DIFFICULTY_META[word.difficulty];
  const status = STATUS_META[word.learningStatus];
  const learned = word.learningStatus === 'learned';

  const toggleLearned = async () => {
    try {
      const next = learned ? 'learning' : 'learned';
      await editWord(word.id, { learningStatus: next });
      toast(learned ? `“${word.word}” back to learning` : `“${word.word}” marked as learned`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the word');
    }
  };

  const handleDelete = async () => {
    try {
      await deleteWord(word.id);
      toast('Word deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the word');
    }
  };

  return (
    <article
      data-word-id={word.id}
      className={cn('border-b border-line py-3.5 last:border-b-0', flash && 'animate-card-flash')}
    >
      <div className="flex items-start justify-between gap-3.5 max-md:flex-col max-md:gap-2">
        <div className="min-w-0">
          <h4 className="text-[18px] font-bold leading-[1.3] tracking-tight" lang={language?.code}>
            {word.word}
          </h4>
          <p className="mt-0.5 text-[14px] text-fg2">{word.meaning}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-start justify-end gap-1.5 max-md:justify-start">
          <Badge variant={diff.variant} title={`Difficulty: ${diff.label}`}>
            <span className="h-[7px] w-[7px] rounded-full bg-current opacity-80" aria-hidden="true" />
            {diff.icon}
            {diff.label}
          </Badge>
          {word.isFrequentlyForgotten ? (
            <Badge variant="warning" title="Marked as often forgotten">
              <RotateCcw className="h-3 w-3" />
              Forgotten often
            </Badge>
          ) : null}
          <Badge variant={status.variant} title={`Status: ${status.label}`}>
            {status.icon}
            {status.label}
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
          {language?.mark ?? ''} · {word.cefrLevel} / {word.letterKey} · added {word.learningDate}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="xs" variant="secondary" onClick={() => void toggleLearned()}>
          {learned ? <RotateCcw className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {learned ? 'Mark as learning' : 'Mark as learned'}
        </Button>
        {onEdit ? (
          <Button size="xs" variant="secondary" onClick={() => onEdit(word)}>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="iconSm" variant="ghost" aria-label={`More actions for ${word.word}`} title="More">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={() => onReview?.(word)}>
              <span className="flex text-fg2"><RotateCcw className="h-4 w-4" /></span>
              Review this word
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem danger onSelect={() => setConfirming(true)}>
              <span className="flex"><TrashIcon /></span>
              Delete word
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ConfirmDialog
        open={confirming}
        title="Delete this word?"
        message={`“${word.word}” and its review history will be removed. This cannot be undone.`}
        confirmLabel="Delete word"
        onOpenChange={setConfirming}
        onConfirm={() => void handleDelete()}
      />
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
