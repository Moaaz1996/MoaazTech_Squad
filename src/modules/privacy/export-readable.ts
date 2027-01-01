/**
 * Helpers for the readable copies of the data export (CR-016, ENH-004, RULE-087, US-095): the owner's time zone,
 * CSV, file names and the `README.html` index. The queries and the ZIP are in export.ts, the PDF writer in
 * export-pdf.ts. No keys or credentials are ever passed here (RULE-050): export.ts reads only the columns below.
 */
export type ExportLanguage = 'ar' | 'en';

// --- Owner's time zone ---------------------------------------------------------------------------------

function parts(date: Date, timeZone: string): Record<string, string> {
  const out: Record<string, string> = {};
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  for (const p of formatter.formatToParts(date)) out[p.type] = p.value;
  return out;
}

/** `YYYY-MM-DD` in the owner's time zone. */
export function localDate(value: Date | string, timeZone: string): string {
  const p = parts(new Date(value), timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

/** `YYYY-MM-DD HH:mm` in the owner's time zone. */
export function localDateTime(value: Date | string | null | undefined, timeZone: string): string {
  if (!value) return '';
  const p = parts(new Date(value), timeZone);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// --- CSV -----------------------------------------------------------------------------------------------

/**
 * RULE-087: a text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe,
 * so a spreadsheet shows it as text and runs nothing (formula injection). Numbers are written as numbers.
 */
export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV text with a byte-order mark (so Excel reads UTF-8 and shows Arabic correctly, owner decision Q-9). */
export function toCsv(header: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// --- File names ----------------------------------------------------------------------------------------

/** Folder-safe name part: no control characters or `\ / : * ? " < > |`, no leading or trailing dots and spaces. */
export function cleanName(name: string, max = 80): string {
  const cleaned = Array.from(name, (ch) => (ch.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(ch) ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return Array.from(cleaned).slice(0, max).join('').trim();
}

/** The first non-empty line, clipped: the title of a note (notes have none) or of a chat without a title. */
export function firstLine(text: string, fallback: string, max = 60): string {
  const line = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  const title = cleanName(line.trim(), max);
  return title.length > 0 ? title : fallback;
}

/** `<date> <title>.<ext>`, numbered ` (2)`, ` (3)` when two are equal (owner decision Q-8). */
export function uniqueName(
  used: Set<string>,
  folder: string,
  date: string,
  title: string,
  ext: string,
): string {
  const base = `${date} ${cleanName(title) || '-'}`;
  let candidate = `${folder}/${base}.${ext}`;
  for (let n = 2; used.has(candidate.toLowerCase()); n += 1) candidate = `${folder}/${base} (${n}).${ext}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

// --- Texts (Arabic and English) -------------------------------------------------------------------------

export const TEXT = {
  en: {
    note: 'Note',
    chat: 'Conversation',
    report: 'Daily report',
    minutes: 'Minutes',
    meeting: 'Meeting',
    you: 'You',
    system: 'System',
    agent: 'Agent',
    created: 'Created',
    participants: 'Participants',
    topics: 'Topics',
    decisions: 'Decisions',
    actionItems: 'Action items',
    openIssues: 'Open issues',
    due: 'due',
    draft: 'Draft',
    covers: 'Covers',
    reminders: 'Reminders',
    tasks: 'Tasks',
    usage: 'Usage',
    memory: 'Agent memory',
    memoryCols: ['Agent', 'What it remembers', 'Date'],
    reminderCols: [
      'Reminder',
      'Due',
      'Time zone',
      'Status',
      'Channels',
      'Advance notices (minutes)',
      'Created',
    ],
    taskCols: ['Task', 'Details', 'Assignee', 'Due', 'Priority', 'Status', 'Created'],
    usageCols: ['When', 'Month', 'Agent', 'Kind', 'Model', 'Tokens in', 'Tokens out', 'Cost (USD)'],
  },
  ar: {
    note: 'ملاحظة',
    chat: 'محادثة',
    report: 'التقرير اليومي',
    minutes: 'محضر الاجتماع',
    meeting: 'اجتماع',
    you: 'أنت',
    system: 'النظام',
    agent: 'وكيل',
    created: 'أُنشئت',
    participants: 'المشاركون',
    topics: 'المواضيع',
    decisions: 'القرارات',
    actionItems: 'المهام المطلوبة',
    openIssues: 'نقاط مفتوحة',
    due: 'الموعد',
    draft: 'مسودة',
    covers: 'الفترة',
    reminders: 'التذكيرات',
    tasks: 'المهام',
    usage: 'الاستخدام',
    memory: 'ذاكرة الوكلاء',
    memoryCols: ['الوكيل', 'ما يتذكره', 'التاريخ'],
    reminderCols: [
      'التذكير',
      'الموعد',
      'المنطقة الزمنية',
      'الحالة',
      'القنوات',
      'التنبيهات المسبقة (دقائق)',
      'أُنشئ',
    ],
    taskCols: ['المهمة', 'التفاصيل', 'المسؤول', 'الموعد', 'الأولوية', 'الحالة', 'أُنشئت'],
    usageCols: [
      'الوقت',
      'الشهر',
      'الوكيل',
      'النوع',
      'النموذج',
      'رموز الإدخال',
      'رموز الإخراج',
      'التكلفة (دولار)',
    ],
  },
} as const;

/** micro-USD (integer) as a decimal string with 6 places, never a float. */
export function microsToUsd(micros: number | string | bigint): string {
  const value = BigInt(micros);
  const whole = value / 1_000_000n;
  const frac = (value % 1_000_000n).toString().padStart(6, '0');
  return `${whole}.${frac}`;
}

// --- README.html ---------------------------------------------------------------------------------------

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const hrefOf = (zipPath: string) => zipPath.split('/').map(encodeURIComponent).join('/');

export interface ReadmeGroup {
  title: string;
  /** Readable or original files, as ZIP paths. */
  files: string[];
  /** Items whose copy could not be built (EC-101): listed without a link. */
  notAvailable: string[];
}

export interface ReadmeInput {
  language: ExportLanguage;
  createdAt: string;
  timeZone: string;
  groups: ReadmeGroup[];
  jsonFiles: string[];
}

const README_TEXT = {
  en: {
    title: 'Your MoaazTech Squad data export',
    intro:
      'This folder holds everything you asked to export. The JSON files are the complete, machine-readable copy. The PDF and CSV files are readable copies of the same data. Items in the Trash are only in the JSON files. API keys and channel credentials are never included.',
    created: 'Created',
    zone: 'Time zone',
    json: 'JSON files (complete data)',
    jsonNote: 'manifest.json lists every file and count.',
    none: 'Nothing to list.',
    unavailable: 'Not available (the copy could not be built; the data is in the JSON files)',
  },
  ar: {
    title: 'تصدير بياناتك من MoaazTech Squad',
    intro:
      'يضم هذا المجلد كل ما طلبت تصديره. ملفات JSON هي النسخة الكاملة القابلة للقراءة الآلية. أما ملفات PDF وCSV فهي نسخ مقروءة من البيانات نفسها. العناصر الموجودة في سلة المحذوفات تظهر في ملفات JSON فقط. لا تُضمَّن مفاتيح الواجهات ولا بيانات اعتماد القنوات أبدًا.',
    created: 'تاريخ الإنشاء',
    zone: 'المنطقة الزمنية',
    json: 'ملفات JSON (البيانات كاملة)',
    jsonNote: 'يسرد الملف manifest.json كل ملف والأعداد.',
    none: 'لا شيء للعرض.',
    unavailable: 'غير متاح (تعذّر إنشاء النسخة؛ البيانات موجودة في ملفات JSON)',
  },
} as const;

/** `README.html`: one page that links every readable file and every JSON file (RULE-087, TC-312). No scripts. */
export function readmeHtml(input: ReadmeInput): string {
  const t = README_TEXT[input.language];
  const dir = input.language === 'ar' ? 'rtl' : 'ltr';
  const link = (file: string) =>
    `<li><a href="${escapeHtml(hrefOf(file))}" dir="auto">${escapeHtml(file)}</a></li>`;
  const section = (title: string, files: string[], notAvailable: string[] = []) => {
    const items = files.map(link).join('\n');
    const missing =
      notAvailable.length > 0
        ? `<p class="warn">${escapeHtml(t.unavailable)}</p><ul>${notAvailable
            .map((n) => `<li dir="auto">${escapeHtml(n)}</li>`)
            .join('\n')}</ul>`
        : '';
    const body =
      files.length > 0 || notAvailable.length > 0 ? `<ul>${items}</ul>${missing}` : `<p>${t.none}</p>`;
    return `<h2>${escapeHtml(title)} <small>(${files.length})</small></h2>${body}`;
  };
  return `<!doctype html>
<html lang="${input.language}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(t.title)}</title>
<style>
body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;max-width:52rem;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#111}
h1{font-size:1.6rem}h2{font-size:1.2rem;margin-top:2rem}small{color:#555;font-weight:400}
ul{padding-inline-start:1.25rem}li{margin:.15rem 0;word-break:break-word}.warn{color:#8a4b00;font-weight:600}
</style>
</head>
<body>
<h1>${escapeHtml(t.title)}</h1>
<p>${escapeHtml(t.intro)}</p>
<p>${escapeHtml(t.created)}: <bdi>${escapeHtml(input.createdAt)}</bdi> &middot; ${escapeHtml(t.zone)}: <bdi>${escapeHtml(input.timeZone)}</bdi></p>
${input.groups.map((g) => section(g.title, g.files, g.notAvailable)).join('\n')}
${section(t.json, [...input.jsonFiles, 'manifest.json'])}
<p>${escapeHtml(t.jsonNote)}</p>
</body>
</html>
`;
}
