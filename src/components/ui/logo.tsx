/**
 * CR-011 brand (design-system.md §9): the mark «فريق معاذ» and the wordmark "MoaazTech Squad". The full mark is
 * for 40 px and more; below that the simplified icon. The wordmark is always written left to right, also in the
 * Arabic interface. The SVGs are the files in public/brand (copies of docs/04-design/brand).
 */
export function LogoMark({ size = 40, variant }: { size?: number; variant?: 'full' | 'icon' }) {
  const kind = variant ?? (size >= 40 ? 'full' : 'icon');
  return (
    // A static SVG of our own; next/image adds nothing for it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={kind === 'full' ? '/brand/logo-mark.svg' : '/brand/logo-icon-small.svg'}
      alt=""
      width={size}
      height={size}
      className="shrink-0 select-none"
      draggable={false}
      data-testid={`logo-${kind}`}
    />
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span dir="ltr" className={`font-display font-bold whitespace-nowrap text-ink ${className}`.trim()}>
      MoaazTech <span className="text-brand-gradient">Squad</span>
    </span>
  );
}

/** Mark and wordmark together; the wordmark gives the accessible name, so the image is decorative. */
export function Logo({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`.trim()} data-testid="logo">
      <LogoMark size={size} />
      <Wordmark className="text-lg" />
    </span>
  );
}
