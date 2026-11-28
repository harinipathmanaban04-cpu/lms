import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';
import { cx } from './ui.jsx';

export default function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const Icon = isDark ? Moon : Sun;
  const label = isDark ? 'Dark' : 'Light';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        toggleTheme();
      }}
      className={cx(
        'h-9 px-3 inline-flex items-center gap-1.5 rounded-full border transition-colors duration-150 cursor-pointer select-none shadow-xs',
        'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--text-primary)]',
        'hover:border-[var(--accent-teal)] hover:bg-[var(--color-surface-tint)]',
        className
      )}
      aria-label={`Switch to ${isDark ? 'Light' : 'Dark'} theme`}
      title={`Current: ${label} Theme (click to switch to ${isDark ? 'Light' : 'Dark'})`}
    >
      <Icon className="h-4 w-4 text-[var(--accent-teal)] shrink-0" />
      <span className="text-xs font-semibold">{label}</span>
    </button>
  );
}
