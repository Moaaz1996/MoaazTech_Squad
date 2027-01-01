/** RULE-192: a long text as a task. The first line is the title; the whole text is kept as its details when the title does not hold it all. */
export const MAX_TITLE = 300;
export function taskText(body: string): { title: string; details: string | null } {
  const whole = body.trim();
  const line =
    whole
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l !== '') ?? '—';
  const title = [...line].slice(0, MAX_TITLE).join('').trim();
  return { title, details: whole === title ? null : whole };
}

/** "Task: …" or "Note: …" at the start: no reminder, even when a time is found (RULE-189). */
const TASK_WORD = /^\s*(?:task|todo|to-do|note|مهمة|ملاحظة)\s*[:：،-]\s*(?=\S)/iu;
export function withoutTaskWord(text: string): { text: string; task: boolean } {
  const m = TASK_WORD.exec(text);
  return m ? { text: text.slice(m[0].length), task: true } : { text, task: false };
}
