'use client';

import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';

export type ConfirmModalVariant = 'danger' | 'warning' | 'success' | 'info';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  description?: string;
  bullets?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmModalVariant;
  loading?: boolean;
  /** When true, hides the Cancel button (for alert-style acknowledgements). */
  hideCancel?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}

const VARIANT_STYLES: Record<
  ConfirmModalVariant,
  {
    border: string;
    iconBg: string;
    iconColor: string;
    button: string;
    bulletDot: string;
    Icon: typeof AlertTriangle;
  }
> = {
  danger: {
    border: 'border-red-500/35 shadow-[0_24px_70px_-15px_rgba(239,68,68,0.25)]',
    iconBg: 'bg-red-500/15 border-red-500/30',
    iconColor: 'text-red-400',
    button:
      'bg-gradient-to-r from-red-600 to-rose-500 hover:brightness-110 text-white shadow-lg shadow-red-600/25',
    bulletDot: 'bg-red-400',
    Icon: AlertTriangle,
  },
  warning: {
    border: 'border-orange-500/35 shadow-[0_24px_70px_-15px_rgba(249,115,22,0.25)]',
    iconBg: 'bg-orange-500/15 border-orange-500/30',
    iconColor: 'text-orange-400',
    button:
      'bg-gradient-to-r from-orange-500 to-amber-400 hover:brightness-110 text-black shadow-lg shadow-orange-500/25',
    bulletDot: 'bg-orange-400',
    Icon: AlertTriangle,
  },
  success: {
    border: 'border-emerald-500/35 shadow-[0_24px_70px_-15px_rgba(16,185,129,0.22)]',
    iconBg: 'bg-emerald-500/15 border-emerald-500/30',
    iconColor: 'text-emerald-400',
    button:
      'bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 text-black shadow-lg shadow-emerald-500/25',
    bulletDot: 'bg-emerald-400',
    Icon: CheckCircle2,
  },
  info: {
    border: 'border-blue-500/35 shadow-[0_24px_70px_-15px_rgba(59,130,246,0.22)]',
    iconBg: 'bg-blue-500/15 border-blue-500/30',
    iconColor: 'text-blue-400',
    button:
      'bg-gradient-to-r from-blue-500 to-cyan-400 hover:brightness-110 text-black shadow-lg shadow-blue-500/25',
    bulletDot: 'bg-blue-400',
    Icon: Info,
  },
};

export default function ConfirmModal({
  open,
  title,
  description,
  bullets,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'warning',
  loading = false,
  hideCancel = false,
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onClose]);

  const style = VARIANT_STYLES[variant];
  const Icon = style.Icon;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!loading) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={`relative w-full max-w-md rounded-2xl border bg-[#0d0d16]/95 p-6 backdrop-blur-xl ${style.border}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close button */}
            {!loading && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            {/* Header */}
            <div className="flex items-start gap-3.5 pr-6">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${style.iconBg}`}
              >
                <Icon className={`h-5 w-5 ${style.iconColor}`} />
              </div>
              <div className="min-w-0">
                <h3
                  id="confirm-modal-title"
                  className="font-display text-lg font-bold leading-snug text-white"
                >
                  {title}
                </h3>
                {description && (
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-400 whitespace-pre-line">
                    {description}
                  </p>
                )}
              </div>
            </div>

            {/* Optional bullet list */}
            {bullets && bullets.length > 0 && (
              <ul className="mt-4 max-h-52 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-black/40 p-3.5 text-xs leading-relaxed text-zinc-300">
                {bullets.map((item, idx) => (
                  <li key={`${idx}-${item}`} className="flex items-start gap-2.5">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${style.bulletDot}`}
                    />
                    <span className="break-words">{item}</span>
                  </li>
                ))}
              </ul>
            )}

            {/* Actions */}
            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              {!hideCancel && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={onClose}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  {cancelLabel}
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={onConfirm}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer ${style.button}`}
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{confirmLabel}</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
