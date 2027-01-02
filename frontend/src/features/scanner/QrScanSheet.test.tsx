/**
 * Tests für den QR-Scanner-Modal.
 *
 * Der echte ``html5-qrcode``-Import ist gemockt — wir simulieren die beiden
 * relevanten Pfade: erfolgreicher Decode und Permission-Denied.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renderWithRouter } from '@/tests/render';

// Wird im Test pro Fall überschrieben (Decode-Erfolg vs. Permission-Denied).
// Reset passiert in beforeEach, damit der TS-Control-Flow im Test-Body den
// declared Union-Typ behält und Optional-Calls (``capturedSuccess?.(...)``)
// nicht zu ``never`` narrowen.
let _capturedSuccess: ((decodedText: string) => void) | null = null;
let _startBehavior: 'success' | { reject: unknown } = 'success';

vi.mock('html5-qrcode', () => {
  return {
    Html5Qrcode: class {
      constructor(_id: string) {
        // ID wird nicht ausgewertet — Test rendert kein echtes <video>.
      }
      // Bewusst kein `async`: ohne `await` würde `require-await` anschlagen,
      // ein synchrones `throw` würde aber den Test crashen statt von der
      // `.catch()`-Kette des Aufrufers gefangen zu werden. Daher explizites
      // Promise — Reject-Pfad verhält sich identisch zur echten Implementierung.
      start(
        _camera: unknown,
        _config: unknown,
        onSuccess: (decodedText: string) => void,
        _onError?: unknown,
      ): Promise<void> {
        if (_startBehavior !== 'success') {
          // Die Bibliothek lehnt mit Text ab, nicht mit einem Error.
          // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
          return Promise.reject(_startBehavior.reject);
        }
        _capturedSuccess = onSuccess;
        return Promise.resolve();
      }
      stop(): Promise<void> {
        return Promise.resolve();
      }
      clear(): void {
        /* noop */
      }
    },
  };
});

const navigateMock = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => navigateMock };
});

// Lazy-Import: erst NACH den vi.mock-Calls, sonst greift der Mock nicht.
async function loadSheet() {
  const mod = await import('./QrScanSheet');
  return mod.QrScanSheet;
}

describe('QrScanSheet', () => {
  beforeEach(() => {
    _capturedSuccess = null;
    _startBehavior = 'success';
    navigateMock.mockReset();
    vi.stubGlobal('isSecureContext', true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('navigiert nach erfolgreichem Decode auf /erfassen?mp=…', async () => {
    const QrScanSheet = await loadSheet();
    const onClose = vi.fn();
    renderWithRouter(<QrScanSheet open onClose={onClose} />);

    // Library bekommt den Success-Callback. Warten, bis er gesetzt ist.
    await waitFor(() => expect(_capturedSuccess).not.toBeNull());

    _capturedSuccess?.('https://zaehler.example/erfassen?mp=42');

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/erfassen?mp=42'));
    expect(onClose).toHaveBeenCalled();
  });

  it('überlässt das Ziel der Seite, wenn sie es selbst bestimmt', async () => {
    const QrScanSheet = await loadSheet();
    const onScanned = vi.fn();
    renderWithRouter(<QrScanSheet open onClose={vi.fn()} onScanned={onScanned} />);
    await waitFor(() => expect(_capturedSuccess).not.toBeNull());
    _capturedSuccess?.('https://zaehler.example/q/k7mp3x9f');
    expect(onScanned).toHaveBeenCalledWith({ kind: 'token', token: 'K7MP3X9F' });
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it.each([
    ['NotAllowedError: Permission denied', /Kamerazugriff verweigert/],
    ['NotFoundError: Requested device not found', /Keine Kamera gefunden/],
    ['NotReadableError: Could not start video source', /Kamera ist belegt/],
    ['AbortError: Irgendwas', /Kamera konnte nicht gestartet werden/],
  ])('erklärt %s verständlich und ohne technischen Text', async (reason, message) => {
    _startBehavior = { reject: `Error getting userMedia, error = ${reason}` };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const QrScanSheet = await loadSheet();
    const onClose = vi.fn();
    renderWithRouter(<QrScanSheet open onClose={onClose} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    expect(alert).not.toHaveTextContent(/userMedia|Error/);
    await userEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('nennt die fehlende sichere Verbindung als Grund', async () => {
    vi.stubGlobal('isSecureContext', false);
    _startBehavior = { reject: 'Camera streaming not supported by the browser.' };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const QrScanSheet = await loadSheet();
    renderWithRouter(<QrScanSheet open onClose={() => {}} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/https/);
  });

  it('liegt über der ganzen Seite, nicht in der Spalte, die ihn öffnet', async () => {
    const QrScanSheet = await loadSheet();
    renderWithRouter(
      <aside>
        <QrScanSheet open onClose={() => {}} />
      </aside>,
    );
    expect(screen.getByRole('complementary')).toBeEmptyDOMElement();
    expect(screen.getByRole('dialog').parentElement).toBe(document.body);
  });

  it('sperrt den Hintergrund an html statt body und gibt ihn wieder frei', async () => {
    const QrScanSheet = await loadSheet();
    const { unmount } = renderWithRouter(<QrScanSheet open onClose={() => {}} />);
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.body.style.overflow).toBe('');

    unmount();
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('meldet sich als Dialog, damit ⌘K nicht die Suche darüber öffnet', async () => {
    const QrScanSheet = await loadSheet();
    renderWithRouter(<QrScanSheet open onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'QR-Code scannen' })).toBeInTheDocument();
  });

  it('rendert nichts, wenn open=false ist', async () => {
    const QrScanSheet = await loadSheet();
    const { container } = renderWithRouter(<QrScanSheet open={false} onClose={() => {}} />);
    expect(container.firstChild).toBeNull();
  });

  it('schließt sich beim Klick auf den X-Button', async () => {
    const QrScanSheet = await loadSheet();
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderWithRouter(<QrScanSheet open onClose={onClose} />);

    await waitFor(() => expect(_capturedSuccess).not.toBeNull());
    await user.click(screen.getByLabelText('Scanner schließen'));
    expect(onClose).toHaveBeenCalled();
  });

  it('ignoriert QR-Codes ohne mp-Param', async () => {
    const QrScanSheet = await loadSheet();
    const onClose = vi.fn();
    renderWithRouter(<QrScanSheet open onClose={onClose} />);

    await waitFor(() => expect(_capturedSuccess).not.toBeNull());
    _capturedSuccess?.('https://example.com/whatever');

    // Kein Navigate, kein Close — Scanner läuft weiter.
    expect(navigateMock).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('zeigt Diagnose-Toast bei nicht zuordenbarem QR-Inhalt', async () => {
    const { screen } = await import('@testing-library/react');
    const QrScanSheet = await loadSheet();
    renderWithRouter(<QrScanSheet open onClose={vi.fn()} />);

    await waitFor(() => expect(_capturedSuccess).not.toBeNull());
    _capturedSuccess?.('https://example.com/whatever');

    const toast = await screen.findByTestId('qr-scan-unknown');
    expect(toast).toHaveTextContent(/Code erkannt/);
    expect(toast).toHaveTextContent(/example\.com\/whatever/);
  });
});
