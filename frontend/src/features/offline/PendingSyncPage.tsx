/**
 * Ausstehende Synchronisierung (/sync): zeigt die Offline-Warteschlange des
 * angemeldeten Users, erlaubt manuelles Synchronisieren und löst Konflikte
 * (Plausibilitätswarnung, Duplikat, Foto-Fehler) per Detail-Sheet auf.
 */

import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CheckCircle2, RefreshCw } from 'lucide-react';

import { Button, EmptyState, LargeTitle, Section, Sheet, askConfirm } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { refreshOverview } from '@/features/overview/overviewStore';
import { ApiError } from '@/lib/api';
import { formatDateTimeDe, formatDe } from '@/lib/format';
import type { OutboxReading } from '@/lib/offline/db';
import {
  acknowledgeConflict,
  completeWithoutPhotos,
  discardItem,
  listItems,
  retryItem,
  retryPhotos,
  subscribeOutbox,
} from '@/lib/offline/outbox';
import { IosInstallHintCard } from './IosInstallHintCard';
import { useOnlineStatus } from './offline-context';
import { PendingAgeBanner } from './PendingAgeBanner';
import { StatusPill } from './StatusPill';
import { StorageSummary } from './StorageSummary';

function PageContainer({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full bg-bg">
      <div className="p-4 pb-12 md:p-7">{children}</div>
    </div>
  );
}

/** Wert + Zeitpunkt aus dem Server-Problem (previous bzw. existing). */
function serverComparison(item: OutboxReading): { label: string; value: string } | null {
  const problem = item.problem;
  if (!problem) return null;
  if (item.status === 'conflict_warning') {
    const previous = problem['previous'] as { value?: string; reading_at?: string } | undefined;
    const next = problem['next'] as { value?: string; reading_at?: string } | undefined;
    const neighbor = previous ?? next;
    if (neighbor?.value !== undefined) {
      return {
        label: previous ? 'Letzter Serverstand' : 'Nächster Serverstand',
        value: `${formatDe(neighbor.value)} ${item.registerUnit}`,
      };
    }
  }
  if (item.status === 'conflict_duplicate') {
    const existing = problem['existing'] as { value?: string } | undefined;
    if (existing?.value !== undefined) {
      return {
        label: 'Bereits gespeicherter Wert',
        value: `${formatDe(existing.value)} ${item.registerUnit}`,
      };
    }
  }
  return null;
}

const CHANGED_MEANWHILE =
  'Der Abgleich hat den Eintrag inzwischen verändert. Bitte abbrechen und neu ansehen.';

/** Was beim Verwerfen verloren geht, hängt davon ab, wie weit der Eintrag schon übertragen ist. */
function discardText(item: OutboxReading): string {
  const loss =
    item.status === 'photos_pending'
      ? 'Der Stand ist übertragen. Die restlichen Fotos gehen verloren.'
      : 'Der Stand ist noch nicht übertragen und geht endgültig verloren.';
  return `${item.mpName}, ${item.registerLabel}: ${loss}`;
}

export function PendingSyncPage() {
  const { me } = useAuth();
  const { isOnline, syncPhase, lastSyncAt, oldestPendingAt, runSyncNow } = useOnlineStatus();
  const [items, setItems] = useState<OutboxReading[] | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!me) return;
    void listItems(me.id)
      .then(setItems)
      .catch(() => setItems([]));
  }, [me]);

  useEffect(() => {
    reload();
    return subscribeOutbox(reload);
  }, [reload]);

  const detail = items?.find((item) => item.id === detailId) ?? null;
  const closeDetail = () => setDetailId(null);

  async function handleAcknowledge(item: OutboxReading) {
    await acknowledgeConflict(item.id);
    closeDetail();
    runSyncNow();
  }

  async function handleDiscard(item: OutboxReading) {
    const discarded = await askConfirm({
      title: 'Erfassung verwerfen?',
      text: discardText(item),
      confirmLabel: 'Verwerfen',
      destructive: true,
      run: async () => {
        // Der Abgleich läuft weiter, während die Frage offen ist.
        const current = (await listItems(item.userId)).find((i) => i.id === item.id);
        if (current?.status !== item.status) {
          throw new ApiError({ type: 'about:blank', title: CHANGED_MEANWHILE, status: 409 });
        }
        await discardItem(item.id);
      },
      errorText: 'Verwerfen fehlgeschlagen.',
    });
    if (!discarded) return;
    closeDetail();
    void refreshOverview();
  }

  async function handleRetry(item: OutboxReading) {
    await retryItem(item.id);
    closeDetail();
    runSyncNow();
  }

  async function handleRetryPhotos(item: OutboxReading) {
    await retryPhotos(item.id);
    closeDetail();
    runSyncNow();
  }

  async function handleWithoutPhotos(item: OutboxReading) {
    await completeWithoutPhotos(item.id);
    closeDetail();
  }

  const syncing = syncPhase === 'syncing';

  return (
    <PageContainer>
      <LargeTitle
        title="Synchronisierung"
        subtitle={
          !isOnline
            ? 'Offline — Einträge werden synchronisiert, sobald der Server erreichbar ist.'
            : lastSyncAt
              ? `Zuletzt synchronisiert: ${formatDateTimeDe(lastSyncAt.toISOString())}`
              : undefined
        }
        trailing={
          <Button
            variant="tinted"
            size="sm"
            leftIcon={<RefreshCw size={14} className={syncing ? 'animate-spin' : undefined} />}
            onClick={runSyncNow}
            disabled={!isOnline || syncing}
          >
            {syncing ? 'Läuft…' : 'Jetzt synchronisieren'}
          </Button>
        }
      />

      <div className="space-y-3 pb-3 empty:pb-2 md:pt-3">
        {/* Bewusst NICHT ausblendbar: hier stehen offene Einträge auf dem Spiel. */}
        <IosInstallHintCard />
        <PendingAgeBanner oldestPendingAt={oldestPendingAt} />
      </div>
      <StorageSummary />

      {items === null ? (
        <div className="text-tertiary">Lade…</div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 size={32} />}
          title="Alles synchronisiert"
          description="Es warten keine offline erfassten Einträge."
        />
      ) : (
        <Section header={`Ausstehend (${items.length})`}>
          <div className="divide-y divide-separator">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setDetailId(item.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-fill/40"
                data-testid="pending-sync-item"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-body font-medium break-words text-label">
                    {item.mpName} · {item.registerLabel}
                  </div>
                  <div className="text-caption text-tertiary">
                    {formatDateTimeDe(item.readingAt)}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 md:flex-row-reverse md:items-center md:gap-3">
                  <div className="num text-body text-label">
                    {formatDe(item.value)} {item.registerUnit}
                  </div>
                  <StatusPill status={item.status} />
                </div>
              </button>
            ))}
          </div>
        </Section>
      )}

      <Sheet open={detail !== null} onClose={closeDetail} title="Wartende Erfassung">
        {detail ? (
          <div className="space-y-4">
            <div>
              <div className="text-headline text-label">
                {detail.mpName} · {detail.registerLabel} ({detail.obisCode})
              </div>
              <div className="mt-1 text-caption text-tertiary">
                Erfasst {formatDateTimeDe(detail.createdAt)} für{' '}
                {formatDateTimeDe(detail.readingAt)}
              </div>
            </div>

            <div className="rounded-card border-hairline border-border bg-fill/40 p-3">
              <div className="text-caption text-tertiary">Eigener Wert</div>
              <div className="num text-title-3 text-label">
                {formatDe(detail.value)} {detail.registerUnit}
              </div>
              {(() => {
                const cmp = serverComparison(detail);
                return cmp ? (
                  <div className="mt-2 border-t-hairline border-separator pt-2">
                    <div className="text-caption text-tertiary">{cmp.label}</div>
                    <div className="num text-body font-semibold text-label">{cmp.value}</div>
                  </div>
                ) : null;
              })()}
              {detail.note ? (
                <div className="mt-2 text-caption text-secondary">Notiz: {detail.note}</div>
              ) : null}
            </div>

            {detail.status === 'conflict_warning' && detail.problem ? (
              <div className="rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-caption text-secondary">
                {String(detail.problem.detail ?? detail.problem.title)}
              </div>
            ) : null}
            {detail.status === 'conflict_duplicate' ? (
              <div className="rounded-card border-hairline border-warning/40 bg-warning/10 p-3 text-caption text-secondary">
                Für dieses Register und diesen Zeitpunkt existiert bereits ein Eintrag mit
                abweichendem Wert. Der Servereintrag bleibt bestehen — dieser Eintrag kann nur
                verworfen werden.
              </div>
            ) : null}
            {(detail.status === 'photo_error' || detail.status === 'error') && detail.lastError ? (
              <div className="rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-caption text-danger">
                {detail.lastError}
              </div>
            ) : null}

            <div className="flex flex-col gap-2">
              {detail.status === 'conflict_warning' ? (
                <Button variant="filled" onClick={() => void handleAcknowledge(detail)}>
                  Trotzdem speichern
                </Button>
              ) : null}
              {detail.status === 'error' ? (
                <Button variant="filled" onClick={() => void handleRetry(detail)}>
                  Erneut versuchen
                </Button>
              ) : null}
              {detail.status === 'photo_error' ? (
                <>
                  <Button variant="filled" onClick={() => void handleRetryPhotos(detail)}>
                    Foto erneut versuchen
                  </Button>
                  <Button variant="bordered" onClick={() => void handleWithoutPhotos(detail)}>
                    Ohne Foto abschließen
                  </Button>
                </>
              ) : null}
              {detail.status !== 'photo_error' ? (
                <Button variant="danger" onClick={() => void handleDiscard(detail)}>
                  Verwerfen
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Sheet>
    </PageContainer>
  );
}
