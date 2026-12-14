export interface MediaSegment {
  start: number;
  end?: number;
  loop?: boolean;
}
/** Segment boundaries behave like a natural media ending; pause/stop do not fire ended. */
export function mountMediaSegment(media: HTMLMediaElement, segment?: MediaSegment) {
  if (!segment) return () => {};
  const abort = new AbortController();
  let ended = false;
  let synthetic: Event | undefined;
  const start = () =>
    Math.min(
      segment.start,
      Number.isFinite(media.duration) ? Math.max(0, media.duration - 0.01) : segment.start,
    );
  const end = () =>
    Math.min(segment.end ?? Infinity, Number.isFinite(media.duration) ? media.duration : Infinity);
  const seek = () => {
    if (media.currentTime < start() || media.currentTime >= end() - 0.01)
      media.currentTime = start();
  };
  media.addEventListener('loadedmetadata', seek, { signal: abort.signal });
  media.addEventListener(
    'play',
    () => {
      ended = false;
      seek();
    },
    { signal: abort.signal },
  );
  media.addEventListener(
    'timeupdate',
    () => {
      if (media.paused || ended || media.currentTime < end() - 0.02) return;
      if (segment.loop) {
        media.currentTime = start();
        return;
      }
      ended = true;
      media.pause();
      media.currentTime = end();
      synthetic = new Event('ended');
      media.dispatchEvent(synthetic);
      synthetic = undefined;
    },
    { signal: abort.signal },
  );
  media.addEventListener(
    'ended',
    (e) => {
      if (segment.loop) {
        e.stopImmediatePropagation();
        media.currentTime = start();
        void media.play().catch(() => {});
      } else if (ended && e !== synthetic) e.stopImmediatePropagation();
      else ended = true;
    },
    { capture: true, signal: abort.signal },
  );
  if (media.readyState >= 1) seek();
  return () => abort.abort();
}
