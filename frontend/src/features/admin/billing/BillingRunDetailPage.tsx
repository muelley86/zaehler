/**
 * Abrechnungslauf: Parameter (Zusatzkosten, Aufschläge), Ergebnis (Bezugsrechnung, Weiterberechnet,
 * Differenz, Preis, Empfänger mit Summenzeilen), Befunde (blockierend/Hinweis), Zeilen mit Ständen und manuellen Werten; Aktualisieren aus der App,
 * Festschreiben, Entwurf löschen. Festgeschriebene Läufe sind nur lesbar.
 */
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Download, FileText, Pencil } from 'lucide-react';

import { Button, LargeTitle, Section, Sheet, TextField, askConfirm } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTimeDe, formatDe, parseDe } from '@/lib/format';
import type { BillingRunLineRead, BillingRunRead, BillingRunTotals } from '@/lib/types';

import { errorText } from './circleForm';
import { ExcelImportSection } from './ExcelImportSection';
import { RunDiffSection } from './RunDiffSection';
import { TransferSection } from './TransferSection';
import {
  anteilZuProzent,
  eur,
  eurDiff,
  num,
  numGenau,
  kwhDiff,
  prozentDiff,
  prozentZuAnteil,
  RUN_STATUS_CLASS,
  RUN_STATUS_LABEL,
} from './runFormat';

/** Kopf der Ergebnisübersicht: Bezugsrechnung, weiterberechnet, Differenz auf einen Blick. */
function Kennzahlen({
  totals: t,
  bezugsmengeKwh,
}: {
  totals: BillingRunTotals;
  bezugsmengeKwh: string;
}) {
  const mitZusatz = Number(t.zusatzkosten_eur) !== 0;
  const rahmen = `der Cent-Aufrundung (max. ${eur(t.rahmen_eur)})`;
  return (
    <div className="space-y-2" role="group" aria-label="Kennzahlen">
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-card bg-fill px-3 py-2">
          <dt className="text-tertiary">Bezugsrechnung netto</dt>
          <dd className="text-title-3 font-semibold text-label tabular-nums">
            {eur(t.rechnungsbetrag_eur)}
          </dd>
          <dd className="text-tertiary tabular-nums">{num(bezugsmengeKwh)} kWh</dd>
          {mitZusatz ? (
            <dd className="text-tertiary tabular-nums">
              + Zusatzkosten {eur(t.zusatzkosten_eur)} = Gesamtkosten {eur(t.gesamtkosten_eur)}
            </dd>
          ) : null}
        </div>
        <div className="rounded-card bg-fill px-3 py-2">
          <dt className="text-tertiary">Weiterberechnet</dt>
          <dd className="text-title-3 font-semibold text-label tabular-nums">
            {eur(t.gesamt_eur)}
          </dd>
          <dd className="text-tertiary tabular-nums">{num(t.gesamt_kwh)} kWh</dd>
        </div>
        <div className="rounded-card bg-fill px-3 py-2">
          <dt className="text-tertiary">Differenz</dt>
          <dd className="text-title-3 font-semibold text-label tabular-nums">
            {eurDiff(t.differenz_eur)}
            {t.differenz_prozent !== null ? (
              <span className="ml-1.5 text-body font-normal text-secondary">
                ({prozentDiff(t.differenz_prozent)})
              </span>
            ) : null}
          </dd>
          {t.differenz_kwh !== null ? (
            <dd className="text-body font-semibold text-label tabular-nums">
              {kwhDiff(t.differenz_kwh)}
              {t.differenz_kwh_prozent !== null ? (
                <span className="ml-1.5 font-normal text-secondary">
                  ({prozentDiff(t.differenz_kwh_prozent)})
                </span>
              ) : null}
            </dd>
          ) : null}
          <dd className={t.im_rahmen ? 'text-success' : 'text-danger'}>
            {t.im_rahmen ? `im Rahmen ${rahmen}` : `über dem Rahmen ${rahmen}`}
          </dd>
        </div>
      </dl>
      <p className="text-tertiary">
        Der Abrechnungspreis wird auf volle Cent aufgerundet, daher wird meist etwas mehr
        weiterberechnet, als die Bezugsrechnung kostet. Rahmen = 1 ct × Zählersumme + 0,50 €.
      </p>
    </div>
  );
}

function Stand({
  wert,
  manuell,
  art,
  abstand,
}: {
  wert: string | null;
  manuell: string | null;
  art: string | null;
  abstand: number | null;
}) {
  if (manuell !== null) {
    return (
      <span title={`App-Wert: ${num(wert) || '—'}`}>
        <span className="tabular-nums">{num(manuell)}</span>
        <span className="ml-1 rounded-full bg-primary-soft px-1.5 py-0.5 text-primary-deep">
          manuell
        </span>
      </span>
    );
  }
  if (wert === null) return <span className="text-tertiary">—</span>;
  return (
    <span>
      <span className="tabular-nums">{num(wert)}</span>
      {art && art !== 'abgelesen' ? (
        <span
          className={`ml-1 rounded-full px-1.5 py-0.5 ${
            art === 'interpoliert' ? 'bg-fill-strong text-secondary' : 'bg-danger/10 text-danger'
          }`}
        >
          {art === 'interpoliert' ? `±${abstand ?? 0} T` : 'unvollständig'}
        </span>
      ) : null}
    </span>
  );
}

export function BillingRunDetailPage() {
  const { id, runId } = useParams<{ id: string; runId: string }>();
  const circleId = Number(id);
  const navigate = useNavigate();
  const base = `/billing-circles/${circleId}/runs/${Number(runId)}`;
  const [run, setRun] = useState<BillingRunRead | null>(null);
  /** Zählt die Änderungen am Lauf; als `key` laden Übertragung und Vergleich danach neu. */
  const [stand, setStand] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [zeile, setZeile] = useState<BillingRunLineRead | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<BillingRunRead>(base)
      .then((d) => {
        if (!cancelled) setRun(d);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err, 'Konnte den Abrechnungslauf nicht laden.'));
      });
    return () => {
      cancelled = true;
    };
  }, [base]);

  function uebernehmen(neu: BillingRunRead) {
    setRun(neu);
    setStand((n) => n + 1);
  }

  async function aktion(fn: () => Promise<BillingRunRead | null>, fehler: string) {
    setBusy(true);
    setError(null);
    try {
      const neu = await fn();
      if (neu) uebernehmen(neu);
    } catch (err) {
      setError(errorText(err, fehler));
    } finally {
      setBusy(false);
    }
  }

  async function festschreiben() {
    const confirmed = await askConfirm({
      title: 'Lauf festschreiben?',
      text: 'Danach sind keine Änderungen mehr möglich.',
      confirmLabel: 'Festschreiben',
    });
    if (!confirmed) return;
    void aktion(
      () => api.post<BillingRunRead>(`${base}/finalize`),
      'Festschreiben fehlgeschlagen.',
    );
  }

  function aktualisieren() {
    void aktion(() => api.post<BillingRunRead>(`${base}/refresh`), 'Aktualisieren fehlgeschlagen.');
  }

  async function loeschen() {
    const deleted = await askConfirm({
      title: 'Entwurf löschen?',
      text: 'Von Hand eingetragene Stände, Korrekturen und Zusatzkosten dieses Entwurfs gehen verloren. Rechnung und abgelesene Zählerstände bleiben erhalten.',
      confirmLabel: 'Löschen',
      destructive: true,
      run: () => api.delete<void>(base),
      errorText: 'Löschen fehlgeschlagen.',
    });
    if (deleted) void navigate(`/admin/abrechnungskreise/${circleId}`, { replace: true });
  }

  if (!run) {
    return (
      <>
        <LargeTitle title="Abrechnung" />
        {error ? <div className="text-danger">{error}</div> : <div>Lade…</div>}
      </>
    );
  }

  const entwurf = run.status === 'entwurf';
  const blockierend = run.befunde.filter((b) => b.blocking);
  const hinweise = run.befunde.filter((b) => !b.blocking);
  const r = run.result;
  const t = run.totals;
  // Hauptzähler -> Unterzähler: deren kWh zieht der Rechenkern vom Hauptzähler ab.
  const unterzaehler = new Map<string, BillingRunLineRead[]>();
  for (const z of run.lines) {
    if (z.parent_label) {
      unterzaehler.set(z.parent_label, [...(unterzaehler.get(z.parent_label) ?? []), z]);
    }
  }

  return (
    <>
      <Link
        to={`/admin/abrechnungskreise/${circleId}`}
        className="mb-2 hidden items-center gap-1 text-body text-primary-deep md:inline-flex"
      >
        <ArrowLeft size={16} /> Abrechnungskreis
      </Link>
      <LargeTitle
        title={`Abrechnung ${run.monat} · Version ${run.version}`}
        subtitle={
          run.finalized_at
            ? `Festgeschrieben am ${formatDateTimeDe(run.finalized_at)}`
            : `Angelegt am ${formatDateTimeDe(run.created_at)}`
        }
        trailing={
          <span className={`rounded-full px-3 py-1 text-caption ${RUN_STATUS_CLASS[run.status]}`}>
            {RUN_STATUS_LABEL[run.status]}
          </span>
        }
      />
      {error ? (
        <div className="mb-3 rounded-card border-hairline border-danger/40 bg-danger/10 p-3 text-danger">
          {error}
        </div>
      ) : null}
      {run.begruendung ? (
        <div className="mb-3 text-caption text-secondary">Begründung: {run.begruendung}</div>
      ) : null}

      {entwurf ? (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button
            variant="filled"
            disabled={busy || blockierend.length > 0 || r === null}
            onClick={() => void festschreiben()}
          >
            Festschreiben
          </Button>
          <Button variant="bordered" disabled={busy} onClick={aktualisieren}>
            Aus der App aktualisieren
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void loeschen()}>
            Entwurf löschen
          </Button>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2">
        {r !== null ? (
          <Link
            to={`/admin/abrechnungskreise/${circleId}/laeufe/${run.id}/anhang`}
            className="inline-flex min-h-10 items-center gap-1 text-body text-primary-deep hover:underline md:min-h-0"
          >
            <FileText size={16} /> Rechnungsanhang (Druckansicht)
          </Link>
        ) : null}
        {/* Eingabe für den Excel-Generator der Stromabrechnung (generate.py --excel). */}
        <a
          href={`/api/v1${base}/monats-json`}
          download
          className="inline-flex min-h-10 items-center gap-1 text-body text-primary-deep hover:underline md:min-h-0"
        >
          <Download size={16} /> Monats-JSON für Excel
        </a>
      </div>

      <ParameterSection
        key={`${run.id}-${run.zusatzkosten}-${run.aufschlag_prozent}-${run.aufschlag_ct}`}
        run={run}
        base={base}
        disabled={!entwurf || busy}
        onSaved={uebernehmen}
      />

      <Section header="Ergebnis">
        {r === null ? (
          <div className="p-5 text-caption text-danger">
            Keine Berechnung möglich – siehe blockierende Befunde.
          </div>
        ) : (
          <div className="space-y-3 p-5 text-caption">
            {t ? <Kennzahlen totals={t} bezugsmengeKwh={r.bezugsmenge} /> : null}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
              <dt className="text-tertiary">Abrechnungspreis</dt>
              <dd className="tabular-nums">
                {formatDe(r.preis_eur)} €/kWh ({formatDe(r.preis_ct)} ct)
              </dd>
              <dt className="text-tertiary">Umlagepreis / Einkaufspreis</dt>
              <dd className="tabular-nums">
                {formatDe(r.umlagepreis_ct, { maximumFractionDigits: 4 })} ct /{' '}
                {formatDe(r.einkaufspreis_ct, { maximumFractionDigits: 4 })} ct
              </dd>
              <dt className="text-tertiary">Bezugsmenge / Zählersumme</dt>
              <dd className="tabular-nums">
                {formatDe(r.bezugsmenge)} kWh / {formatDe(r.zaehlersumme)} kWh
              </dd>
            </dl>
            <table className="w-full text-left" aria-label="Empfänger">
              <thead className="text-tertiary">
                <tr>
                  <th className="py-1 pr-3">Empfänger</th>
                  <th className="py-1 pr-3 text-right">kWh</th>
                  <th className="py-1 text-right">Betrag</th>
                </tr>
              </thead>
              <tbody>
                {r.gruppen.map((g) => (
                  <tr key={g.name} className="border-t border-separator even:bg-fill">
                    <td className="py-1 pr-3 text-label">
                      {g.name}
                      {g.intern ? ' (intern)' : ''}
                    </td>
                    <td className="py-1 pr-3 text-right tabular-nums">{num(g.kwh)}</td>
                    <td className="py-1 text-right tabular-nums">{eur(g.eur)}</td>
                  </tr>
                ))}
              </tbody>
              {t ? (
                <tfoot className="border-t-2 border-separator">
                  {r.gruppen.some((g) => g.intern) ? (
                    <>
                      <tr>
                        <th scope="row" className="py-1 pr-3 font-normal text-secondary">
                          Summe per Rechnung
                        </th>
                        <td className="py-1 pr-3 text-right tabular-nums">{num(t.extern_kwh)}</td>
                        <td className="py-1 text-right tabular-nums">{eur(t.extern_eur)}</td>
                      </tr>
                      <tr>
                        <th scope="row" className="py-1 pr-3 font-normal text-secondary">
                          Interne Umlage
                        </th>
                        <td className="py-1 pr-3 text-right tabular-nums">{num(t.intern_kwh)}</td>
                        <td className="py-1 text-right tabular-nums">{eur(t.intern_eur)}</td>
                      </tr>
                    </>
                  ) : null}
                  <tr className="font-semibold text-label">
                    <th scope="row" className="py-1 pr-3">
                      Summe gesamt
                    </th>
                    <td className="py-1 pr-3 text-right tabular-nums">{num(t.gesamt_kwh)}</td>
                    <td className="py-1 text-right tabular-nums">{eur(t.gesamt_eur)}</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        )}
      </Section>

      <Section header={`Befunde (${blockierend.length} blockierend, ${hinweise.length} Hinweise)`}>
        <ul className="space-y-1 p-5" aria-label="Befunde">
          {[...blockierend, ...hinweise].map((b, i) => (
            <li
              key={`${b.code}-${b.position_id ?? 'kreis'}-${i}`}
              className={`rounded-card px-3 py-2 text-caption ${
                b.blocking ? 'bg-danger/10 text-danger' : 'bg-fill text-secondary'
              }`}
            >
              <strong>{b.label}:</strong> {b.message}
            </li>
          ))}
        </ul>
      </Section>

      <Section header="Zeilen">
        <div className="overflow-x-auto p-5">
          <table className="w-full text-left text-caption" aria-label="Zeilen">
            <thead className="text-tertiary">
              <tr>
                <th className="py-1 pr-3">Position</th>
                <th className="py-1 pr-3">Empfänger / KST</th>
                <th className="py-1 pr-3">Zähler</th>
                <th className="py-1 pr-3 text-right">Faktor</th>
                <th className="py-1 pr-3 text-right">Stand alt</th>
                <th className="py-1 pr-3 text-right">Stand neu</th>
                <th className="py-1 pr-3 text-right">Korrektur</th>
                <th className="py-1 pr-3 text-right">kWh</th>
                <th className="py-1 pr-3 text-right">Betrag</th>
                <th className="py-1" />
              </tr>
            </thead>
            <tbody>
              {run.lines.map((z) => (
                <tr key={z.id} className="border-t border-separator align-top even:bg-fill">
                  <td className="py-1 pr-3 text-label">
                    {z.label}
                    {z.kind === 'rest' ? ' (Rest)' : ''}
                    {z.parent_label ? (
                      <div className="text-tertiary">Unterzähler von {z.parent_label}</div>
                    ) : null}
                    {unterzaehler.get(z.label)?.map((u) => (
                      <div key={u.id} className="text-tertiary">
                        abzgl. Unterzähler {u.label}: −{num(u.kwh)} kWh
                      </div>
                    ))}
                    {z.pruefung && z.pruefung !== 'OK' ? (
                      <div className="text-danger">{z.pruefung}</div>
                    ) : null}
                  </td>
                  <td className="py-1 pr-3">
                    {z.owner_name ?? <span className="text-danger">ohne Empfänger</span>}
                    {z.recipient_kind === 'mieter' ? ' (Mieter)' : ''}
                    <div className="text-tertiary">KST {z.kostenstelle ?? '—'}</div>
                  </td>
                  <td className="py-1 pr-3">{z.serial_numbers || '—'}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">
                    {z.transformer_factor ?? ''}
                  </td>
                  <td className="py-1 pr-3 text-right">
                    {z.kind === 'meter' ? (
                      <Stand
                        wert={z.stand_alt}
                        manuell={z.manual_stand_alt}
                        art={z.stand_alt_art}
                        abstand={z.stand_alt_abstand}
                      />
                    ) : null}
                  </td>
                  <td className="py-1 pr-3 text-right">
                    {z.kind === 'meter' ? (
                      <Stand
                        wert={z.stand_neu}
                        manuell={z.manual_stand_neu}
                        art={z.stand_neu_art}
                        abstand={z.stand_neu_abstand}
                      />
                    ) : null}
                  </td>
                  <td
                    className="py-1 pr-3 text-right tabular-nums"
                    title={
                      (z.manual_korrektur_kwh !== null ? z.manual_note : z.korrektur_note) ??
                      undefined
                    }
                  >
                    {num(z.manual_korrektur_kwh ?? z.korrektur_kwh)}
                  </td>
                  <td className="py-1 pr-3 text-right tabular-nums">{num(z.kwh)}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{eur(z.eur)}</td>
                  <td className="py-1">
                    {entwurf && z.kind === 'meter' ? (
                      <button
                        type="button"
                        onClick={() => setZeile(z)}
                        aria-label={`Zeile ${z.label} manuell ändern`}
                        className="flex h-10 w-10 items-center justify-center rounded-full text-secondary hover:bg-fill-strong md:h-7 md:w-7"
                      >
                        <Pencil size={13} />
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {entwurf ? (
        <ExcelImportSection
          base={base}
          onApplied={() =>
            void aktion(() => api.get<BillingRunRead>(base), 'Neu laden fehlgeschlagen.')
          }
        />
      ) : null}

      {run.version > 1 ? (
        <RunDiffSection key={`vergleich-${stand}`} circleId={circleId} runId={run.id} />
      ) : null}

      <TransferSection
        key={`uebertragung-${stand}`}
        circleId={circleId}
        runId={run.id}
        status={run.status}
      />

      <Sheet open={zeile !== null} onClose={() => setZeile(null)} title="Manuelle Werte">
        {zeile ? (
          <LineForm
            line={zeile}
            url={`${base}/lines/${zeile.id}`}
            onSaved={(neu) => {
              uebernehmen(neu);
              setZeile(null);
            }}
            onCancel={() => setZeile(null)}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function ParameterSection({
  run,
  base,
  disabled,
  onSaved,
}: {
  run: BillingRunRead;
  base: string;
  disabled: boolean;
  onSaved: (run: BillingRunRead) => void;
}) {
  const [zusatz, setZusatz] = useState(numGenau(run.zusatzkosten));
  const [prozent, setProzent] = useState(anteilZuProzent(run.aufschlag_prozent));
  const [ct, setCt] = useState(numGenau(run.aufschlag_ct));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    let body: Record<string, string>;
    try {
      body = {
        zusatzkosten: parseDe(zusatz || '0'),
        aufschlag_prozent: prozentZuAnteil(prozent || '0'),
        aufschlag_ct: parseDe(ct || '0'),
      };
    } catch {
      setError('Bitte gültige Zahlen eingeben.');
      return;
    }
    if (Number(body.aufschlag_prozent) < 0) {
      setError('Der Aufschlag in Prozent darf nicht negativ sein.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.patch<BillingRunRead>(base, body));
    } catch (err) {
      setError(errorText(err, 'Speichern fehlgeschlagen.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section header="Parameter">
      <form onSubmit={(e) => void save(e)} className="space-y-3 p-5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <TextField
            label="Zusatzkosten EUR"
            value={zusatz}
            onChange={(e) => setZusatz(e.target.value)}
            inputMode="decimal"
            disabled={disabled}
          />
          <TextField
            label="Aufschlag %"
            value={prozent}
            onChange={(e) => setProzent(e.target.value)}
            inputMode="decimal"
            disabled={disabled}
          />
          <TextField
            label="Aufschlag ct/kWh"
            value={ct}
            onChange={(e) => setCt(e.target.value)}
            inputMode="decimal"
            disabled={disabled}
          />
        </div>
        {error ? (
          <div role="alert" className="text-caption text-danger">
            {error}
          </div>
        ) : null}
        {disabled ? null : (
          <Button type="submit" variant="bordered" disabled={busy}>
            {busy ? 'Rechne…' : 'Übernehmen und neu rechnen'}
          </Button>
        )}
      </form>
    </Section>
  );
}

function LineForm({
  line,
  url,
  onSaved,
  onCancel,
}: {
  line: BillingRunLineRead;
  url: string;
  onSaved: (run: BillingRunRead) => void;
  onCancel: () => void;
}) {
  const [alt, setAlt] = useState(numGenau(line.manual_stand_alt));
  const [neu, setNeu] = useState(numGenau(line.manual_stand_neu));
  const [korrektur, setKorrektur] = useState(numGenau(line.manual_korrektur_kwh));
  const [note, setNote] = useState(line.manual_note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    let body: Record<string, string | null>;
    try {
      body = {
        manual_stand_alt: alt.trim() ? parseDe(alt) : null,
        manual_stand_neu: neu.trim() ? parseDe(neu) : null,
        manual_korrektur_kwh: korrektur.trim() ? parseDe(korrektur) : null,
        manual_note: note.trim() || null,
      };
    } catch {
      setError('Bitte gültige Zahlen eingeben.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.patch<BillingRunRead>(url, body));
    } catch (err) {
      setError(errorText(err, 'Speichern fehlgeschlagen.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-3">
      <div className="text-body font-semibold text-label">{line.label}</div>
      <div className="text-caption text-tertiary">
        App: Stand alt {num(line.stand_alt) || '—'}, Stand neu {num(line.stand_neu) || '—'},
        Korrektur {num(line.korrektur_kwh) || '—'}. Leere Felder = Wert aus der App.
      </div>
      <TextField
        label="Stand alt"
        value={alt}
        onChange={(e) => setAlt(e.target.value)}
        inputMode="decimal"
      />
      <TextField
        label="Stand neu"
        value={neu}
        onChange={(e) => setNeu(e.target.value)}
        inputMode="decimal"
      />
      <TextField
        label="Korrektur kWh"
        value={korrektur}
        onChange={(e) => setKorrektur(e.target.value)}
        inputMode="decimal"
        hint="Ersetzt die automatische Korrektur (Zählertausch/Überlauf) vollständig."
      />
      <TextField
        label="Begründung"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
      />
      {error ? (
        <div role="alert" className="text-caption text-danger">
          {error}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="filled" disabled={busy} fullWidth>
          {busy ? 'Rechne…' : 'Speichern'}
        </Button>
        <Button type="button" variant="bordered" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
}
