import { Bell, Flame, RotateCcw } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { timeAgo } from '@/utils/format';
import type { NotificationType } from '@/types';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/card';
import { cn } from '@/utils/cn';

const TYPE_ICON: Record<NotificationType, React.ReactNode> = {
  review_reminder: <RotateCcw className="h-[17px] w-[17px]" />,
  streak: <Flame className="h-[17px] w-[17px]" />,
  system: <Bell className="h-[17px] w-[17px]" />,
};

export default function NotificationsPage() {
  const notifications = useAppStore((s) => s.notifications);
  const markAll = useAppStore((s) => s.markAllNotificationsRead);
  const unread = notifications.filter((n) => !n.isRead).length;

  return (
    <section className="animate-page-in">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight max-md:text-[23px]">Notifications</h1>
          <p className="mt-1 text-[14px] text-fg2">
            {unread > 0 ? `${unread} unread of ${notifications.length}` : `${notifications.length} total`}
          </p>
        </div>
        {notifications.length > 0 ? (
          <Button variant="secondary" onClick={() => void markAll()}>Mark all as read</Button>
        ) : null}
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-[22px] w-[22px]" />}
          title="No notifications yet"
          text="Review reminders and streak updates will appear here as you learn."
        />
      ) : (
        <div className="flex flex-col gap-2">
          {notifications.map((n) => (
            <article
              key={n.id}
              className={cn(
                'flex items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3.5',
                !n.isRead && 'border-accent bg-accent-softer',
              )}
            >
              <span className={cn('mt-0.5 flex', !n.isRead ? 'text-accent-strong' : 'text-fg2')}>
                {TYPE_ICON[n.type] ?? <Bell className="h-[17px] w-[17px]" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn('text-[14px]', !n.isRead ? 'font-bold' : 'font-semibold')}>{n.title}</p>
                <p className="mt-0.5 text-[13px] text-fg2">{n.message}</p>
                <p className="mt-1 text-[11.5px] text-fg3">{timeAgo(n.createdAt)}</p>
              </div>
              {!n.isRead ? <span className="sr-only">Unread</span> : null}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
