import { describe, expect, it } from 'vitest';
import { countFeedKinds, feedBadge, feedKind, shownFeedKinds } from './camera-kind';

describe('feedKind', () => {
  it('files a camera with a playable stream as video', () => {
    expect(feedKind({ stream_type: 'hls', stream_url: 'https://cams.example/1/index.m3u8', feed_url: 'https://cams.example/1.jpg' })).toBe('video');
    expect(feedKind({ stream_type: 'mp4', stream_url: 'https://cams.example/clip.mp4' })).toBe('video');
    expect(feedKind({ stream_type: 'mjpeg', stream_url: 'https://cams.example/mjpg/video.mjpg' })).toBe('video');
    expect(feedKind({ stream_type: 'iframe', stream_url: 'https://www.youtube.com/embed/abcdefghijk' })).toBe('video');
  });

  it('does not call a stream type without an address video', () => {
    expect(feedKind({ stream_type: 'hls', feed_url: 'https://cams.example/1.jpg' })).toBe('still');
    expect(feedKind({ stream_type: 'hls', stream_url: '   ' })).toBe('still');
  });

  it('files a still image as still, whatever case the type is in', () => {
    expect(feedKind({ feed_url: 'https://cams.example/1.jpg' })).toBe('still');
    expect(feedKind({ stream_type: 'JPG', feed_url: 'https://cams.example/1.jpg' })).toBe('still');
    expect(feedKind(null)).toBe('still');
  });

  it('files links that play in place as video, and other pages as the operator\'s', () => {
    expect(feedKind({ external_url: 'https://www.youtube.com/watch?v=abcdefghijk' })).toBe('video');
    expect(feedKind({ external_url: 'https://www.skylinewebcams.com/en/webcam/italia/lazio/roma/fontana-di-trevi.html' })).toBe('video');
    expect(feedKind({ external_url: 'https://operator.example/live-camera' })).toBe('source');
  });

  it('keeps a snapshot with a live page behind it a still', () => {
    expect(feedKind({ feed_url: 'https://cdn.skylinewebcams.com/live341.jpg', external_url: 'https://www.skylinewebcams.com/en/webcam/italia/lazio/roma/fontana-di-trevi.html' })).toBe('still');
  });
});

describe('countFeedKinds', () => {
  it('counts each kind once', () => {
    expect(countFeedKinds([
      { stream_type: 'hls', stream_url: 'https://a/1.m3u8' },
      { feed_url: 'https://a/1.jpg' },
      { feed_url: 'https://a/2.jpg' },
      { external_url: 'https://operator.example/cam' },
    ])).toEqual({ video: 1, source: 1, still: 2 });
    expect(countFeedKinds(undefined)).toEqual({ video: 0, source: 0, still: 0 });
  });
});

describe('shownFeedKinds', () => {
  it('treats a switch never set as on, and drops the ones switched off', () => {
    expect(shownFeedKinds({})).toEqual(['video', 'source', 'still']);
    expect(shownFeedKinds({ cctv_stills: false })).toEqual(['video', 'source']);
    expect(shownFeedKinds({ cctv_video: false, cctv_source: false, cctv_stills: false })).toEqual([]);
  });
});

describe('feedBadge', () => {
  it('never calls a still live', () => {
    expect(feedBadge({ feed_url: 'https://a/1.jpg' })).toBe('STILL · REFRESHES');
    expect(feedBadge({ stream_type: 'hls', stream_url: 'https://a/1.m3u8' })).toBe('LIVE VIDEO');
    expect(feedBadge({ stream_type: 'mp4', stream_url: 'https://a/c.mp4' })).toBe('VIDEO CLIP');
    expect(feedBadge({ feed_url: 'https://a/1.jpg' }, { snapshotWithLiveAtSource: true })).toBe('SNAPSHOT');
  });
});
