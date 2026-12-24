'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { AccountMenuItem } from '@/lib/account-menu';
import { Link, usePathname } from '@/lib/i18n/navigation';
import { serializeSidebarCookie, type SidebarState } from '@/lib/sidebar';
import type { UiTheme } from '@/lib/theme';

import { useIsAdmin } from './account-role';
import { activeHref, NAV } from './nav-items';
import { useNotificationState } from './notification-state';
import { MENU_LABEL, ProfileMenu } from './profile-menu';
import { Icon } from './ui/icons';
import { LogoMark, Wordmark } from './ui/logo';
import { ToastProvider } from './ui/toast';
import { Tooltip } from './ui/tooltip';

const WIDE = '(min-width: 1024px)';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * CR-011 FR-101 / US-064 signed-in app shell (design-system.md §7): on screens ≥ 1024 px a side menu (240 px)
 * that folds to icons (76 px) and back, remembered per device in the `msq_sidebar` cookie (read by the server
 * layout, so nothing jumps on load); folded items keep their names and show a tooltip on hover and keyboard focus.
 * Below 1024 px a top bar with a menu button opens the same menu as a drawer: focus moves into it and stays there,
 * the page behind does not scroll, and it closes on a choice, on Esc and on a tap on the backdrop, giving focus back
 * to the menu button. The profile menu sits at the bottom (FR-101). RTL first: logical properties only.
 */
export function AppShell({
  initialSidebar,
  email,
  displayName = null,
  theme,
  accounts,
  accountId,
  children,
}: {
  initialSidebar: SidebarState;
  email: string;
  /** CR-012 (FR-102): the owner's display name, shown instead of the e-mail when set. */
  displayName?: string | null;
  theme: UiTheme;
  /** CR-020 C2 (US-105): the person's accounts and the open one, for the profile menu. */
  accounts: AccountMenuItem[];
  accountId: string;
  children: ReactNode;
}) {
  const t = useTranslations();
  const { unread } = useNotificationState(); // FR-113: follows the notification centre and live events
  const isAdmin = useIsAdmin();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialSidebar === 'collapsed');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const active = activeHref(pathname);

  // Wide screen: the side menu (tooltips while folded); narrow: the drawer. Crossing 1024 px closes the drawer.
  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const update = () => {
      setWide(query.matches);
      if (query.matches) setDrawerOpen(false);
    };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const closeDrawer = useCallback((returnFocus = true) => {
    setDrawerOpen(false);
    if (returnFocus) menuButton.current?.focus();
  }, []);

  // While the drawer is open: the page behind does not scroll and focus starts inside the drawer.
  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // The drawer turns visible as its slide starts (a hidden element cannot take focus): try on each frame.
    let frame = 0;
    let tries = 0;
    const focusFirst = () => {
      const first = drawer.current?.querySelector<HTMLElement>(FOCUSABLE);
      first?.focus();
      if (first && document.activeElement !== first && ++tries < 10)
        frame = requestAnimationFrame(focusFirst);
    };
    focusFirst();
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previous;
    };
  }, [drawerOpen]);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = serializeSidebarCookie(next ? 'collapsed' : 'expanded', {
      secure: window.location.protocol === 'https:',
    });
  }

  // Focus trap and Esc for the open drawer.
  function onDrawerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!drawerOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDrawer();
      return;
    }
    if (event.key !== 'Tab' || !drawer.current) return;
    const list = Array.from(drawer.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.getClientRects().length > 0,
    );
    const first = list[0];
    const last = list.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const tips = collapsed && wide;
  const onNavigate = () => {
    if (drawerOpen) closeDrawer();
  };

  return (
    <div
      data-sidebar={collapsed ? 'collapsed' : 'expanded'}
      className="min-h-dvh lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:transition-[grid-template-columns] lg:duration-300 lg:ease-smooth menu-collapsed:grid-cols-[76px_minmax(0,1fr)]"
    >
      <header aria-label={t('shell.headerLabel')} className="lg:relative lg:z-30">
        {/* Top bar (< 1024 px) */}
        <div
          data-sticky-top
          className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-surface/95 px-4 py-2 backdrop-blur lg:hidden [&:has(#topbar-context:not(:empty))_[data-topbar-logo]]:hidden"
        >
          <button
            ref={menuButton}
            type="button"
            aria-label={t('nav.openMenu')}
            aria-expanded={drawerOpen}
            aria-controls="app-menu"
            data-testid="menu-button"
            onClick={() => setDrawerOpen(true)}
            className="press grid size-10 place-items-center rounded-control border border-line bg-bg text-ink hover:border-accent"
          >
            <Icon name="menu" />
          </button>
          <Link href="/" className="flex items-center gap-2 rounded-control" data-topbar-logo="">
            <LogoMark size={32} />
            <Wordmark className="text-base" />
          </Link>
          {/* A screen may show its own context here, e.g. the chat thread title and its agents (§7.2). */}
          <div id="topbar-context" className="flex min-w-0 flex-1 items-center empty:hidden" />
        </div>

        {drawerOpen ? (
          <div
            aria-hidden="true"
            data-testid="drawer-backdrop"
            className="fixed inset-0 z-40 animate-fade-in bg-scrim lg:hidden"
            onClick={() => closeDrawer()}
          />
        ) : null}

        {/* Side menu (≥ 1024 px) or drawer (< 1024 px): one menu, so every destination exists once. */}
        <div
          id="app-menu"
          ref={drawer}
          role={drawerOpen ? 'dialog' : undefined}
          aria-modal={drawerOpen || undefined}
          aria-label={drawerOpen ? t('nav.drawerLabel') : undefined}
          data-testid="app-menu"
          data-open={drawerOpen || undefined}
          onKeyDown={onDrawerKeyDown}
          className={`flex flex-col border-e border-line bg-surface px-2.5 py-4 lg:sticky lg:top-0 lg:h-dvh lg:translate-none max-lg:fixed max-lg:inset-y-0 max-lg:start-0 max-lg:z-50 max-lg:w-72 max-lg:max-w-[85vw] max-lg:shadow-pop max-lg:transition-[translate,visibility] max-lg:duration-300 max-lg:ease-smooth ${
            drawerOpen
              ? 'max-lg:visible max-lg:translate-x-0'
              : 'max-lg:invisible max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full'
          }`}
        >
          <div className="relative flex items-center gap-1 px-0.5 pb-4 menu-collapsed:justify-center menu-collapsed:px-0">
            <Link
              href="/"
              className="flex min-w-0 items-center gap-2 rounded-control"
              data-testid="logo"
              onClick={onNavigate}
            >
              <LogoMark size={40} />
              <Wordmark className={`${MENU_LABEL} text-sm`} />
            </Link>
            <button
              type="button"
              aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
              aria-expanded={!collapsed}
              aria-controls="app-nav"
              data-testid="collapse-button"
              onClick={toggleCollapsed}
              className="press ms-auto grid size-7 shrink-0 place-items-center rounded-[9px] border border-line bg-bg text-mute hover:border-accent hover:text-accent max-lg:hidden menu-collapsed:absolute menu-collapsed:-end-6 menu-collapsed:top-1.5 menu-collapsed:z-10 menu-collapsed:bg-surface"
            >
              <Icon
                name="chevron"
                size={14}
                className="transition-[rotate] duration-300 ease-spring ltr:rotate-180 menu-collapsed:ltr:rotate-0 menu-collapsed:rtl:rotate-180"
              />
            </button>
            <button
              type="button"
              aria-label={t('nav.closeMenu')}
              onClick={() => closeDrawer()}
              className="ms-auto grid size-9 shrink-0 place-items-center rounded-control text-mute hover:bg-surface-2 hover:text-ink lg:hidden"
            >
              <Icon name="close" />
            </button>
          </div>

          <nav
            id="app-nav"
            aria-label={t('nav.label')}
            className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-0.5"
          >
            <ul className="space-y-0.5">
              {NAV.filter((item) => isAdmin || !item.adminOnly).map((item) => {
                const label = t(`nav.${item.key}`);
                const current = item.href === active;
                return (
                  <li key={item.href}>
                    <Tooltip label={label} enabled={tips}>
                      <Link
                        href={item.href}
                        aria-current={current ? 'page' : undefined}
                        data-testid={item.testId}
                        onClick={onNavigate}
                        className="relative flex items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-[14.5px] text-mute transition-colors duration-200 hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent-ink menu-collapsed:justify-center menu-collapsed:gap-0 menu-collapsed:px-0"
                      >
                        {current ? (
                          <span
                            aria-hidden="true"
                            data-testid="active-marker"
                            className="absolute inset-y-2 -start-1 w-1 rounded-full bg-brand-gradient"
                          />
                        ) : null}
                        <Icon name={item.icon} />
                        <span className={MENU_LABEL}>{label}</span>
                        {item.key === 'notifications' && unread > 0 ? (
                          <span className="ms-auto rounded-full bg-brand-gradient-strong px-1.5 text-[11.5px] leading-5 font-semibold text-on-brand menu-collapsed:absolute menu-collapsed:end-2 menu-collapsed:top-0.5 menu-collapsed:ms-0 menu-collapsed:px-1 menu-collapsed:text-[10px] menu-collapsed:leading-4">
                            <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>
                            <span className="sr-only">{t('nav.unread', { count: unread })}</span>
                          </span>
                        ) : null}
                      </Link>
                    </Tooltip>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="mt-2 border-t border-line pt-3">
            <ProfileMenu
              email={email}
              displayName={displayName}
              theme={theme}
              accounts={accounts}
              accountId={accountId}
              collapsed={tips}
              onNavigate={onNavigate}
            />
          </div>
        </div>
      </header>

      <div className="min-w-0">
        <main id="main" className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
          <ToastProvider>{children}</ToastProvider>
        </main>
        <footer className="mx-auto max-w-5xl px-4 pb-8 text-sm text-mute">{t('shell.footer')}</footer>
      </div>
    </div>
  );
}
