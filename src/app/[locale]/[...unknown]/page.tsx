import { notFound } from 'next/navigation';

/** DEF-050: an address that no page has gets our own "not found" page, in the language of the address. */
export default function UnknownPage() {
  notFound();
}
