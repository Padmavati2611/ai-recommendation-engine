import { CheckCircle2, Minus, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CartItem } from '../types.ts';
import { formatINR } from '../utils/currency.ts';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onCheckout: () => Promise<boolean>;
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemove,
  onCheckout,
}: CartDrawerProps) {
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const handleCompleteOrder = async () => {
    setSubmitting(true);
    try {
      const saved = await onCheckout();
      if (saved) {
        setConfirmedOrder(`Order #AC-${Math.floor(1000 + Math.random() * 9000)} Confirmed`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141413]/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Cart"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-[#E6E2DA] bg-[#FAF9F6] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E6E2DA] px-4 py-4 sm:px-6">
          <h2 className="font-display text-lg font-semibold text-[#141413]">Your Cart</h2>
          <button
            type="button"
            onClick={() => {
              setConfirmedOrder(null);
              onClose();
            }}
            aria-label="Close cart"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[#E6E2DA] bg-white text-[#141413] transition-colors hover:bg-[#F2F0EB]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {confirmedOrder ? (
            <div className="rounded-xl border border-[#16A34A]/30 bg-white p-6 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-[#16A34A]" />
              <h3 className="mt-3 font-display text-lg font-semibold text-[#141413]">
                {confirmedOrder}
              </h3>
              <p className="mt-2 text-sm text-[#57534E]">
                Purchase interactions have been saved to the database, and your AI recommendations have been refreshed.
              </p>
              <button
                type="button"
                onClick={() => {
                  setConfirmedOrder(null);
                  onClose();
                }}
                    className="min-h-11 cursor-pointer rounded-lg bg-[#141413] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2C2C2A]"
              >
                Continue Browsing
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-display text-base font-medium text-[#141413]">Your cart is empty</p>
              <p className="mt-1 text-sm text-[#78716C]">
                Add products from the catalog or recommendations to test purchase tracking.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E6E2DA]">
              {items.map((item) => (
                <li key={item.product.id} className="flex gap-4 py-4">
                  <img
                    src={item.product.image}
                    alt={item.product.name}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="h-20 w-24 rounded-lg bg-[#F2F0EB] object-cover shrink-0"
                  />
                  <div className="flex flex-1 flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-semibold text-[#141413]">
                          {item.product.name}
                        </h3>
                        <p className="text-xs text-[#78716C]">{item.product.category}</p>
                      </div>
                      <span className="font-mono text-sm font-medium tabular-nums text-[#141413]">
                        {formatINR(item.product.price * item.quantity)}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-[#E6E2DA] bg-white">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.product.id, -1)}
                          aria-label="Decrease quantity"
                          className="flex h-10 w-10 cursor-pointer items-center justify-center text-[#44403C] transition-colors hover:text-[#141413]"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="px-2.5 font-mono text-xs tabular-nums text-[#141413]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.product.id, 1)}
                          aria-label="Increase quantity"
                          className="flex h-10 w-10 cursor-pointer items-center justify-center text-[#44403C] transition-colors hover:text-[#141413]"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemove(item.product.id)}
                        aria-label={`Remove ${item.product.name}`}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#78716C] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && !confirmedOrder && (
          <div className="border-t border-[#E6E2DA] bg-white px-4 py-5 sm:px-6">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#57534E]">Subtotal</span>
              <span className="font-mono text-lg font-semibold tabular-nums text-[#141413]">
                {formatINR(subtotal)}
              </span>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleCompleteOrder()}
              className="mt-4 min-h-12 w-full cursor-pointer rounded-lg bg-[#141413] px-5 py-3 text-sm font-medium text-[#FAF9F6] transition-colors hover:bg-[#9A3412] disabled:opacity-60"
            >
              {submitting ? 'Recording Purchase...' : 'Complete Purchase'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
