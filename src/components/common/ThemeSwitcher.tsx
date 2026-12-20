import type { ReactNode } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { useAppStore } from '@/store/useAppStore';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { ThemePreference } from '@/types';

export function ThemeSwitcher() {
  const theme = useAppStore((s) => s.settings.theme);
  const applyTheme = useAppStore((s) => s.applyTheme);

  const pick = (t: ThemePreference) => {
    applyTheme(t);
    toast(t === 'system' ? 'Theme follows your system' : `${t === 'dark' ? 'Dark' : 'Light'} theme on`);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Theme: ${theme}. Change theme`}
          title={`Theme: ${theme}`}
          className="flex h-[38px] w-[38px] items-center justify-center rounded-btn text-fg2 hover:bg-surface2 hover:text-fg"
        >
          {theme === 'system' ? <Monitor className="h-[18px] w-[18px]" /> : theme === 'dark' ? <Moon className="h-[18px] w-[18px]" /> : <Sun className="h-[18px] w-[18px]" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <ThemeItem icon={<Sun className="h-4 w-4" />} label="Light" checked={theme === 'light'} onClick={() => pick('light')} />
        <ThemeItem icon={<Moon className="h-4 w-4" />} label="Dark" checked={theme === 'dark'} onClick={() => pick('dark')} />
        <ThemeItem icon={<Monitor className="h-4 w-4" />} label="System" checked={theme === 'system'} onClick={() => pick('system')} />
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
