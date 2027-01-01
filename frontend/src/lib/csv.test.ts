import { describe, expect, it } from 'vitest';

import { csvField, csvLine } from './csv';

describe('csvField', () => {
  it('laesst harmlose Werte unveraendert', () => {
    expect(csvField('Keller')).toBe('Keller');
    expect(csvField('123,45')).toBe('123,45');
  });

  it('quotet Felder mit Semikolon, Anfuehrungszeichen oder Zeilenumbruch', () => {
    expect(csvField('a;b')).toBe('"a;b"');
    expect(csvField('sag "hallo"')).toBe('"sag ""hallo"""');
    expect(csvField('Zeile1\nZeile2')).toBe('"Zeile1\nZeile2"');
  });

  it('praefixt Formel-Injection-Werte (=,+,-,@) mit Apostroph (CWE-1236)', () => {
    expect(csvField('=1+1')).toBe("'=1+1");
    expect(csvField('+49 170')).toBe("'+49 170");
    expect(csvField('-5')).toBe("'-5");
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('praefixt auch TAB und CR als Formel-Trigger', () => {
    // Excel strippt fuehrendes TAB/CR beim Parsen und wertet das danach
    // folgende = dann doch als Formel — ein Guard nur auf =+-@ greift
    // zu kurz. TAB loest kein Quoting aus, CR schon.
    expect(csvField('\t=SUM(A1)')).toBe("'\t=SUM(A1)");
    expect(csvField('\r=SUM(A1)')).toBe('"\'\r=SUM(A1)"');
  });

  it('kombiniert Formel-Praefix und Quoting bei Semikolon im Wert', () => {
    // fuehrendes = -> Apostroph, ausserdem ; -> quoten
    expect(csvField('=cmd;x')).toBe('"\'=cmd;x"');
  });
});

describe('csvLine', () => {
  it('schreibt negative Zahlen als Zahl, nicht als Text mit Apostroph', () => {
    expect(csvLine(['Halle', 'kWh', -10.4])).toBe('Halle;kWh;-10,4');
  });

  it('schützt Text weiterhin vor Formeln', () => {
    expect(csvLine(['-5+cmd', 1])).toBe("'-5+cmd;1");
  });

  it('lässt Rundungsreste der Gleitkomma-Rechnung weg', () => {
    expect(csvLine([0.1 + 0.2, 0.3 - (0.1 + 0.2)])).toBe('0,3;0');
  });
});
