import type { CctvCamera } from './types';

/**
 * OSIRIS — London JamCams (Transport for London Unified API)
 * Source: https://api.tfl.gov.uk/Place/Type/JamCam — NO API KEY NEEDED.
 *
 * About 900 cameras. Each one publishes, in `additionalProperties`, a still
 * (`imageUrl`) and a short MP4 clip of the last few seconds (`videoUrl`), both
 * on TfL's S3 bucket and both refreshed every few minutes. The clip is the
 * better view — it shows traffic moving, not a frozen frame — so a camera with
 * a clip plays it, with the still behind it.
 *
 * A camera TfL marks `available: false` keeps its still but not its clip:
 * those clips stop updating while the camera is down.
 */

export interface TflProperty { key?: string | null; value?: string | null }
export interface TflJamCam {
  id?: string | null;
  commonName?: string | null;
  lat?: number | null;
  lon?: number | null;
  additionalProperties?: TflProperty[] | null;
}

const S3 = 'https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/';

function prop(cam: TflJamCam, key: string): string | undefined {
  return cam.additionalProperties?.find(p => p?.key === key)?.value?.trim() || undefined;
}

function onTflBucket(u?: string): string | undefined {
  return u && u.startsWith(S3) ? u : undefined;
}

export function mapTflJamCam(cam: TflJamCam): CctvCamera | null {
  if (!cam?.lat || !cam?.lon) return null;
  const camId = cam.id?.replace('JamCams_', '') || '';
  const still = onTflBucket(prop(cam, 'imageUrl')) || (camId ? `${S3}${camId}.jpg` : undefined);
  const available = prop(cam, 'available') !== 'false';
  const clip = available ? onTflBucket(prop(cam, 'videoUrl')) : undefined;
  const mp4 = clip && /\.mp4(\?|$)/i.test(clip) ? clip : undefined;
  return {
    id: `tfl-${cam.id}`,
    lat: cam.lat,
    lng: cam.lon,
    name: cam.commonName || 'London JamCam',
    city: 'London',
    country: 'UK',
    ...(still ? { feed_url: still } : {}),
    ...(mp4 ? { stream_url: mp4, stream_type: 'mp4' as const } : {}),
    source: 'TfL',
  };
}
