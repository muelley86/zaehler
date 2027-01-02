/**
 * 2FA-Sektion für die MorePage. Drei Zustände:
 *
 * 1. **Aus** — Button "2FA aktivieren" → öffnet Setup-Sheet (QR + Code-Verify).
 * 2. **An** — zeigt Status, "Backup-Codes neu generieren" und "Deaktivieren".
 * 3. **Setup-Sheet** — QR-Code, Secret, Eingabe-Feld, danach Backup-Codes.
 *
 * Alle Operationen rufen die /auth/2fa/*-Endpoints. AuthProvider.refresh()
 * wird nach Status-Änderungen aufgerufen, damit das `me`-State auf
 * `totp_enabled` reagiert.
 */

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Copy, Printer, ShieldAlert, ShieldCheck } from 'lucide-react';

import { Button, Row, RowGroup, Section, Sheet, TextField, askConfirm, cx } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useAuth } from '@/features/auth/auth-context';
import type { BackupCodesResponse, TotpSetupResponse, TotpStatusResponse } from '@/lib/types';
import { useCopy } from '@/lib/useCopy';
import type { CopyState } from '@/lib/useCopy';

type SheetMode =
  | { kind: 'closed' }
  | { kind: 'setup'; data: TotpSetupResponse; code: string; busy: boolean; error: string | null }
  | { kind: 'codes'; codes: string[] }
  | { kind: 'disable' }
  | { kind: 'regenerate' };

export function TwoFactorSection() {
  const { me, refresh } = useAuth();
  const [status, setStatus] = useState<TotpStatusResponse | null>(null);
  const [sheet, setSheet] = useState<SheetMode>({ kind: 'closed' });
  const [error, setError] = useState<string | null>(null);

  const isSheetClosed = sheet.kind === 'closed';
  // Nach jedem Dialog neu laden: Er kann die Zahl der Backup-Codes geändert haben.
  useEffect(() => {
    if (!isSheetClosed) return;
    api
      .get<TotpStatusResponse>('/auth/2fa/status')
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [me?.totp_enabled, isSheetClosed]);

  async function startSetup() {
    setError(null);
    try {
      const data = await api.post<TotpSetupResponse>('/auth/2fa/setup');
      setSheet({ kind: 'setup', data, code: '', busy: false, error: null });
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else setError('Setup fehlgeschlagen.');
    }
  }

  async function startRegenerate() {
    const confirmed = await askConfirm({
      title: 'Neue Backup-Codes erzeugen?',
      text: 'Die alten Codes gelten danach nicht mehr.',
      confirmLabel: 'Weiter',
    });
    if (confirmed) setSheet({ kind: 'regenerate' });
  }

  async function regenerateCodes(body: { current_password: string; code: string }) {
    const data = await api.post<BackupCodesResponse>('/auth/2fa/backup-codes/regenerate', body);
    setSheet({ kind: 'codes', codes: data.backup_codes });
  }

  async function disable(body: { current_password: string; code: string }) {
    await api.post('/auth/2fa/disable', body);
    void refresh();
    setSheet({ kind: 'closed' });
  }

  return (
    <Section header="Zwei-Faktor-Authentisierung">
      {error ? <div className="px-5 py-3 text-caption text-danger">{error}</div> : null}
      {me?.totp_enabled ? (
        <RowGroup>
          <Row
            icon={<ShieldCheck size={20} />}
            label="Aktiviert"
            sublabel={status ? `${status.backup_codes_remaining} Backup-Codes übrig` : '—'}
          />
          <Row
            onClick={() => void startRegenerate()}
            label="Backup-Codes neu generieren"
            sublabel="Alte werden sofort ungültig"
          />
          <Row onClick={() => setSheet({ kind: 'disable' })} label="2FA deaktivieren" destructive />
        </RowGroup>
      ) : (
        <RowGroup>
          <Row
            icon={<ShieldAlert size={20} />}
            label="Inaktiv"
            sublabel="Empfohlen, falls die App von außen erreichbar ist"
          />
          <Row onClick={() => void startSetup()} label="2FA jetzt einrichten" />
        </RowGroup>
      )}

      {sheet.kind === 'setup' ? (
        <SetupSheet
          data={sheet.data}
          onClose={() => setSheet({ kind: 'closed' })}
          onActivated={(codes) => {
            setSheet({ kind: 'codes', codes });
            // Bei erzwungener Einrichtung baut der neue Stand diese Seite ab, und die nur einmal
            // gezeigten Codes wären weg: dann erst nach dem Schließen laden.
            if (!me?.must_setup_totp) void refresh();
          }}
        />
      ) : null}

      {sheet.kind === 'codes' ? (
        <BackupCodesSheet
          codes={sheet.codes}
          onClose={() => {
            setSheet({ kind: 'closed' });
            if (me?.must_setup_totp) void refresh();
          }}
        />
      ) : null}

      {sheet.kind === 'regenerate' ? (
        <ReauthSheet
          title="Backup-Codes neu generieren"
          submitLabel="Neu generieren"
          busyLabel="Generiere…"
          failureMessage="Neu-Generierung fehlgeschlagen."
          onClose={() => setSheet({ kind: 'closed' })}
          onConfirm={regenerateCodes}
        />
      ) : null}

      {sheet.kind === 'disable' ? (
        <ReauthSheet
          title="2FA deaktivieren"
          submitLabel="2FA deaktivieren"
          busyLabel="Deaktiviere…"
          failureMessage="Deaktivierung fehlgeschlagen."
          destructive
          onClose={() => setSheet({ kind: 'closed' })}
          onConfirm={disable}
        />
      ) : null}
    </Section>
  );
}

function SetupSheet({
  data,
  onClose,
  onActivated,
}: {
  data: TotpSetupResponse;
  onClose: () => void;
  onActivated: (codes: string[]) => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function activate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await api.post<{ backup_codes: string[] }>('/auth/2fa/activate', {
        code: code.trim(),
      });
      onActivated(res.backup_codes);
    } catch (e) {
      if (e instanceof ApiError) setErr(e.problem.detail ?? e.problem.title);
      else setErr('Code abgelehnt.');
    } finally {
      setBusy(false);
    }
  }

  const { state: copyState, copy } = useCopy();

  return (
    <Sheet open onClose={onClose} title="2FA einrichten">
      <form onSubmit={(e) => void activate(e)} className="space-y-4">
        <div className="text-body-sm text-secondary">
          Scanne den QR-Code mit einer Authenticator-App (Google Authenticator, Authy, 1Password,
          Bitwarden, …). Wenn das nicht geht, gib das Geheimnis manuell ein.
        </div>
        <div className="flex justify-center">
          <div className="rounded-card border-hairline border-border bg-white p-3">
            <img
              src={`data:image/png;base64,${data.qr_png_base64}`}
              alt="2FA QR-Code"
              className="block h-44 w-44"
            />
          </div>
        </div>
        <div className="rounded-card border-hairline border-border bg-fill p-3">
          <div className="text-caption-bold text-tertiary">Secret manuell</div>
          <div className="mt-1 flex items-center gap-2">
            <code className="num flex-1 text-body-sm break-all text-label">{data.secret}</code>
            <button
              type="button"
              onClick={() => void copy(data.secret)}
              aria-label="Kopieren"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-fill-strong text-secondary transition-colors hover:text-label md:h-8 md:w-8"
            >
              {copyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}
            </button>
          </div>
          <CopyFeedback state={copyState} failedText="Kopieren nicht möglich. Bitte abtippen." />
        </div>
        <TextField
          label="6-stelliger Code aus der App"
          type="text"
          inputMode="numeric"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
          autoComplete="one-time-code"
          numeric
          error={err}
          autoFocus
        />
        <div className="flex gap-2">
          <Button type="button" variant="bordered" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button type="submit" variant="filled" fullWidth disabled={busy}>
            {busy ? 'Aktiviere…' : 'Aktivieren'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function CopyFeedback({ state, failedText }: { state: CopyState; failedText: string }) {
  return (
    <div
      role="status"
      className={cx('text-caption', state === 'failed' ? 'text-danger' : 'text-success')}
    >
      {state === 'copied' ? 'Kopiert' : state === 'failed' ? failedText : ''}
    </div>
  );
}

function BackupCodesSheet({ codes, onClose }: { codes: string[]; onClose: () => void }) {
  const text = codes.join('\n');
  const { state: copyState, copy } = useCopy();
  function print() {
    const w = window.open('', '_blank');
    if (!w) return;
    // Bewusst ueber die DOM-API statt document.write mit Template-
    // String: textContent schreibt den Inhalt garantiert als Text ins
    // Dokument, egal was in den Codes steht. Aktuell erzeugt das
    // Backend sie aus einem festen Alphabet -- aber die Sicherheit
    // dieser Stelle soll nicht von einer Annahme ueber eine andere
    // Datei abhaengen.
    const pre = w.document.createElement('pre');
    pre.style.fontFamily = 'ui-monospace, monospace';
    pre.style.fontSize = '14pt';
    pre.textContent = codes.map((c) => `  ${c}`).join('\n');
    w.document.body.appendChild(pre);
    w.document.title = 'Zählerstand · Backup-Codes';
    w.print();
  }
  return (
    <Sheet open onClose={onClose} title="Backup-Codes" dismissible={false}>
      <div className="space-y-4">
        <div className="rounded-card border-hairline border-warning bg-fill p-3 text-caption text-secondary">
          <strong className="text-label">Diese Codes werden nur jetzt angezeigt.</strong> Drucke sie
          aus oder lege sie an einem sicheren Ort ab. Jeder Code funktioniert nur einmal als Ersatz
          für einen Authenticator-Code.
        </div>
        <ul className="grid grid-cols-2 gap-2">
          {codes.map((c) => (
            <li
              key={c}
              className="num rounded-pill border-hairline border-border bg-surface-solid px-3 py-2 text-center text-body text-label"
            >
              {c}
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="bordered"
            leftIcon={<Copy size={14} />}
            onClick={() => void copy(text)}
            fullWidth
          >
            Kopieren
          </Button>
          <Button
            type="button"
            variant="bordered"
            leftIcon={<Printer size={14} />}
            onClick={print}
            fullWidth
          >
            Drucken
          </Button>
        </div>
        <CopyFeedback
          state={copyState}
          failedText="Kopieren nicht möglich. Bitte drucken oder abschreiben."
        />
        <Button type="button" variant="filled" fullWidth onClick={onClose}>
          Codes gespeichert — schließen
        </Button>
      </div>
    </Sheet>
  );
}

/**
 * Re-Authentisierung für sicherheitskritische 2FA-Aktionen (Deaktivieren,
 * Backup-Codes neu erzeugen): aktuelles Passwort + gültiger 2FA- oder
 * Backup-Code. Das Backend verlangt beides — ein entwendetes Session-Cookie
 * allein reicht nicht.
 */
function ReauthSheet({
  title,
  submitLabel,
  busyLabel,
  failureMessage,
  destructive,
  onClose,
  onConfirm,
}: {
  title: string;
  submitLabel: string;
  busyLabel: string;
  failureMessage: string;
  destructive?: boolean;
  onClose: () => void;
  onConfirm: (body: { current_password: string; code: string }) => Promise<void>;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await onConfirm({ current_password: currentPassword, code: code.trim() });
    } catch (e) {
      if (e instanceof ApiError) setErr(e.problem.detail ?? e.problem.title);
      else setErr(failureMessage);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={title}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <div className="text-body-sm text-secondary">
          Zur Bestätigung: aktuelles Passwort und ein gültiger 2FA-Code (oder Backup-Code).
        </div>
        <TextField
          label="Aktuelles Passwort"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          autoComplete="current-password"
        />
        <TextField
          label="2FA-Code oder Backup-Code"
          type="text"
          inputMode="numeric"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
          numeric
          error={err}
        />
        <div className="flex gap-2">
          <Button type="button" variant="bordered" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button
            type="submit"
            variant={destructive ? 'destructive' : 'filled'}
            fullWidth
            disabled={busy}
          >
            {busy ? busyLabel : submitLabel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
