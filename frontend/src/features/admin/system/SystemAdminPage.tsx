/**
 * System & Backup — Admin-Sub-Page fuer Datensicherung, Versions-Info
 * und Wartung.
 *
 * Funktional verdrahtet: Voll-Backup als ZIP (DB-Snapshot + alle
 * Ablese-Fotos + Manifest), der JSON-Teil-Export sowie die
 * Wiederherstellung eines Backups (Upload → Vorschau → Bestaetigen →
 * Full-Replace). Die restlichen Karten zeigen weiterhin
 * ``BackendPlaceholder``-Hinweise auf ausstehende Endpoints.
 */

import { useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';

import { Button, LargeTitle, RowGroup, Section } from '@/components/ui';
import { refreshOverview } from '@/features/overview/overviewStore';
import { ApiError, api } from '@/lib/api';
import type { RestoreCommitResponse, RestorePreviewResponse } from '@/lib/types';

function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.problem.detail ?? err.problem.title ?? 'Unbekannter Fehler';
  }
  return 'Netzwerkfehler — der Vorgang läuft ggf. noch. Bitte die Seite in einer Minute neu laden.';
}

function formatDateTimeDe(iso: string): string {
  return new Date(iso).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Upload → Vorschau → destruktive Bestaetigung → Ergebnis. */
function RestoreSection() {
  const [preview, setPreview] = useState<RestorePreviewResponse | null>(null);
  const [result, setResult] = useState<RestoreCommitResponse | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<'upload' | 'commit' | null>(null);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setPreview(null);
    setResult(null);
    setConfirmed(false);
    setError(null);
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ''; // erlaubt erneute Auswahl derselben Datei
    if (!file) return;
    reset();
    setBusy('upload');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const pv = await api.upload<RestorePreviewResponse>('/restore/upload', fd, 'POST');
      setPreview(pv);
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCancel() {
    if (preview) {
      try {
        await api.delete<void>(`/restore/${preview.token}`);
      } catch {
        // Abbrechen darf nie an einem Netzwerkfehler scheitern — der
        // Staging-Eintrag läuft serverseitig ohnehin nach 30 min ab.
      }
    }
    reset();
  }

  async function handleCommit() {
    if (!preview) return;
    setBusy('commit');
    setError(null);
    try {
      const res = await api.post<RestoreCommitResponse>(`/restore/${preview.token}/commit`);
      setResult(res);
      setPreview(null);
      // Ist die Sitzung ungültig, führte die Anfrage zur Anmeldung und die Meldung wäre weg.
      if (!res.relogin_required) void refreshOverview();
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (result) {
    return (
      <div className="p-5">
        <div className="space-y-3 text-body text-label">
          <div className="font-semibold">Wiederherstellung abgeschlossen</div>
          <p className="text-caption text-tertiary">{result.message}</p>
          {result.relogin_required ? (
            <div className="rounded-card border border-warning/40 bg-warning/10 p-3 text-caption">
              Die Anmeldedaten stammen jetzt aus dem Backup — bitte neu anmelden.
              <div className="mt-2">
                <Button variant="filled" size="sm" onClick={() => window.location.assign('/')}>
                  Zur Anmeldung
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="tinted" size="sm" onClick={() => window.location.reload()}>
              Seite neu laden
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (preview) {
    const m = preview.manifest;
    const c = preview.counts;
    const incompatible = preview.compatibility === 'unknown_revision';
    return (
      <div className="p-5">
        <div className="space-y-3 text-body text-label">
          <div className="font-semibold">Backup-Vorschau</div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-caption">
            <dt className="text-tertiary">Erstellt am</dt>
            <dd>{m ? formatDateTimeDe(m.created_at) : 'unbekannt'}</dd>
            <dt className="text-tertiary">App-Version</dt>
            <dd>{m?.app_version ?? 'unbekannt'}</dd>
            <dt className="text-tertiary">Schema-Revision</dt>
            <dd className="num">{preview.db_alembic_revision ?? 'unbekannt'}</dd>
            <dt className="text-tertiary">Inhalt</dt>
            <dd>
              {c.measuring_points} Messstellen · {c.readings} Ablesungen · {c.photos_in_zip} Fotos ·{' '}
              {c.users} Benutzer
            </dd>
          </dl>

          {preview.warnings.length > 0 ? (
            <ul className="space-y-1 rounded-card border border-warning/40 bg-warning/10 p-3 text-caption">
              {preview.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}

          {incompatible ? (
            <div className="rounded-card border border-danger/40 bg-danger/10 p-3 text-caption">
              Dieses Backup kann nicht eingespielt werden: Es stammt von einer neueren App-Version.
              Bitte zuerst die App aktualisieren.
            </div>
          ) : (
            <div className="rounded-card border border-danger/40 bg-danger/10 p-3 text-caption">
              <strong>Achtung:</strong> Alle aktuellen Daten und Fotos werden unwiderruflich durch
              den Backup-Stand ersetzt. Änderungen seit dem Backup gehen verloren.
              <label className="mt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                <span>Ich habe verstanden — Daten unwiderruflich ersetzen</span>
              </label>
            </div>
          )}

          {error ? (
            <div className="rounded-card border border-danger/40 bg-danger/10 p-3 text-caption">
              {error}
            </div>
          ) : null}

          <div className="flex gap-2">
            <Button
              variant="filled"
              size="sm"
              disabled={incompatible || !confirmed || busy === 'commit'}
              onClick={() => void handleCommit()}
            >
              {busy === 'commit' ? 'Stelle wieder her…' : 'Jetzt wiederherstellen'}
            </Button>
            <Button
              variant="tinted"
              size="sm"
              disabled={busy === 'commit'}
              onClick={() => void handleCancel()}
            >
              Abbrechen
            </Button>
          </div>
          {busy === 'commit' ? (
            <div className="text-caption text-tertiary">
              Stelle wieder her — bitte die Seite nicht schließen…
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="p-5">
      <div className="space-y-3 text-body text-label">
        <p className="text-caption text-tertiary">
          Backup-ZIP (aus „Backup laden“) hochladen. Vor dem Einspielen wird eine Vorschau mit
          Bestätigung angezeigt — erst danach werden Datenbank und Fotos ersetzt.
        </p>
        <input
          type="file"
          accept=".zip,application/zip"
          aria-label="Backup-Datei wählen"
          onChange={(e) => void handleFile(e)}
          className="block w-full text-body text-label file:mr-3 file:min-h-11 file:rounded-pill file:border-0 file:bg-primary-fill file:px-4 file:py-2 file:text-white"
        />
        {busy === 'upload' ? <div className="text-caption text-tertiary">Prüfe Backup…</div> : null}
        {error ? (
          <div className="rounded-card border border-danger/40 bg-danger/10 p-3 text-caption">
            {error}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface ActionRowProps {
  title: string;
  description: string;
  action: ReactNode;
}

function ActionRow({ title, description, action }: ActionRowProps) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-4">
      <div className="min-w-0 flex-[1_1_16rem]">
        <div className="text-body font-semibold text-label">{title}</div>
        <div className="mt-0.5 text-caption text-tertiary">{description}</div>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

export function SystemAdminPage() {
  return (
    <>
      <LargeTitle title="Sicherung" />

      <Section header="Backup">
        <RowGroup>
          <ActionRow
            title="Voll-Backup (ZIP)"
            description="Lädt ein vollständiges Backup als ZIP: Datenbank-Snapshot (verlustfrei — User, Eigentümer, Standorte, Lieferungen, Audit, Monats-Cache) plus alle Ablese-Fotos und ein Manifest. Wiederherstellen direkt hier unter „Wiederherstellung“."
            action={
              <Button
                variant="filled"
                size="sm"
                onClick={() => window.open('/api/v1/export/backup.zip', '_blank')}
              >
                Backup laden
              </Button>
            }
          />
          <ActionRow
            title="Daten-Export (JSON)"
            description="Menschenlesbarer Teil-Export der Messstellen, Zähler und Ablesungen — kein vollständiges Backup."
            action={
              <Button
                variant="tinted"
                size="sm"
                onClick={() => window.open('/api/v1/export/dump.json', '_blank')}
              >
                Export starten
              </Button>
            }
          />
        </RowGroup>
      </Section>

      <Section header="Wiederherstellung">
        <RestoreSection />
      </Section>
    </>
  );
}
