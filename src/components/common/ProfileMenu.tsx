import { useNavigate } from 'react-router-dom';
import { LogOut, Sliders, User } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export function ProfileMenu() {
  const profile = useAppStore((s) => s.profile);
  const signOut = useAppStore((s) => s.signOut);
  const navigate = useNavigate();
  const { t } = useLocalization();
  const initials = (profile?.displayName || 'L')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('profile.menu', 'Account menu')}
          title={profile?.displayName || 'Account'}
          className="ml-0.5 flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-[12.5px] font-bold text-accent-strong transition-shadow hover:ring-2 hover:ring-accent"
        >
          {initials}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-[240px]">
        <div className="mb-1.5 border-b border-line px-2.5 py-2.5">
          <p className="text-[14px] font-semibold">{profile?.displayName ?? t('profile.defaultName', 'Learner')}</p>
          <p className="text-[12.5px] text-fg2">{profile?.email || t('profile.noEmail', 'No email set')}</p>
        </div>
        <DropdownMenuItem onSelect={() => navigate('/settings/profile')}>
          <span className="flex text-fg2"><User className="h-4 w-4" /></span>
          {t('profile.settings', 'Profile settings')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/settings/learning')}>
          <span className="flex text-fg2"><Sliders className="h-4 w-4" /></span>
          {t('profile.learningPrefs', 'Learning preferences')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          danger
          onSelect={async () => {
            await signOut();
            navigate('/welcome');
            toast(t('profile.signedOutToast', 'Signed out'));
          }}
        >
          <span className="flex"><LogOut className="h-4 w-4" /></span>
          {t('profile.signOut', 'Sign out')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
