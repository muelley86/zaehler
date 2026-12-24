import {
  BarChart3,
  CloudUpload,
  Filter,
  KeyRound,
  LayoutGrid,
  LogOut,
  Moon,
  Sun,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { sectionsFor } from '@/features/admin/adminNav';
import { useAuth } from '@/features/auth/auth-context';
import { TwoFactorSection } from '@/features/auth/TwoFactorSection';
import { IosInstallHintCard } from '@/features/offline/IosInstallHintCard';
import { useOnlineStatus } from '@/features/offline/offline-context';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { countOpen } from '@/lib/offline/outbox';
import { pendingAgeLevel, pendingBadgeClass } from '@/lib/offline/pendingAge';
import { ROLE_LABELS } from '@/lib/roleLabels';
import { Card, LargeTitle, Row, RowGroup, Section, Switch } from '@/components/ui';
import { PageGlows } from '@/components/PageGlows';
import { cx } from '@/components/ui/cx';

type ThemeChoice = 'system' | 'light' | 'dark';

function getStoredTheme(): ThemeChoice {
  try {
    const v = window.localStorage.getItem('theme');
    if (v === 'light' || v === 'dark') return v;
  } catch {
    /* ignore */
  }
  return 'system';
}

function applyTheme(choice: ThemeChoice) {
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  const dark =
    choice === 'system'
      ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false)
      : choice === 'dark';
  root.classList.add(dark ? 'dark' : 'light');
  try {
    if (choice === 'system') window.localStorage.removeItem('theme');
    else window.localStorage.setItem('theme', choice);
  } catch {
    /* ignore */
  }
}

export function MorePage() {
  const { me, logout } = useAuth();
  const { isOnline, pendingCount, oldestPendingAt } = useOnlineStatus();
  const pendingLevel = pendingAgeLevel(oldestPendingAt);
  const { rememberFilters, setRememberFilters } = useFilterPrefs();
  const navigate = useNavigate();
  const isAdmin = me?.role === 'admin';
  const billingSections = isAdmin ? [] : sectionsFor(me);

  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => getStoredTheme());
  useEffect(() => applyTheme(themeChoice), [themeChoice]);

  async function handleLogout() {
    if (!isOnline) {
      // Offline kann die Server-Session nicht invalidiert werden — und ein
      // rein lokaler Logout würde den Offline-Zugriff sinnlos zerstören.
      window.alert('Abmelden ist offline nicht möglich.');
      return;
    }
    // Nicht synchronisierte Erfassungen würden beim Logout-Purge verworfen.
    const open = me ? await countOpen(me.id).catch(() => 0) : 0;
    if (
      open > 0 &&
      !window.confirm(
        `${open === 1 ? 'Eine nicht synchronisierte Erfassung' : `${open} nicht synchronisierte Erfassungen`} — trotzdem abmelden und verwerfen?`,
      )
    ) {
      return;
    }
    try {
      await logout();
    } catch {
      // Server nicht erreichbar, obwohl der Browser "online" meldet (z. B.
      // Heimnetz-Server unterwegs): Session ist nicht widerrufen.
      window.alert(
        'Abmelden fehlgeschlagen — Server nicht erreichbar. Bitte später erneut versuchen.',
      );
      return;
    }
    void navigate('/login', { replace: true });
  }

  const initial = (me?.username[0] ?? '?').toUpperCase();

  return (
    <div className="relative min-h-full overflow-hidden bg-bg md:overflow-clip">
      <PageGlows accent="electricity" />
      <div className="relative z-10 space-y-5 p-4 pb-12 md:p-7">
        <LargeTitle title="Mehr" />

        {/* Profil-Card oben */}
        <Card>
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-title-3 font-bold text-white shadow-glow-primary bg-gradient-primary">
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-headline tracking-tight text-label">
                {me?.username ?? '—'}
              </div>
              <div className="text-caption text-tertiary">{me ? ROLE_LABELS[me.role] : ''}</div>
              {me?.email ? (
                <div className="truncate text-caption text-tertiary">{me.email}</div>
              ) : null}
            </div>
          </div>
        </Card>

        {/* Auswertungen — Hauptnavigation; auf Mobile hier erreichbar
            (Desktop hat einen eigenen Sidebar-Eintrag). */}
        <Section header="Auswertungen">
          <RowGroup>
            <Row
              to="/auswertungen"
              icon={<BarChart3 size={20} />}
              label="Auswertungen"
              sublabel="Verbrauchs- und Bestandsanalysen"
            />
          </RowGroup>
        </Section>

        {/* App */}
        <Section header="App">
          <RowGroup>
            <Row
              icon={<Sun size={20} />}
              label="Erscheinungsbild"
              sublabel={
                themeChoice === 'system'
                  ? 'System folgen'
                  : themeChoice === 'light'
                    ? 'Hell'
                    : 'Dunkel'
              }
              trailing={<ThemeToggle value={themeChoice} onChange={setThemeChoice} />}
            />
          </RowGroup>
        </Section>

        {/* iOS ohne Installation: Hinweis auf „Zum Home-Bildschirm" —
            hier ausblendbar, auf /sync nicht. */}
        <IosInstallHintCard dismissible />

        {/* Filter — persönliche Einstellung: übrige Filter (Zählerart, Standort,
            …) je Seite für die laufende Browser-Session merken. Der
            Datumsbereich ist davon unabhängig immer global (Navigation). */}
        <Section header="Filter">
          <RowGroup>
            <Row
              icon={<Filter size={20} />}
              label="Filter merken"
              sublabel={
                rememberFilters
                  ? 'Übrige Filter je Seite für diese Sitzung merken'
                  : 'Filter werden nicht gespeichert'
              }
              trailing={
                <Switch
                  checked={rememberFilters}
                  onChange={setRememberFilters}
                  ariaLabel="Filter merken"
                />
              }
            />
          </RowGroup>
        </Section>

        {/* Verwaltung — nur Admin. Bündelt Benutzer, Messstellen, Standorte,
            QR-Codes, Audit sowie System hinter der zentralen
            Hub-Seite (/admin). */}
        {isAdmin ? (
          <Section header="Verwaltung">
            <RowGroup>
              <Row
                to="/admin"
                icon={<LayoutGrid size={20} />}
                label="Verwaltung"
                sublabel="Benutzer, Messstellen, System …"
              />
            </RowGroup>
          </Section>
        ) : null}

        {/* Abrechnung — Nicht-Admins mit dem Merkmal „Abrechnung“. Admins erreichen das
            Modul ueber die Verwaltung. Mobil ist dies der einzige Einstieg. */}
        {billingSections.length > 0 ? (
          <Section header="Abrechnung">
            <RowGroup>
              {billingSections.map((s) => (
                <Row key={s.to} to={s.to} icon={s.icon} label={s.label} sublabel={s.description} />
              ))}
            </RowGroup>
          </Section>
        ) : null}

        {/* Konto */}
        <Section header="Konto">
          <RowGroup>
            <Row
              to="/sync"
              icon={<CloudUpload size={20} />}
              label="Ausstehende Synchronisierung"
              value={
                pendingCount > 0 ? (
                  pendingLevel === 'none' ? (
                    String(pendingCount)
                  ) : (
                    <span
                      className={cx(
                        'rounded-pill px-2 py-0.5 text-caption font-bold text-white',
                        pendingBadgeClass(pendingLevel),
                      )}
                    >
                      {pendingCount}
                    </span>
                  )
                ) : undefined
              }
            />
            <Row to="/passwort-aendern" icon={<KeyRound size={20} />} label="Passwort ändern" />
            <Row
              onClick={() => void handleLogout()}
              icon={<LogOut size={20} />}
              label="Abmelden"
              destructive
            />
          </RowGroup>
        </Section>

        {/* 2FA */}
        <TwoFactorSection />

        <div data-testid="more-version" className="px-4 text-center text-caption text-tertiary">
          Zählerstand · self-hosted · v{__APP_VERSION__}
        </div>
      </div>
    </div>
  );
}

function ThemeToggle({
  value,
  onChange,
}: {
  value: ThemeChoice;
  onChange: (c: ThemeChoice) => void;
}) {
  return (
    <div className="flex gap-1 rounded-pill border-hairline border-border bg-fill p-1">
      <ToggleButton active={value === 'system'} onClick={() => onChange('system')} label="Auto" />
      <ToggleButton
        active={value === 'light'}
        onClick={() => onChange('light')}
        label={<Sun size={14} />}
        ariaLabel="Hell"
      />
      <ToggleButton
        active={value === 'dark'}
        onClick={() => onChange('dark')}
        label={<Moon size={14} />}
        ariaLabel="Dunkel"
      />
    </div>
  );
}

function ToggleButton({
  active,
  onClick,
  label,
  ariaLabel,
}: {
  active: boolean;
  onClick: () => void;
  label: React.ReactNode;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={active}
      className={cx(
        'flex h-7 min-w-7 items-center justify-center rounded-pill px-2 text-caption font-semibold transition-colors',
        active ? 'bg-surface-solid text-label shadow-glass' : 'text-tertiary hover:text-secondary',
      )}
    >
      {label}
    </button>
  );
}
