import { redirect } from 'next/navigation';

/** FR-095 (CR-009): the Documents page became Knowledge → Files; old links keep working. */
export default async function DocumentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(`/${locale}/knowledge`);
}
