/**
 * CR-020 C1 (ADR-023 §11, ADR-038 §2, EC-184): every customer request sends `X-Account-Id`, the account the page was
 * rendered for. The signed-in layout puts it in `<meta name="msq-account-id">`; pages without a session (sign-in,
 * password reset) have no such tag and send no header (login-level endpoints). The server compares it with the
 * session's active account and answers `409 ACCOUNT_SWITCHED` when they differ.
 */
export const ACCOUNT_META_NAME = 'msq-account-id';

export function accountHeader(
  doc: Pick<Document, 'querySelector'> | undefined = globalThis.document,
): Record<string, string> {
  if (!doc) return {};
  const value = doc.querySelector(`meta[name="${ACCOUNT_META_NAME}"]`)?.getAttribute('content')?.trim();
  return value ? { 'X-Account-Id': value } : {};
}
