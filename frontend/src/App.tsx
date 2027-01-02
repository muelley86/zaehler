/**
 * Routing-Wurzel der App.
 *
 * Drei Modi:
 *  1) nicht angemeldet  → nur /login
 *  2) Force-Password-Change → nur /passwort-aendern
 *  3) angemeldet → AppShell mit allen Routen, Admin-Bereiche per AdminOnly
 *
 * Routen-Komponenten sind ``React.lazy``-geladen — das initiale JS-Bundle
 * enthält damit nur AppShell + Login + ChangePassword. Der Rest wird beim
 * ersten Aufruf der jeweiligen Route nachgeladen (Recharts, Leaflet etc.
 * landen so nicht im Initial-Chunk).
 */

import { Navigate, Route, Routes, useLocation, useParams } from 'react-router';
import { Suspense, lazy } from 'react';
import type { JSX, ReactNode } from 'react';

import { AppShell } from '@/components/AppShell';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PageSkeleton } from '@/components/ui';
import { canRecord } from '@/lib/permissions';
import { useAuth } from '@/features/auth/auth-context';
import { ReaderQrRedirect } from '@/features/scanner/ReaderQrRedirect';
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage';
import { RecordRoute } from '@/features/recording/RecordRoute';
import { LoginPage } from '@/features/auth/LoginPage';
import { TwoFactorSetupPage } from '@/features/auth/TwoFactorSetupPage';
import { AdminLayout } from '@/features/admin/AdminLayout';

const OverviewPage = lazy(() =>
  import('@/features/overview/OverviewPage').then((m) => ({ default: m.OverviewPage })),
);
const RecordPage = lazy(() =>
  import('@/features/recording/RecordPage').then((m) => ({ default: m.RecordPage })),
);
const ReadingsListPage = lazy(() =>
  import('@/features/readings/ReadingsListPage').then((m) => ({ default: m.ReadingsListPage })),
);
const MeasuringPointsAdminPage = lazy(() =>
  import('@/features/admin/measuring-points/MeasuringPointsAdminPage').then((m) => ({
    default: m.MeasuringPointsAdminPage,
  })),
);
const MeasuringPointDetailPage = lazy(() =>
  import('@/features/admin/measuring-points/MeasuringPointDetailPage').then((m) => ({
    default: m.MeasuringPointDetailPage,
  })),
);
const UsersAdminPage = lazy(() =>
  import('@/features/admin/users/UsersAdminPage').then((m) => ({ default: m.UsersAdminPage })),
);
const LocationsAdminPage = lazy(() =>
  import('@/features/admin/locations/LocationsAdminPage').then((m) => ({
    default: m.LocationsAdminPage,
  })),
);
const LocationDetailPage = lazy(() =>
  import('@/features/admin/locations/LocationDetailPage').then((m) => ({
    default: m.LocationDetailPage,
  })),
);
const MainLocationsAdminPage = lazy(() =>
  import('@/features/admin/main-locations/MainLocationsAdminPage').then((m) => ({
    default: m.MainLocationsAdminPage,
  })),
);
const MainLocationDetailPage = lazy(() =>
  import('@/features/admin/main-locations/MainLocationDetailPage').then((m) => ({
    default: m.MainLocationDetailPage,
  })),
);
const OwnersAdminPage = lazy(() =>
  import('@/features/admin/owners/OwnersAdminPage').then((m) => ({
    default: m.OwnersAdminPage,
  })),
);
const OwnerDetailPage = lazy(() =>
  import('@/features/admin/owners/OwnerDetailPage').then((m) => ({
    default: m.OwnerDetailPage,
  })),
);
const SuppliersAdminPage = lazy(() =>
  import('@/features/admin/suppliers/SuppliersAdminPage').then((m) => ({
    default: m.SuppliersAdminPage,
  })),
);
const SupplierDetailPage = lazy(() =>
  import('@/features/admin/suppliers/SupplierDetailPage').then((m) => ({
    default: m.SupplierDetailPage,
  })),
);
const MietersAdminPage = lazy(() =>
  import('@/features/admin/mieters/MietersAdminPage').then((m) => ({
    default: m.MietersAdminPage,
  })),
);
const MieterDetailPage = lazy(() =>
  import('@/features/admin/mieters/MieterDetailPage').then((m) => ({
    default: m.MieterDetailPage,
  })),
);
const VirtualPointsAdminPage = lazy(() =>
  import('@/features/admin/virtual-points/VirtualPointsAdminPage').then((m) => ({
    default: m.VirtualPointsAdminPage,
  })),
);
const BillingCirclesAdminPage = lazy(() =>
  import('@/features/admin/billing/BillingCirclesAdminPage').then((m) => ({
    default: m.BillingCirclesAdminPage,
  })),
);
const BillingRunDetailPage = lazy(() =>
  import('@/features/admin/billing/BillingRunDetailPage').then((m) => ({
    default: m.BillingRunDetailPage,
  })),
);
const BillingComparePage = lazy(() =>
  import('@/features/admin/billing/BillingComparePage').then((m) => ({
    default: m.BillingComparePage,
  })),
);
const BillingAssistantPage = lazy(() =>
  import('@/features/admin/billing/BillingAssistantPage').then((m) => ({
    default: m.BillingAssistantPage,
  })),
);
const BillingAttachmentPage = lazy(() =>
  import('@/features/admin/billing/BillingAttachmentPage').then((m) => ({
    default: m.BillingAttachmentPage,
  })),
);
const BillingCircleDetailPage = lazy(() =>
  import('@/features/admin/billing/BillingCircleDetailPage').then((m) => ({
    default: m.BillingCircleDetailPage,
  })),
);
const AuditLogPage = lazy(() =>
  import('@/features/admin/audit/AuditLogPage').then((m) => ({ default: m.AuditLogPage })),
);
const ImportReadingsPage = lazy(() =>
  import('@/features/admin/import/ImportReadingsPage').then((m) => ({
    default: m.ImportReadingsPage,
  })),
);
const QrCodesAdminPage = lazy(() =>
  import('@/features/admin/qr-codes/QrCodesAdminPage').then((m) => ({
    default: m.QrCodesAdminPage,
  })),
);
const AdminHubPage = lazy(() =>
  import('@/features/admin/AdminHubPage').then((m) => ({ default: m.AdminHubPage })),
);
const SystemAdminPage = lazy(() =>
  import('@/features/admin/system/SystemAdminPage').then((m) => ({
    default: m.SystemAdminPage,
  })),
);
const PendingSyncPage = lazy(() =>
  import('@/features/offline/PendingSyncPage').then((m) => ({ default: m.PendingSyncPage })),
);
const MorePage = lazy(() =>
  import('@/features/more/MorePage').then((m) => ({ default: m.MorePage })),
);
const AnalysisPage = lazy(() =>
  import('@/features/analysis/AnalysisPage').then((m) => ({ default: m.AnalysisPage })),
);
const VirtualPointDetailPage = lazy(() =>
  import('@/features/virtual-points/VirtualPointDetailPage').then((m) => ({
    default: m.VirtualPointDetailPage,
  })),
);

function RouteFallback(): JSX.Element {
  return (
    <div className="p-4 md:p-7">
      <PageSkeleton />
    </div>
  );
}

/** Crockford-Base32, 8 Zeichen — siehe parseScannedUrl. */
const TOKEN_RE = /^[0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{8}$/;

/**
 * Shortpath-Redirect: ``/q/{token}`` → ``/erfassen?token={token}``.
 *
 * Diese Route existiert primär, damit der QR-Code den kürzeren URL-String
 * enkodieren kann (eine Version weniger im QR — siehe Backend-Doc in
 * ``_build_token_url``). Token wird zur Großschreibung normalisiert, bei
 * ungültigem Format Weiterleitung zur Startseite.
 *
 * Ein Leser erfasst nichts: er landet stattdessen bei den Erfassungen der
 * zugeordneten Messstelle (``ReaderQrRedirect``).
 */
function QrShortRedirect(): JSX.Element {
  const { token } = useParams<{ token: string }>();
  const { me } = useAuth();
  if (!token || !TOKEN_RE.test(token)) {
    return <Navigate to="/" replace />;
  }
  const normalized = token.toUpperCase();
  if (!canRecord(me)) {
    return <ReaderQrRedirect token={normalized} />;
  }
  return <Navigate to={`/erfassen?token=${normalized}`} replace />;
}

/**
 * Legacy-Redirect für die alte ``/messstellen/:id``-Detail-URL. Erhält
 * den ``id``-Parameter und schickt auf ``/admin/messstellen/:id``.
 */
function LegacyMpDetailRedirect(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/admin/messstellen/${id ?? ''}`} replace />;
}

export function App() {
  const { me, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="flex h-full items-center justify-center text-tertiary">Lade…</div>;
  }

  if (!me) {
    // ``/q/:token`` als from-Hint inkl. Search beibehalten, damit der User
    // nach dem Login direkt im Erfassen-Flow landet.
    const from = location.pathname + location.search;
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" state={{ from }} replace />} />
      </Routes>
    );
  }

  if (me.force_password_change) {
    return (
      <Routes>
        <Route path="/passwort-aendern" element={<ChangePasswordPage />} />
        <Route path="*" element={<Navigate to="/passwort-aendern" replace />} />
      </Routes>
    );
  }

  // Erzwungene 2FA-Einrichtung (Admin ohne TOTP bei aktivem
  // METERS_REQUIRE_TOTP_FOR_ADMIN). Greift nach der Passwort-Pflicht, damit
  // die Reihenfolge "erst Passwort, dann 2FA" stimmt. Das Backend erzwingt
  // dasselbe serverseitig (api/deps.py) — der Guard ist die UX-Schicht.
  if (me.must_setup_totp) {
    return (
      <Routes>
        <Route path="/2fa-einrichten" element={<TwoFactorSetupPage />} />
        <Route path="*" element={<Navigate to="/2fa-einrichten" replace />} />
      </Routes>
    );
  }

  return (
    <AppShell>
      {/* Innerhalb des Rahmens: Die Navigation bleibt bedienbar. */}
      <ErrorBoundary resetKey={location.key}>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route
              path="/erfassen"
              element={
                <RecorderOnly>
                  <RecordRoute>
                    <RecordPage />
                  </RecordRoute>
                </RecorderOnly>
              }
            />
            <Route path="/q/:token" element={<QrShortRedirect />} />
            <Route path="/erfassungen" element={<ReadingsListPage />} />
            <Route path="/auswertungen" element={<AnalysisPage />} />
            {/* Detail einer verrechneten Messstelle — kein AdminOnly: das
              Backend liefert 404, wenn der Recorder keinen Vollzugriff hat. */}
            <Route path="/verrechnung/:id" element={<VirtualPointDetailPage />} />
            <Route path="/sync" element={<PendingSyncPage />} />
            <Route path="/mehr" element={<MorePage />} />
            <Route path="/passwort-aendern" element={<ChangePasswordPage />} />
            {/* Nach der erzwungenen Einrichtung steht diese Adresse noch im Browser. */}
            <Route path="/2fa-einrichten" element={<Navigate to="/" replace />} />

            {/* Abrechnungsmodul: Admins und Benutzer mit dem Merkmal „darf abrechnen". Eigener
              Block, damit das Merkmal nicht die uebrige Verwaltung oeffnet. */}
            <Route
              path="/admin"
              element={
                <BillingOnly>
                  <AdminLayout />
                </BillingOnly>
              }
            >
              <Route path="abrechnungskreise" element={<BillingCirclesAdminPage />} />
              <Route path="abrechnungskreise/:id" element={<BillingCircleDetailPage />} />
              <Route path="abrechnungskreise/:id/assistent" element={<BillingAssistantPage />} />
              <Route path="abrechnungskreise/:id/vergleich" element={<BillingComparePage />} />
              <Route
                path="abrechnungskreise/:id/laeufe/:runId"
                element={<BillingRunDetailPage />}
              />
              <Route
                path="abrechnungskreise/:id/laeufe/:runId/anhang"
                element={<BillingAttachmentPage />}
              />
            </Route>

            {/* Admin-Bereich. Sub-Pages rendern unter dem AdminLayout-Outlet. */}
            <Route
              path="/admin"
              element={
                <AdminOnly>
                  <AdminLayout />
                </AdminOnly>
              }
            >
              <Route index element={<AdminHubPage />} />
              <Route path="messstellen" element={<MeasuringPointsAdminPage />} />
              <Route path="messstellen/:id" element={<MeasuringPointDetailPage />} />
              <Route path="standorte" element={<LocationsAdminPage />} />
              <Route path="standorte/:id" element={<LocationDetailPage />} />
              <Route path="hauptstandorte" element={<MainLocationsAdminPage />} />
              <Route path="hauptstandorte/:id" element={<MainLocationDetailPage />} />
              <Route path="eigentuemer" element={<OwnersAdminPage />} />
              <Route path="eigentuemer/:id" element={<OwnerDetailPage />} />
              <Route path="lieferanten" element={<SuppliersAdminPage />} />
              <Route path="lieferanten/:id" element={<SupplierDetailPage />} />
              <Route path="mieter" element={<MietersAdminPage />} />
              <Route path="mieter/:id" element={<MieterDetailPage />} />
              <Route path="verrechnung" element={<VirtualPointsAdminPage />} />
              <Route path="benutzer" element={<UsersAdminPage />} />
              <Route path="qr-codes" element={<QrCodesAdminPage />} />
              <Route path="import" element={<ImportReadingsPage />} />
              <Route path="audit" element={<AuditLogPage />} />
              <Route path="system" element={<SystemAdminPage />} />
              {/* Frühere Platzhalter-Seite; alte Lesezeichen landen auf der Übersicht. */}
              <Route path="sessions" element={<Navigate to="/admin" replace />} />
            </Route>

            {/* Legacy-Redirects: alte Top-Level-Admin-URLs leben als
              clientseitige 301-Hops weiter. */}
            <Route path="/messstellen" element={<Navigate to="/admin/messstellen" replace />} />
            <Route path="/messstellen/:id" element={<LegacyMpDetailRedirect />} />
            <Route path="/standorte" element={<Navigate to="/admin/standorte" replace />} />
            <Route path="/benutzer" element={<Navigate to="/admin/benutzer" replace />} />
            <Route path="/qr-codes" element={<Navigate to="/admin/qr-codes" replace />} />
            <Route path="/audit" element={<Navigate to="/admin/audit" replace />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}

/** Abrechnungsmodul: Admin oder Benutzer mit dem Merkmal ``can_billing``. */
function BillingOnly({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  if (me?.role !== 'admin' && !me?.can_billing) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

/** Erfassen ist Admin und Erfasser vorbehalten; ein Leser landet auf der Startseite. */
function RecorderOnly({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  if (!canRecord(me)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  if (me?.role !== 'admin') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}
