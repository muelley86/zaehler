/**
 * Liest die Farb-Variablen aus index.css aus und gibt sie als Recharts-Farben
 * zurück. Reagiert auf Theme-Wechsel (sowohl System-Setting als auch
 * manueller .light/.dark-Toggle), damit Charts in beiden Modi passende
 * Achsen-, Grid- und Tooltip-Farben nutzen.
 *
 * Reihenfolge der Palette: primary, electricity, water, gas, oil, green.
 */

import { useEffect, useState } from 'react';

interface ChartTheme {
  axis: string;
  grid: string;
  tooltipBg: string;
  tooltipBorder: string;
  label: string;
  palette: string[];
}

function v(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function readTheme(): ChartTheme {
  return {
    axis: v('--tertiary') || '#52605a',
    grid: v('--separator') || '#d3ddd6',
    tooltipBg: v('--surface-solid') || '#ffffff',
    tooltipBorder: v('--border') || '#d3ddd6',
    label: v('--label') || '#13211a',
    palette: [
      v('--primary') || '#14532f',
      v('--electricity') || '#855e00',
      v('--water') || '#0a5bb8',
      v('--gas') || '#6b4aa0',
      v('--oil') || '#b0331c',
      v('--green') || '#0e7c86',
    ],
  };
}

export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState<ChartTheme>(() => readTheme());

  useEffect(() => {
    const reread = () => setTheme(readTheme());

    // System-Theme-Wechsel
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', reread);

    // Manuelle Class-Toggle (.light/.dark) auf <html> beobachten
    const observer = new MutationObserver(reread);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      mq.removeEventListener('change', reread);
      observer.disconnect();
    };
  }, []);

  return theme;
}
