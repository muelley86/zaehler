/** Reihenfolge offener Dialoge: Escape gilt nur dem obersten. */

import { useCallback, useEffect, useId } from 'react';

let layers: readonly string[] = [];

/** Meldet den Dialog an, solange er offen ist. Die Antwort sagt, ob er gerade zuoberst liegt. */
export function useDialogLayer(open: boolean): () => boolean {
  const id = useId();
  useEffect(() => {
    if (!open) return;
    layers = [...layers, id];
    return () => {
      layers = layers.filter((layer) => layer !== id);
    };
  }, [open, id]);
  return useCallback(() => layers.at(-1) === id, [id]);
}
