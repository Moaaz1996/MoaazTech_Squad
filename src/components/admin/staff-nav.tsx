'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/lib/i18n/navigation';

const ITEMS = [
  { href: '/admin', key: 'accounts' },
  { href: '/admin/settings', key: 'settings' },
  { href: '/admin/security', key: 'security' },
] as const;

export function StaffNav() {
  const t = useTranslations('admin.nav');
  const pathname = usePathname();
  return (
    <nav aria-label={t('label')}>
      <ul className="flex flex-wrap gap-1">
        {ITEMS.map(({ href, key }) => {
          const current =
            key === 'accounts' ? !ITEMS.some((i) => i.key !== key && i.href === pathname) : pathname === href;
          return (
            <li key={key}>
              <Link
                href={href}
                prefetch={false}
                aria-current={current ? 'page' : undefined}
                className={`inline-flex min-h-9 items-center rounded-control px-3 text-sm font-semibold ${
                  current ? 'bg-accent-soft text-accent-ink' : 'text-mute hover:text-ink'
                }`}
              >
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
