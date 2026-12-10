import { loadIbi511Cameras, type Ibi511Source } from './ibi511';
import type { CctvCamera } from './types';

/**
 * OSIRIS — the remaining IBI 511 deployments.
 *
 * Every one of these runs the traveler-information stack Florida, Georgia,
 * North Carolina and Arizona already load through ./ibi511, each confirmed by
 * the platform's own developer page at `/help/endpoint/cameras`. A deployment
 * is therefore nothing but its domain, its box and its name.
 *
 * Where a row carries an open HLS playlist (Wisconsin's come off
 * cctv1.dot.wi.gov) the camera is live video; where the agency gates the
 * playlist or publishes none, it is the snapshot the agency refreshes. The
 * loader decides that per row, the same way it does for the southern tier.
 *
 * Ontario and Alberta are on this platform too, but are already read through
 * their public v2 API in the Canada region, so they are not repeated here.
 */

export const WI511: Ibi511Source = {
  base: 'https://511wi.gov',
  idPrefix: 'widot',
  source: 'WisDOT 511',
  state: 'Wisconsin',
  bounds: { minLat: 42.4, maxLat: 47.2, minLng: -92.95, maxLng: -86.2 },
};

export const NY511: Ibi511Source = {
  base: 'https://511ny.org',
  idPrefix: 'nysdot',
  source: '511NY',
  state: 'New York',
  bounds: { minLat: 40.45, maxLat: 45.05, minLng: -79.8, maxLng: -71.8 },
};

export const ID511: Ibi511Source = {
  base: 'https://511.idaho.gov',
  idPrefix: 'itd',
  source: 'Idaho 511',
  state: 'Idaho',
  bounds: { minLat: 41.95, maxLat: 49.05, minLng: -117.3, maxLng: -111.0 },
};

export const AK511: Ibi511Source = {
  base: 'https://511.alaska.gov',
  idPrefix: 'akdot',
  source: 'Alaska 511',
  state: 'Alaska',
  bounds: { minLat: 51.0, maxLat: 71.5, minLng: -170.0, maxLng: -129.9 },
};

/** New Hampshire, Vermont and Maine share one deployment. */
export const NE511: Ibi511Source = {
  base: 'https://newengland511.org',
  idPrefix: 'ne511',
  source: 'New England 511',
  state: 'New England',
  bounds: { minLat: 42.6, maxLat: 47.5, minLng: -73.45, maxLng: -66.9 },
};

export const YT511: Ibi511Source = {
  base: 'https://511yukon.ca',
  idPrefix: 'yt511',
  source: '511 Yukon',
  state: 'Yukon',
  country: 'Canada',
  bounds: { minLat: 59.9, maxLat: 69.7, minLng: -141.1, maxLng: -123.8 },
};

export const PE511: Ibi511Source = {
  base: 'https://511.gov.pe.ca',
  idPrefix: 'pe511',
  source: '511 PEI',
  state: 'Prince Edward Island',
  country: 'Canada',
  bounds: { minLat: 45.9, maxLat: 47.1, minLng: -64.5, maxLng: -61.9 },
};

export const fetchWisconsinCameras = (): Promise<CctvCamera[]> => loadIbi511Cameras(WI511);
export const fetchNewYorkCameras = (): Promise<CctvCamera[]> => loadIbi511Cameras(NY511);
export const fetchIdahoCameras = (): Promise<CctvCamera[]> => loadIbi511Cameras(ID511);
export const fetchAlaskaCameras = (): Promise<CctvCamera[]> => loadIbi511Cameras(AK511);
export const fetchNewEnglandCameras = (): Promise<CctvCamera[]> => loadIbi511Cameras(NE511);
export const fetchYukonCameras = (): Promise<CctvCamera[]> => loadIbi511Cameras(YT511);
export const fetchPeiCameras = (): Promise<CctvCamera[]> => loadIbi511Cameras(PE511);
