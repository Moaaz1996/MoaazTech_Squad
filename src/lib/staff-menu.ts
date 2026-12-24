/** The menu item of a page: its own address or a page below it; the dashboard only for its own address. */
export function activeStaffItem(items: readonly { href: string }[], pathname: string): string | undefined {
  return items.find(({ href }) => pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`)))
    ?.href;
}
