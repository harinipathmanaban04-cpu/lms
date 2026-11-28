import { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const Ctx = createContext(null);
export const useToast = () => useContext(Ctx);

const ICON = { success: CheckCircle2, error: AlertCircle, info: Info };
const TONE = { success: 'text-[#078F91] dark:text-[#19B3B6]', error: 'text-rose-500 dark:text-rose-400', info: 'text-[var(--text-secondary)]' };

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const remove = (id) => setItems((l) => l.filter((t) => t.id !== id));
  const push = useCallback((kind, message, title) => {
    const id = Math.random().toString(36).slice(2);
    setItems((l) => [...l.slice(-3), { id, kind, message, title }]);
    setTimeout(() => remove(id), kind === 'error' ? 6000 : 3800);
  }, []);
  const api = {
    success: (m, t) => push('success', m, t), error: (m, t) => push('error', typeof m === 'string' ? m : m?.message || 'Something went wrong', t), info: (m, t) => push('info', m, t),
  };
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-[min(92vw,360px)]" aria-live="polite">
        {items.map((t) => {
          const Icon = ICON[t.kind];
          const accent = t.kind === 'success' ? 'card-accent-green' : t.kind === 'error' ? 'card-accent-red' : t.kind === 'warn' ? 'card-accent-orange' : 'card-accent-teal';
          return (
            <div key={t.id} className={`card ${accent} flex items-start gap-3 p-3.5 shadow-pop animate-slideIn`}>
              <Icon className={`h-5 w-5 mt-0.5 shrink-0 ${TONE[t.kind]}`} />
              <div className="min-w-0 flex-1">
                {t.title && <p className="text-sm font-semibold text-[var(--text-primary)]">{t.title}</p>}
                <p className="text-sm text-[var(--text-secondary)] break-words">{t.message}</p>
              </div>
              <button onClick={() => remove(t.id)} className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]" aria-label="Dismiss"><X className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
