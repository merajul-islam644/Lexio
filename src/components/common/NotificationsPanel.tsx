import { Link } from 'react-router-dom';
import { Bell, RotateCcw, Flame } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { timeAgo } from '@/utils/format';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import type { NotificationType } from '@/types';
import { cn } from '@/utils/cn';

const TYPE_ICON: Record<NotificationType, React.ReactNode> = {
  review_reminder: <RotateCcw className="h-[17px] w-[17px]" />,
  streak: <Flame className="h-[17px] w-[17px]" />,
  system: <Bell className="h-[17px] w-[17px]" />,
};

export function NotificationsPanel() {
  const notifications = useAppStore((s) => s.notifications);
  const markAll = useAppStore((s) => s.markAllNotificationsRead);
  const { t } = useLocalization();
  const timeLabels = {
    justNow: t('time.justNow', 'just now'),
    minAgo: t('time.minAgo', '{n}m ago'),
    hourAgo: t('time.hourAgo', '{n}h ago'),
    yesterday: t('time.yesterday', 'yesterday'),
  };
  const unread = notifications.filter((n) => !n.isRead).length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0
            ? t('notifications.ariaUnread', 'Notifications, {n} unread', { n: unread })
            : t('notifications.aria', 'Notifications')}
          className="relative flex h-[38px] w-[38px] items-center justify-center rounded-btn text-fg2 hover:bg-surface2 hover:text-fg"
        >
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 ? (
            <span className="absolute right-1 top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full border-2 border-surface bg-danger px-1 text-[10px] font-bold text-white dark:text-[#1d0e0e]">
              {unread > 9 ? '9+' : unread}
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      {/* collisionPadding keeps a 16px gutter on phone — without it Radix
          parks the shifted panel flush against the viewport edge. */}
      <PopoverContent collisionPadding={16} className="flex max-h-[70vh] w-[min(360px,calc(100vw-32px))] flex-col p-0">
        <div className="flex items-center justify-between border-b border-line px-2.5 py-2">
          <h3 className="text-[14.5px] font-semibold">{t('notifications.title', 'Notifications')}</h3>
          <Button variant="ghost" size="xs" onClick={() => void markAll()} disabled={unread === 0}>
            {t('notifications.markAllRead', 'Mark all as read')}
          </Button>
        </div>
        <div className="overflow-y-auto p-1.5">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-4 py-7 text-center">
              <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-surface2 text-fg2">
                <Bell className="h-5 w-5" />
              </div>
              <p className="text-[13.5px] font-semibold">{t('notifications.emptyTitle', 'No notifications yet')}</p>
              <p className="text-[12.5px] text-fg2">{t('notifications.emptyText', 'Review reminders and streak updates appear here.')}</p>
            </div>
          ) : null}
          {notifications.slice(0, 8).map((n) => (
            <div
              key={n.id}
              className={cn('flex gap-2.5 rounded-btn p-2.5 hover:bg-surface2', !n.isRead && 'font-semibold')}
            >
              <span
                aria-hidden="true"
                className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.isRead ? 'bg-line2' : 'bg-accent')}
              />
              <div className="min-w-0">
                <p className={cn('text-[13.5px]', !n.isRead && 'font-semibold')}>{n.title}</p>
                <p className="text-[12.5px] text-fg2">{n.message}</p>
                <p className="mt-0.5 text-[11.5px] text-fg3">{timeAgo(n.createdAt, timeLabels)}</p>
              </div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
