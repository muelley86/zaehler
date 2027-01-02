import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { renderWithRouter } from '@/tests/render';
import { currentAndLastMonthRange, formatRangeShort } from '@/lib/dateRange';
import { GlobalDateRange } from './GlobalDateRange';

beforeEach(() => {
  window.sessionStorage.setItem(
    'app.dateRange',
    JSON.stringify({ from: '2026-01-01', to: '2026-12-31' }),
  );
});
afterEach(() => {
  window.sessionStorage.clear();
});

describe('GlobalDateRange', () => {
  it('zeigt den vollen Bereich kompakt (YY) und springt mit den Pfeilen um ganze Monate', () => {
    window.sessionStorage.setItem(
      'app.dateRange',
      JSON.stringify({ from: '2026-06-01', to: '2026-07-31' }),
    );
    renderWithRouter(<GlobalDateRange variant="mobile" />);
    expect(screen.getByText('01.06.–31.07.26')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Einen Monat zurück' }));
    expect(screen.getByText('01.05.–30.06.26')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Einen Monat vor' }));
    expect(screen.getByText('01.06.–31.07.26')).toBeInTheDocument();
  });

  it('ändert den Bereich über das von/bis-Popover', () => {
    renderWithRouter(<GlobalDateRange variant="mobile" />);
    // Trigger trägt das Bereichs-Label → Popover öffnen.
    fireEvent.click(screen.getByRole('button', { name: /31\.12\.26/ }));
    fireEvent.change(screen.getByLabelText('von'), { target: { value: '2026-03-01' } });
    expect(screen.getByText('01.03.–31.12.26')).toBeInTheDocument();
  });

  it('„Datum zurücksetzen" im Popover setzt auf letzten + laufenden Monat', () => {
    window.sessionStorage.setItem(
      'app.dateRange',
      JSON.stringify({ from: '2020-01-01', to: '2020-12-31' }),
    );
    renderWithRouter(<GlobalDateRange variant="mobile" />);
    expect(screen.getByText('01.01.–31.12.20')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /31\.12\.20/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Datum zurücksetzen' }));

    expect(
      screen.getByText(formatRangeShort(currentAndLastMonthRange(new Date()))),
    ).toBeInTheDocument();
  });

  it('ist gut lesbar und hat Pfeile mit 44-px-Tippfläche', () => {
    renderWithRouter(<GlobalDateRange variant="mobile" />);

    expect(screen.getByRole('button', { name: /31\.12\.26/ }).className).toContain('text-body ');
    expect(screen.getByRole('button', { name: 'Einen Monat zurück' }).className).toContain('h-11');
  });

  it('nennt sich in der Leiste „Zeitraum“ und zeigt beide Daten mit Jahr', () => {
    renderWithRouter(<GlobalDateRange variant="rail" />);
    expect(
      screen.getByRole('button', { name: 'Zeitraum 01.01.26 – 31.12.26' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Einen Monat zurück' }));
    expect(
      screen.getByRole('button', { name: 'Zeitraum 01.12.25 – 30.11.26' }),
    ).toBeInTheDocument();
  });
});

it('übernimmt beim Eintippen kein unfertiges Jahr', () => {
  renderWithRouter(<GlobalDateRange variant="mobile" />);
  fireEvent.click(screen.getByRole('button', { name: /31\.12\.26/ }));
  const von = screen.getByLabelText('von');

  fireEvent.change(von, { target: { value: '0202-03-01' } });
  expect(von).toHaveValue('0202-03-01');
  expect(screen.getByText('01.01.–31.12.26')).toBeInTheDocument();

  fireEvent.change(von, { target: { value: '2026-03-01' } });
  expect(screen.getByText('01.03.–31.12.26')).toBeInTheDocument();

  fireEvent.change(von, { target: { value: '0002-03-01' } });
  fireEvent.blur(von);
  expect(von).toHaveValue('2026-03-01');
});
