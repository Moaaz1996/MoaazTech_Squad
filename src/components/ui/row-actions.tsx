'use client';

import { Icon, type IconName } from './icons';
import { MENU_ITEM, useMenu } from './popup-menu';

export interface RowAction {
  icon: IconName;
  /** Short name: tooltip and menu entry. */
  label: string;
  /** The name with the title of the row, for screen readers. */
  name: string;
  onSelect: () => void;
  /** A switch that is on, such as a pin. */
  pressed?: boolean;
  danger?: boolean;
  testId?: string;
}

/** CR-042 (RULE-186): the actions of a row: icons, and on a phone one button that opens them as a menu. */
export function RowActions({
  label,
  actions,
  disabled = false,
}: {
  label: string;
  actions: RowAction[];
  disabled?: boolean;
}) {
  const { menuId, wrapper, button, menu, open, setOpen, close, onMenuKeyDown } = useMenu();
  const tone = (a: RowAction) => (a.danger ? 'text-err' : a.pressed ? 'text-accent' : 'text-mute');
  return (
    <div className="me-2 shrink-0">
      <div className="hidden items-center sm:flex">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            aria-pressed={a.pressed}
            aria-label={a.name}
            title={a.label}
            data-testid={a.testId}
            disabled={disabled}
            onClick={a.onSelect}
            className={`grid size-10 place-items-center rounded-control transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50 ${tone(a)}`}
          >
            <Icon name={a.icon} size={18} />
          </button>
        ))}
      </div>
      <div ref={wrapper} className="relative sm:hidden">
        <button
          ref={button}
          type="button"
          aria-haspopup="menu"
          aria-expanded={Boolean(open)}
          aria-controls={open ? menuId : undefined}
          aria-label={label}
          disabled={disabled}
          onClick={() => (open ? close(false) : setOpen('first'))}
          className="grid size-11 place-items-center rounded-control text-mute hover:bg-surface-2"
        >
          <span aria-hidden="true" className="text-xl leading-none font-bold">
            ⋯
          </span>
        </button>
        {open ? (
          <div
            ref={menu}
            id={menuId}
            role="menu"
            tabIndex={-1}
            aria-label={label}
            onKeyDown={onMenuKeyDown}
            className="absolute end-0 top-full z-40 w-56 animate-popover-in rounded-card border border-line bg-surface p-2 shadow-pop"
          >
            {actions.map((a) => (
              <button
                key={a.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  close(true);
                  a.onSelect();
                }}
                className={`${MENU_ITEM} min-h-11 ${a.danger ? 'text-err' : ''}`}
              >
                <Icon name={a.icon} size={18} />
                {a.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
