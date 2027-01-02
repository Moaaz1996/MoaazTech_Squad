import type { PdfBlock } from '@/modules/privacy';

import type { ReportRow } from './repo';

/** RULE-194: a stored report (the Markdown that `renderReport` writes) as blocks of the PDF; each report starts on a new page. */
export function reportBlocks(content: string, first: boolean): PdfBlock[] {
  const blocks: PdfBlock[] = [];
  for (const raw of content.replace(/\r\n?/gu, '\n').split('\n')) {
    const line = raw.trimEnd().replaceAll('**', '');
    if (!line.trim()) continue;
    if (line.startsWith('# ')) blocks.push({ kind: 'title', text: line.slice(2) });
    else if (line.startsWith('## ')) blocks.push({ kind: 'heading', text: line.slice(3) });
    else if (blocks.length === 1)
      blocks.push({ kind: 'meta', text: line }); // the period, below the title
    else if (/^ +- /u.test(line)) blocks.push({ kind: 'text', text: line.replace(/^ +- /u, '– ') });
    else blocks.push({ kind: 'text', text: line.replace(/^- /u, '• ') });
  }
  const [head] = blocks;
  if (head && !first) head.newPage = true;
  return blocks;
}

/** RULE-193: how many conversations the report is about: the bold entries of its first section. */
export function conversationCount(content: string): number {
  const section = content.split(/^## /mu)[1] ?? '';
  return (section.match(/^- \*\*/gmu) ?? []).length;
}

export function pdfName(rows: Pick<ReportRow, 'report_date'>[]): string {
  const [only] = rows;
  return rows.length === 1 && only ? `daily-report-${only.report_date}.pdf` : 'daily-reports.pdf';
}
