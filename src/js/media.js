import { all, reduced } from './dom.js';

export function mediaLoading() {
  const near = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      target.removeAttribute('data-deferred-background');
      if (target instanceof HTMLVideoElement) loadVideo(target);
    }
  }, { rootMargin: '1000px 0px' });

  function loadVideo(video) {
    if (!video.hasAttribute('data-deferred-video')) return;
    video.removeAttribute('data-deferred-video');
    video.preload = 'metadata';
    [video, ...all('source', video)].forEach(source => {
      if (!source.dataset.videoSrc) return;
      source.src = source.dataset.videoSrc;
      delete source.dataset.videoSrc;
    });
    video.load();
  }

  const visibleVideos = new Set();
  const playback = video => {
    if (visibleVideos.has(video) && !reduced.matches && !document.hidden) video.play().catch(() => {});
    else video.pause();
  };
  const visible = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) {
        loadVideo(target);
        visibleVideos.add(target);
      } else {
        visibleVideos.delete(target);
      }
      playback(target);
    }
  }, { threshold: 0.08 });

  all('[data-deferred-background]').forEach(element => near.observe(element));
  all('video[data-deferred-video]').forEach(video => {
    near.observe(video);
    visible.observe(video);
  });
  document.addEventListener('visibilitychange', () => visibleVideos.forEach(playback));
  reduced.addEventListener('change', () => visibleVideos.forEach(playback));
}
