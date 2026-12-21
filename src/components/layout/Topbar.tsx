import { ChevronDown, PanelLeft } from 'lucide-react';
import { NotificationsPanel } from '@/components/common/NotificationsPanel';
import { ProfileMenu } from '@/components/common/ProfileMenu';
import { UiLanguageSwitcher } from '@/components/common/UiLanguageSwitcher';
import { useUiStore } from '@/store/useUiStore';
import { ThemeSwitcher } from '@/components/common/ThemeSwitcher';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';

export function Topbar({ onOpenDrawer }: { onOpenDrawer: () => void }) {
  const sidebarMinimized = useUiStore((s) => s.sidebarMinimized);
  const toggleSidebarMinimized = useUiStore((s) => s.toggleSidebarMinimized);
  const { t } = useLocalization();
  return (
    <header className="sticky top-0 z-50 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface/85 px-3 backdrop-blur md:px-5">
      <div className="flex min-w-0 items-center gap-2">
        {sidebarMinimized ? (
          <button
            type="button"
            aria-label={t('nav.expandSidebar', 'Expand sidebar')}
            title={t('nav.expandSidebar', 'Expand sidebar')}
            onClick={toggleSidebarMinimized}
            className="flex h-[38px] w-[38px] items-center justify-center rounded-btn text-fg2 hover:bg-surface2 hover:text-fg"
          >
            <PanelLeft className="h-[18px] w-[18px]" />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t('nav.openNavigation', 'Open navigation')}
          onClick={onOpenDrawer}
          className="flex h-[38px] w-[38px] items-center justify-center rounded-btn text-fg hover:bg-surface2 hover:text-fg lg:hidden"
        >
          <ChevronDown className="h-[18px] w-[18px] -rotate-90" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <UiLanguageSwitcher />
        <NotificationsPanel />
        <ThemeSwitcher />
        <ProfileMenu />
      </div>
    </header>
  );
}
