import { describe, expect, it } from 'vitest';

import { ApiError } from './api';

describe('deutsche Fehlertitel', () => {
  it('zeigt einen bekannten Titel ohne detail auf Deutsch', () => {
    const err = new ApiError({ title: 'Measuring point not found', status: 404 });
    expect(err.message).toBe('Messstelle nicht gefunden.');
    expect(err.problem.title).toBe('Messstelle nicht gefunden.');
  });

  it('lässt ein detail des Servers unverändert', () => {
    const err = new ApiError({ title: 'Forbidden', detail: 'Nur für Admins.', status: 403 });
    expect(err.message).toBe('Nur für Admins.');
  });

  it('übersetzt ein detail, das technische Namen nennt', () => {
    const detail = 'from_at darf nicht nach to_at liegen.';
    const err = new ApiError({ title: 'Validation failed', detail, status: 422 });
    expect(err.message).toBe('Das Von-Datum darf nicht nach dem Bis-Datum liegen.');
    expect(err.problem.detail).toBe(err.message);
  });

  it('lässt unbekannte Titel stehen', () => {
    expect(new ApiError({ title: 'Teapot', status: 418 }).message).toBe('Teapot');
  });
});
