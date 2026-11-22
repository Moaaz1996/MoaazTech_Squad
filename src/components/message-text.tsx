import { Fragment } from 'react';

import { paragraphDirection, paragraphs, splitLtrRuns, type Language } from '@/lib/text-direction';

/**
 * Message text (RULE-056, EC-001, TC-157): each paragraph gets the direction of its majority script; links,
 * e-mail addresses, numbers and code stay left-to-right inside right-to-left paragraphs.
 */
export function MessageText({ text, uiLanguage }: { text: string; uiLanguage: Language }) {
  return (
    <>
      {paragraphs(text).map((p, i) => {
        const dir = paragraphDirection(p, uiLanguage);
        return (
          <p
            key={i}
            dir={dir}
            className="whitespace-pre-wrap break-words text-start [&+p]:mt-2"
            data-dir={dir}
          >
            {splitLtrRuns(p).map((segment, j) =>
              segment.ltr ? (
                <bdi key={j} dir="ltr">
                  {segment.text}
                </bdi>
              ) : (
                <Fragment key={j}>{segment.text}</Fragment>
              ),
            )}
          </p>
        );
      })}
    </>
  );
}
