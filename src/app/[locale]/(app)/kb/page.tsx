import { redirect } from 'next/navigation';

/** FR-095 (CR-009): the Knowledge Base page became Knowledge → Knowledge items; old links keep working. */
export default async function KbPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(`/${locale}/knowledge/items`);
}
