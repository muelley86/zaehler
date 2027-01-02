import { useEffect, useMemo, useState } from 'react';

import { EmptyState, LargeTitle, Section } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { formatDateDe } from '@/lib/format';
import type { AuditLogRead } from '@/lib/types';
import { cx } from '@/components/ui/cx';

import { auditActionLabel, auditEntityLabel } from './auditLabels';

const timeFmt = new Intl.DateTimeFormat('de-DE', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Lokaler ISO-Datumsteil (YYYY-MM-DD) eines ISO-Strings — fällt bei
 * Parse-Fehler auf die ersten 10 Zeichen des Inputs zurück. */
function localIsoDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatLocalTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : timeFmt.format(d);
}

const ACTION_TONES: Record<string, string> = {
  create: 'bg-success/15 text-success',
  update: 'bg-primary-soft text-primary-deep',
  delete: 'bg-danger/15 text-danger',
  login: 'bg-fill text-secondary',
  logout: 'bg-fill text-secondary',
};

function actionTone(action: string): string {
  const lower = action.toLowerCase();
  for (const key of Object.keys(ACTION_TONES)) {
    if (lower.includes(key)) return ACTION_TONES[key]!;
  }
  return 'bg-fill text-secondary';
}

export function AuditLogPage() {
  const [rows, setRows] = useState<AuditLogRead[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<AuditLogRead[]>('/audit-log')
      .then(setRows)
      .catch((err: unknown) => {
        setError(errorMessage(err, 'Daten konnten nicht geladen werden.'));
      });
  }, []);

  const grouped = useMemo(() => {
    if (!rows) return [];
    const map = new Map<string, AuditLogRead[]>();
    for (const r of rows) {
      const day = localIsoDay(r.created_at);
      const list = map.get(day) ?? [];
      list.push(r);
      map.set(day, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [rows]);

  if (error) {
    return (
      <>
        <LargeTitle title="Änderungsprotokoll" />
        <div className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-danger">
          {error}
        </div>
      </>
    );
  }
  if (!rows) {
    return (
      <>
        <LargeTitle title="Änderungsprotokoll" />
        <div className="text-tertiary">Lade…</div>
      </>
    );
  }

  return (
    <>
      <LargeTitle title="Änderungsprotokoll" subtitle={`${rows.length} Einträge gesamt`} />
      {rows.length === 0 ? (
        <EmptyState title="Keine Einträge" />
      ) : (
        <div className="space-y-5">
          {grouped.map(([day, list]) => (
            <Section key={day} header={formatDateDe(day)} footer={`${list.length} Aktionen`}>
              <ul className="divide-y divide-separator">
                {list.map((r) => (
                  <li key={r.id} className="px-5 py-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={cx(
                          'rounded-full px-2 py-0.5 text-caption font-semibold tracking-tight',
                          actionTone(r.action),
                        )}
                      >
                        {auditActionLabel(r.action)}
                      </span>
                      <div className="num text-caption text-tertiary">
                        {formatLocalTime(r.created_at)}
                      </div>
                    </div>
                    <div className="mt-1.5 text-body text-label">
                      <span>{auditEntityLabel(r.entity_type)}</span>
                      {r.entity_id !== null ? (
                        <span className="num text-tertiary"> · #{r.entity_id}</span>
                      ) : null}
                      {r.user_id !== null ? (
                        <span className="num text-tertiary"> · Benutzer #{r.user_id}</span>
                      ) : null}
                    </div>
                    {r.diff ? (
                      <pre className="num mt-2 overflow-x-auto rounded-card border-hairline border-border bg-fill/60 p-3 text-caption break-words whitespace-pre-wrap text-secondary">
                        {JSON.stringify(r.diff, null, 2)}
                      </pre>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Section>
          ))}
        </div>
      )}
    </>
  );
}
