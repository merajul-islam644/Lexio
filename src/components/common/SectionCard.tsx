import type { ReactNode } from 'react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';

/** Titled card section shared by the Profile and Settings pages. */
export function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="mb-1.5">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      {desc ? <p className="-mt-1 mb-3 text-[13px] text-fg2">{desc}</p> : null}
      {children}
    </Card>
  );
}
