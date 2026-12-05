/**
 * CR-011 form field styles (design-system.md §8): token borders (1.5 px `--line`), radius 12, the accent border on
 * focus (the global focus ring stays), muted placeholders. Fields keep their native elements and the no-autofill
 * props of `form-fields.ts` (NFR-021); only the classes come from here.
 */
const FIELD =
  'rounded-control border-[1.5px] border-line bg-bg text-ink placeholder:text-mute transition-[border-color,box-shadow] duration-200 hover:border-accent/60 focus:border-accent disabled:cursor-not-allowed disabled:opacity-60';

/** Full-width text input or textarea. */
export const INPUT = `block w-full px-3 py-2 ${FIELD}`;
/** Inline (auto width) input, e.g. inside a row of filters. */
export const INPUT_INLINE = `px-3 py-1.5 ${FIELD}`;
/** Compact input for table rows and small forms. */
export const INPUT_SM = `px-2.5 py-1 text-sm ${FIELD}`;
/** Native select with the same look. */
export const SELECT = `block w-full px-3 py-2 pe-8 ${FIELD}`;
export const SELECT_INLINE = `px-3 py-1.5 pe-8 ${FIELD}`;
/** Checkboxes and radios take the accent colour. */
export const CHECK = 'size-4 shrink-0 cursor-pointer accent-accent';
/** Field label and hint. */
export const LABEL = 'block text-sm font-medium text-ink';
export const HINT = 'mt-1 text-xs text-mute';
/** A form or settings group. */
export const FIELDSET = 'rounded-card border border-line bg-surface p-4 shadow-card';
/** Text link in the accent colour. */
export const LINK =
  'font-medium text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent';
