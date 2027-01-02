/**
 * Erzwungene 2FA-Einrichtung.
 *
 * Wird vom App-Router angezeigt, solange `me.must_setup_totp` true ist
 * (Admin ohne 2FA bei aktivem `METERS_REQUIRE_TOTP_FOR_ADMIN`). Analog zur
 * erzwungenen Passwort-Änderung. Sobald 2FA aktiviert ist, ruft
 * `TwoFactorSection` `refresh()` auf → `must_setup_totp` wird false → der
 * Guard gibt die App frei.
 */

import { ShieldAlert } from 'lucide-react';

import { AuthFrame } from './AuthFrame';
import { TwoFactorSection } from './TwoFactorSection';

export function TwoFactorSetupPage() {
  return (
    <AuthFrame
      icon={<ShieldAlert size={32} />}
      title="Zwei-Faktor-Authentisierung erforderlich"
      subtitle="Für Admin-Konten ist 2FA auf dieser Instanz verpflichtend. Richte sie jetzt ein, um fortzufahren."
    >
      <TwoFactorSection />
    </AuthFrame>
  );
}
