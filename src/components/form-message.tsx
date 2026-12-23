/** Status or error line announced to screen readers. */
const COLOURS = { error: 'bg-err-bg text-err', success: 'bg-ok-bg text-ok', info: 'bg-accent-soft text-ink' };

export function FormMessage({ kind, children }: { kind: keyof typeof COLOURS; children: React.ReactNode }) {
  return (
    <p
      role={kind === 'error' ? 'alert' : 'status'}
      className={`mt-3 rounded-control p-3 text-sm ${COLOURS[kind]}`}
    >
      {children}
    </p>
  );
}
