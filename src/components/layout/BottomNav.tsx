import { NavLink } from 'react-router-dom';
import { Home, Layers, RotateCcw, Search } from 'lucide-react';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { cn } from '@/utils/cn';

const items = [
  { to: '/overview', labelKey: 'nav.overview', fallback: 'Overview', icon: Home },
  { to: '/review', labelKey: 'nav.review', fallback: 'Review', icon: RotateCcw },
  { to: '/search', labelKey: 'nav.search', fallback: 'Search', icon: Search },
];

export function BottomNav({ onOpenDrawer }: { onOpenDrawer: () => void }) {
  const { t } = useLocalization();
  return (
    <nav
      aria-label={t('nav.quickNavigation', 'Quick navigation')}
      className="fixed inset-x-0 bottom-0 z-[55] flex border-t border-line bg-surface px-2 pb-[calc(8px+env(safe-area-inset-bottom))] pt-1.5 md:hidden"
    >
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) => cn(
            'flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-btn px-1 py-1.5 text-[11px] font-semibold no-underline',
            isActive ? 'text-accent-strong' : 'text-fg2 hover:bg-surface2',
          )}
        >
          <item.icon className="h-5 w-5" />
          {t(item.labelKey, item.fallback)}
        </NavLink>
      ))}
      <button
        type="button"
        onClick={onOpenDrawer}
        className="flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-btn px-1 py-1.5 text-[11px] font-semibold text-fg2 hover:bg-surface2"
      >
        <Layers className="h-5 w-5" />
        {t('nav.levels', 'Levels')}
      </button>
    </nav>
  );
}
