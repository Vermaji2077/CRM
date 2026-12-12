import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Trophy, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatINR, formatLakhs } from './dealUtils';

interface DealWinCelebrationProps {
  wonDeal: { name: string; companyName: string; value: number } | null;
  onDismiss: () => void;
}

const CONFETTI_COLORS = [
  'bg-emerald-400',
  'bg-amber-400',
  'bg-blue-400',
  'bg-purple-400',
  'bg-pink-400',
  'bg-cyan-400',
];

export const DealWinCelebration: React.FC<DealWinCelebrationProps> = ({ wonDeal, onDismiss }) => {
  const particles = useMemo(
    () =>
      Array.from({ length: 34 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 29 + 7) % 100}%`,
        delay: (idx % 7) * 0.06,
        duration: 1.7 + (idx % 5) * 0.28,
        rotate: (idx % 2 === 0 ? 1 : -1) * (180 + (idx * 37) % 240),
        driftX: ((idx % 9) - 4) * 18,
        sizeClass: idx % 3 === 0 ? 'w-2.5 h-2.5 rounded-full' : 'w-2 h-3.5 rounded-xs',
        colorClass: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
      })),
    []
  );

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {wonDeal && (
        <div className="fixed inset-0 z-[120] pointer-events-none flex flex-col items-center justify-start pt-6 px-4 overflow-hidden">
          {/* Confetti shower */}
          {particles.map((p) => (
            <motion.span
              key={p.id}
              initial={{ opacity: 1, y: -30, x: 0, rotate: 0, scale: 0.9 }}
              animate={{
                opacity: [1, 1, 0],
                y: ['0vh', '82vh'],
                x: [0, p.driftX, p.driftX * 1.4],
                rotate: [0, p.rotate],
                scale: [0.9, 1.15, 0.85],
              }}
              transition={{
                duration: p.duration,
                delay: p.delay,
                ease: 'easeOut',
              }}
              style={{ left: p.left }}
              className={`fixed top-0 ${p.sizeClass} ${p.colorClass} shadow-xs`}
            />
          ))}

          {/* Victory Banner */}
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="pointer-events-auto relative max-w-lg w-full rounded-2xl border border-emerald-400/50 bg-slate-900/95 text-white shadow-2xl shadow-emerald-900/40 backdrop-blur-xl px-5 py-4 flex items-center gap-4"
          >
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/30">
              <Trophy className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Deal Closed WON</span>
              </div>
              <p className="text-sm font-bold text-white truncate mt-0.5">{wonDeal.name}</p>
              <p className="text-xs text-slate-300 mt-0.5">
                {wonDeal.companyName} •{' '}
                <span className="font-mono font-bold text-emerald-300">
                  {formatINR(wonDeal.value)} ({formatLakhs(wonDeal.value)})
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss victory banner"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
