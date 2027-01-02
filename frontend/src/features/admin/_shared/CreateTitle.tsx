/** Seitentitel mit „Anlegen“: daneben ein Knopf, am Handy das Plus in der Kopfzeile. */

import { use, useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';

import { PageHeaderContext } from '@/components/shell/page-header-context';
import { Button, LargeTitle, Sheet } from '@/components/ui';
import { useIsDesktop } from '@/lib/useMediaQuery';

interface CreateTitleProps {
  title: string;
  subtitle?: ReactNode;
  /** Beschriftet Knopf und Dialog, etwa „Eigentümer anlegen“. */
  createLabel: string;
  /** Das Formular; `close` nach dem Anlegen aufrufen. */
  children: (close: () => void) => ReactNode;
}

export function CreateTitle({ title, subtitle, createLabel, children }: CreateTitleProps) {
  const [isOpen, setIsOpen] = useState(false);
  const isDesktop = useIsDesktop();
  const isInHeader = use(PageHeaderContext) !== null && !isDesktop;
  const open = () => setIsOpen(true);
  const close = () => setIsOpen(false);
  return (
    <>
      <LargeTitle
        title={title}
        subtitle={subtitle}
        trailing={
          isInHeader ? undefined : (
            <Button leftIcon={<Plus size={16} aria-hidden />} onClick={open}>
              {createLabel}
            </Button>
          )
        }
        headerAction={
          <button
            type="button"
            onClick={open}
            aria-label={createLabel}
            className="flex h-11 w-11 items-center justify-center rounded-full transition-colors active:bg-white/15"
          >
            <Plus size={24} aria-hidden />
          </button>
        }
      />
      {/* Nicht durch Danebentippen zu schließen: Die Eingaben wären verloren. */}
      <Sheet open={isOpen} onClose={close} dismissible={false} title={createLabel}>
        {isOpen ? children(close) : null}
      </Sheet>
    </>
  );
}
