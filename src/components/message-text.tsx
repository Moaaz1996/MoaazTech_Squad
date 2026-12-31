import { Fragment } from 'react';

import { parseBlocks, parseInline, type Inline } from '@/lib/message-format';
import { paragraphDirection, paragraphs, splitLtrRuns, type Language } from '@/lib/text-direction';

function Runs({ text }: { text: string }) {
  return splitLtrRuns(text).map((segment, i) =>
    segment.ltr ? (
      <bdi key={i} dir="ltr">
        {segment.text}
      </bdi>
    ) : (
      <Fragment key={i}>{segment.text}</Fragment>
    ),
  );
}

function Part({ part }: { part: Inline }) {
  if (part.kind === 'code')
    return (
      <code dir="ltr" className="font-mono text-[0.92em] [unicode-bidi:isolate]">
        {part.text}
      </code>
    );
  if (part.kind === 'bold')
    return (
      <strong className="font-semibold">
        <Runs text={part.text} />
      </strong>
    );
  if (part.kind === 'italic')
    return (
      <em>
        <Runs text={part.text} />
      </em>
    );
  return <Runs text={part.text} />;
}
const Line = ({ text }: { text: string }) => parseInline(text).map((part, i) => <Part key={i} part={part} />);

const TEXT = 'whitespace-pre-wrap break-words text-start [&+*]:mt-2';
const LEVEL = ['', 'ms-5', 'ms-10', 'ms-15'];

/**
 * Message text (RULE-056, EC-001, TC-157): each paragraph gets the direction of its majority script; links,
 * e-mail addresses, numbers and code stay left-to-right inside right-to-left paragraphs.
 * An answer also shows headings, lists, tables and bold words (DEF-054); `plain` is for what a person typed.
 */
export function MessageText({
  text,
  uiLanguage,
  plain = false,
}: {
  text: string;
  uiLanguage: Language;
  plain?: boolean;
}) {
  if (plain)
    return paragraphs(text).map((p, i) => {
      const dir = paragraphDirection(p, uiLanguage);
      return (
        <p key={i} dir={dir} className={TEXT} data-dir={dir}>
          <Runs text={p} />
        </p>
      );
    });
  return parseBlocks(text).map((block, i) => {
    if (block.kind === 'code')
      return (
        <pre
          key={i}
          dir="ltr"
          className="whitespace-pre-wrap break-words rounded-lg border border-line p-2 text-start font-mono text-[0.92em] [&+*]:mt-2"
        >
          {block.text}
        </pre>
      );
    if (block.kind === 'list') {
      const dir = paragraphDirection(block.items.map((item) => item.text).join('\n'), uiLanguage);
      return (
        <ul key={i} dir={dir} data-dir={dir} className="space-y-1 text-start [&+*]:mt-2">
          {block.items.map((item, j) => (
            <li key={j} className={`flex gap-2 ${LEVEL[item.level]}`}>
              <span aria-hidden={item.marker === null || undefined} className="shrink-0">
                {`${item.marker ?? '•'} `}
              </span>
              <span className="min-w-0 whitespace-pre-wrap break-words">
                <Line text={item.text} />
              </span>
            </li>
          ))}
        </ul>
      );
    }
    if (block.kind === 'table') {
      const dir = paragraphDirection([block.head, ...block.rows].flat().join('\n'), uiLanguage);
      const cell = 'whitespace-pre-wrap border border-line px-2 py-1 text-start align-top';
      return (
        // Wide tables scroll inside the bubble; the focus lets a keyboard scroll them.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        <div key={i} dir={dir} data-dir={dir} tabIndex={0} className="overflow-x-auto [&+*]:mt-2">
          <table className="border-collapse">
            <thead>
              <tr>
                {block.head.map((text, j) => (
                  <th key={j} scope="col" className={`${cell} font-semibold`}>
                    <Line text={text} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, j) => (
                <tr key={j}>
                  {row.map((text, k) => (
                    <td key={k} className={cell}>
                      <Line text={text} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    const dir = paragraphDirection(block.text, uiLanguage);
    return (
      <p
        key={i}
        dir={dir}
        data-dir={dir}
        className={block.kind === 'heading' ? `${TEXT} font-semibold` : TEXT}
      >
        <Line text={block.text} />
      </p>
    );
  });
}
