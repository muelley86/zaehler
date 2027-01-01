import { Droplet, Thermometer, Zap, type LucideIcon } from 'lucide-react';

import { cx } from './cx';

export type MeterType = 'electricity' | 'water' | 'heating';

const META: Record<MeterType, { label: string; Icon: LucideIcon; color: string }> = {
  electricity: { label: 'Strom', Icon: Zap, color: 'bg-electricity/15 text-electricity' },
  water: { label: 'Wasser', Icon: Droplet, color: 'bg-water/15 text-water' },
  heating: { label: 'Heizung', Icon: Thermometer, color: 'bg-oil/15 text-oil' },
};

// Icon-Kantenlänge je Badge-Größe (passend zu h-7 / h-9 / h-12).
const ICON_SIZE: Record<'sm' | 'md' | 'lg', number> = { sm: 16, md: 20, lg: 26 };

export function TypeBadge({
  type,
  size = 'md',
  className,
}: {
  type: MeterType;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const { label, Icon, color } = META[type];
  return (
    <div
      role="img"
      aria-label={label}
      className={cx(
        'flex shrink-0 items-center justify-center rounded-pill',
        size === 'sm' && 'h-7 w-7',
        size === 'md' && 'h-9 w-9',
        size === 'lg' && 'h-12 w-12',
        color,
        className,
      )}
    >
      <Icon size={ICON_SIZE[size]} aria-hidden />
    </div>
  );
}
