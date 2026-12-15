/**
 * CR-016 §3.4 proof and timing test for the PDF copies of the data export (ENH-004, RULE-087, TC-311, EC-102).
 *
 *   npx tsx scripts/export-pdf-proof.ts proof <out.pdf>      one PDF with Arabic, English and mixed lines
 *   npx tsx scripts/export-pdf-proof.ts timing <count>       builds <count> PDFs and prints time and memory
 *
 * Writes nothing outside the given path and reads no database. Run it from the repository root.
 */
import { writeFileSync } from 'node:fs';

import { renderPdf, type PdfDocument } from '../src/modules/privacy/export-pdf';

const [mode = 'proof', arg = ''] = process.argv.slice(2);

const arabicParagraph =
  'اجتمعنا اليوم لمناقشة خطة المشروع الجديد، وتم الاتفاق على أن يبدأ الفريق العمل في الأسبوع القادم. ' +
  'سيتولى أحمد مراجعة العقد مع Supplier Co. قبل يوم 2026-12-14 الساعة 10:30، وستُرسل النتائج إلى البريد الإلكتروني.';

const proof: PdfDocument[] = [
  {
    title: 'ملاحظة: خطة الأسبوع (Weekly plan)',
    language: 'ar',
    blocks: [
      { kind: 'meta', text: 'المصدر: الويب · أُنشئت في 2026-12-01 09:15 (Asia/Riyadh)' },
      {
        kind: 'text',
        text: 'مرحبا بالعالم، هذا اختبار لحروف عربية متصلة: لا، لابد، الأخلاق، مشروع، في، ثم الخلاصة.',
      },
      { kind: 'text', text: arabicParagraph },
      { kind: 'text', text: 'English line first, then عربي inside it, and a date 2026-12-14 at the end.' },
      { kind: 'heading', text: 'القرارات' },
      { kind: 'text', text: '1. اعتماد الميزانية بقيمة 12,500 ريال. 2. تأجيل الإطلاق إلى Q1 2027.' },
    ],
  },
  {
    title: 'Meeting minutes: Product sync',
    language: 'en',
    blocks: [
      { kind: 'meta', text: 'Saved 2026-12-10 16:40 (Asia/Riyadh)' },
      { kind: 'heading', text: 'Topics' },
      { kind: 'text', text: 'Pricing review with the team، ومناقشة خطة التسليم للعميل (Delivery plan).' },
    ],
  },
];

async function main(): Promise<void> {
  if (mode === 'proof') {
    // One file with the two documents' pages is not possible with the model (one document per file): write the
    // first, and the second next to it with a suffix.
    const out = arg || 'export-pdf-proof.pdf';
    writeFileSync(out, await renderPdf(proof[0] as PdfDocument));
    writeFileSync(out.replace(/\.pdf$/, '-english.pdf'), await renderPdf(proof[1] as PdfDocument));
    process.stdout.write(`written ${out}\n`);
    return;
  }
  const count = Number(arg || '200');
  const doc: PdfDocument = {
    title: 'ملاحظة تجريبية',
    language: 'ar',
    blocks: [
      { kind: 'meta', text: '2026-12-01 09:15' },
      ...Array.from({ length: 6 }, () => ({ kind: 'text' as const, text: arabicParagraph })),
    ],
  };
  await renderPdf(doc); // warm-up: fonts and library load once
  const started = performance.now();
  let bytes = 0;
  let peakRss = 0;
  for (let i = 0; i < count; i += 1) {
    bytes += (await renderPdf({ ...doc, title: `${doc.title} ${i}` })).byteLength;
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }
  const seconds = (performance.now() - started) / 1000;
  process.stdout.write(
    `${JSON.stringify({
      pdfs: count,
      seconds: Number(seconds.toFixed(1)),
      perPdfMs: Number(((seconds * 1000) / count).toFixed(1)),
      totalMb: Number((bytes / 1048576).toFixed(1)),
      perPdfKb: Number((bytes / count / 1024).toFixed(1)),
      peakRssMb: Math.round(peakRss / 1048576),
    })}\n`,
  );
}
void main();
