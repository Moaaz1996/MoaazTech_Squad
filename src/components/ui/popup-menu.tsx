'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import { Avatar, initialOf } from './avatar';
import { Icon } from './icons';
import { Tooltip } from './tooltip';

/** The side menu's fading label: folds away while the menu is collapsed. */
export const MENU_LABEL =
  'min-w-0 max-w-48 truncate transition-[opacity,max-width] duration-300 ease-smooth menu-collapsed:max-w-0 menu-collapsed:opacity-0';

export const MENU_ITEM =
  'flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-start text-sm font-medium text-ink hover:bg-surface-2 focus-visible:bg-surface-2';

type Close = (returnFocus: boolean) => void;
const PopupClose = createContext<Close>(() => undefined);
/** Closes the menu the item is in; `true` gives the focus back to the button. */
export const usePopupClose = (): Close => useContext(PopupClose);

export const MenuSeparator = () => <div role="separator" className="my-1 h-px bg-line" />;

/** Opening, closing, focus and keys of a menu button; its items have the role menuitem or menuitemradio. */
export function useMenu() {
  const menuId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<false | 'first' | 'last'>(false);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  }, []);

  const items = () =>
    Array.from(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem],[role=menuitemradio]') ?? []);

  // Focus the first or last item when the menu opens.
  useEffect(() => {
    if (!open) return;
    const list = items();
    (open === 'last' ? list.at(-1) : list[0])?.focus();
  }, [open]);

  // A click outside closes the menu and gives focus back to the button.
  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (wrapper.current?.contains(target)) return;
      const focusable = (target as Element).closest?.('a[href],button,input,select,textarea,[tabindex]');
      close(!focusable);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [open, close]);

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const list = items();
    const active = document.activeElement as HTMLElement | null;
    const index = active ? list.indexOf(active) : -1;
    const move = (to: number) => list[(to + list.length) % list.length]?.focus();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        return move(index + 1);
      case 'ArrowUp':
        event.preventDefault();
        return move(index - 1);
      case 'Home':
        event.preventDefault();
        return move(0);
      case 'End':
        event.preventDefault();
        return move(list.length - 1);
      case 'ArrowLeft':
      case 'ArrowRight': {
        const group = active?.closest('[role=group]');
        if (!group || !active) return;
        event.preventDefault();
        const rtl = getComputedStyle(group).direction === 'rtl';
        const forward = (event.key === 'ArrowRight') !== rtl;
        const radios = Array.from(group.querySelectorAll<HTMLElement>('[role=menuitemradio]'));
        const at = radios.indexOf(active);
        radios[(at + (forward ? 1 : -1) + radios.length) % radios.length]?.focus();
        return;
      }
      case 'Escape':
        event.preventDefault();
        event.stopPropagation(); // the phone drawer stays open; only the menu closes
        return close(true);
      case 'Tab':
        return close(false);
      case ' ':
        // Space activates links too, as it does buttons.
        if (active instanceof HTMLAnchorElement) {
          event.preventDefault();
          active.click();
        }
        return;
    }
  }

  return { menuId, wrapper, button, menu, open, setOpen, close, onMenuKeyDown };
}

/**
 * The menu of the signed-in person at the bottom of the side menu (CR-011 FR-101, design-system.md §7.3): a button with the
 * avatar and the name opens it. Arrow keys move between the items (Left / Right inside a choice), Home / End jump, Esc and
 * a click outside close it and focus goes back to the button. Its items have the role menuitem or menuitemradio.
 */
export function PopupMenu({
  label,
  name,
  nameDir,
  secondLine,
  buttonNote,
  collapsed,
  nameTestId = 'profile-button-name',
  children,
}: {
  label: string;
  name: string;
  nameDir: 'auto' | 'ltr';
  /** Under the name inside the menu, for example the e-mail address. */
  secondLine?: string | null;
  /** Under the name on the button. */
  buttonNote: string;
  /** The side menu is folded: only the avatar shows, with a tooltip. */
  collapsed: boolean;
  nameTestId?: string;
  /** The items; they close the menu with `usePopupClose()`. */
  children: ReactNode;
}) {
  const { menuId, wrapper, button, menu, open, setOpen, close, onMenuKeyDown } = useMenu();
  return (
    <div ref={wrapper} className="relative">
      {open ? (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          tabIndex={-1}
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          data-testid="profile-menu"
          className="absolute bottom-full start-0 z-50 mb-2 w-[17.5rem] origin-bottom animate-popover-in rounded-card border border-line bg-surface p-2 shadow-pop"
        >
          <div role="none" className="flex items-center gap-2.5 px-2 pt-1 pb-2">
            <Avatar initial={initialOf(name)} />
            <span className="flex min-w-0 flex-col items-start">
              <bdi
                dir={nameDir}
                className="max-w-full truncate text-sm font-semibold"
                data-testid="profile-name"
              >
                {name}
              </bdi>
              {secondLine ? (
                <bdi dir="ltr" className="max-w-full truncate text-xs text-mute">
                  {secondLine}
                </bdi>
              ) : null}
            </span>
          </div>
          <MenuSeparator />
          <PopupClose value={close}>{children}</PopupClose>
        </div>
      ) : null}
      <Tooltip label={name} enabled={collapsed}>
        <button
          ref={button}
          type="button"
          aria-haspopup="menu"
          aria-expanded={Boolean(open)}
          aria-controls={open ? menuId : undefined}
          data-testid="profile-button"
          onClick={() => (open ? close(false) : setOpen('first'))}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(event.key === 'ArrowUp' ? 'last' : 'first');
            }
          }}
          className="flex w-full items-center gap-2.5 rounded-[14px] border border-line bg-bg p-2 text-start transition-[border-color,background-color] duration-200 hover:border-accent aria-expanded:border-accent menu-collapsed:justify-center menu-collapsed:gap-0 menu-collapsed:border-transparent menu-collapsed:bg-transparent"
        >
          <Avatar initial={initialOf(name)} />
          <span className={`${MENU_LABEL} flex flex-col items-start leading-tight`}>
            {/* The e-mail is left to right in both languages; a name keeps its own direction. Cut at its end when long. */}
            <bdi
              dir={nameDir}
              className="max-w-full truncate text-sm font-semibold text-ink"
              data-testid={nameTestId}
            >
              {name}
            </bdi>
            <bdi
              dir="auto"
              className="max-w-full truncate text-xs text-mute"
              data-testid="profile-button-account"
            >
              {buttonNote}
            </bdi>
          </span>
          <Icon
            name="chevronUp"
            size={16}
            className={`ms-auto text-mute transition-transform duration-300 ease-spring ${open ? 'rotate-180' : ''} menu-collapsed:hidden`}
          />
        </button>
      </Tooltip>
    </div>
  );
}
