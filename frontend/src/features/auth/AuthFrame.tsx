/**
 * Rahmen der Seiten vor der App (Anmelden, Passwort setzen, 2FA einrichten): oben der grüne Kopf
 * wie in der App, am Handy randlos, ab 768 px als Karte in der Mitte.
 */

import { useEffect, type ReactNode } from 'react';

interface AuthFrameProps {
  icon: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthFrame({ icon, title, subtitle, children }: AuthFrameProps) {
  useEffect(() => {
    document.title = title === 'Zählerstand' ? title : `${title} – Zählerstand`;
    return () => {
      document.title = 'Zählerstand';
    };
  }, [title]);
  return (
    <div className="flex min-h-full flex-col bg-bg md:items-center md:justify-center md:p-6">
      <main className="w-full md:max-w-md md:overflow-hidden md:rounded-card md:border-hairline md:border-border md:bg-surface">
        <div className="bg-brand pt-safe-top text-white">
          <div className="mx-auto flex max-w-md items-center gap-4 px-6 py-6">
            <span aria-hidden className="shrink-0">
              {icon}
            </span>
            <div className="min-w-0">
              <h1 className="text-title-2 hyphens-auto">{title}</h1>
              <p className="mt-0.5 text-body-sm">{subtitle}</p>
            </div>
          </div>
        </div>
        <div className="mx-auto max-w-md p-6">{children}</div>
      </main>
    </div>
  );
}
