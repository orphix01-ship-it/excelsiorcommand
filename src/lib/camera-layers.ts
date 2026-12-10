/**
 * EXCELSIOR — how the camera layers draw each kind of feed.
 *
 * Video that plays here carries a ring and full weight; a still sits lighter
 * and a little smaller; video kept on the operator's page is drawn hollow.
 * Which kinds show at all is a filter, so switching one off never rebuilds
 * the 23,000 features behind the layer.
 *
 * Kept out of the map component so the expressions are validated against
 * MapLibre's style specification in a test, rather than discovered broken
 * in a browser.
 */

import type { CircleLayerSpecification, ExpressionSpecification, FilterSpecification } from 'maplibre-gl';
import type { FeedKind } from './camera-kind';

const KIND: ExpressionSpecification = ['get', 'kind'];
/** Smaller for stills. MapLibre takes zoom only at the top of an interpolate, so the factor goes in each stop. */
const SIZE: ExpressionSpecification = ['match', KIND, 'still', 0.8, 1];
const at = (n: number): ExpressionSpecification => ['*', SIZE, n];

export function cctvDotPaint(color: string): CircleLayerSpecification['paint'] {
  return {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, at(3), 5, at(5), 10, at(8), 14, at(12)],
    'circle-color': color,
    'circle-opacity': ['match', KIND, 'video', 1, 'source', 0.15, 0.6],
    'circle-stroke-width': ['match', KIND, 'source', 1.5, 2.5],
    'circle-stroke-color': cctvDotStroke(color),
    'circle-stroke-opacity': 0.9,
  };
}

/** The outline: black, except video on the operator's page, which is drawn hollow in the camera colour. */
export function cctvDotStroke(color: string): ExpressionSpecification {
  return ['match', KIND, 'source', color, '#000000'];
}

/** The ring around a camera whose video plays here. */
export function cctvLivePaint(color: string): CircleLayerSpecification['paint'] {
  return {
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 6, 5, 9, 10, 14, 14, 19],
    'circle-color': color,
    'circle-opacity': 0,
    'circle-stroke-width': 1.2,
    'circle-stroke-color': color,
    'circle-stroke-opacity': 0.85,
  };
}

/** Show only the kinds switched on. */
export function cctvShownFilter(kinds: readonly FeedKind[]): FilterSpecification {
  return ['in', KIND, ['literal', [...kinds]]];
}

/** The ring: video, and only while video is switched on. */
export function cctvLiveFilter(kinds: readonly FeedKind[]): FilterSpecification {
  return ['all', ['==', KIND, 'video'], cctvShownFilter(kinds) as ExpressionSpecification];
}
