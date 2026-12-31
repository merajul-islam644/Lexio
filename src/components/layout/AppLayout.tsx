import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { BottomNav } from './BottomNav';
import { WordFormDialog } from '@/components/learning/WordFormDialog';
import { PlansDialog } from '@/components/subscription/PlansDialog';
import { useTheme } from '@/hooks/useTheme';
import { useStudyTracker } from '@/hooks/useStudyTracker';
import { useUiStore } from '@/store/useUiStore';
import { cn } from '@/utils/cn';

export function AppLayout() {
  useTheme();
  useStudyTracker();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const sidebarMinimized = useUiStore((s) => s.sidebarMinimized);
  const toggleSidebarMinimized = useUiStore((s) => s.toggleSidebarMinimized);
  const location = useLocation();

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="fixed left-4 top-3 z-[200] -translate-y-16 rounded-btn bg-accent px-4 py-2.5 font-semibold text-on-accent transition-transform focus-visible:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
      >
        Skip to content
      </a>

      <Sidebar open={drawerOpen} onClose={() => setDrawerOpen(false)} minimized={sidebarMinimized && !drawerOpen} onToggleMinimize={toggleSidebarMinimized} />
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-[55] bg-[rgba(13,16,26,0.4)] backdrop-blur-[1px] lg:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <div className={cn('flex min-h-screen flex-col transition-[margin] duration-200', sidebarMinimized ? 'lg:ml-[64px]' : 'lg:ml-[264px]')}>
        <Topbar onOpenDrawer={() => setDrawerOpen(true)} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-28 pt-6 outline-none md:px-7 lg:pb-24">
          <Outlet />
        </main>
        <BottomNav onOpenDrawer={() => setDrawerOpen(true)} />
      </div>

      <WordFormDialog />
      <PlansDialog />
    </div>
  );
}

export function drawerClasses(open: boolean) {
  return cn('sidebar', open && 'drawer-open');
}
