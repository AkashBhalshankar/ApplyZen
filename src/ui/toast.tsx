import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon } from './icons';

const EVT = 'zen-toast';

/** Show a short confirmation from anywhere on the page. */
export interface ToastAction { label: string; run: () => void }
export const toast = (message: string, icon?: string, action?: ToastAction) => window.dispatchEvent(new CustomEvent(EVT, { detail: { message, icon, action } }));

export function Toaster() {
  const [items, setItems] = useState<{ id: number; m: string; icon?: string; action?: ToastAction }[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const id = Date.now() + Math.random();
      const d = (e as CustomEvent).detail as { message: string; icon?: string; action?: ToastAction };
      setItems((x) => [...x, { id, m: d.message, icon: d.icon, action: d.action }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), d.action ? 6000 : 2400);
    };
    addEventListener(EVT, on);
    return () => removeEventListener(EVT, on);
  }, []);
  return (
    <div className="fixed top-6 right-6 z-50 flex flex-col gap-2" role="status" aria-live="polite">
      <AnimatePresence>
        {items.map((i) => (
          <motion.div key={i.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }} className="glass px-4 py-2 text-sm flex items-center gap-2 shadow-lg">
            <span className="ta">{i.icon ?? <Icon name="check" />}</span>{i.m}
            {i.action && <button className="btn !py-0.5 !px-2 text-xs ml-2" onClick={() => { i.action!.run(); setItems((x) => x.filter((y) => y.id !== i.id)); }}>{i.action.label}</button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
