'use client';

import { useState } from 'react';
import { Popover } from '@/design-system';
import { MenuList } from './MenuList';

/* Who is deciding, and a way to look at the same items as another level of
   the chain — what needs you depends on your level. */
export function ApprovingAs({ viewers, value, onChange }) {
  const [open, setOpen] = useState(false);
  const v = viewers[value] ?? viewers[0];
  if (!v) return null;

  return (
    <div className="flex items-center justify-between gap-2 text-12 text-ds-secondary">
      <span className="min-w-0 truncate">
        Approving as{' '}
        <span className="font-semibold text-heading">
          {v.name} · {v.role}
        </span>
      </span>
      {viewers.length > 1 ? (
        <MenuList
          open={open}
          onOpenChange={setOpen}
          label="View as another level"
          align="end"
          value={String(value)}
          onPick={(k) => onChange(Number(k))}
          items={viewers.map((x, i) => ({ key: String(i), label: `${x.name} · ${x.role}` }))}
          trigger={
            <Popover.Trigger className="min-h-9 shrink-0 font-medium text-brand-text hover:text-brand-hover">
              View as another level
            </Popover.Trigger>
          }
        />
      ) : null}
    </div>
  );
}
