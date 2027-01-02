/**
 * Explizites Auswerten: Die Seite hält die *anstehende* Query (aus den
 * aktuellen Filtern) getrennt vom *ausgeführten* Lauf. Nur `execute()` lädt —
 * kein Effekt auf Filteränderungen. `stale` meldet, dass die Filter seit dem
 * letzten Lauf verändert wurden. Ein neuer Lauf bricht den vorherigen ab.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { api, errorMessage } from '@/lib/api';
import type { WithMeta } from '@/lib/api';
import type { ReportAggregateResponse, ReportDimension, ReportGranularity } from '@/lib/types';
import { useLatestRef } from '@/lib/useLatestRef';

/** Alles, was ein Lauf braucht — Query-Strings plus die Anzeige-Parameter dazu. */
export interface ReportRunInput {
  queryA: string;
  /** `null` = kein Perioden-Vergleich. */
  queryB: string | null;
  /** Für den Tabellen-Header des AUSGEFÜHRTEN Laufs (nicht der Live-Filter). */
  dimension: ReportDimension;
  /** Effektive Auflösung (Vergleich → immer `total`). */
  granularity: ReportGranularity;
}

export interface ReportRun {
  input: ReportRunInput;
  result: ReportAggregateResponse;
  resultB: ReportAggregateResponse | null;
  /** Stand der Zahlen, wenn sie aus dem Cache kamen; `null` = frisch gerechnet. */
  cachedAt: Date | null;
}

export interface ReportQueryState {
  /** `null` = noch nie ausgewertet → Platzhalter statt Tabelle. */
  run: ReportRun | null;
  loading: boolean;
  error: string | null;
  /** Anstehende Query weicht vom letzten Lauf ab → „erneut auswerten". */
  stale: boolean;
  execute: () => void;
}

function cacheTime(...answers: (WithMeta<unknown> | null)[]): Date | null {
  const times = answers.flatMap((a) => (a?.fromCache && a.servedAt ? [a.servedAt] : []));
  return times.sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
}

function sameInput(a: ReportRunInput, b: ReportRunInput): boolean {
  return a.queryA === b.queryA && a.queryB === b.queryB;
}

export function useReportQuery(pending: ReportRunInput): ReportQueryState {
  const [run, setRun] = useState<ReportRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  // Latest-Ref: `execute` behält eine stabile Identität und liest trotzdem
  // immer die aktuellen Filter.
  const pendingRef = useLatestRef(pending);

  const execute = useCallback(() => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const input = pendingRef.current;
    setLoading(true);
    setError(null);

    const a = api.getWithMeta<ReportAggregateResponse>(
      `/reports/aggregate?${input.queryA}`,
      controller.signal,
    );
    const b = input.queryB
      ? api.getWithMeta<ReportAggregateResponse>(
          `/reports/aggregate?${input.queryB}`,
          controller.signal,
        )
      : Promise.resolve(null);
    Promise.all([a, b])
      .then(([answerA, answerB]) => {
        if (controller.signal.aborted) return;
        setRun({
          input,
          result: answerA.data,
          resultB: answerB?.data ?? null,
          cachedAt: cacheTime(answerA, answerB),
        });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setLoading(false);
        setError(errorMessage(err, 'Auswertung konnte nicht geladen werden.'));
      });
  }, [pendingRef]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const stale = run !== null && !sameInput(run.input, pending);
  return { run, loading, error, stale, execute };
}
