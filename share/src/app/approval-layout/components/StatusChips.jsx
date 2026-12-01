'use client';

import { ChipRow } from '@/design-system';
import { CHIP_LABELS } from '../data/shape';

/* Narrow the list to one status. The design system's ChipRow; which chips a
   screen shows is the caller's (`chips`). */
export function StatusChips({ chips, counts, value, onChange }) {
  return (
    <ChipRow
      ariaLabel="Status"
      value={value}
      onChange={onChange}
      items={chips.map((k) => ({ key: k, label: CHIP_LABELS[k] ?? k, count: counts[k] ?? 0 }))}
    />
  );
}
