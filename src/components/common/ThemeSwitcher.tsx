import type { ReactNode } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '@/store/useAppStore';
import { useLocalization } from '@/lib/i18n/LocalizationProvider';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { ThemePreference } from '@/types';

export function ThemeSwitcher() {
  const theme = useAppStore((s) => s.settings.theme);
  const applyTheme = useAppStore((s) => s.applyTheme);
  const { t } = useLocalization();
  const label = t(`theme.${theme}`, theme);

  const pick = (pref: ThemePreference) => {
    applyTheme(pref);
    toast(pref === 'system'
      ? t('theme.toastSystem', 'Theme follows your system')
      : t('theme.toastOn', '{theme} theme on', { theme: t(`theme.${pref}`, pref) }));
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('theme.ariaChange', 'Theme: {theme}. Change theme', { theme: label })}
          title={t('theme.ariaTitle', 'Theme: {theme}', { theme: label })}
          className="flex h-[38px] w-[38px] items-center justify-center rounded-btn text-fg2 hover:bg-surface2 hover:text-fg"
        >
          {theme === 'system' ? <Monitor className="h-[18px] w-[18px]" /> : theme === 'dark' ? <Moon className="h-[18px] w-[18px]" /> : <Sun className="h-[18px] w-[18px]" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{t('theme.label', 'Theme')}</DropdownMenuLabel>
        <ThemeItem icon={<Sun className="h-4 w-4" />} label={t('theme.light', 'Light')} checked={theme === 'light'} onClick={() => pick('light')} />
        <ThemeItem icon={<Moon className="h-4 w-4" />} label={t('theme.dark', 'Dark')} checked={theme === 'dark'} onClick={() => pick('dark')} />
        <ThemeItem icon={<Monitor className="h-4 w-4" />} label={t('theme.system', 'System')} checked={theme === 'system'} onClick={() => pick('system')} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ThemeItem({ icon, label, checked, onClick }: {
  icon: ReactNode;
  label: string;
  checked: boolean;
  onClick: () => void;
}) {
  return (
    <DropdownMenuItem onSelect={() => onClick()}>
      <span className="flex text-fg2 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
      <span className="flex-1">{label}</span>
      {checked ? <Check className="h-[15px] w-[15px] text-accent-strong" /> : null}
    </DropdownMenuItem>
  );
}
