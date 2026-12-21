// Restarts only HTML audio tracks whose decoded playback timeline stalls in Web wallpapers.
const webAudioWatchdogScript = `
{
  const samples = new WeakMap();
  const stalls = new WeakMap();
  const attempts = new WeakMap();

  const isAudibleTrack = track => {
    const audioConfig = typeof window.weGetAudioConfig === 'function' ? window.weGetAudioConfig() : null;
    if (!audioConfig) return false;
    return !document.hidden && !audioConfig.muted && audioConfig.volume > 0.005 &&
      !track.paused && !track.muted && !track.ended &&
      track.volume > 0.005 && track.readyState >= 2 && !track.seeking;
  };

  const reloadTrack = track => {
    const resumeAt = Number(track.currentTime);
    const resumePlayback = () => {
      track.removeEventListener('loadedmetadata', resumePlayback);
      if (Number.isFinite(resumeAt) && resumeAt > 0) {
        try { track.currentTime = resumeAt; } catch (_) {}
      }
      const audioConfig = typeof window.weGetAudioConfig === 'function' ? window.weGetAudioConfig() : null;
      if (
        document.hidden ||
        !audioConfig ||
        audioConfig.muted ||
        audioConfig.volume <= 0.005 ||
        track.muted ||
        track.ended ||
        track.volume <= 0.005
      ) {
        return;
      }
      const playing = track.play();
      if (playing && playing.catch) playing.catch(() => {});
    };
    track.addEventListener('loadedmetadata', resumePlayback);
    track.load();
  };

  const sampleTrackTime = track => {
    const previous = samples.get(track);
    const current = Number(track.currentTime);
    if (!Number.isFinite(current)) return false;
    samples.set(track, current);
    if (previous === undefined || current > previous + 0.01) {
      stalls.set(track, 0);
      attempts.delete(track);
      return false;
    }
    const count = (stalls.get(track) || 0) + 1;
    stalls.set(track, count);
    return count >= 2;
  };

  const checkTrack = track => {
    if (!isAudibleTrack(track)) {
      samples.delete(track);
      stalls.delete(track);
      return;
    }
    if (!sampleTrackTime(track)) return;
    stalls.set(track, 0);
    const count = attempts.get(track) || 0;
    if (count >= 2) return;
    attempts.set(track, count + 1);
    reloadTrack(track);
  };

  const scanAudioTracks = () => {
    const tracks = document.querySelectorAll('audio');
    for (let index = 0; index < tracks.length; index += 1) checkTrack(tracks[index]);
  };

  setInterval(scanAudioTracks, 1500);
}
`;

export function buildWebAudioWatchdogScript() {
  return webAudioWatchdogScript;
}
