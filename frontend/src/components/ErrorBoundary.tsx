/**
 * Fängt Darstellungsfehler ab; ohne ihn zeigt React eine leere, weiße Seite. Das
 * trifft auch nicht ladbare Seitenteile, etwa nach einem App-Update. React schreibt
 * den Fehler selbst in die Konsole.
 */

import { Component, type ReactNode } from 'react';
import { RotateCw, TriangleAlert } from 'lucide-react';

import { Button, EmptyState, LargeTitle } from '@/components/ui';

interface Props {
  children: ReactNode;
  /** Ändert er sich (andere Seite), wird der Inhalt neu versucht. */
  resetKey?: string;
}

interface State {
  failed: boolean;
  resetKey: string | undefined;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps({ resetKey }: Props, state: State): State | null {
    return resetKey === state.resetKey ? null : { failed: false, resetKey };
  }

  override render() {
    return this.state.failed ? <ErrorPage /> : this.props.children;
  }
}

/** Beide Wege laden die App ganz neu: Ein gescheiterter Seitenteil bleibt sonst gescheitert. */
function ErrorPage() {
  return (
    <div className="mx-auto w-full max-w-2xl p-4 md:p-7">
      <LargeTitle title="Fehler" sticky={false} />
      <div role="alert">
        <EmptyState
          icon={<TriangleAlert size={32} aria-hidden />}
          title="Diese Seite lässt sich gerade nicht anzeigen"
          description="Gespeicherte Zählerstände sind davon nicht betroffen. Meist hilft es, die Seite neu zu laden."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="filled"
                leftIcon={<RotateCw size={16} aria-hidden />}
                onClick={() => window.location.reload()}
              >
                Neu laden
              </Button>
              <Button variant="bordered" onClick={() => window.location.assign('/')}>
                Zur Übersicht
              </Button>
            </div>
          }
        />
      </div>
    </div>
  );
}
