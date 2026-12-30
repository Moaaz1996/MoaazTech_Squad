'use client';

import { useTranslations } from 'next-intl';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import { Link } from '@/lib/i18n/navigation';
import { serializeSidebarCookie, type SidebarState } from '@/lib/sidebar';

import { PageStage } from './page-stage';
import { MENU_LABEL } from './ui/popup-menu';
import { Icon, type IconName } from './ui/icons';
import { LogoMark, Wordmark } from './ui/logo';
import { ToastProvider } from './ui/toast';
import { Tooltip } from './ui/tooltip';

const WIDE = '(min-width: 1024px)';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])';

export interface ShellItem {
  href: string;
  label: string;
  icon: IconName;
  testId?: string;
  /** A number at the end of the item. */
  badge?: { text: string; label: string };
  /** CR-034 (FR-190): also in the bar at the bottom of a phone. */
  quick?: boolean;
}
export interface ShellGroup {
  /** Shown above the items; a menu with one list has none. */
  title?: string;
  items: readonly ShellItem[];
}

const ShellMenu = createContext<{ collapsed: boolean; onNavigate: () => void }>({
  collapsed: false,
  onNavigate: () => undefined,
});
/** For the menu at the bottom: only icons show, and what to call when an item leads to another page (the drawer closes). */
export const useShellMenu = () => useContext(ShellMenu);

/**
 * The frame of the signed-in app, shared by the user app (CR-011 FR-101 / US-064, design-system.md §7) and the admin
 * portal (CR-022 FR-156): on screens ≥ 1024 px a side menu (240 px) that folds to icons (76 px) and back, remembered per
 * device in the `msq_sidebar` cookie (read by the server layout, so nothing jumps on load); folded items keep their names
 * and show a tooltip on hover and keyboard focus. Below 1024 px a top bar with a menu button opens the same menu as a
 * drawer: focus moves into it and stays there, the page behind does not scroll, and it closes on a choice, on Esc and on a
 * tap on the backdrop, giving focus back to the menu button. RTL first: logical properties only.
 */
export function ShellFrame({
  initialSidebar,
  home,
  brandNote,
  navLabel,
  groups,
  active,
  prefetch,
  profile,
  footer,
  wide: wideContent = false,
  bar = true,
  sections,
  children,
}: {
  initialSidebar: SidebarState;
  /** Where the logo leads. */
  home: string;
  /** A second line under the name. */
  brandNote?: string;
  navLabel: string;
  groups: readonly ShellGroup[];
  /** The `href` of the current item. */
  active: string | undefined;
  prefetch?: false;
  /** The menu of the person at the bottom; it reads `useShellMenu()`. */
  profile: ReactNode;
  footer?: ReactNode;
  /** Pages with tables and cards side by side. */
  wide?: boolean;
  /** The bar at the bottom of a phone; a conversation has its message box there. */
  bar?: boolean;
  /** The tabs above a page that shares its menu entry with others. */
  sections?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations();
  const [collapsed, setCollapsed] = useState(initialSidebar === 'collapsed');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);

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

  const width = wideContent ? 'max-w-6xl' : 'max-w-5xl';
  const tips = collapsed && wide;
  const quick = bar ? groups.flatMap((group) => group.items.filter((item) => item.quick)) : [];
  const onNavigate = () => {
    if (drawerOpen) closeDrawer();
  };

  return (
    <div
      data-bar={quick.length > 0 || undefined}
      data-sidebar={collapsed ? 'collapsed' : 'expanded'}
      className="relative isolate min-h-dvh max-sm:data-bar:[--bar:4.25rem] lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:transition-[grid-template-columns] lg:duration-300 lg:ease-smooth menu-collapsed:grid-cols-[76px_minmax(0,1fr)]"
    >
      <div aria-hidden="true" className="glow" />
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
          <Link
            href={home}
            prefetch={prefetch}
            className="flex items-center gap-2 rounded-control"
            data-topbar-logo=""
          >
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
              href={home}
              prefetch={prefetch}
              className="flex min-w-0 items-center gap-2 rounded-control"
              data-testid="logo"
              onClick={onNavigate}
            >
              <LogoMark size={40} />
              {brandNote ? (
                <span className={`${MENU_LABEL} flex flex-col items-start leading-tight`}>
                  <Wordmark className="text-sm" />
                  <span className="text-xs font-semibold text-accent-ink">{brandNote}</span>
                </span>
              ) : (
                <Wordmark className={`${MENU_LABEL} text-sm`} />
              )}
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
            aria-label={navLabel}
            className="relative -mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-0.5"
          >
            <ActiveMark active={active} />
            {groups.map(({ title, items }, i) => {
              const titleId = `app-nav-group-${i}`;
              return (
                <div key={title ?? i}>
                  {title ? (
                    <p
                      id={titleId}
                      className="px-2.5 pt-2 pb-1 text-xs font-semibold text-mute menu-collapsed:sr-only"
                    >
                      {title}
                    </p>
                  ) : null}
                  <ul className="space-y-0.5" aria-labelledby={title ? titleId : undefined}>
                    {items.map((item) => (
                      <li key={item.href}>
                        <MenuLink
                          item={item}
                          current={item.href === active}
                          prefetch={prefetch}
                          tips={tips}
                          onNavigate={onNavigate}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </nav>

          <div className="mt-2 border-t border-line pt-3">
            <ShellMenu value={{ collapsed: tips, onNavigate }}>{profile}</ShellMenu>
          </div>
        </div>
      </header>

      <div className="min-w-0">
        <main id="main" className={`mx-auto ${width} px-4 py-6 sm:py-8`}>
          <ToastProvider>
            {sections}
            <PageStage>{children}</PageStage>
          </ToastProvider>
        </main>
        {footer ? <footer className={`mx-auto ${width} px-4 pb-8 text-sm text-mute`}>{footer}</footer> : null}
        <div aria-hidden="true" className="h-(--bar)" />
      </div>
      {quick.length > 0 ? <QuickBar items={quick} active={active} prefetch={prefetch} /> : null}
    </div>
  );
}

/** The mark of the open page in the side menu; it slides from entry to entry (CR-034, FR-188). */
function ActiveMark({ active }: { active: string | undefined }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = mark.current;
    const nav = element?.parentElement;
    if (!element || !nav) return;
    const place = () => {
      const link = nav.querySelector<HTMLElement>('[aria-current=page]');
      element.hidden = !link;
      if (!link) return;
      const top = link.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop;
      element.style.translate = `0 ${Math.round(top + 8)}px`;
      element.style.height = `${link.offsetHeight - 16}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(nav);
    for (const list of nav.querySelectorAll('ul')) observer.observe(list);
    return () => observer.disconnect();
  }, [active]);
  return (
    <span
      ref={mark}
      hidden
      aria-hidden="true"
      data-testid="active-marker"
      className="menu-mark absolute start-0 top-0 z-10 w-1 rounded-full bg-brand-gradient"
    />
  );
}

/** CR-034 (US-169, FR-190): the pages a person opens most, under the thumb on a phone. The whole menu stays behind the menu button. */
function QuickBar({
  items,
  active,
  prefetch,
}: {
  items: readonly ShellItem[];
  active: string | undefined;
  prefetch: false | undefined;
}) {
  const t = useTranslations('nav');
  return (
    <nav
      aria-label={t('quick')}
      data-testid="quick-bar"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <ul className="flex h-17 items-stretch">
        {items.map(({ href, label, icon, badge }) => (
          <li key={href} className="min-w-0 flex-1">
            <Link
              href={href}
              prefetch={prefetch}
              aria-current={href === active ? 'page' : undefined}
              className="group press flex h-full flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-mute aria-[current=page]:font-semibold aria-[current=page]:text-accent-ink"
            >
              <span className="relative grid h-7 w-12 place-items-center rounded-full transition-colors duration-200 group-aria-[current=page]:bg-accent-soft">
                <Icon name={icon} />
                {badge ? (
                  <span className="absolute -end-0.5 -top-1 rounded-full bg-brand-gradient-strong px-1 text-[10px] leading-4 font-semibold text-on-brand">
                    <span aria-hidden="true">{badge.text}</span>
                    <span className="sr-only">{badge.label}</span>
                  </span>
                ) : null}
              </span>
              <span className="max-w-full truncate">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function MenuLink({
  item,
  current,
  prefetch,
  tips,
  onNavigate,
}: {
  item: ShellItem;
  current: boolean;
  prefetch: false | undefined;
  tips: boolean;
  onNavigate: () => void;
}) {
  const { href, label, icon, testId, badge } = item;
  return (
    <Tooltip label={label} enabled={tips}>
      <Link
        href={href}
        prefetch={prefetch}
        aria-current={current ? 'page' : undefined}
        data-testid={testId}
        onClick={onNavigate}
        className="relative flex items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-[14.5px] text-mute transition-colors duration-200 hover:bg-surface-2 hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent-ink menu-collapsed:justify-center menu-collapsed:gap-0 menu-collapsed:px-0"
      >
        <Icon name={icon} className="menu-icon" />
        <span className={MENU_LABEL}>{label}</span>
        {badge ? (
          <span className="ms-auto rounded-full bg-brand-gradient-strong px-1.5 text-[11.5px] leading-5 font-semibold text-on-brand menu-collapsed:absolute menu-collapsed:end-2 menu-collapsed:top-0.5 menu-collapsed:ms-0 menu-collapsed:px-1 menu-collapsed:text-[10px] menu-collapsed:leading-4">
            <span aria-hidden="true">{badge.text}</span>
            <span className="sr-only">{badge.label}</span>
          </span>
        ) : null}
      </Link>
    </Tooltip>
  );
}
