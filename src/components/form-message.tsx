/** Status or error line announced to screen readers. */
export function FormMessage({ kind, children }: { kind: 'error' | 'success'; children: React.ReactNode }) {
  return (
    <p
      role={kind === 'error' ? 'alert' : 'status'}
      className={
        kind === 'error'
          ? 'mt-3 rounded-control bg-err-bg p-3 text-sm text-err'
          : 'mt-3 rounded-control bg-ok-bg p-3 text-sm text-ok'
      }
    >
      {children}
    </p>
  );
}
