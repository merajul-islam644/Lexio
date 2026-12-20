import * as React from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';
import { cn } from '@/utils/cn';

const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      'peer h-[18px] w-[18px] shrink-0 cursor-pointer rounded border border-line2 bg-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-app disabled:opacity-50',
      'data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-on-accent',
      className,
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator className="flex items-center justify-center">
      <Check className="h-3.5 w-3.5" strokeWidth={3} />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = 'Checkbox';

/** Checkbox with a persistent text label — ≥44px touch row (spec §11). */
export function CheckboxRow({ checked, onCheckedChange, id, children }: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={id} className="flex min-h-[44px] cursor-pointer items-center gap-2.5 py-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onCheckedChange(v === true)} />
      <span className="text-[14px]">{children}</span>
    </label>
  );
}

/** Segmented radio-card group (difficulty) — native radios keep arrow keys. */
export function SegmentedControl<T extends string>({ name, value, onChange, options, columns = 3 }: {
  name: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint?: string }[];
  columns?: number;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={name}
      className="grid gap-1.5"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const id = `${name}-${opt.value}`;
        return (
          <label
            key={opt.value}
            htmlFor={id}
            className={`flex cursor-pointer flex-col gap-0.5 rounded-btn border bg-surface px-3 py-2.5 transition-colors hover:border-line2 ${
              value === opt.value ? 'border-accent bg-accent-softer' : 'border-line'
            } focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-app`}
          >
            <input
              id={id}
              type="radio"
              name={name}
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              className="sr-only"
            />
            <span className="text-[13.5px] font-semibold">{opt.label}</span>
            {opt.hint ? <span className="text-[11.5px] text-fg2">{opt.hint}</span> : null}
          </label>
        );
      })}
    </div>
  );
}
