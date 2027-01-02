import { CloudUpload, Filter, KeyRound, LayoutGrid, LogOut, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

import { sectionsFor } from '@/features/admin/adminNav';
import { useAuth } from '@/features/auth/auth-context';
import { useLogoutFlow } from '@/features/auth/useLogoutFlow';
import { TwoFactorSection } from '@/features/auth/TwoFactorSection';
import { IosInstallHintCard } from '@/features/offline/IosInstallHintCard';
import { useOnlineStatus } from '@/features/offline/offline-context';
import { useFilterPrefs } from '@/features/prefs/filter-prefs-context';
import { pendingAgeLevel, pendingBadgeClass } from '@/lib/offline/pendingAge';
import { ROLE_LABELS } from '@/lib/roleLabels';
import { LargeTitle, Row, RowGroup, Section, Switch } from '@/components/ui';
import { cx } from '@/components/ui/cx';

type ThemeChoice = 'system' | 'light' | 'dark';

const THEME_LABELS: Record<ThemeChoice, string> = {
  system: 'Wie das Gerät',
  light: 'Hell',
  dark: 'Dunkel',
};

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
  const { me } = useAuth();
  const { pendingCount } = useOnlineStatus();
  const { rememberFilters, setRememberFilters } = useFilterPrefs();
  const isAdmin = me?.role === 'admin';
  const billingSections = isAdmin ? [] : sectionsFor(me);

  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => getStoredTheme());
  useEffect(() => applyTheme(themeChoice), [themeChoice]);

  const handleLogout = useLogoutFlow();

  const account = me
    ? [me.username, ROLE_LABELS[me.role], me.email].filter(Boolean).join(' · ')
    : '';

  return (
    <div className="min-h-full bg-bg">
      <div className="p-4 pb-12 md:p-7">
        <LargeTitle title="Mehr" subtitle={account} />
        <div className="max-w-2xl space-y-5 md:pt-5">
          {/* Am Handy der einzige Einstieg in Verwaltung oder Abrechnung. */}
          {isAdmin ? (
            <Section>
              <Row
                to="/admin"
                icon={<LayoutGrid size={20} />}
                label="Verwaltung"
                sublabel="Messstellen, Benutzer, System …"
              />
            </Section>
          ) : null}
          {billingSections.length > 0 ? (
            <Section header="Abrechnung">
              <RowGroup>
                {billingSections.map((s) => (
                  <Row
                    key={s.to}
                    to={s.to}
                    icon={s.icon}
                    label={s.label}
                    sublabel={s.description}
                  />
                ))}
              </RowGroup>
            </Section>
          ) : null}

          <Section header="Einstellungen">
            <RowGroup>
              <Row
                icon={<Sun size={20} />}
                label="Darstellung"
                sublabel={THEME_LABELS[themeChoice]}
                trailing={<ThemeToggle value={themeChoice} onChange={setThemeChoice} />}
              />
              <Row
                icon={<Filter size={20} />}
                label="Filter merken"
                sublabel="Je Seite, bis dieser Tab geschlossen wird"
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

          <Section header="Konto">
            <RowGroup>
              <Row
                to="/sync"
                icon={<CloudUpload size={20} />}
                label="Synchronisierung"
                value={pendingCount > 0 ? <PendingBadge count={pendingCount} /> : undefined}
              />
              <Row to="/passwort-aendern" icon={<KeyRound size={20} />} label="Passwort ändern" />
            </RowGroup>
          </Section>

          <TwoFactorSection />

          <Section>
            <Row
              onClick={() => void handleLogout()}
              icon={<LogOut size={20} />}
              label="Abmelden"
              trailing={null}
            />
          </Section>

          <div data-testid="more-version" className="px-4 text-center text-caption text-tertiary">
            Zählerstand · self-hosted · v{__APP_VERSION__}
          </div>

          {/* Hier ausblendbar, auf /sync nicht. */}
          <IosInstallHintCard dismissible />
        </div>
      </div>
    </div>
  );
}

/** Zahl der wartenden Erfassungen; je älter, desto auffälliger. */
function PendingBadge({ count }: { count: number }) {
  const level = pendingAgeLevel(useOnlineStatus().oldestPendingAt);
  if (level === 'none') return count;
  return (
    <span
      className={cx(
        'rounded-pill px-2 py-0.5 text-caption font-bold text-white',
        pendingBadgeClass(level),
      )}
    >
      {count}
    </span>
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
        'flex h-10 min-w-10 items-center justify-center rounded-pill px-2 text-caption font-semibold transition-colors',
        active ? 'bg-surface-solid text-label' : 'text-tertiary hover:text-secondary',
      )}
    >
      {label}
    </button>
  );
}
