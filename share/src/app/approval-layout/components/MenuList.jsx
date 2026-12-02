'use client';

import { Icon, Popover, cx } from '@/design-system';

/* A short pick-one menu dropped from its trigger — "By team / By person /
   By day", "View as another level". The design system's Popover, rows of
   44px buttons, a tick on the one in use. */
export function MenuList({ open, onOpenChange, trigger, label, items, value, onPick, align = 'start', popupClassName }) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange} backName="approval-menu">
      {trigger}
      <Popover.Portal>
        <Popover.Positioner surface="app" side="bottom" align={align}>
          <Popover.Popup aria-label={label} className={cx('flex min-w-48 flex-col gap-0.5 p-1.5', popupClassName)}>
            {items.map((it) => {
              const on = it.key === value;
              return (
                <button
                  key={it.key}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  onClick={() => {
                    onPick(it.key);
                    onOpenChange(false);
                  }}
                  className={cx(
                    'flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-left text-13 font-medium transition-colors',
                    on ? 'bg-brand-tint text-brand-text' : 'text-heading hover:bg-brand-tint-weak',
                  )}
                >
                  {it.icon ? <Icon name={it.icon} size="sm" /> : null}
                  <span className="min-w-0 flex-1">{it.label}</span>
                  {on ? <Icon name="check" size="sm" /> : null}
                </button>
              );
            })}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
