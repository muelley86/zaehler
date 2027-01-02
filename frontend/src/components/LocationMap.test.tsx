import { render } from '@testing-library/react';
import L from 'leaflet';
import { expect, it } from 'vitest';
import iconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import iconUrl from 'leaflet/dist/images/marker-icon.png';

import { LocationMap } from './LocationMap';

it('zeigt das Symbol unter seiner eigenen Adresse, ohne vorangestellten Leaflet-Pfad', () => {
  // Im Browser liest Leaflet diesen Pfad aus seinem CSS, in jsdom fehlt er.
  L.Icon.Default.imagePath = '/leaflet/images/';
  const { container } = render(<LocationMap latitude={53.5} longitude={12.5} />);
  const marker = container.querySelector('.leaflet-marker-icon');
  expect([iconUrl, iconRetinaUrl]).toContain(marker?.getAttribute('src'));
  expect(marker).toHaveAttribute('alt', 'Standort');
});
