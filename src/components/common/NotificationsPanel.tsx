import { Link } from 'react-router-dom';
import { Bell, RotateCcw, Flame } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { timeAgo } from '@/utils/format';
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
  const unread = notifications.filter((n) => !n.isRead).length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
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
      <PopoverContent className="flex max-h-[70vh] w-[min(360px,calc(100vw-32px))] flex-col p-0">
        <div className="flex items-center justify-between border-b border-line px-2.5 py-2">
          <h3 className="text-[14.5px] font-semibold">Notifications</h3>
          {unread > 0 ? (
            <Button variant="ghost" size="xs" onClick={() => void markAll()}>
              Mark all as read
            </Button>
          ) : null}
        </div>
        <div className="overflow-y-auto p-1.5">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-4 py-7 text-center">
              <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-xl bg-surface2 text-fg2">
                <Bell className="h-5 w-5" />
              </div>
              <p className="text-[13.5px] font-semibold">No notifications yet</p>
              <p className="text-[12.5px] text-fg2">Review reminders and streak updates appear here.</p>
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
                <p className="mt-0.5 text-[11.5px] text-fg3">{timeAgo(n.createdAt)}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-line p-2 text-center">
          <Link to="/notifications" className="inline-block rounded-btn px-2 py-1 text-[13px] font-medium no-underline hover:bg-surface2">
            View all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
