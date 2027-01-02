/** Fokus zwischen Tabelle und Spalte. */

import { useRef, useState, type RefObject } from 'react';

import { focusStart } from '@/features/recording/useArrival';

export interface ColumnFocus {
  /** Die nächste gezeigte Messstelle bekommt den Fokus. */
  expect: () => void;
  /** Die Messstelle ist da. Außer Sicht scrollt der Browser das Feld heran. */
  arrive: () => void;
}

export function useColumnFocus(): { box: RefObject<HTMLElement | null>; focus: ColumnFocus } {
  const box = useRef<HTMLElement>(null);
  const isExpected = useRef(false);
  const [focus] = useState<ColumnFocus>(() => ({
    expect: () => {
      isExpected.current = true;
    },
    arrive: () => {
      if (!isExpected.current) return;
      isExpected.current = false;
      focusStart(box.current);
    },
  }));
  return { box, focus };
}
