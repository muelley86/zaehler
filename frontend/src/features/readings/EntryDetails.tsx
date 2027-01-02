/** Alle Angaben zu einer Erfassung oder Lieferung, samt Bearbeiten und Löschen. */

import { useState, type ReactNode } from 'react';
import { Pencil, Trash2 } from 'lucide-react';

import { Button, TypeBadge, askConfirm } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTimeDe, formatDe } from '@/lib/format';
import { isObisCode } from '@/lib/meterLabels';
import { canRecord } from '@/lib/permissions';
import type { Me, ReadingRead } from '@/lib/types';

import { Delta, KindBadge } from './EntryParts';
import { itemEditable, type EntryItem } from './entryItems';
import { entryName, valueText } from './entryText';
import { PhotoLightbox } from './PhotoLightbox';

interface EntryDetailsProps {
  item: EntryItem;
  me: Me | null;
  onEdit: () => void;
  onDeleted: () => void;
}

export function EntryDetails({ item, me, onEdit, onDeleted }: EntryDetailsProps) {
  const { info } = item;
  const entry = item.kind === 'delivery' ? item.delivery : item.reading;
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <TypeBadge type={info.mpType} />
        <div className="min-w-0 flex-1">
          <h2 className="text-headline break-words text-label">{info.mpName}</h2>
          {info.locationName ? (
            <p className="text-body-sm text-secondary">{info.locationName}</p>
          ) : null}
        </div>
        <KindBadge kind={item.kind} />
      </div>
      <p className="num text-title-2 text-label">
        {valueText(item)}{' '}
        <span className="text-body font-normal text-secondary normal-case">{info.unit}</span>
      </p>
      <dl className="divide-y divide-separator border-y border-separator text-body-sm">
        <Fact label={item.kind === 'delivery' ? 'Geliefert am' : 'Abgelesen am'}>
          {formatDateTimeDe(item.at)}
        </Fact>
        <Consumption item={item} />
        <Fact label="Register">
          {isObisCode(info.obisCode) ? `${info.obisCode}, ${info.label}` : info.label}
        </Fact>
        <Fact label="Zählernummer">{info.serialNumber}</Fact>
        <Fact label="Erfasst von">{entry.created_by_username ?? 'unbekannt'}</Fact>
        <Fact label="Erfasst am">{formatDateTimeDe(entry.created_at)}</Fact>
        {entry.note ? <Fact label="Notiz">{entry.note}</Fact> : null}
      </dl>
      {item.kind === 'delivery' ? null : <Photos reading={item.reading} />}
      {canRecord(me) ? (
        <Actions item={item} editable={itemEditable(item, me)} {...{ onEdit, onDeleted }} />
      ) : null}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="shrink-0 text-tertiary">{label}</dt>
      <dd className="num min-w-0 text-right break-words whitespace-pre-line text-label">
        {children}
      </dd>
    </div>
  );
}

function Consumption({ item }: { item: EntryItem }) {
  if (item.kind !== 'reading' || item.previous === null) return null;
  const { transformerFactor, unit, refillable } = item.info;
  const label = refillable ? 'Änderung' : 'Verbrauch';
  return (
    <>
      <Fact label="Voriger Stand">
        {formatDe(item.previous)} {unit}
      </Fact>
      <Fact
        label={transformerFactor === null ? label : `${label} (× ${formatDe(transformerFactor)})`}
      >
        <Delta item={item} withUnit />
      </Fact>
    </>
  );
}

function Photos({ reading }: { reading: ReadingRead }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const { id, photos } = reading;
  if (photos.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((photo, index) => (
        <button
          key={photo.id}
          type="button"
          onClick={() => setOpenIndex(index)}
          aria-label={`Foto ${index + 1} vergrößern`}
          className="overflow-hidden rounded-card border-hairline border-border"
        >
          <img
            src={`/api/v1/readings/${id}/photos/${photo.id}`}
            alt=""
            className="h-20 w-20 object-cover"
          />
        </button>
      ))}
      {openIndex === null ? null : (
        <PhotoLightbox
          readingId={id}
          photos={photos}
          startIndex={openIndex}
          onClose={() => setOpenIndex(null)}
        />
      )}
    </div>
  );
}

interface ActionsProps extends Pick<EntryDetailsProps, 'item' | 'onEdit' | 'onDeleted'> {
  editable: boolean;
}

function Actions({ item, editable, onEdit, onDeleted }: ActionsProps) {
  if (!editable) {
    return (
      <p className="text-body-sm text-secondary">
        {item.kind === 'delivery'
          ? 'Lieferungen kann nur ein Admin ändern.'
          : 'Ändern und löschen kannst du nur eigene Erfassungen, bis 24 Stunden nach dem Erfassen.'}
      </p>
    );
  }
  async function remove() {
    const isDelivery = item.kind === 'delivery';
    const path = isDelivery ? `/deliveries/${item.delivery.id}` : `/readings/${item.reading.id}`;
    const deleted = await askConfirm({
      title: isDelivery ? 'Lieferung löschen?' : 'Erfassung löschen?',
      text: `${entryName(item)}: ${valueText(item)} ${item.info.unit}`,
      confirmLabel: 'Löschen',
      destructive: true,
      run: () => api.delete<void>(path),
      errorText: 'Löschen fehlgeschlagen.',
    });
    if (deleted) onDeleted();
  }
  return (
    <div className="flex gap-2">
      <Button fullWidth leftIcon={<Pencil size={16} aria-hidden />} onClick={onEdit}>
        Bearbeiten
      </Button>
      <Button
        variant="danger"
        fullWidth
        leftIcon={<Trash2 size={16} aria-hidden />}
        onClick={() => void remove()}
      >
        Löschen
      </Button>
    </div>
  );
}
