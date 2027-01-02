'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { AccountMenuItem } from '@/lib/account-menu';
import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import type { UiTheme } from '@/lib/theme';

import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { fullLoad } from './full-load';
import { AppearanceChoice, LanguageChoice } from './menu-choices';
import { useShellMenu } from './shell-frame';
import { Icon } from './ui/icons';
import { MENU_ITEM, MenuSeparator, PopupMenu, usePopupClose } from './ui/popup-menu';
import { useAppearance } from './use-appearance';
import { useSignOut } from './use-sign-out';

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
}: {
  email: string;
  /** CR-012 (FR-102, RULE-081): shown instead of the e-mail when set; never sent anywhere else (D-2). */
  displayName?: string | null;
  theme: UiTheme;
  /** CR-020 C2 (US-105): every account of this login, and the open one. */
  accounts: AccountMenuItem[];
  accountId: string;
}) {
  const t = useTranslations();
  const { collapsed } = useShellMenu();
  const { theme, choose, result } = useAppearance(initialTheme);
  const openAccount = accounts.find((a) => a.accountId === accountId);
  // CR-012 (design-system.md §7.3): the display name, else the e-mail (DEV-125). The name is shown in its own
  // direction; the e-mail is always left to right.
  return (
    <PopupMenu
      label={t('profileMenu.label')}
      name={displayName || email}
      nameDir={displayName ? 'auto' : 'ltr'}
      secondLine={displayName ? email : null}
      buttonNote={openAccount?.name ?? t('accounts.individual')}
      collapsed={collapsed}
    >
      <ProfileItems
        accounts={accounts}
        accountId={accountId}
        theme={theme}
        onChooseTheme={(value) => void choose(value)}
        themeError={result?.kind === 'error' ? result.text : undefined}
      />
    </PopupMenu>
  );
}

function ProfileItems({
  accounts,
  accountId,
  theme,
  onChooseTheme,
  themeError,
}: {
  accounts: AccountMenuItem[];
  accountId: string;
  theme: UiTheme;
  onChooseTheme: (theme: UiTheme) => void;
  themeError: string | undefined;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const isAdmin = useIsAdmin();
  const { onNavigate } = useShellMenu();
  const close = usePopupClose();
  const signOut = useSignOut();
  const [switching, setSwitching] = useState<{ to: string; error: string | null } | null>(null);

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
  return (
    <>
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
              className={MENU_ITEM}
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
          className={MENU_ITEM}
          onClick={leave}
        >
          <Icon name="plus" size={18} className="text-mute" />
          {t('accounts.create')}
        </Link>
      )}
      <MenuSeparator />
      <Link
        href="/settings#profile"
        role="menuitem"
        tabIndex={-1}
        data-menu-entry="profile"
        className={MENU_ITEM}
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
          className={MENU_ITEM}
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
          className={MENU_ITEM}
          onClick={leave}
        >
          <Icon name="security" size={18} className="text-mute" />
          {t('profileMenu.security')}
        </Link>
      ) : null}
      <AppearanceChoice theme={theme} onChoose={onChooseTheme} />
      {themeError ? (
        <p role="alert" className="mx-2.5 mb-1 rounded-chip bg-err-bg px-2 py-1 text-xs text-err">
          {themeError}
        </p>
      ) : null}
      <LanguageChoice
        onNavigate={leave}
        onChoose={(uiLanguage) => api(locale, '/settings', { method: 'PATCH', body: { uiLanguage } })}
      />
      <MenuSeparator />
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        data-menu-entry="sign-out"
        className={`${MENU_ITEM} text-err hover:bg-err-bg focus-visible:bg-err-bg`}
        onClick={() => {
          close(false);
          void signOut();
        }}
      >
        <Icon name="signOut" size={18} />
        {t('profileMenu.signOut')}
      </button>
    </>
  );
}
