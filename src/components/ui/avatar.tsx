/**
 * CR-011 avatar (design-system.md §8): a letter on the brand gradient inside a gradient ring. Decorative: the
 * owner's name or e-mail is always written next to it or given by the button that holds it.
 */
export function Avatar({ initial, size = 'md' }: { initial: string; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'size-7 text-xs' : 'size-8 text-sm';
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 rounded-[12px] bg-brand-gradient p-0.5"
      data-testid="avatar"
    >
      <span
        className={`grid place-items-center rounded-[10px] border-2 border-surface bg-brand-gradient-strong font-display font-semibold text-on-brand ${box}`}
      >
        {initial}
      </span>
    </span>
  );
}

/**
 * The first visible character (grapheme) of a name or e-mail, upper case; `?` when there is none. A grapheme keeps
 * an emoji with its joiners and modifiers or a letter with its marks whole (CR-012 EC-086, design-system.md §7.3).
 */
export function initialOf(nameOrEmail: string): string {
  const text = nameOrEmail.trim();
  const first =
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)[Symbol.iterator]().next()
          .value?.segment
      : Array.from(text)[0];
  return first ? first.toLocaleUpperCase() : '?';
}
