import { AlertCircle, Check, Star, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState, type FormEvent } from 'react';

export interface FeedbackDraft {
  helpful: boolean;
  rating: number | null;
  comment: string | null;
}

export type FeedbackStatus = 'idle' | 'submitting' | 'saved' | 'error';

interface RecommendationFeedbackProps {
  productName: string;
  status: FeedbackStatus;
  savedHelpful?: boolean;
  error?: string | null;
  onSubmit: (draft: FeedbackDraft) => Promise<void>;
}

const MAX_COMMENT_LENGTH = 500;

export function RecommendationFeedback({
  productName,
  status,
  savedHelpful,
  error,
  onSubmit,
}: RecommendationFeedbackProps) {
  const [helpful, setHelpful] = useState<boolean | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const submitting = status === 'submitting';
  const locked = status === 'saved' || submitting;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (locked) return;

    if (helpful === null) {
      setLocalError('Choose Helpful or Not Helpful before saving.');
      return;
    }
    if (rating != null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
      setLocalError('Rating must be between 1 and 5 stars.');
      return;
    }
    const trimmed = comment.trim();
    if (trimmed.length > MAX_COMMENT_LENGTH) {
      setLocalError(`Feedback comment must be ${MAX_COMMENT_LENGTH} characters or fewer.`);
      return;
    }

    setLocalError(null);
    await onSubmit({
      helpful,
      rating,
      comment: trimmed || null,
    });
  };

  return (
    <div className="mt-4 border-t border-[#F0EDE6] pt-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#78716C]">
          Was this recommendation helpful?
        </span>
        {status === 'saved' && (
          <span className="inline-flex items-center gap-1 rounded-md bg-[#ECFDF5] px-2 py-1 text-[11px] font-medium text-[#166534]">
            <Check className="h-3 w-3" aria-hidden="true" />
            {savedHelpful === false ? 'Not Helpful saved' : 'Helpful saved'}
          </span>
        )}
      </div>

      <form onSubmit={(event) => void submit(event)} className="mt-2.5 space-y-2.5">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-label={`Mark ${productName} recommendation as helpful`}
            aria-pressed={helpful === true}
            disabled={locked}
            onClick={() => {
              setHelpful(true);
              setLocalError(null);
            }}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A3412] disabled:cursor-not-allowed disabled:opacity-60 ${
              helpful === true
                ? 'border-[#166534] bg-[#ECFDF5] text-[#166534]'
                : 'border-[#E6E2DA] bg-white text-[#57534E] hover:border-[#166534] hover:text-[#166534]'
            }`}
          >
            <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
            Helpful
          </button>
          <button
            type="button"
            aria-label={`Mark ${productName} recommendation as not helpful`}
            aria-pressed={helpful === false}
            disabled={locked}
            onClick={() => {
              setHelpful(false);
              setLocalError(null);
            }}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A3412] disabled:cursor-not-allowed disabled:opacity-60 ${
              helpful === false
                ? 'border-[#DC2626]/40 bg-[#FEF2F2] text-[#991B1B]'
                : 'border-[#E6E2DA] bg-white text-[#57534E] hover:border-[#991B1B] hover:text-[#991B1B]'
            }`}
          >
            <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
            Not Helpful
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1" aria-label="Optional star rating">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              aria-label={`Rate recommendation ${star} star${star === 1 ? '' : 's'}`}
              aria-pressed={rating === star}
              disabled={locked}
              onClick={() => {
                setRating(star);
                setLocalError(null);
              }}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#9A3412] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Star
                className={`h-4 w-4 ${rating != null && star <= rating ? 'fill-[#B45309] text-[#B45309]' : 'text-[#A8A29E]'}`}
                aria-hidden="true"
              />
            </button>
          ))}
          {rating != null && !locked && (
            <button
              type="button"
              onClick={() => setRating(null)}
              className="ml-1 cursor-pointer text-[11px] text-[#78716C] hover:text-[#141413] hover:underline"
            >
              Clear rating
            </button>
          )}
        </div>

        <textarea
          aria-label={`Optional feedback comment for ${productName}`}
          value={comment}
          maxLength={MAX_COMMENT_LENGTH}
          rows={2}
          disabled={locked}
          onChange={(event) => {
            setComment(event.target.value);
            setLocalError(null);
          }}
          placeholder="Optional comment (max 500 characters)"
          className="w-full resize-none rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] placeholder:text-[#78716C] focus:border-[#141413] focus:outline-none disabled:opacity-60"
        />

        {(localError || (status === 'error' && error)) && (
          <p className="inline-flex items-start gap-1.5 text-[11px] text-[#991B1B]">
            <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {localError ?? error}
          </p>
        )}

        {!locked && (
          <button
            type="submit"
            disabled={helpful === null}
            className="min-h-9 cursor-pointer rounded-lg bg-[#141413] px-3 py-1.5 text-[11px] font-medium text-[#FAF9F6] transition-colors hover:bg-[#9A3412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A3412] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save feedback
          </button>
        )}
      </form>
    </div>
  );
}
