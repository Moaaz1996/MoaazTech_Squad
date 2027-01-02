import { describe, expect, it } from 'vitest';

import { conversationCount, pdfName, reportBlocks } from './pdf';

const CONTENT = `# Daily report

Since 1 January

## Conversations

- **Office lease** (Legal)
  - Notice period is 60 days.
- **Budget**

## Tasks

- **Pay rent**`;

describe('US-186 TC-596 a report as PDF blocks (RULE-194)', () => {
  it('title, period, headings and bullets without the signs of Markdown; a next report starts a page', () => {
    expect(reportBlocks(CONTENT, true)).toEqual([
      { kind: 'title', text: 'Daily report' },
      { kind: 'meta', text: 'Since 1 January' },
      { kind: 'heading', text: 'Conversations' },
      { kind: 'text', text: '• Office lease (Legal)' },
      { kind: 'text', text: '– Notice period is 60 days.' },
      { kind: 'text', text: '• Budget' },
      { kind: 'heading', text: 'Tasks' },
      { kind: 'text', text: '• Pay rent' },
    ]);
    expect(reportBlocks(CONTENT, false)[0]).toEqual({ kind: 'title', text: 'Daily report', newPage: true });
  });

  it('counts the conversations of the first section only, and names the file', () => {
    expect(conversationCount(CONTENT)).toBe(2);
    expect(conversationCount('# Report\n\nNothing to report since 21:00.')).toBe(0);
    expect(pdfName([{ report_date: '2027-01-02' }])).toBe('daily-report-2027-01-02.pdf');
    expect(pdfName([{ report_date: '2027-01-02' }, { report_date: '2027-01-03' }])).toBe('daily-reports.pdf');
  });
});
