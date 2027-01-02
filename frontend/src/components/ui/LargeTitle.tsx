import { use, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { PageHeaderContext } from '@/components/shell/page-header-context';
import { useIsDesktop } from '@/lib/useMediaQuery';

import { cx } from './cx';

const APP_NAME = 'Zählerstand';
/** So viele Zeichen passen am schmalen Handy neben zwei Knöpfe. */
const MAX_HEADER_TITLE = 18;

/**
 * Seitentitel (h1 und Browser-Tab). Am Handy steht er in der Kopfzeile des
 * Rahmens, auf der Seite bleiben dort nur Aktionen und Untertitel. Ab 768 px und
 * ohne Rahmen steht alles auf der Seite.
 */
export function LargeTitle({
  title,
  trailing,
  subtitle,
  className,
  sticky = true,
  headerAction,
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
  /** Nur am Handy: Knopf rechts in der Kopfzeile. */
  headerAction?: ReactNode;
}) {
  const slots = use(PageHeaderContext);
  const isDesktop = useIsDesktop();
  const header = !isDesktop && slots?.title ? slots : null;

  // Browser-Tab und Verlauf nennen die Seite statt überall nur den App-Namen.
  useEffect(() => {
    if (typeof title !== 'string') return;
    document.title = `${title} – ${APP_NAME}`;
    return () => {
      document.title = APP_NAME;
    };
  }, [title]);

  const content = (
    <div
      data-testid="page-title"
      className={cx(
        'px-1 pt-1 pb-3',
        // Desktop: bleibt beim Scrollen oben stehen. Randlos bis an die Kanten des
        // Seiten-Containers (md:p-7), damit darunter durchlaufender Inhalt nicht
        // seitlich hervorschaut. Setzt voraus, dass kein Vorfahre einen Scroll-
        // Container bildet (Seiten-Container: md:overflow-clip statt -hidden).
        sticky &&
          'md:sticky md:top-0 md:z-10 md:-mx-7 md:-mt-1 md:border-b-hairline md:border-separator md:bg-bg md:px-8 md:pt-3',
        className,
      )}
    >
      {/* flex-wrap: passen Titel und Aktionen nicht nebeneinander (Handy), rutschen die Aktionen
          unter den Titel statt rechts aus dem Bild. */}
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        {header ? null : (
          <h1 className="min-w-0 text-title-2 wrap-break-word hyphens-auto text-label md:text-title-1">
            {title}
          </h1>
        )}
        {trailing ? <div className="pb-1.5">{trailing}</div> : null}
      </div>
      {subtitle ? <div className="mt-1.5 text-body text-secondary">{subtitle}</div> : null}
    </div>
  );

  if (!header?.title) return content;
  return (
    <>
      {createPortal(
        <h1
          className={
            // Lange Namen kleiner und zweizeilig statt abgeschnitten.
            typeof title === 'string' && title.length > MAX_HEADER_TITLE
              ? 'line-clamp-2 text-body leading-tight font-semibold hyphens-auto'
              : 'truncate'
          }
        >
          {title}
        </h1>,
        header.title,
      )}
      {headerAction && header.action ? createPortal(headerAction, header.action) : null}
      {trailing || subtitle ? content : null}
    </>
  );
}
