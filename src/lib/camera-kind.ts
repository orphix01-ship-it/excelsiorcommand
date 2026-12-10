/**
 * EXCELSIOR — what kind of picture a camera gives.
 *
 * The catalogue mixes three different things under one dot: cameras whose
 * video plays here (HLS streams, MP4 clips, MJPEG, YouTube embeds), cameras
 * whose video lives only on the operator's own page, and cameras that are a
 * still image the source refreshes every few seconds. Telling them apart is
 * what lets the grid filter for moving pictures, mark them on the map, and
 * stop calling a still "live".
 *
 * The rules follow what the viewer actually does with each record (see
 * camera-feed.ts), so a camera filed as video is one the viewer plays.
 */

import { isHostedOffPlatform, localEmbed, needsResolution, type ResolvableCamera } from './camera-feed';

/** video: plays here · source: video on the operator's page · still: a refreshed image. */
export type FeedKind = 'video' | 'source' | 'still';

export const FEED_KINDS: readonly FeedKind[] = ['video', 'source', 'still'];

/** The layer key that shows or hides each kind on the map. */
export const FEED_LAYER: Readonly<Record<FeedKind, string>> = {
  video: 'cctv_video',
  source: 'cctv_source',
  still: 'cctv_stills',
};

export interface KindSource extends ResolvableCamera {
  stream_type?: string;
}

/** Stream types the viewer plays as moving pictures, given a stream address. */
const PLAYABLE = new Set(['hls', 'mp4', 'mjpeg', 'iframe']);

export function feedKind(camera: KindSource | null | undefined): FeedKind {
  if (!camera) return 'still';
  const type = (camera.stream_type ?? '').toLowerCase();
  if (PLAYABLE.has(type) && camera.stream_url?.trim()) return 'video';
  // A YouTube video link plays here as it stands; a SkylineWebcams page or a
  // channel's live link is looked up first and then plays in place.
  if (localEmbed(camera) || needsResolution(camera)) return 'video';
  // Only a link to someone else's page: the video is there, not here.
  if (isHostedOffPlatform(camera)) return 'source';
  return 'still';
}

/** How many cameras of each kind a catalogue holds. */
export function countFeedKinds(cameras: readonly KindSource[] | null | undefined): Record<FeedKind, number> {
  const counts: Record<FeedKind, number> = { video: 0, source: 0, still: 0 };
  for (const camera of cameras ?? []) counts[feedKind(camera)]++;
  return counts;
}

/** The kinds the layer switches leave on. A switch never set counts as on. */
export function shownFeedKinds(activeLayers: Record<string, boolean | undefined>): FeedKind[] {
  return FEED_KINDS.filter(kind => activeLayers[FEED_LAYER[kind]] !== false);
}

/** What the viewer's corner badge says, so a still is never called live. */
export function feedBadge(camera: KindSource | null | undefined, opts: { snapshotWithLiveAtSource?: boolean } = {}): string {
  if (opts.snapshotWithLiveAtSource) return 'SNAPSHOT';
  const kind = feedKind(camera);
  if (kind === 'video') return (camera?.stream_type ?? '').toLowerCase() === 'mp4' ? 'VIDEO CLIP' : 'LIVE VIDEO';
  if (kind === 'source') return "OPERATOR'S PAGE";
  return 'STILL · REFRESHES';
}
