import type { UiTheme } from '@/lib/theme';

/** The real colours of a theme (CR-034): the element carries the theme, so its tokens are the ones of the page after the choice. */
function Half({ theme, className = '' }: { theme: UiTheme; className?: string }) {
  return (
    <span data-theme={theme} className={`flex min-w-0 flex-1 bg-bg ${className}`}>
      <span className="w-1/4 border-e border-line bg-surface p-1.5">
        <span className="block h-1.5 rounded-full bg-brand-gradient" />
        <span className="mt-1.5 block h-1 rounded-full bg-line" />
        <span className="mt-1 block h-1 rounded-full bg-line" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 p-2">
        <span className="h-1.5 w-2/3 rounded-full bg-ink" />
        <span className="h-3 w-4/5 rounded-[5px] border border-line bg-surface" />
        <span className="ms-auto h-3 w-1/2 rounded-[5px] bg-brand-gradient-strong" />
      </span>
    </span>
  );
}

/** A small picture of the app in a theme; Auto shows both its sides. Decorative: the name stands next to it. */
export function ThemePicture({ theme }: { theme: UiTheme }) {
  return (
    <span aria-hidden="true" className="flex h-18 w-full overflow-hidden rounded-[10px] border border-line">
      {theme === 'auto' ? (
        <>
          <Half theme="light" />
          <Half theme="dark" />
        </>
      ) : (
        <Half theme={theme} />
      )}
    </span>
  );
}

/** The round sample in the profile menu: the page colour with the colours of the buttons. */
export function ThemeDot({ theme }: { theme: UiTheme }) {
  return (
    <span aria-hidden="true" className="flex size-7 overflow-hidden rounded-full border border-line">
      {theme === 'auto' ? (
        <>
          <span data-theme="light" className="flex-1 bg-bg" />
          <span data-theme="dark" className="flex-1 bg-bg" />
        </>
      ) : (
        <span data-theme={theme} className="grid flex-1 place-items-center bg-bg">
          <span className="size-3.5 rounded-full bg-brand-gradient" />
        </span>
      )}
    </span>
  );
}
