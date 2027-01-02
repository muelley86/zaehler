/**
 * Abrechnungslauf: Ergebnis und Befunde anzeigen, manuelle Werte mit Begründung senden,
 * Festschreiben; festgeschriebene Läufe nur lesbar. Nur fiktive Werte.
 */
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

import { answerDialog } from '@/tests/dialogs';
import { renderWithRouter } from '@/tests/render';
import { server } from '@/tests/server';

import { BillingRunDetailPage } from './BillingRunDetailPage';
import { anteilZuProzent, prozentZuAnteil } from './runFormat';

const navigate = vi.hoisted(() => vi.fn());

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  const params = { id: '1', runId: '7' };
  return { ...actual, useParams: () => params, useNavigate: () => navigate };
});

const ZEILE = {
  id: 70,
  sort_order: 0,
  position_id: 10,
  label: 'Stall A',
  kind: 'meter',
  parent_label: null,
  owner_id: 3,
  owner_name: 'Muster A KG',
  internal_allocation: false,
  kostenstelle: 10101,
  mieter_name: null,
  invoice_line: null,
  measuring_point_id: 5,
  measuring_point_name: 'Stall A',
  serial_numbers: 'TEST-1',
  transformer_factor: 10,
  stand_alt: '100',
  stand_alt_art: 'abgelesen',
  stand_alt_abstand: 0,
  stand_neu: '150.000',
  stand_neu_art: 'interpoliert',
  stand_neu_abstand: 2,
  korrektur_kwh: null,
  korrektur_note: null,
  manual_stand_alt: null,
  manual_stand_neu: null,
  manual_korrektur_kwh: null,
  manual_note: null,
  kwh: '500.000',
  eur: '125.00',
  pruefung: 'OK',
};

const TOTALS = {
  rechnungsbetrag_eur: '125.00',
  zusatzkosten_eur: '0',
  gesamtkosten_eur: '125.00',
  extern_kwh: '500',
  extern_eur: '125.00',
  intern_kwh: '0',
  intern_eur: '0',
  gesamt_kwh: '500.000',
  gesamt_eur: '125.00',
  differenz_eur: '0.00',
  differenz_prozent: '0.00',
  differenz_kwh: '0.000',
  differenz_kwh_prozent: '0.00',
  rahmen_eur: '5.50',
  im_rahmen: true,
};

function transferLeer() {
  return http.get('/api/v1/billing-circles/1/runs/7/transfer', () =>
    HttpResponse.json({
      run_id: 7,
      monat: '2026-08',
      monatsname: 'August 2026',
      stichtag: '2026-08-31',
      kopfsatz: 'Text',
      preis_eur: '0.25',
      umsatzsteuer: '19.0',
      empfaenger: [],
    }),
  );
}

function lauf(status: string, extra: Record<string, unknown> = {}) {
  return {
    id: 7,
    circle_id: 1,
    monat: '2026-08',
    version: 1,
    status,
    invoice_id: 2,
    begruendung: null,
    created_at: '2026-09-01T08:00:00Z',
    created_by: 1,
    finalized_at: status === 'entwurf' ? null : '2026-09-02T08:00:00Z',
    finalized_by: null,
    preis_eur: '0.25',
    gesamt_eur: '125.00',
    saldo_eur: '0.00',
    differenz_eur: '0.00',
    blocking_count: 0,
    zusatzkosten: '0',
    aufschlag_prozent: '0',
    aufschlag_ct: '0',
    result: {
      preis_ct: '25.00',
      preis_eur: '0.25',
      einkaufspreis_ct: '25',
      umlagepreis_ct: '25',
      bezugsmenge: '500',
      gesamtkosten: '125.00',
      zaehlersumme: '500.000',
      nicht_gemessen_kwh: '0',
      gesamt_eur: '125.00',
      saldo_eur: '0.00',
      saldo_grenze_eur: '5.50',
      gruppen: [
        { name: 'Muster A KG', intern: false, kwh: '500', eur: '125.00', kostenstellen: [] },
      ],
    },
    totals: TOTALS,
    befunde: [
      {
        position_id: null,
        label: 'Vormonat',
        code: 'kein_vorlauf',
        message: 'Kein festgeschriebener Lauf.',
        blocking: false,
      },
    ],
    lines: [ZEILE],
    ...extra,
  };
}

describe('prozentZuAnteil', () => {
  it('rechnet Prozent ohne Gleitkommafehler in den Anteil um', () => {
    expect(prozentZuAnteil('5')).toBe('0.05');
    expect(prozentZuAnteil('1,1')).toBe('0.011');
    expect(prozentZuAnteil('12,5')).toBe('0.125');
    expect(prozentZuAnteil('100')).toBe('1.00');
    expect(prozentZuAnteil('0')).toBe('0.00');
    expect(() => prozentZuAnteil('abc')).toThrow(RangeError);
    expect(anteilZuProzent('0.07')).toBe('7');
    expect(anteilZuProzent('0.011')).toBe('1,1');
    expect(anteilZuProzent('0')).toBe('0');
    expect(anteilZuProzent('0.125')).toBe('12,5');
  });
});

describe('BillingRunDetailPage', () => {
  it('zeigt Ergebnis, sendet manuelle Werte und schreibt fest', async () => {
    let zeilenBody: unknown = null;
    let festgeschrieben = false;
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () => HttpResponse.json(lauf('entwurf'))),
      http.get('/api/v1/billing-circles/1/runs/7/transfer', () =>
        HttpResponse.json({
          run_id: 7,
          monat: '2026-08',
          monatsname: 'August 2026',
          stichtag: '2026-08-31',
          kopfsatz: 'Text',
          preis_eur: '0.25',
          umsatzsteuer: '19.0',
          empfaenger: [],
        }),
      ),
      http.patch('/api/v1/billing-circles/1/runs/7/lines/70', async ({ request }) => {
        zeilenBody = await request.json();
        return HttpResponse.json(
          lauf('entwurf', {
            lines: [{ ...ZEILE, manual_stand_neu: '160', manual_note: 'Foto', kwh: '600' }],
          }),
        );
      }),
      http.post('/api/v1/billing-circles/1/runs/7/finalize', () => {
        festgeschrieben = true;
        return HttpResponse.json(lauf('festgeschrieben'));
      }),
    );
    renderWithRouter(<BillingRunDetailPage />);

    expect(await screen.findByText(/0,25 €\/kWh/)).toBeInTheDocument();
    expect(screen.getByText('±2 T')).toBeInTheDocument();
    expect(screen.getByText(/Kein festgeschriebener Lauf/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Monats-JSON für Excel/ })).toHaveAttribute(
      'href',
      '/api/v1/billing-circles/1/runs/7/monats-json',
    );

    fireEvent.click(screen.getByLabelText('Zeile Stall A manuell ändern'));
    fireEvent.change(screen.getByLabelText(/^Stand neu/), { target: { value: '160' } });
    fireEvent.change(screen.getByLabelText(/^Begründung/), { target: { value: 'Foto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(zeilenBody).toEqual({
        manual_stand_alt: null,
        manual_stand_neu: '160',
        manual_korrektur_kwh: null,
        manual_note: 'Foto',
      }),
    );
    const zeilen = await screen.findByRole('table', { name: 'Zeilen' });
    expect(await within(zeilen).findByText('manuell')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Festschreiben' }));
    await answerDialog('Lauf festschreiben?', 'Festschreiben');
    await waitFor(() => expect(festgeschrieben).toBe(true));
    expect(await screen.findByText('Festgeschrieben')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Festschreiben' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Zeile Stall A manuell ändern')).not.toBeInTheDocument();
  });

  it('sperrt Festschreiben bei blockierenden Befunden', async () => {
    const blockiert = lauf('entwurf', {
      blocking_count: 1,
      befunde: [
        {
          position_id: 10,
          label: 'Stall A',
          code: 'ohne_eigentuemer',
          message: 'Kein Eigentuemer.',
          blocking: true,
        },
      ],
    });
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () => HttpResponse.json(blockiert)),
      http.get('/api/v1/billing-circles/1/runs/7/transfer', () =>
        HttpResponse.json({
          run_id: 7,
          monat: '2026-08',
          monatsname: 'August 2026',
          stichtag: '2026-08-31',
          kopfsatz: 'Text',
          preis_eur: '0.25',
          umsatzsteuer: '19.0',
          empfaenger: [],
        }),
      ),
    );
    renderWithRouter(<BillingRunDetailPage />);
    expect(await screen.findByText(/1 blockierend/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Festschreiben' })).toBeDisabled();
  });

  it('zeigt Bezugsrechnung, Weiterberechnet, Differenz und Summenzeilen extern/intern', async () => {
    const basis = lauf('entwurf');
    const mitIntern = lauf('entwurf', {
      result: {
        ...basis.result,
        bezugsmenge: '520',
        gruppen: [
          { name: 'Muster A KG', intern: false, kwh: '400', eur: '104.00', kostenstellen: [] },
          { name: 'Muster Intern', intern: true, kwh: '100', eur: '26.00', kostenstellen: [] },
        ],
      },
      totals: {
        ...TOTALS,
        zusatzkosten_eur: '5.00',
        gesamtkosten_eur: '125.00',
        rechnungsbetrag_eur: '120.00',
        extern_kwh: '400',
        extern_eur: '104.00',
        intern_kwh: '100',
        intern_eur: '26.00',
        gesamt_eur: '130.00',
        differenz_eur: '5.00',
        differenz_prozent: '4.00',
        differenz_kwh: '-20',
        differenz_kwh_prozent: '-3.85',
      },
    });
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () => HttpResponse.json(mitIntern)),
      transferLeer(),
    );
    renderWithRouter(<BillingRunDetailPage />);

    const kennzahlen = await screen.findByRole('group', { name: 'Kennzahlen' });
    expect(within(kennzahlen).getByText('120,00 €')).toBeInTheDocument();
    // Bezogene Menge unter der Bezugsrechnung, gelieferte unter Weiterberechnet.
    expect(within(kennzahlen).getByText('520 kWh')).toBeInTheDocument();
    expect(within(kennzahlen).getByText('500 kWh')).toBeInTheDocument();
    expect(
      within(kennzahlen).getByText(/Zusatzkosten 5,00 € = Gesamtkosten 125,00 €/),
    ).toBeInTheDocument();
    expect(within(kennzahlen).getByText('130,00 €')).toBeInTheDocument();
    expect(within(kennzahlen).getByText('+5,00 €')).toBeInTheDocument();
    // Differenz zusätzlich in Prozent sowie in kWh absolut und in Prozent.
    expect(within(kennzahlen).getByText('(+4,00 %)')).toBeInTheDocument();
    expect(within(kennzahlen).getByText('-20 kWh')).toBeInTheDocument();
    expect(within(kennzahlen).getByText('(-3,85 %)')).toBeInTheDocument();
    expect(
      within(kennzahlen).getByText(/im Rahmen der Cent-Aufrundung \(max\. 5,50 €\)/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Grenze/)).not.toBeInTheDocument();

    const tabelle = screen.getByRole('table', { name: 'Empfänger' });
    expect(
      within(tabelle).getByRole('row', { name: /Summe per Rechnung 400 104,00 €/ }),
    ).toBeInTheDocument();
    expect(
      within(tabelle).getByRole('row', { name: /Interne Umlage 100 26,00 €/ }),
    ).toBeInTheDocument();
    expect(
      within(tabelle).getByRole('row', { name: /Summe gesamt 500 130,00 €/ }),
    ).toBeInTheDocument();
  });

  it('zeigt das Ergebnis ohne Kennzahlen und Summenzeilen, wenn keine Summen vorliegen', async () => {
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () =>
        HttpResponse.json(lauf('entwurf', { totals: null })),
      ),
      transferLeer(),
    );
    renderWithRouter(<BillingRunDetailPage />);
    expect(await screen.findByText(/0,25 €\/kWh/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Kennzahlen' })).not.toBeInTheDocument();
    const tabelle = screen.getByRole('table', { name: 'Empfänger' });
    expect(within(tabelle).getByText('Muster A KG')).toBeInTheDocument();
    expect(within(tabelle).queryByText('Summe gesamt')).not.toBeInTheDocument();
  });

  it('lässt Prozent und kWh-Differenz weg, wenn das Backend keine liefert', async () => {
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () =>
        HttpResponse.json(
          lauf('entwurf', {
            totals: {
              ...TOTALS,
              differenz_prozent: null,
              differenz_kwh: null,
              differenz_kwh_prozent: null,
            },
          }),
        ),
      ),
      transferLeer(),
    );
    renderWithRouter(<BillingRunDetailPage />);
    const kennzahlen = await screen.findByRole('group', { name: 'Kennzahlen' });
    expect(within(kennzahlen).getByText('0,00 €')).toBeInTheDocument();
    expect(within(kennzahlen).queryByText(/%\)/)).not.toBeInTheDocument();
    expect(within(kennzahlen).queryByText(/^[+-]?0 kWh$/)).not.toBeInTheDocument();
  });

  it('meldet eine Differenz über dem Rahmen und zeigt ohne interne Umlage nur die Gesamtsumme', async () => {
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () =>
        HttpResponse.json(
          lauf('entwurf', { totals: { ...TOTALS, differenz_eur: '-9.00', im_rahmen: false } }),
        ),
      ),
      transferLeer(),
    );
    renderWithRouter(<BillingRunDetailPage />);
    expect(await screen.findByText(/über dem Rahmen der Cent-Aufrundung/)).toHaveClass(
      'text-danger',
    );
    expect(screen.getByText('-9,00 €')).toBeInTheDocument();
    const tabelle = screen.getByRole('table', { name: 'Empfänger' });
    expect(within(tabelle).queryByText('Summe per Rechnung')).not.toBeInTheDocument();
    expect(within(tabelle).getByRole('row', { name: /Summe gesamt/ })).toBeInTheDocument();
  });

  it('zeigt bei jedem Hauptzähler den Abzug seines Unterzählers', async () => {
    const zeile = (id: number, label: string, kwh: string, parent: string | null = null) => ({
      ...ZEILE,
      id,
      position_id: id,
      label,
      kwh,
      parent_label: parent,
    });
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () =>
        HttpResponse.json(
          lauf('entwurf', {
            lines: [
              zeile(1, 'Haupt A', '300'),
              zeile(2, 'Unter A', '1200', 'Haupt A'),
              zeile(3, 'Haupt B', '80'),
              zeile(4, 'Unter B', '20', 'Haupt B'),
              zeile(5, 'Einzeln', '50'),
            ],
          }),
        ),
      ),
      transferLeer(),
    );
    renderWithRouter(<BillingRunDetailPage />);
    const tabelle = await screen.findByRole('table', { name: 'Zeilen' });
    const zeileVon = (label: string) =>
      within(tabelle)
        .getAllByRole('row')
        .find((tr) => tr.firstElementChild?.textContent?.startsWith(label));

    expect(zeileVon('Haupt A')).toHaveTextContent('abzgl. Unterzähler Unter A: −1.200 kWh');
    expect(zeileVon('Haupt B')).toHaveTextContent('abzgl. Unterzähler Unter B: −20 kWh');
    expect(zeileVon('Haupt A')).not.toHaveTextContent('Unter B');
    expect(within(tabelle).getAllByText(/abzgl\. Unterzähler/)).toHaveLength(2);
    expect(zeileVon('Unter A')).toHaveTextContent('Unterzähler von Haupt A');
    expect(zeileVon('Einzeln')).not.toHaveTextContent('Unterzähler');
  });
});

/** Übertragungsansicht mit einer Zeile; Preis und Betrag unterscheiden alten und neuen Stand. */
function transferAnsicht(preis: string, betrag: string) {
  return {
    run_id: 7,
    monat: '2026-08',
    monatsname: 'August 2026',
    stichtag: '2026-08-31',
    kopfsatz: 'Text',
    preis_eur: preis,
    umsatzsteuer: '19.0',
    empfaenger: [
      {
        owner_name: 'Muster A KG',
        internal_allocation: false,
        netto: betrag,
        brutto: betrag,
        netto_lauf: betrag,
        differenz: '0.00',
        transfer: null,
        rows: [
          {
            datum: '2026-08-31',
            menge: '500.00',
            beschreibung: 'Strom',
            preis_eur: preis,
            umsatzsteuer: '19.0',
            betrag,
            betrag_lauf: betrag,
            positionen: ['Stall A'],
          },
        ],
      },
    ],
  };
}

describe('Abrechnungslauf: Löschen und Laden', () => {
  it('lässt nach dem Löschen kein Zurück auf den gelöschten Lauf', async () => {
    server.use(
      transferLeer(),
      http.get('/api/v1/billing-circles/1/runs/7', () => HttpResponse.json(lauf('entwurf'))),
      http.delete(
        '/api/v1/billing-circles/1/runs/7',
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    renderWithRouter(<BillingRunDetailPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Entwurf löschen' }));
    await answerDialog('Entwurf löschen?', 'Löschen');
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith('/admin/abrechnungskreise/1', { replace: true }),
    );
  });

  it('hat auch beim Laden und bei Fehlern einen Titel', async () => {
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () =>
        HttpResponse.json({ title: 'Kaputt', status: 500 }, { status: 500 }),
      ),
    );
    renderWithRouter(<BillingRunDetailPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Abrechnung' })).toBeInTheDocument();
    expect(await screen.findByText('Kaputt')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });
});

describe('Folgekarten nach einer Änderung des Laufs', () => {
  function mitAenderung(nachher: () => Response) {
    let geaendert = false;
    server.use(
      http.get('/api/v1/billing-circles/1/runs/7', () => HttpResponse.json(lauf('entwurf'))),
      http.get('/api/v1/billing-circles/1/runs/7/transfer', () =>
        geaendert ? nachher() : HttpResponse.json(transferAnsicht('0.25', '125.00')),
      ),
      http.patch('/api/v1/billing-circles/1/runs/7', () => {
        geaendert = true;
        return HttpResponse.json(lauf('entwurf', { aufschlag_prozent: '0.2' }));
      }),
    );
  }

  it('lädt die Übertragung neu, damit keine alten Preise übertragen werden', async () => {
    mitAenderung(() => HttpResponse.json(transferAnsicht('0.30', '150.00')));
    renderWithRouter(<BillingRunDetailPage />);
    expect(await screen.findByLabelText('Formular Muster A KG')).toHaveTextContent('125,00 €');

    fireEvent.click(screen.getByText('Übernehmen und neu rechnen'));

    await waitFor(() =>
      expect(screen.getByLabelText('Formular Muster A KG')).toHaveTextContent('150,00 €'),
    );
    expect(screen.getByLabelText('Formular Muster A KG')).not.toHaveTextContent('125,00 €');
  });

  it('zeigt nach einem Ladefehler keine alten Werte mehr', async () => {
    mitAenderung(() => HttpResponse.json({ title: 'Kaputt', status: 500 }, { status: 500 }));
    renderWithRouter(<BillingRunDetailPage />);
    await screen.findByLabelText('Formular Muster A KG');

    fireEvent.click(screen.getByText('Übernehmen und neu rechnen'));

    expect(await screen.findByText('Kaputt')).toBeInTheDocument();
    expect(screen.queryByLabelText('Formular Muster A KG')).not.toBeInTheDocument();
  });

  it('lädt den Vergleich mit der Vorversion neu', async () => {
    let abrufe = 0;
    server.use(
      transferLeer(),
      http.get('/api/v1/billing-circles/1/runs/7', () =>
        HttpResponse.json(lauf('entwurf', { version: 2 })),
      ),
      http.patch('/api/v1/billing-circles/1/runs/7', () =>
        HttpResponse.json(lauf('entwurf', { version: 2, aufschlag_prozent: '0.2' })),
      ),
      http.get('/api/v1/billing-circles/1/runs/7/vergleich', () => {
        abrufe += 1;
        return HttpResponse.json({ title: `Stand ${abrufe}`, status: 500 }, { status: 500 });
      }),
    );
    renderWithRouter(<BillingRunDetailPage />);
    expect(await screen.findByText('Stand 1')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Übernehmen und neu rechnen'));

    expect(await screen.findByText('Stand 2')).toBeInTheDocument();
  });
});

describe('Eingaben im Entwurf', () => {
  function entwurf(extra: Record<string, unknown>) {
    const gesendet: unknown[] = [];
    const merken = async ({ request }: { request: Request }) => {
      gesendet.push(await request.json());
      return HttpResponse.json(lauf('entwurf', extra));
    };
    server.use(
      transferLeer(),
      http.get('/api/v1/billing-circles/1/runs/7', () => HttpResponse.json(lauf('entwurf', extra))),
      http.patch('/api/v1/billing-circles/1/runs/7', merken),
      http.patch('/api/v1/billing-circles/1/runs/7/lines/70', merken),
    );
    renderWithRouter(<BillingRunDetailPage />);
    return gesendet;
  }

  it('lehnt einen negativen Aufschlag ab, statt das Vorzeichen zu verschlucken', async () => {
    const gesendet = entwurf({});
    fireEvent.change(await screen.findByLabelText('Aufschlag %'), { target: { value: '-5' } });
    fireEvent.click(screen.getByText('Übernehmen und neu rechnen'));
    expect(
      await screen.findByText('Der Aufschlag in Prozent darf nicht negativ sein.'),
    ).toBeInTheDocument();
    expect(gesendet).toEqual([]);
  });

  it('verändert beim Speichern keine Parameter durch Runden der Anzeige', async () => {
    const gesendet = entwurf({ zusatzkosten: '20.125', aufschlag_ct: '0.12345' });
    fireEvent.click(await screen.findByText('Übernehmen und neu rechnen'));
    await waitFor(() => expect(gesendet).toHaveLength(1));
    expect(gesendet[0]).toMatchObject({ zusatzkosten: '20.125', aufschlag_ct: '0.12345' });
  });

  it('verändert beim Speichern keine manuellen Werte durch Runden der Anzeige', async () => {
    const zeile = { ...ZEILE, manual_stand_neu: '150.12345', manual_note: 'Foto' };
    const gesendet = entwurf({ lines: [zeile] });
    fireEvent.click(await screen.findByLabelText('Zeile Stall A manuell ändern'));
    fireEvent.click(await screen.findByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(gesendet).toHaveLength(1));
    expect(gesendet[0]).toMatchObject({ manual_stand_neu: '150.12345' });
  });
});
