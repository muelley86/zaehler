/**
 * Formatiert einen Wert als CSV-Feld fuer deutsches Excel/Calc.
 *
 * Zwei Schutzschichten:
 * - **Formel-Injection (CWE-1236):** Werte, die mit `=`, `+`, `-`, `@`, TAB
 *   oder CR beginnen, bekommen einen fuehrenden Apostroph, damit Tabellen-
 *   programme sie nicht als Formel ausfuehren. TAB und CR zaehlen mit, weil
 *   Excel sie beim Parsen entfernt und das danach folgende `=` dann doch
 *   wieder als Formel wertet.
 * - **Delimiter/Quoting:** Felder mit `;`, `"` oder Zeilenumbruch werden
 *   in doppelte Anfuehrungszeichen gesetzt (enthaltene `"` verdoppelt).
 *
 * Gemeinsame Quelle fuer alle Frontend-CSV-Exporte (Dashboard, Erfassungen,
 * Auswertungen) — verhindert, dass eine Kopie den Schutz verliert.
 */
export function csvField(value: string): string {
  let safe = value;
  if (/^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (/[;"\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export type CsvCell = string | number;

/** Komma-Dezimal für deutsches Excel, ohne Reste der Gleitkomma-Rechnung. */
function csvNumber(value: number): string {
  return String(Number(value.toFixed(6))).replace('.', ',');
}

/**
 * Eine CSV-Zeile. Zahlen gehen unverändert hinaus — der Formel-Schutz von
 * `csvField` machte aus „-10,4" sonst einen Text, mit dem Excel nicht rechnet.
 */
export function csvLine(cells: readonly CsvCell[]): string {
  return cells
    .map((cell) => (typeof cell === 'number' ? csvNumber(cell) : csvField(cell)))
    .join(';');
}

export function downloadCsvFile(filename: string, csv: string): void {
  // Die Bytefolge am Anfang sagt Excel, dass der Text UTF-8 ist.
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
