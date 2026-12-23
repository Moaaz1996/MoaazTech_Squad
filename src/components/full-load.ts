/**
 * Opens a page of the app with a full page load, on purpose: after a session ended or another account was opened,
 * nothing of the former page or account may stay in this tab's memory (CR-020 C2, EC-184).
 */
export function fullLoad(path: string): void {
  window.location.assign(path);
}
