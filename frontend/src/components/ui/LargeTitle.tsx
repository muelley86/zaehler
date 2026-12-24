import { useEffect, type ReactNode } from 'react';

import { cx } from './cx';

const APP_NAME = 'Zählerstand';

export function LargeTitle({
  title,
  trailing,
  subtitle,
  className,
  sticky = true,
}: {
  title: ReactNode;
  trailing?: ReactNode;
  subtitle?: ReactNode;
  className?: string;
  /**
   * Desktop: Überschrift bleibt beim Scrollen oben stehen (Standard). Abschalten,
   * wenn der Titel nicht direkt im Seiten-Container sitzt (z. B. in einer Flex-Zeile).
   */
  sticky?: boolean;
}) {
  // Browser-Tab und Verlauf nennen die Seite statt überall nur den App-Namen.
  useEffect(() => {
    if (typeof title !== 'string') return;
    document.title = `${title} – ${APP_NAME}`;
    return () => {
      document.title = APP_NAME;
    };
  }, [title]);

  return (
    <div
      data-testid="page-title"
      className={cx(
        'px-1 pt-1 pb-3',
        // Desktop: bleibt beim Scrollen oben stehen. Randlos bis an die Kanten des
        // Seiten-Containers (md:p-7), damit darunter durchlaufender Inhalt nicht
        // seitlich hervorschaut. Setzt voraus, dass kein Vorfahre einen Scroll-
        // Container bildet (Seiten-Container: md:overflow-clip statt -hidden).
        sticky &&
          'md:sticky md:top-0 md:z-10 md:-mx-7 md:-mt-1 md:border-b-hairline md:border-separator md:bg-bg/80 md:px-8 md:pt-3 md:backdrop-blur-md',
        className,
      )}
    >
      {/* flex-wrap: passen Titel und Aktionen nicht nebeneinander (Handy), rutschen die Aktionen
          unter den Titel statt rechts aus dem Bild. */}
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <h1 className="min-w-0 text-title-2 wrap-break-word hyphens-auto text-label md:text-display">
          {title}
        </h1>
        {trailing ? <div className="pb-1.5">{trailing}</div> : null}
      </div>
      {subtitle ? <div className="mt-1.5 text-body text-secondary">{subtitle}</div> : null}
    </div>
  );
}
