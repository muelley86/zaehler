import { describe, expect, it } from 'vitest';

import { canRecord } from './permissions';
import type { Me, UserRole } from './types';

function meWithRole(role: UserRole): Me {
  return {
    id: 1,
    username: 'u',
    email: null,
    role,
    is_active: true,
    force_password_change: false,
    totp_enabled: false,
    can_assign_qr_tokens: false,
    can_billing: false,
    last_login_at: null,
  };
}

describe('canRecord', () => {
  it('ist falsch ohne angemeldeten Nutzer', () => {
    expect(canRecord(null)).toBe(false);
  });

  it('ist wahr fuer admin und recorder', () => {
    expect(canRecord(meWithRole('admin'))).toBe(true);
    expect(canRecord(meWithRole('recorder'))).toBe(true);
  });

  it('ist falsch fuer reader', () => {
    expect(canRecord(meWithRole('reader'))).toBe(false);
  });
});
