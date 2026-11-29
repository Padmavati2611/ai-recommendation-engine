import {
  AlertCircle,
  ArrowUpRight,
  Heart,
  MessageCircle,
  Plus,
  Send,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.ts';
import type { AssistantChatMessage, Product } from '../types.ts';
import { formatINR } from '../utils/currency.ts';

const WELCOME_MESSAGE: AssistantChatMessage = {
  role: 'assistant',
  content: "Hi! I'm your AI Shopping Assistant. What are you looking for today?",
};

const SUGGESTIONS = [
  'Suggest a laptop under ₹50,000',
  'Best products for students',
  'Find products with good ratings',
  'Recommend based on my interests',
];

interface ShoppingAssistantProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  isWishlisted: (productId: string) => boolean;
  onViewProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
}

interface AssistantProductCardProps {
  product: Product;
  wishlisted: boolean;
  onView: () => void;
  onAddToCart: () => void;
  onToggleWishlist: () => void;
}

function storageKey(userId: string): string {
  return `ai-shopping-assistant:${userId}`;
}

function loadMessages(userId: string): AssistantChatMessage[] {
  try {
    const raw = sessionStorage.getItem(storageKey(userId));
    if (!raw) return [WELCOME_MESSAGE];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [WELCOME_MESSAGE];
    const valid = parsed
      .filter((item): item is AssistantChatMessage => {
        if (!item || typeof item !== 'object') return false;
        const message = item as Partial<AssistantChatMessage>;
        return (
          (message.role === 'user' || message.role === 'assistant') &&
          typeof message.content === 'string'
        );
      })
      .slice(-30);
    if (valid.length === 0) return [WELCOME_MESSAGE];
    return valid[0].role === 'assistant' ? valid : [WELCOME_MESSAGE, ...valid];
  } catch {
    return [WELCOME_MESSAGE];
  }
}

function AssistantProductCard({
  product,
  wishlisted,
  onView,
  onAddToCart,
  onToggleWishlist,
}: AssistantProductCardProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] p-2.5">
      <div className="flex gap-2.5">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-[#F2F0EB]">
          {!imgError ? (
            <img
              src={product.image}
              alt={product.name}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-center text-[10px] text-[#78716C]">
              {product.category}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-display text-xs font-semibold leading-snug text-[#141413]">
              {product.name}
            </span>
            <span className="font-mono text-xs font-medium tabular-nums text-[#141413] shrink-0">
              {formatINR(product.price)}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#78716C]">
            <span>{product.category}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#57534E]">
              <Star className="h-3 w-3 fill-[#B45309] text-[#B45309]" aria-hidden="true" />
              {product.rating.toFixed(1)}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onView}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md border border-[#E6E2DA] bg-white px-2 py-1 text-[11px] font-medium text-[#44403C] transition-colors hover:border-[#141413] hover:text-[#141413]"
            >
              View Product
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onAddToCart}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md bg-[#141413] px-2 py-1 text-[11px] font-medium text-[#FAF9F6] transition-colors hover:bg-[#9A3412]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              Add to Cart
            </button>
            <button
              type="button"
              onClick={onToggleWishlist}
              aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
              title={wishlisted ? 'Remove from wishlist' : 'Add to Wishlist'}
              aria-pressed={wishlisted}
              className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                wishlisted
                  ? 'border-[#9A3412] bg-[#9A3412] text-white'
                  : 'border-[#E6E2DA] bg-white text-[#57534E] hover:border-[#9A3412] hover:text-[#9A3412]'
              }`}
            >
              <Heart className={`h-3 w-3 ${wishlisted ? 'fill-current' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ShoppingAssistant({
  open,
  onOpenChange,
  userId,
  isWishlisted,
  onViewProduct,
  onAddToCart,
  onToggleWishlist,
}: ShoppingAssistantProps) {
  const [messages, setMessages] = useState<AssistantChatMessage[]>(() => loadMessages(userId));
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMessages(loadMessages(userId));
    setError(null);
  }, [userId]);

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey(userId), JSON.stringify(messages));
    } catch {
      return;
    }
  }, [messages, userId]);

  useEffect(() => {
    if (!open) return;
    const element = scrollRef.current;
    if (element) {
      element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
    }
    inputRef.current?.focus();
  }, [messages, sending, open]);

  const send = async (text: string, base: AssistantChatMessage[] = messages) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const next = [...base, { role: 'user' as const, content: trimmed }];
    setMessages(next);
    setInput('');
    setError(null);
    setSending(true);

    try {
      const data = await api.postAssistant({
        message: trimmed,
        userId,
        history: next.slice(-8).map(({ role, content }) => ({ role, content })),
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.reply ?? 'I could not generate a response. Please try again.',
          products: Array.isArray(data.products) ? data.products : [],
          mode: data.mode === 'ai' ? 'ai' : 'catalog',
          notice: data.notice,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach the shopping assistant.');
    } finally {
      setSending(false);
    }
  };

  const retryLast = () => {
    let lastUserIndex = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex < 0) return;
    const text = messages[lastUserIndex].content;
    const base = messages.slice(0, lastUserIndex);
    setMessages(base);
    void send(text, base);
  };

  const dismissError = () => {
    setMessages((prev) => {
      if (prev.length === 0 || prev[prev.length - 1].role !== 'user') return prev;
      return prev.slice(0, -1);
    });
    setError(null);
  };

  const clearChat = () => {
    setMessages([WELCOME_MESSAGE]);
    setInput('');
    setError(null);
    try {
      sessionStorage.removeItem(storageKey(userId));
    } catch {
      return;
    }
    inputRef.current?.focus();
  };

  return (
    <>
      {open && (
        <section
          aria-label="AI Shopping Assistant"
          className="fixed inset-x-3 bottom-20 z-40 flex h-[min(70vh,600px)] max-h-[calc(100dvh-6.5rem)] flex-col overflow-hidden rounded-2xl border border-[#E6E2DA] bg-[#FAF9F6] shadow-[0_24px_60px_-20px_rgba(20,20,19,0.35)] sm:inset-x-auto sm:right-5 sm:w-[400px]"
        >
          <header className="flex items-center gap-2 border-b border-[#E6E2DA] bg-white px-3 py-3 sm:gap-3 sm:px-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#9A3412] text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-sm font-semibold text-[#141413]">
                AI Shopping Assistant
              </h2>
              <p className="truncate text-[11px] text-[#78716C]">
                Budgets, ratings, comparisons & your interests
              </p>
            </div>
            <button
              type="button"
              onClick={clearChat}
              title="Clear chat"
              aria-label="Clear chat"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E6E2DA] text-[#57534E] transition-colors hover:border-[#141413] hover:text-[#141413]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              title="Close assistant"
              aria-label="Close assistant"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E6E2DA] text-[#57534E] transition-colors hover:border-[#141413] hover:text-[#141413]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
            <div className="space-y-3">
              {messages.map((message, index) => (
                <div
                  key={`${index}-${message.role}`}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      message.products && message.products.length > 0 ? 'w-full' : 'max-w-[92%]'
                    } ${
                      message.role === 'user'
                        ? 'rounded-br-sm bg-[#141413] text-[#FAF9F6]'
                        : 'rounded-bl-sm border border-[#E6E2DA] bg-white text-[#44403C]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{message.content}</p>

                    {message.notice && (
                      <p className="mt-2 border-t border-[#E6E2DA] pt-2 text-[10px] leading-relaxed text-[#9A3412]">
                        {message.notice}
                      </p>
                    )}

                    {message.products && message.products.length > 0 && (
                      <div className="mt-2.5 space-y-2">
                        {message.products.map((product) => (
                          <AssistantProductCard
                            key={product.id}
                            product={product}
                            wishlisted={isWishlisted(product.id)}
                            onView={() => {
                              onOpenChange(false);
                              onViewProduct(product);
                            }}
                            onAddToCart={() => onAddToCart(product)}
                            onToggleWishlist={() => onToggleWishlist(product)}
                          />
                        ))}
                      </div>
                    )}

                    {message.role === 'assistant' && message.mode && (
                      <p className="mt-1.5 font-mono text-[10px] text-[#9A3412]">
                        {message.mode === 'ai' ? 'Gemini AI' : 'Catalog engine'}
                      </p>
                    )}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-1.5 rounded-xl rounded-bl-sm border border-[#E6E2DA] bg-white px-3.5 py-3">
                    {[0, 1, 2].map((dot) => (
                      <span
                        key={dot}
                        className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#9A3412]"
                        style={{ animationDelay: `${dot * 130}ms` }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {messages.length === 1 && (
              <div className="mt-4">
                <p className="text-[10px] font-medium tracking-wide text-[#78716C]">
                  TRY ASKING
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void send(suggestion)}
                      className="min-h-9 cursor-pointer rounded-full border border-[#E6E2DA] bg-white px-2.5 py-1.5 text-left text-[11px] text-[#57534E] transition-colors hover:border-[#9A3412] hover:text-[#9A3412]"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="border-t border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-2.5">
              <div className="flex items-center gap-2 text-[11px] text-[#991B1B]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="flex-1">{error}</span>
                <button
                  type="button"
                  onClick={retryLast}
                  className="min-h-9 cursor-pointer px-1 font-semibold underline"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={dismissError}
                  aria-label="Dismiss error"
                  className="flex min-h-9 w-9 cursor-pointer items-center justify-center"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(input);
            }}
            className="flex items-center gap-2 border-t border-[#E6E2DA] bg-white px-3 py-3"
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={1000}
              aria-label="Message AI Shopping Assistant"
              placeholder="Ask about products, budget, ratings..."
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] placeholder:text-[#78716C] focus:border-[#141413] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#9A3412] text-white transition-colors hover:bg-[#7C2D12] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-label={open ? 'Close AI Shopping Assistant' : 'Open AI Shopping Assistant'}
        aria-expanded={open}
        className="fixed right-5 bottom-5 z-40 inline-flex h-12 cursor-pointer items-center gap-2 rounded-full bg-[#141413] px-4 text-sm font-medium text-[#FAF9F6] shadow-[0_10px_28px_-10px_rgba(20,20,19,0.55)] transition-colors hover:bg-[#9A3412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A3412] sm:h-13"
      >
        {open ? (
          <X className="h-5 w-5" aria-hidden="true" />
        ) : (
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">{open ? 'Close' : 'Ask Assistant'}</span>
      </button>
    </>
  );
}
