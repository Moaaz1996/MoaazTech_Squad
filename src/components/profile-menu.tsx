'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { LOCALES, type Locale } from '@/lib/i18n/config';
import { Link, usePathname } from '@/lib/i18n/navigation';
import type { AccountMenuItem } from '@/lib/account-menu';
import { UI_THEMES, type UiTheme } from '@/lib/theme';

import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { fullLoad } from './full-load';
import { Avatar, initialOf } from './ui/avatar';
import { Icon } from './ui/icons';
import { MenuSegmented, menuSegmentClasses } from './ui/segmented-control';
import { Tooltip } from './ui/tooltip';
import { useAppearance } from './use-appearance';
import { useSignOut } from './use-sign-out';

/** The side menu's fading label (also used here): folds away while the menu is collapsed. */
export const MENU_LABEL =
  'min-w-0 max-w-48 truncate transition-[opacity,max-width] duration-300 ease-smooth menu-collapsed:max-w-0 menu-collapsed:opacity-0';

const ITEM =
  'flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-start text-sm font-medium text-ink hover:bg-surface-2 focus-visible:bg-surface-2';

/**
 * CR-011 FR-101 / US-064 profile menu (design-system.md §7.3): a button with the owner's avatar, e-mail and role at
 * the bottom of the side menu opens a menu with Profile, Security & sessions, Appearance (FR-100), Language
 * (FR-057) and Sign out. Arrow keys move between the items (Left / Right inside a choice), Home / End jump, Esc and
 * a click outside close it and focus goes back to the button. No new screens: Profile and Security open the
 * existing Settings and Security activity pages. CR-020 C2 (US-105, US-106): the person's accounts come first; choosing
 * one opens it and loads the app again, so nothing of the former account stays on the screen (EC-184).
 */
export function ProfileMenu({
  email,
  displayName = null,
  theme: initialTheme,
  accounts,
  accountId,
  collapsed,
  onNavigate,
}: {
  email: string;
  /** CR-012 (FR-102, RULE-081): shown instead of the e-mail when set; never sent anywhere else (D-2). */
  displayName?: string | null;
  theme: UiTheme;
  /** CR-020 C2 (US-105): every account of this login, and the open one. */
  accounts: AccountMenuItem[];
  accountId: string;
  /** The side menu is folded: only the avatar shows, with a tooltip. */
  collapsed: boolean;
  /** Called when an item leads to another page (the phone drawer closes). */
  onNavigate: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const isAdmin = useIsAdmin();
  const pathname = usePathname();
  const menuId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<false | 'first' | 'last'>(false);
  const { theme, choose, result } = useAppearance(initialTheme);
  const signOut = useSignOut();
  const [switching, setSwitching] = useState<{ to: string; error: string | null } | null>(null);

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

  const accountName = (account: AccountMenuItem | undefined) => account?.name ?? t('accounts.individual');
  const openAccount = accounts.find((a) => a.accountId === accountId);

  async function switchTo(to: string) {
    if (to === accountId) return close(true);
    if (switching && !switching.error) return;
    setSwitching({ to, error: null });
    const res = await api(locale, '/me/active-account', { method: 'POST', body: { accountId: to } }).catch(
      () => null,
    );
    if (res?.ok) return fullLoad(`/${locale}`);
    setSwitching({ to, error: res?.problem.title ?? t('errors.INTERNAL_ERROR') });
  }

  const leave = () => {
    close(false);
    onNavigate();
  };
  // CR-012 (design-system.md §7.3): the display name, else the e-mail (DEV-125). The name is shown in its own
  // direction; the e-mail is always left to right.
  const name = displayName || email;
  const nameDir = displayName ? 'auto' : 'ltr';
  const themeIndex = UI_THEMES.indexOf(theme);
  const localeIndex = LOCALES.indexOf(locale);

  return (
    <div ref={wrapper} className="relative">
      {open ? (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          tabIndex={-1}
          aria-label={t('profileMenu.label')}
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
              {displayName ? (
                <bdi dir="ltr" className="max-w-full truncate text-xs text-mute">
                  {email}
                </bdi>
              ) : null}
            </span>
          </div>
          <div role="separator" className="my-1 h-px bg-line" />
          <div
            role="group"
            aria-label={t('accounts.label')}
            className="max-h-56 overflow-y-auto"
            data-testid="account-list"
          >
            {accounts.map((account) => {
              const current = account.accountId === accountId;
              const details = [
                t(`accounts.role.${account.role}`),
                account.status === 'active' ? null : t(`accounts.state.${account.status}`),
                account.created ? t('accounts.createdOn', { date: account.created }) : null,
              ].filter(Boolean);
              return (
                <button
                  key={account.accountId}
                  type="button"
                  role="menuitemradio"
                  aria-checked={current}
                  aria-busy={switching?.to === account.accountId && !switching.error ? true : undefined}
                  tabIndex={-1}
                  data-menu-entry="account"
                  className={ITEM}
                  onClick={() => void switchTo(account.accountId)}
                >
                  <span className="flex min-w-0 flex-1 flex-col items-start">
                    <bdi dir="auto" className="max-w-full truncate font-semibold">
                      {accountName(account)}
                    </bdi>
                    <span className="max-w-full text-xs font-normal text-mute">{details.join(' · ')}</span>
                  </span>
                  {current ? <Icon name="check" size={18} className="shrink-0 text-accent" /> : null}
                </button>
              );
            })}
          </div>
          {switching?.error ? (
            <p role="alert" className="mx-2.5 mb-1 rounded-chip bg-err-bg px-2 py-1 text-xs text-err">
              {switching.error}
            </p>
          ) : null}
          {accounts.some((account) => account.name === null) ? null : (
            <Link
              href="/accounts/new"
              role="menuitem"
              tabIndex={-1}
              data-menu-entry="new-account"
              className={ITEM}
              onClick={leave}
            >
              <Icon name="plus" size={18} className="text-mute" />
              {t('accounts.create')}
            </Link>
          )}
          <div role="separator" className="my-1 h-px bg-line" />
          <Link
            href="/settings#profile"
            role="menuitem"
            tabIndex={-1}
            data-menu-entry="profile"
            className={ITEM}
            onClick={leave}
          >
            <Icon name="profile" size={18} className="text-mute" />
            {t('profileMenu.profile')}
          </Link>
          {openAccount?.name ? (
            <Link
              href="/settings/members"
              role="menuitem"
              tabIndex={-1}
              data-menu-entry="members"
              className={ITEM}
              onClick={leave}
            >
              <Icon name="people" size={18} className="text-mute" />
              {isAdmin ? t('members.menu') : t('members.membership')}
            </Link>
          ) : null}
          {isAdmin ? (
            <Link
              href="/settings/activity"
              role="menuitem"
              tabIndex={-1}
              data-menu-entry="security"
              className={ITEM}
              onClick={leave}
            >
              <Icon name="security" size={18} className="text-mute" />
              {t('profileMenu.security')}
            </Link>
          ) : null}
          <div
            role="none"
            data-menu-entry="appearance"
            className="flex items-center justify-between gap-2 px-2.5 py-1.5"
          >
            <span aria-hidden="true" className="text-sm font-medium text-mute">
              {t('profileMenu.appearance')}
            </span>
            <MenuSegmented label={t('profileMenu.appearance')} count={UI_THEMES.length} index={themeIndex}>
              {UI_THEMES.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={value === theme}
                  tabIndex={-1}
                  className={menuSegmentClasses(value === theme)}
                  onClick={() => void choose(value)}
                >
                  {t(`appearance.${value}`)}
                </button>
              ))}
            </MenuSegmented>
          </div>
          {result?.kind === 'error' ? (
            <p role="alert" className="mx-2.5 mb-1 rounded-chip bg-err-bg px-2 py-1 text-xs text-err">
              {result.text}
            </p>
          ) : null}
          <div
            role="none"
            data-menu-entry="language"
            className="flex items-center justify-between gap-2 px-2.5 py-1.5"
          >
            <span aria-hidden="true" className="text-sm font-medium text-mute">
              {t('profileMenu.language')}
            </span>
            <MenuSegmented label={t('profileMenu.language')} count={LOCALES.length} index={localeIndex}>
              {LOCALES.map((value) => (
                <Link
                  key={value}
                  href={pathname}
                  locale={value}
                  lang={value}
                  hrefLang={value}
                  role="menuitemradio"
                  aria-checked={value === locale}
                  tabIndex={-1}
                  className={menuSegmentClasses(value === locale)}
                  onClick={leave}
                >
                  {t(`languageSwitch.${value}`)}
                </Link>
              ))}
            </MenuSegmented>
          </div>
          <div role="separator" className="my-1 h-px bg-line" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-menu-entry="sign-out"
            className={`${ITEM} text-err hover:bg-err-bg focus-visible:bg-err-bg`}
            onClick={() => {
              close(false);
              void signOut();
            }}
          >
            <Icon name="signOut" size={18} />
            {t('profileMenu.signOut')}
          </button>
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
              data-testid="profile-button-name"
            >
              {name}
            </bdi>
            <bdi
              dir="auto"
              className="max-w-full truncate text-xs text-mute"
              data-testid="profile-button-account"
            >
              {accountName(openAccount)}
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
