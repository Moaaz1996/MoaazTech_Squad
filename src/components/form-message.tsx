/** Status or error line announced to screen readers. */
export function FormMessage({ kind, children }: { kind: 'error' | 'success'; children: React.ReactNode }) {
  return (
    <p
      role={kind === 'error' ? 'alert' : 'status'}
      className={
        kind === 'error'
          ? 'mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800'
          : 'mt-3 rounded-md bg-green-50 p-3 text-sm text-green-800'
      }
    >
      {children}
    </p>
  );
}
