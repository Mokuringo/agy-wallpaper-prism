/**
 * Wallpaper Engine Web API Shim, Focus Guard & Live Scene HTML Builder (`runtime/web-shim.mjs`)
 *
 * Ports `dsh-plugin-wallpaper-engine`:
 * - Focus Guard (`window.__weFocusGuard`): Blocks `window.focus()` unconditionally and gates
 *   `HTMLElement.prototype.focus` / `SVGElement.prototype.focus` to a 1000ms trusted-gesture window
 *   so background `<iframe>` wallpapers never steal keyboard focus from code editors or chat inputs.
 * - Wallpaper Engine Web API Shim: `window.wallpaperRegisterAudioListener` (128-bin stereo spectrum),
 *   `window.wallpaperPropertyListener` (`applyUserProperties`, `applyGeneralProperties`, `setPaused`),
 *   `window.__weSeedProps`, `window.__weUpdateProps`, `window.__wePushPointer`, plus `postMessage`
 *   bridge (`source: 'agy-prism-stage'`) so cross-origin `127.0.0.1:<port>` iframes update live.
 * - Live Scene & Built-in Prism Aurora HTML generator for `/scene-live/<token>`.
 */

import { buildWebAudioWatchdogScript } from './web-audio-watchdog.mjs';

/** Escape JSON safely for inline `<script>` embedding (`</script>` -> `<\/script>`). */
export function safeInlineJson(value) {
  return JSON.stringify(value ?? {})
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Returns the inline script body (without `<script>` tags) for `window.__weFocusGuard`.
 */
export function buildFocusGuardScript() {
  return `(function () {
  try { window.__agyDomTranslatorInitialized = true; } catch (_) {}
  if (window.__weFocusGuard) return;
  var stats = { blocked: 0, elBlocked: 0, gestureIgnored: 0, lastGestureAt: -1e9 };
  Object.defineProperty(window, '__weFocusGuard', {
    value: stats,
    configurable: false,
    enumerable: false,
    writable: false
  });
  var nowFn = function () {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  };
  var recordTrustedGesture = function (ev) {
    if (ev && ev.isTrusted === true) {
      stats.lastGestureAt = nowFn();
    } else {
      stats.gestureIgnored += 1;
    }
  };
  ['pointerdown', 'mousedown', 'keydown', 'touchstart'].forEach(function (evtName) {
    window.addEventListener(evtName, recordTrustedGesture, true);
  });
  try {
    window.focus = function weFocusGuardNoop() {
      stats.blocked += 1;
    };
  } catch (_) {}
  var patchProtoFocus = function (Proto) {
    if (!Proto || typeof Proto.focus !== 'function' || Proto.focus.__weGuarded) return;
    var origFocus = Proto.focus;
    var guarded = function weGuardedElementFocus(options) {
      if ((nowFn() - stats.lastGestureAt) <= 1000) {
        return origFocus.call(this, options);
      }
      stats.elBlocked += 1;
    };
    guarded.__weGuarded = true;
    try { Proto.focus = guarded; } catch (_) {}
  };
  if (typeof HTMLElement !== 'undefined') patchProtoFocus(HTMLElement.prototype);
  if (typeof SVGElement !== 'undefined') patchProtoFocus(SVGElement.prototype);
})();`;
}

/**
 * Returns the inline script body (without `<script>` tags) for the Wallpaper Engine Web API shim.
 */
export function buildWebShimScript(seedProps = {}, options = {}) {
  const initialFps = Number.isFinite(Number(options.fps)) && Number(options.fps) > 0
    ? Math.min(120, Math.max(5, Math.round(Number(options.fps))))
    : 30;
  const initialPaused = Boolean(options.paused);
  const initialMuted = options.muted !== undefined ? Boolean(options.muted) : true;
  const initialVolume = options.volume != null && options.volume !== '' && Number.isFinite(Number(options.volume))
    ? Math.min(1, Math.max(0, Number(options.volume)))
    : 0.5;
  const manageMediaAudio = Boolean(options.manageMediaAudio);
  const serializedSeed = safeInlineJson(seedProps);

  return `(function () {
  if (window.__weShimInstalled) return;
  window.__weShimInstalled = true;

  var state = {
    props: ${serializedSeed},
    fps: ${initialFps},
    paused: ${initialPaused},
    muted: ${initialMuted},
    volume: ${initialVolume},
    occluded: false,
    audioCallbacks: [],
    audioTimer: null,
    externalAudio: null,
    externalAudioUntil: 0,
    listener: window.wallpaperPropertyListener || null
  };

  function clamp01(v) {
    var n = Number(v);
    return isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
  }

  var manageMediaAudio = ${manageMediaAudio};
  var trackedMediaRefs = [];
  var trackedMediaSet = typeof WeakSet === 'function' ? new WeakSet() : null;
  var hasWeakRef = typeof WeakRef === 'function';
  var mediaProto = typeof HTMLMediaElement !== 'undefined' ? HTMLMediaElement.prototype : null;
  var origVolDesc = mediaProto ? Object.getOwnPropertyDescriptor(mediaProto, 'volume') : null;
  var origMutedDesc = mediaProto ? Object.getOwnPropertyDescriptor(mediaProto, 'muted') : null;
  var origPlayFn = mediaProto && typeof mediaProto.play === 'function' ? mediaProto.play : null;

  function trackMediaEl(el) {
    if (!el || typeof el !== 'object') return;
    if (trackedMediaSet) {
      if (trackedMediaSet.has(el)) return;
      trackedMediaSet.add(el);
      if (hasWeakRef) {
        if (trackedMediaRefs.length >= 256) {
          var wIdx = 0;
          for (var k = 0; k < trackedMediaRefs.length; k++) {
            if (trackedMediaRefs[k] && trackedMediaRefs[k].deref()) trackedMediaRefs[wIdx++] = trackedMediaRefs[k];
          }
          trackedMediaRefs.length = wIdx;
        }
        trackedMediaRefs.push(new WeakRef(el));
      } else {
        if (trackedMediaRefs.length >= 256) trackedMediaRefs.shift();
        trackedMediaRefs.push(el);
      }
      return;
    }
    if (trackedMediaRefs.indexOf(el) !== -1) return;
    if (trackedMediaRefs.length >= 256) trackedMediaRefs.shift();
    trackedMediaRefs.push(el);
  }

  function applyMediaAudio(el) {
    if (!manageMediaAudio || !el || !origVolDesc || !origMutedDesc) return;
    try {
      trackMediaEl(el);
      var authorVol = el.__weAuthorVol !== undefined ? el.__weAuthorVol : origVolDesc.get.call(el);
      var authorMuted = el.__weAuthorMuted !== undefined ? el.__weAuthorMuted : origMutedDesc.get.call(el);
      el.__weAuthorVol = clamp01(authorVol);
      el.__weAuthorMuted = Boolean(authorMuted);
      var effMuted = Boolean(el.__weAuthorMuted || state.muted || state.volume <= 0.005);
      var effVol = clamp01(el.__weAuthorVol * state.volume);
      origVolDesc.set.call(el, effVol);
      origMutedDesc.set.call(el, effMuted);
    } catch (_) {}
  }

  function applyAllMediaAudio() {
    if (!manageMediaAudio) return;
    var writeIdx = 0;
    for (var j = 0; j < trackedMediaRefs.length; j++) {
      var ref = trackedMediaRefs[j];
      var el = hasWeakRef && ref && typeof ref.deref === 'function' ? ref.deref() : ref;
      if (!el) continue;
      trackedMediaRefs[writeIdx++] = ref;
      applyMediaAudio(el);
    }
    trackedMediaRefs.length = writeIdx;
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      var list = document.querySelectorAll('audio, video');
      for (var i = 0; i < list.length; i++) applyMediaAudio(list[i]);
    }
  }

  if (manageMediaAudio && mediaProto) {
    if (origVolDesc && origVolDesc.configurable && origMutedDesc && origMutedDesc.configurable) {
      try {
        Object.defineProperty(mediaProto, 'volume', {
          configurable: true,
          enumerable: true,
          get: function () {
            return this.__weAuthorVol !== undefined ? this.__weAuthorVol : origVolDesc.get.call(this);
          },
          set: function (v) {
            this.__weAuthorVol = clamp01(v);
            applyMediaAudio(this);
          }
        });
        Object.defineProperty(mediaProto, 'muted', {
          configurable: true,
          enumerable: true,
          get: function () {
            return this.__weAuthorMuted !== undefined ? this.__weAuthorMuted : origMutedDesc.get.call(this);
          },
          set: function (m) {
            this.__weAuthorMuted = Boolean(m);
            applyMediaAudio(this);
          }
        });
      } catch (_) {}
    }
    if (origPlayFn && !origPlayFn.__weAudioWrapped) {
      try {
        var wrappedPlay = function weAudioManagedPlay() {
          applyMediaAudio(this);
          return origPlayFn.apply(this, arguments);
        };
        wrappedPlay.__weAudioWrapped = true;
        mediaProto.play = wrappedPlay;
      } catch (_) {}
    }
    if (typeof document !== 'undefined') {
      var onMediaEvent = function (ev) {
        if (ev && ev.target && typeof HTMLMediaElement !== 'undefined' && ev.target instanceof HTMLMediaElement) {
          applyMediaAudio(ev.target);
        }
      };
      document.addEventListener('loadstart', onMediaEvent, true);
      document.addEventListener('play', onMediaEvent, true);
      document.addEventListener('DOMContentLoaded', applyAllMediaAudio, { once: true });
    }
  }

  function cloneProps(src) {
    var out = {};
    if (!src || typeof src !== 'object') return out;
    var keys = Object.keys(src);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = src[k];
      out[k] = (v && typeof v === 'object' && 'value' in v) ? { value: v.value } : { value: v };
    }
    return out;
  }

  state.props = cloneProps(state.props);

  function notifyListenerAll(listener) {
    if (!listener || typeof listener !== 'object') return;
    try {
      if (typeof listener.applyGeneralProperties === 'function') {
        listener.applyGeneralProperties({ fps: state.fps });
      }
    } catch (_) {}
    try {
      if (typeof listener.applyUserProperties === 'function' && Object.keys(state.props).length > 0) {
        listener.applyUserProperties(cloneProps(state.props));
      }
    } catch (_) {}
    try {
      if (typeof listener.setPaused === 'function') {
        listener.setPaused(Boolean(state.paused || state.occluded));
      }
    } catch (_) {}
  }

  try {
    Object.defineProperty(window, 'wallpaperPropertyListener', {
      configurable: true,
      enumerable: true,
      get: function () { return state.listener; },
      set: function (val) {
        state.listener = val;
        if (val) {
          if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () { notifyListenerAll(val); }, { once: true });
          } else {
            setTimeout(function () { notifyListenerAll(val); }, 0);
          }
        }
      }
    });
  } catch (_) {}

  if (state.listener) {
    setTimeout(function () { notifyListenerAll(state.listener); }, 0);
  }

  function stopAudioLoop() {
    if (state.audioTimer) {
      clearInterval(state.audioTimer);
      state.audioTimer = null;
    }
  }

  function ensureAudioLoop() {
    if (state.audioTimer || state.audioCallbacks.length === 0) return;
    if (state.paused || state.occluded || document.hidden) return;
    var bins = new Array(128);
    for (var i = 0; i < 128; i++) bins[i] = 0;
    var tickMs = Math.max(16, Math.round(1000 / Math.min(60, Math.max(10, state.fps || 30))));
    state.audioTimer = setInterval(function () {
      if (state.paused || state.occluded || document.hidden) {
        stopAudioLoop();
        return;
      }
      var now = Date.now();
      if (state.externalAudio && now < state.externalAudioUntil) {
        for (var j = 0; j < 128; j++) bins[j] = state.externalAudio[j] || 0;
      } else {
        var t = now * 0.0022;
        for (var b = 0; b < 64; b++) {
          var freqDecay = Math.exp(-b * 0.042);
          var wave = 0.5 + 0.35 * Math.sin(t + b * 0.24) + 0.15 * Math.cos(t * 1.7 - b * 0.11);
          var amp = Math.max(0, Math.min(1, wave * freqDecay * 0.28));
          bins[b] = amp;
          bins[b + 64] = amp * (0.94 + 0.06 * Math.sin(t * 0.8 + b));
        }
      }
      for (var c = 0; c < state.audioCallbacks.length; c++) {
        try { state.audioCallbacks[c](bins); } catch (_) {}
      }
    }, tickMs);
  }

  function syncAudioLoop() {
    if (state.paused || state.occluded || document.hidden || state.audioCallbacks.length === 0) {
      stopAudioLoop();
    } else {
      ensureAudioLoop();
    }
  }

  window.wallpaperRegisterAudioListener = function (cb) {
    if (typeof cb !== 'function') return;
    if (state.audioCallbacks.indexOf(cb) === -1) state.audioCallbacks.push(cb);
    syncAudioLoop();
  };

  if (typeof window.wallpaperRequestRandomFileForProperty !== 'function') {
    window.wallpaperRequestRandomFileForProperty = function (propName, cb) {
      if (typeof cb === 'function') {
        try { cb(propName, ''); } catch (_) {}
      }
    };
  }
  ['wallpaperRegisterMediaStatusListener', 'wallpaperRegisterMediaPropertiesListener', 'wallpaperRegisterMediaThumbnailListener', 'wallpaperRegisterMediaPlaybackListener', 'wallpaperRegisterMediaTimelineListener'].forEach(function (fnName) {
    if (typeof window[fnName] !== 'function') {
      window[fnName] = function () {};
    }
  });

  window.__weSeedProps = function (nextProps) {
    state.props = cloneProps(nextProps);
    if (state.listener && typeof state.listener.applyUserProperties === 'function') {
      try { state.listener.applyUserProperties(cloneProps(state.props)); } catch (_) {}
    }
  };

  window.__weUpdateProps = function (patch) {
    var norm = cloneProps(patch);
    var keys = Object.keys(norm);
    if (!keys.length) return;
    for (var i = 0; i < keys.length; i++) state.props[keys[i]] = norm[keys[i]];
    if (state.listener && typeof state.listener.applyUserProperties === 'function') {
      try { state.listener.applyUserProperties(norm); } catch (_) {}
    }
  };

  window.__weSetPaused = function (paused) {
    state.paused = Boolean(paused);
    syncAudioLoop();
    if (state.listener && typeof state.listener.setPaused === 'function') {
      try { state.listener.setPaused(Boolean(state.paused || state.occluded)); } catch (_) {}
    }
  };

  window.__weSetOcclusion = function (occluded) {
    state.occluded = Boolean(occluded);
    syncAudioLoop();
    if (state.listener && typeof state.listener.setPaused === 'function') {
      try { state.listener.setPaused(Boolean(state.paused || state.occluded)); } catch (_) {}
    }
  };

  window.__weSetFps = function (fps) {
    var n = Number(fps);
    if (!isFinite(n) || n <= 0) n = 30;
    state.fps = Math.min(120, Math.max(5, Math.round(n)));
    if (state.audioTimer) {
      stopAudioLoop();
      syncAudioLoop();
    }
    if (state.listener && typeof state.listener.applyGeneralProperties === 'function') {
      try { state.listener.applyGeneralProperties({ fps: state.fps }); } catch (_) {}
    }
  };

  document.addEventListener('visibilitychange', syncAudioLoop);
  window.addEventListener('pagehide', stopAudioLoop);

  window.__wePushAudio = function (arr) {
    if (!arr || typeof arr.length !== 'number') return;
    state.externalAudio = arr;
    state.externalAudioUntil = Date.now() + 500;
  };

  window.__wePushPointer = function (ev) {
    if (!ev || typeof ev !== 'object') return;
    var x = Number.isFinite(ev.x) ? ev.x : (Number.isFinite(ev.rx) ? ev.rx * window.innerWidth : 0);
    var y = Number.isFinite(ev.y) ? ev.y : (Number.isFinite(ev.ry) ? ev.ry * window.innerHeight : 0);
    var type = ev.type || 'mousemove';
    if ((type === 'mousedown' || type === 'pointerdown' || type === 'click') && window.__weFocusGuard) {
      window.__weFocusGuard.lastGestureAt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    }
    var target = document.elementFromPoint(x, y) || document.body || document.documentElement;
    if (!target) return;
    try {
      var init = { bubbles: true, cancelable: true, clientX: x, clientY: y, screenX: x, screenY: y, button: ev.button || 0 };
      if (typeof PointerEvent === 'function' && type.indexOf('pointer') === 0) {
        target.dispatchEvent(new PointerEvent(type, init));
      } else {
        target.dispatchEvent(new MouseEvent(type, init));
      }
    } catch (_) {}
  };

  window.weGetAudioConfig = function () {
    return { muted: state.muted, volume: state.volume };
  };

  window.__weSetAudioConfig = function (muted, volume) {
    if (typeof muted === 'boolean') state.muted = muted;
    if (typeof volume === 'number' && isFinite(volume)) state.volume = clamp01(volume);
    applyAllMediaAudio();
  };

  window.addEventListener('message', function (event) {
    var msg = event && event.data;
    if (!msg || msg.source !== 'agy-prism-stage') return;
    if (msg.type === 'props' && msg.props) window.__weUpdateProps(msg.props);
    else if (msg.type === 'seedProps' && msg.props) window.__weSeedProps(msg.props);
    else if (msg.type === 'pause') window.__weSetPaused(Boolean(msg.paused));
    else if (msg.type === 'occlusion') window.__weSetOcclusion(Boolean(msg.occluded));
    else if (msg.type === 'fps') window.__weSetFps(msg.fps);
    else if (msg.type === 'audioConfig') window.__weSetAudioConfig(msg.muted, msg.volume);
    else if (msg.type === 'we-lifecycle') {
      if (typeof msg.paused === 'boolean' && Boolean(msg.paused) !== state.paused) {
        window.__weSetPaused(msg.paused);
      }
      if (typeof msg.muted === 'boolean' || typeof msg.volume === 'number') {
        window.__weSetAudioConfig(msg.muted, msg.volume);
      }
    }
    else if (msg.type === 'pointer' && msg.pointer) window.__wePushPointer(msg.pointer);
    else if (msg.type === 'audio' && msg.bins) window.__wePushAudio(msg.bins);
  });
})();`;
}

/**
 * Injects `<base href>`, `window.__weFocusGuard`, and the Wallpaper Engine Web API shim
 * into an HTML wallpaper document before any author script runs.
 */
export function injectWebWallpaperHtml(
  rawHtml,
  { baseHref = '', seedProps = {}, fps = 30, paused = false, muted = true, volume = 0.5, manageMediaAudio = true } = {},
) {
  const html = typeof rawHtml === 'string' ? rawHtml : String(rawHtml ?? '');
  const hasBase = /<base\s/i.test(html);
  const hasViewport = /<meta\s[^>]*name\s*=\s*["']?viewport/i.test(html);
  const baseTag = baseHref && !hasBase ? `<base href="${escapeHtmlAttr(baseHref)}">` : '';
  const viewportTag = !hasViewport ? '<meta name="viewport" content="width=device-width,initial-scale=1">' : '';
  const injectedBlock = [
    baseTag,
    viewportTag,
    `<script data-agy-prism="focus-guard">${buildFocusGuardScript()}</script>`,
    `<script data-agy-prism="we-shim">${buildWebShimScript(seedProps, { fps, paused, muted, volume, manageMediaAudio })}</script>`,
    `<script data-agy-prism="audio-watchdog">${buildWebAudioWatchdogScript()}</script>`,
  ].filter(Boolean).join('\n');

  const headMatch = /<head(?:\s[^>]*)?>/i.exec(html);
  if (headMatch) {
    const idx = headMatch.index + headMatch[0].length;
    return `${html.slice(0, idx)}\n${injectedBlock}\n${html.slice(idx)}`;
  }

  const htmlMatch = /<html(?:\s[^>]*)?>/i.exec(html);
  if (htmlMatch) {
    const idx = htmlMatch.index + htmlMatch[0].length;
    return `${html.slice(0, idx)}\n<head>${injectedBlock}</head>\n${html.slice(idx)}`;
  }

  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8">${injectedBlock}</head><body>\n${html}\n</body></html>`;
}

/**
 * Generates an interactive live scene HTML document for `/scene-live/<token>`
 * (handles both extracted WE Scene wallpapers and the built-in Prism Aurora scene).
 */
export function buildLiveSceneHtml(item = {}, config = {}, { sceneVideoUrl = '', sceneImageUrl = '', sceneBundleUrl = '', thumbUrl = '', audioUrl = '' } = {}) {
  const onBattery = Boolean(config.onBattery);
  const baseFps = Math.max(10, Math.min(60, Number(config.sceneLiveFps) || 30));
  const fps = onBattery ? Math.min(15, baseFps) : baseFps;
  const paused = Boolean(config.paused);
  const muted = config.muted !== false;
  const volume = config.volume != null && config.volume !== '' && Number.isFinite(Number(config.volume))
    ? Math.min(1, Math.max(0, Number(config.volume)))
    : 0.5;
  const schemeColor = typeof item.schemeColor === 'string' && item.schemeColor ? item.schemeColor : '#669DF6';
  const payloadJson = safeInlineJson({
    id: item.id || 'scene',
    title: item.title || 'Prism Scene',
    isBuiltinAurora: item.id === 'builtin-prism-aurora',
    sceneVideoUrl,
    sceneImageUrl,
    sceneBundleUrl,
    thumbUrl,
    audioUrl,
    schemeColor,
    baseFps,
    fps,
    onBattery,
    paused,
    muted,
    volume,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtmlAttr(item.title || 'Prism Live Scene')}</title>
<script data-agy-prism="focus-guard">${buildFocusGuardScript()}</script>
<script data-agy-prism="we-shim">${buildWebShimScript(item.wireProps || {}, { fps: baseFps, paused })}</script>
<style>
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    overflow: hidden; background: #090a0f; user-select: none;
  }
  .agy-prism-scene-stage {
    position: fixed; inset: 0; width: 100%; height: 100%; overflow: hidden;
  }
  #stage-bg, #stage-gl, #stage-video, #stage-canvas {
    position: fixed; inset: 0; width: 100%; height: 100%;
    pointer-events: none;
  }
  #stage-bg {
    object-fit: cover; opacity: 0; transition: opacity 420ms ease;
    transform-origin: center center;
  }
  #stage-bg.ready { opacity: 1; }
  #stage-gl {
    opacity: 0; transition: opacity 320ms ease;
  }
  #stage-gl.ready { opacity: 1; }
  #stage-video {
    object-fit: cover; opacity: 0; transition: opacity 420ms ease;
  }
  #stage-video.ready { opacity: 1; }
</style>
</head>
<body translate="no" data-no-translate="true" data-ag-no-i18n="1">
<div class="agy-prism-scene-stage" translate="no" data-no-translate="true" data-ag-no-i18n="1">
<img id="stage-bg" alt="" decoding="async" />
<canvas id="stage-gl"></canvas>
<video id="stage-video" playsinline loop preload="auto"></video>
<canvas id="stage-canvas"></canvas>
<audio id="stage-audio" loop preload="auto"></audio>
</div>
<script>
(function () {
  var cfg = ${payloadJson};
  var canvas = document.getElementById('stage-canvas');
  var glCanvas = document.getElementById('stage-gl');
  var ctx = canvas.getContext('2d', { alpha: true });
  var bgImg = document.getElementById('stage-bg');
  var vid = document.getElementById('stage-video');
  var aud = document.getElementById('stage-audio');

  var initBaseFps = Math.max(10, Math.min(60, Number(cfg.baseFps || cfg.fps) || 30));
  var initOnBattery = Boolean(cfg.onBattery);
  var runtime = {
    paused: Boolean(cfg.paused),
    occluded: false,
    baseFps: initBaseFps,
    onBattery: initOnBattery,
    fps: initOnBattery ? Math.min(15, initBaseFps) : initBaseFps,
    frames: 0,
    lastFrameAt: 0,
    pointerX: 0.5,
    pointerY: 0.5,
    targetX: 0.5,
    targetY: 0.5,
    puppetWebgl: false
  };
  var rafId = 0;

  window.__wp = runtime;
  window.__wpStats = function () {
    return {
      frames: runtime.frames,
      fps: runtime.fps,
      onBattery: runtime.onBattery,
      paused: runtime.paused,
      occluded: runtime.occluded,
      puppetWebgl: runtime.puppetWebgl
    };
  };

  function shouldRender() {
    return !runtime.paused && !runtime.occluded && !document.hidden;
  }

  function releaseBgWillChange() {
    if (bgImg && bgImg.style.willChange && bgImg.style.willChange !== 'auto') {
      bgImg.style.willChange = 'auto';
    }
  }

  function stopRenderLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    releaseBgWillChange();
  }

  function startRenderLoop() {
    if (!rafId && shouldRender()) {
      rafId = requestAnimationFrame(render);
    }
  }

  function playVideoSafe() {
    if (!cfg.sceneVideoUrl || !shouldRender()) return;
    try {
      var p = vid.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () {
          if (!vid.muted) {
            vid.muted = true;
            var p2 = vid.play();
            if (p2 && typeof p2.catch === 'function') p2.catch(function () {});
          }
        });
      }
    } catch (_) {}
  }

  var primaryBgUrl = !cfg.isBuiltinAurora ? (cfg.sceneImageUrl || cfg.thumbUrl || '') : '';
  if (primaryBgUrl) {
    bgImg.onload = function () { bgImg.classList.add('ready'); };
    bgImg.onerror = function () {
      if (cfg.thumbUrl && bgImg.getAttribute('src') !== cfg.thumbUrl) {
        bgImg.src = cfg.thumbUrl;
      }
    };
    bgImg.src = primaryBgUrl;
  }

  if (cfg.sceneVideoUrl) {
    vid.muted = cfg.muted;
    vid.volume = cfg.volume;
    vid.oncanplay = function () {
      vid.classList.add('ready');
      playVideoSafe();
    };
    vid.src = cfg.sceneVideoUrl;
  }

  if (cfg.audioUrl) {
    aud.muted = cfg.muted;
    aud.volume = cfg.volume;
    aud.src = cfg.audioUrl;
    if (!cfg.muted && shouldRender()) {
      aud.play().catch(function () {});
    }
  }

  function resize() {
    var dprCap = runtime.onBattery ? 1.0 : 2.0;
    var dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    var cw = Math.max(1, Math.floor(window.innerWidth * dpr));
    var ch = Math.max(1, Math.floor(window.innerHeight * dpr));
    canvas.width = cw;
    canvas.height = ch;
    if (glCanvas) {
      glCanvas.width = cw;
      glCanvas.height = ch;
    }
  }

  function applyBatteryState(isOnBattery) {
    var next = Boolean(isOnBattery);
    runtime.onBattery = next;
    runtime.fps = next ? Math.min(15, runtime.baseFps) : runtime.baseFps;
    resize();
  }

  window.addEventListener('resize', resize);
  resize();

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function') {
      navigator.getBattery().then(function (bat) {
        if (!bat) return;
        var syncBat = function () { applyBatteryState(bat.charging === false); };
        syncBat();
        if (typeof bat.addEventListener === 'function') {
          bat.addEventListener('chargingchange', syncBat);
        }
      }).catch(function () {});
    }
  } catch (_) {}

  window.addEventListener('pointermove', function (e) {
    runtime.targetX = e.clientX / Math.max(1, window.innerWidth);
    runtime.targetY = e.clientY / Math.max(1, window.innerHeight);
  }, { passive: true });

  var motes = [];
  for (var i = 0; i < 42; i++) {
    motes.push({
      x: Math.random(),
      y: Math.random(),
      r: 0.8 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 0.00025,
      vy: -0.00015 - Math.random() * 0.00035,
      phase: Math.random() * Math.PI * 2
    });
  }

  function syncMediaPlayback() {
    var halt = !shouldRender();
    if (halt) stopRenderLoop();
    else startRenderLoop();
    if (cfg.sceneVideoUrl) {
      if (halt) vid.pause();
      else playVideoSafe();
    }
    if (cfg.audioUrl) {
      if (halt || aud.muted) aud.pause();
      else aud.play().catch(function () {});
    }
  }

  window.wallpaperPropertyListener = {
    applyGeneralProperties: function (p) {
      if (p && p.fps) {
        runtime.baseFps = Math.max(10, Math.min(60, Number(p.fps) || 30));
        runtime.fps = runtime.onBattery ? Math.min(15, runtime.baseFps) : runtime.baseFps;
      }
    },
    setPaused: function (p) {
      runtime.paused = Boolean(p);
      syncMediaPlayback();
    }
  };

  window.addEventListener('message', function (ev) {
    var msg = ev && ev.data;
    if (!msg || msg.source !== 'agy-prism-stage') return;
    if (msg.type === 'audioConfig') {
      var m = msg.muted !== false;
      var v = Math.min(1, Math.max(0, Number(msg.volume ?? 0.5)));
      vid.muted = m; vid.volume = v;
      aud.muted = m; aud.volume = v;
      syncMediaPlayback();
    } else if (msg.type === 'battery') {
      applyBatteryState(Boolean(msg.onBattery));
    }
  });

  document.addEventListener('visibilitychange', syncMediaPlayback);
  window.addEventListener('pagehide', stopRenderLoop);

  /* WebGL2 Puppet Skeletal Renderer (GPU Linear Blend Skinning via RGBA32F bone texture) */
  var puppetGl = null;
  function initPuppetWebGl(bundle) {
    if (!glCanvas || !bundle || !Array.isArray(bundle.layers) || bundle.layers.length === 0) return;
    var gl = glCanvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) return;

    var vsSrc = [
      '#version 300 es',
      'precision highp float;',
      'layout(location=0) in vec3 aPos;',
      'layout(location=1) in vec2 aUv;',
      'layout(location=2) in vec4 aBoneIdx;',
      'layout(location=3) in vec4 aBoneWt;',
      'uniform sampler2D uBoneTex;',
      'uniform int uUseSkin;',
      'uniform vec2 uOrigin;',
      'uniform vec2 uScale;',
      'uniform float uRotZ;',
      'uniform vec2 uOrtho;',
      'uniform vec2 uViewScale;',
      'uniform vec2 uParallax;',
      'out vec2 vUv;',
      'mat4 fetchBone(int b) {',
      '  int x = b * 4;',
      '  return mat4(',
      '    texelFetch(uBoneTex, ivec2(x, 0), 0),',
      '    texelFetch(uBoneTex, ivec2(x + 1, 0), 0),',
      '    texelFetch(uBoneTex, ivec2(x + 2, 0), 0),',
      '    texelFetch(uBoneTex, ivec2(x + 3, 0), 0)',
      '  );',
      '}',
      'void main() {',
      '  vec4 p = vec4(aPos, 1.0);',
      '  if (uUseSkin == 1) {',
      '    vec4 s = vec4(0.0);',
      '    if (aBoneWt.x > 0.0001) s += aBoneWt.x * (fetchBone(int(aBoneIdx.x)) * p);',
      '    if (aBoneWt.y > 0.0001) s += aBoneWt.y * (fetchBone(int(aBoneIdx.y)) * p);',
      '    if (aBoneWt.z > 0.0001) s += aBoneWt.z * (fetchBone(int(aBoneIdx.z)) * p);',
      '    if (aBoneWt.w > 0.0001) s += aBoneWt.w * (fetchBone(int(aBoneIdx.w)) * p);',
      '    p = vec4(s.xyz, 1.0);',
      '  }',
      '  vec2 lp = p.xy * uScale;',
      '  float c = cos(uRotZ), sn = sin(uRotZ);',
      '  vec2 wp = uOrigin + vec2(lp.x * c - lp.y * sn, lp.x * sn + lp.y * c) + uParallax;',
      '  vec2 ndc = (wp / uOrtho) * 2.0 - 1.0;',
      '  gl_Position = vec4(ndc * uViewScale, 0.0, 1.0);',
      '  vUv = aUv;',
      '}'
    ].join('\\n');

    var fsSrc = [
      '#version 300 es',
      'precision highp float;',
      'in vec2 vUv;',
      'uniform sampler2D uTex;',
      'uniform vec3 uColor;',
      'uniform float uAlpha;',
      'out vec4 fragColor;',
      'void main() {',
      '  vec4 t = texture(uTex, vUv);',
      '  float a = t.a * uAlpha;',
      '  if (a <= 0.002) discard;',
      '  fragColor = vec4(t.rgb * uColor, a);',
      '}'
    ].join('\\n');

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); return null; }
      return sh;
    }
    var vs = compile(gl.VERTEX_SHADER, vsSrc);
    var fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    var locs = {
      uBoneTex: gl.getUniformLocation(prog, 'uBoneTex'),
      uUseSkin: gl.getUniformLocation(prog, 'uUseSkin'),
      uOrigin: gl.getUniformLocation(prog, 'uOrigin'),
      uScale: gl.getUniformLocation(prog, 'uScale'),
      uRotZ: gl.getUniformLocation(prog, 'uRotZ'),
      uOrtho: gl.getUniformLocation(prog, 'uOrtho'),
      uViewScale: gl.getUniformLocation(prog, 'uViewScale'),
      uParallax: gl.getUniformLocation(prog, 'uParallax'),
      uTex: gl.getUniformLocation(prog, 'uTex'),
      uColor: gl.getUniformLocation(prog, 'uColor'),
      uAlpha: gl.getUniformLocation(prog, 'uAlpha')
    };

    var boneTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, boneTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var maxBones = 128;
    var boneTexData = new Float32Array(maxBones * 16);
    for (var ib = 0; ib < maxBones; ib++) {
      boneTexData[ib * 16] = 1; boneTexData[ib * 16 + 5] = 1;
      boneTexData[ib * 16 + 10] = 1; boneTexData[ib * 16 + 15] = 1;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, maxBones * 4, 1, 0, gl.RGBA, gl.FLOAT, boneTexData);

    function mul4(a, b, out) {
      var a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7],a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15];
      for (var c = 0; c < 4; c++) {
        var o = c * 4, b0 = b[o], b1 = b[o+1], b2 = b[o+2], b3 = b[o+3];
        out[o] = a00*b0+a10*b1+a20*b2+a30*b3;
        out[o+1] = a01*b0+a11*b1+a21*b2+a31*b3;
        out[o+2] = a02*b0+a12*b1+a22*b2+a32*b3;
        out[o+3] = a03*b0+a13*b1+a23*b2+a33*b3;
      }
      return out;
    }
    function mat4TRS(tx, ty, tz, rx, ry, rz, sx, sy, sz, out) {
      var cx = Math.cos(rx), sxr = Math.sin(rx), cy = Math.cos(ry), syr = Math.sin(ry), cz = Math.cos(rz), szr = Math.sin(rz);
      out[0]=(cz*cy)*sx; out[1]=(szr*cy)*sx; out[2]=(-syr)*sx; out[3]=0;
      out[4]=(cz*syr*sxr-szr*cx)*sy; out[5]=(szr*syr*sxr+cz*cx)*sy; out[6]=(cy*sxr)*sy; out[7]=0;
      out[8]=(cz*syr*cx+szr*sxr)*sz; out[9]=(szr*syr*cx-cz*sxr)*sz; out[10]=(cy*cx)*sz; out[11]=0;
      out[12]=tx; out[13]=ty; out[14]=tz; out[15]=1;
      return out;
    }

    var glTextures = new Array((bundle.textureUrls || []).length);
    var loadedTexCount = 0;
    var totalTexCount = glTextures.length;
    var stateObj = {
      ready: false,
      startAt: 0,
      render: function (nowMs) {
        if (!stateObj.ready) return;
        if (!stateObj.startAt) stateObj.startAt = nowMs;
        var elapsedSec = (nowMs - stateObj.startAt) * 0.001;
        gl.viewport(0, 0, glCanvas.width, glCanvas.height);
        var cc = bundle.clearColor || [0, 0, 0];
        gl.clearColor(cc[0] || 0, cc[1] || 0, cc[2] || 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);
        gl.enable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);

        var ow = bundle.orthoWidth || 1920, oh = bundle.orthoHeight || 1080;
        var viewAspect = glCanvas.width / Math.max(1, glCanvas.height);
        var sceneAspect = ow / Math.max(1, oh);
        var vsx = viewAspect >= sceneAspect ? 1.0 : (sceneAspect / viewAspect);
        var vsy = viewAspect >= sceneAspect ? (viewAspect / sceneAspect) : 1.0;
        var pxOff = (0.5 - runtime.pointerX) * (ow * 0.008);
        var pyOff = (runtime.pointerY - 0.5) * (oh * 0.008);

        gl.uniform2f(locs.uOrtho, ow, oh);
        gl.uniform2f(locs.uViewScale, vsx * 1.02, vsy * 1.02);
        gl.uniform2f(locs.uParallax, pxOff, pyOff);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, boneTex);
        gl.uniform1i(locs.uBoneTex, 1);
        gl.uniform1i(locs.uTex, 0);

        for (var li = 0; li < gpuLayers.length; li++) {
          var glL = gpuLayers[li];
          var tex = glTextures[glL.texIndex];
          if (!tex) continue;

          if (glL.blending === 'additive') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          else if (glL.blending === 'multiply') gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
          else if (glL.blending === 'screen') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
          else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.uniform2f(locs.uOrigin, glL.origin[0], glL.origin[1]);
          gl.uniform2f(locs.uScale, glL.scale[0], glL.scale[1]);
          gl.uniform1f(locs.uRotZ, glL.angles[2] || 0);
          gl.uniform3f(locs.uColor, glL.color[0], glL.color[1], glL.color[2]);
          gl.uniform1f(locs.uAlpha, glL.alpha);
          gl.bindVertexArray(glL.vao);

          if (glL.puppet) {
            var p = glL.puppet;
            var nBones = p.bones.length;
            if (nBones > 0) {
              for (var bi = 0; bi < nBones; bi++) {
                var bt = p.bones[bi].bindTRS;
                var dst = p.poseTRS[bi];
                dst.tx = bt.tx; dst.ty = bt.ty; dst.tz = bt.tz;
                dst.rx = bt.rx; dst.ry = bt.ry; dst.rz = bt.rz;
                dst.sx = bt.sx; dst.sy = bt.sy; dst.sz = bt.sz;
                dst.depth = p.bones[bi].baseDepth || 0;
              }
              for (var ai = 0; ai < p.orderedLayers.length; ai++) {
                var al = p.orderedLayers[ai];
                var anim = p.animById[al.animation] || (p.animations.length === 1 ? p.animations[0] : null);
                if (!anim || !anim.tracks || !anim.tracks.length) continue;
                var maxF = Math.max(0, (anim.numFrames || 1) - 1);
                var rawF = elapsedSec * (anim.fps || 30) * (al.rate || 1);
                var ff = 0;
                if (maxF > 0) {
                  if (anim.mode === 'single') ff = Math.min(maxF, rawF);
                  else if (anim.mode === 'mirror') { var sp = maxF * 2; var mm = ((rawF % sp) + sp) % sp; ff = mm <= maxF ? mm : sp - mm; }
                  else { var per = anim.numFrames || 1; ff = ((rawF % per) + per) % per; }
                }
                var f0 = Math.floor(ff), frac = ff - f0;
                var bl = Math.max(0, Math.min(1, al.blend == null ? 1 : al.blend));
                for (var ti = 0; ti < anim.tracks.length; ti++) {
                  var tr = anim.tracks[ti];
                  var bIdx = tr.boneIndex;
                  if (bIdx < 0 || bIdx >= nBones || !tr.frameCount) continue;
                  var i0 = Math.min(f0, tr.frameCount - 1), i1 = Math.min(f0 + 1, tr.frameCount - 1);
                  var fr = tr.frames, o0 = i0 * 10, o1 = i1 * 10;
                  var tx = fr[o0]+(fr[o1]-fr[o0])*frac, ty = fr[o0+1]+(fr[o1+1]-fr[o0+1])*frac, tz = fr[o0+2]+(fr[o1+2]-fr[o0+2])*frac;
                  var rx = fr[o0+3]+(fr[o1+3]-fr[o0+3])*frac, ry = fr[o0+4]+(fr[o1+4]-fr[o0+4])*frac, rz = fr[o0+5]+(fr[o1+5]-fr[o0+5])*frac;
                  var sx = fr[o0+6]+(fr[o1+6]-fr[o0+6])*frac, sy = fr[o0+7]+(fr[o1+7]-fr[o0+7])*frac, sz = fr[o0+8]+(fr[o1+8]-fr[o0+8])*frac;
                  var dOff = fr[o0+9]+(fr[o1+9]-fr[o0+9])*frac;
                  var pt = p.poseTRS[bIdx], bb = p.bones[bIdx].bindTRS;
                  if (al.additive) {
                    pt.tx += (tx - bb.tx) * bl; pt.ty += (ty - bb.ty) * bl; pt.tz += (tz - bb.tz) * bl;
                    pt.rx += (rx - bb.rx) * bl; pt.ry += (ry - bb.ry) * bl; pt.rz += (rz - bb.rz) * bl;
                    pt.sx *= 1 + ((sx / (bb.sx || 1)) - 1) * bl;
                    pt.sy *= 1 + ((sy / (bb.sy || 1)) - 1) * bl;
                    pt.sz *= 1 + ((sz / (bb.sz || 1)) - 1) * bl;
                    pt.depth += dOff * bl;
                  } else {
                    pt.tx += (tx - pt.tx) * bl; pt.ty += (ty - pt.ty) * bl; pt.tz += (tz - pt.tz) * bl;
                    pt.rx += (rx - pt.rx) * bl; pt.ry += (ry - pt.ry) * bl; pt.rz += (rz - pt.rz) * bl;
                    pt.sx += (sx - pt.sx) * bl; pt.sy += (sy - pt.sy) * bl; pt.sz += (sz - pt.sz) * bl;
                    pt.depth = (p.bones[bIdx].baseDepth || 0) + dOff * bl;
                  }
                }
              }
              var depthChanged = false;
              for (var bi2 = 0; bi2 < nBones; bi2++) {
                var pp = p.poseTRS[bi2];
                mat4TRS(pp.tx, pp.ty, pp.tz, pp.rx, pp.ry, pp.rz, pp.sx, pp.sy, pp.sz, p.localMats[bi2]);
                var par = p.bones[bi2].parent;
                if (par >= 0 && par < bi2) mul4(p.worldMats[par], p.localMats[bi2], p.worldMats[bi2]);
                else p.worldMats[bi2].set(p.localMats[bi2]);
                mul4(p.worldMats[bi2], p.invBinds[bi2], p.skinTmp);
                boneTexData.set(p.skinTmp, bi2 * 16);
                var effD = pp.depth + p.worldMats[bi2][14];
                if (Math.abs(effD - p.boneDepths[bi2]) > 1e-4) { p.boneDepths[bi2] = effD; depthChanged = true; }
              }
              gl.activeTexture(gl.TEXTURE1);
              gl.bindTexture(gl.TEXTURE_2D, boneTex);
              gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, Math.min(maxBones, nBones) * 4, 1, gl.RGBA, gl.FLOAT, boneTexData);
              if (depthChanged && p.triMeta.length > 1) {
                for (var tm = 0; tm < p.triMeta.length; tm++) {
                  var m = p.triMeta[tm];
                  m.d = (p.boneDepths[m.b0] + p.boneDepths[m.b1] + p.boneDepths[m.b2]) * 0.3333;
                }
                p.triMeta.sort(function (a, b) { return a.d !== b.d ? a.d - b.d : a.ord - b.ord; });
                for (var tm2 = 0; tm2 < p.triMeta.length; tm2++) {
                  var m2 = p.triMeta[tm2];
                  p.sortedIdx[tm2 * 3] = m2.i0; p.sortedIdx[tm2 * 3 + 1] = m2.i1; p.sortedIdx[tm2 * 3 + 2] = m2.i2;
                }
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, glL.ibo);
                gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, p.sortedIdx);
              }
              gl.uniform1i(locs.uUseSkin, 1);
            } else {
              gl.uniform1i(locs.uUseSkin, 0);
            }
            gl.drawElements(gl.TRIANGLES, glL.indexCount, gl.UNSIGNED_SHORT, 0);
          } else {
            gl.uniform1i(locs.uUseSkin, 0);
            gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
          }
        }
      }
    };

    var gpuLayers = [];
    for (var i = 0; i < bundle.layers.length; i++) {
      var L = bundle.layers[i];
      var vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      var ibo = gl.createBuffer();
      var idxCount = 6;
      var puppetState = null;

      if (L.puppet) {
        var mp = L.puppet;
        var posBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mp.positions), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        var uvBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mp.uvs), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
        var biBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, biBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mp.boneIndices), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
        var bwBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bwBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mp.boneWeights), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);

        var idxArr = new Uint16Array(mp.indices);
        idxCount = idxArr.length;
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxArr, gl.DYNAMIC_DRAW);

        var animById = {};
        for (var a = 0; a < (mp.animations || []).length; a++) animById[mp.animations[a].id] = mp.animations[a];
        var visAl = (mp.animationLayers || []).filter(function (x) { return x && x.visible !== false; });
        var orderedAl = visAl.filter(function (x) { return !x.additive; }).concat(visAl.filter(function (x) { return Boolean(x.additive); }));
        var nb = (mp.bones || []).length;
        var triCount = Math.floor(idxCount / 3);
        var triMeta = new Array(triCount);
        for (var tt = 0; tt < triCount; tt++) {
          var i0 = idxArr[tt * 3], i1 = idxArr[tt * 3 + 1], i2 = idxArr[tt * 3 + 2];
          triMeta[tt] = {
            i0: i0, i1: i1, i2: i2, ord: tt, d: 0,
            b0: nb ? Math.min(nb - 1, mp.boneIndices[i0 * 4]) : 0,
            b1: nb ? Math.min(nb - 1, mp.boneIndices[i1 * 4]) : 0,
            b2: nb ? Math.min(nb - 1, mp.boneIndices[i2 * 4]) : 0
          };
        }
        puppetState = {
          bones: mp.bones || [],
          animations: mp.animations || [],
          animById: animById,
          orderedLayers: orderedAl,
          poseTRS: (mp.bones || []).map(function () { return { tx:0,ty:0,tz:0,rx:0,ry:0,rz:0,sx:1,sy:1,sz:1,depth:0 }; }),
          localMats: (mp.bones || []).map(function () { return new Float32Array(16); }),
          worldMats: (mp.bones || []).map(function () { return new Float32Array(16); }),
          invBinds: (mp.bones || []).map(function (b) { return new Float32Array(b.invWorldBind); }),
          boneDepths: new Float32Array(Math.max(1, nb)),
          skinTmp: new Float32Array(16),
          triMeta: triMeta,
          sortedIdx: new Uint16Array(idxArr)
        };
      } else {
        var qw = (L.size && L.size[0] > 0) ? L.size[0] * 0.5 : (bundle.orthoWidth || 1920) * 0.5;
        var qh = (L.size && L.size[1] > 0) ? L.size[1] * 0.5 : (bundle.orthoHeight || 1080) * 0.5;
        var qPos = new Float32Array([-qw,-qh,0, qw,-qh,0, qw,qh,0, -qw,qh,0]);
        var qUv = new Float32Array([0,1, 1,1, 1,0, 0,0]);
        var qZero = new Float32Array(16);
        var qpBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qpBuf);
        gl.bufferData(gl.ARRAY_BUFFER, qPos, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        var quBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quBuf);
        gl.bufferData(gl.ARRAY_BUFFER, qUv, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
        var qiBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qiBuf);
        gl.bufferData(gl.ARRAY_BUFFER, qZero, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0,1,2, 0,2,3]), gl.STATIC_DRAW);
      }

      gpuLayers.push({
        texIndex: L.texIndex,
        blending: L.blending || 'translucent',
        alpha: L.alpha == null ? 1 : L.alpha,
        color: L.color || [1, 1, 1],
        origin: L.origin || [0, 0, 0],
        scale: L.scale || [1, 1, 1],
        angles: L.angles || [0, 0, 0],
        vao: vao,
        ibo: ibo,
        indexCount: idxCount,
        puppet: puppetState
      });
    }

    function markTexDone() {
      loadedTexCount += 1;
      if (loadedTexCount >= totalTexCount && !stateObj.ready) {
        stateObj.ready = true;
        runtime.puppetWebgl = true;
        glCanvas.classList.add('ready');
        releaseBgWillChange();
      }
    }

    (bundle.textureUrls || []).forEach(function (url, idx) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        var t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        glTextures[idx] = t;
        markTexDone();
      };
      img.onerror = markTexDone;
      img.src = url;
    });

    puppetGl = stateObj;
  }

  if (cfg.sceneBundleUrl && !cfg.sceneVideoUrl && typeof fetch === 'function') {
    fetch(cfg.sceneBundleUrl)
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (bundle) { if (bundle) initPuppetWebGl(bundle); })
      .catch(function () {});
  }

  function render(now) {
    rafId = 0;
    if (!shouldRender()) {
      releaseBgWillChange();
      return;
    }
    rafId = requestAnimationFrame(render);
    var minDelta = 1000 / runtime.fps;
    if (now - runtime.lastFrameAt < minDelta * 0.92) return;
    runtime.lastFrameAt = now;
    runtime.frames += 1;

    runtime.pointerX += (runtime.targetX - runtime.pointerX) * 0.05;
    runtime.pointerY += (runtime.targetY - runtime.pointerY) * 0.05;

    var w = canvas.width;
    var h = canvas.height;
    var t = now * 0.00035;
    ctx.clearRect(0, 0, w, h);

    if (puppetGl && puppetGl.ready) {
      puppetGl.render(now);
    } else if (cfg.isBuiltinAurora || (!cfg.sceneVideoUrl && !cfg.sceneImageUrl && !cfg.thumbUrl)) {
      var bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, '#090b12');
      bgGrad.addColorStop(0.52, '#101729');
      bgGrad.addColorStop(1, '#0b0e18');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      var ribbons = [
        { cx: 0.28 + Math.sin(t * 1.1) * 0.14, cy: 0.34 + Math.cos(t * 0.8) * 0.12, r: 0.56, c: 'rgba(102, 157, 246, 0.32)' },
        { cx: 0.72 + Math.cos(t * 0.9) * 0.14, cy: 0.42 + Math.sin(t * 1.2) * 0.12, r: 0.52, c: 'rgba(165, 138, 248, 0.26)' },
        { cx: 0.48 + Math.sin(t * 0.7 + 1.8) * 0.16, cy: 0.74 + Math.cos(t * 1.0) * 0.1, r: 0.50, c: 'rgba(80, 163, 123, 0.20)' }
      ];
      for (var rIdx = 0; rIdx < ribbons.length; rIdx++) {
        var rb = ribbons[rIdx];
        var gx = (rb.cx + (runtime.pointerX - 0.5) * 0.06) * w;
        var gy = (rb.cy + (runtime.pointerY - 0.5) * 0.06) * h;
        var rad = Math.max(w, h) * rb.r;
        var g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
        g.addColorStop(0, rb.c);
        g.addColorStop(1, 'rgba(9, 11, 18, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    } else if ((cfg.sceneImageUrl || cfg.thumbUrl) && !cfg.sceneVideoUrl) {
      if (bgImg && bgImg.style.willChange !== 'transform') bgImg.style.willChange = 'transform';
      var kbScale = 1.045 + Math.sin(t * 0.65) * 0.015;
      var tx = (0.5 - runtime.pointerX) * 14 + Math.cos(t * 0.5) * 6;
      var ty = (0.5 - runtime.pointerY) * 10 + Math.sin(t * 0.4) * 4;
      bgImg.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0) scale(' + kbScale.toFixed(4) + ')';
    }

    ctx.save();
    for (var m = 0; m < motes.length; m++) {
      var p = motes[m];
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < -0.04) { p.y = 1.04; p.x = Math.random(); }
      if (p.x < -0.04) p.x = 1.04;
      if (p.x > 1.04) p.x = -0.04;
      var alpha = 0.14 + 0.24 * (0.5 + 0.5 * Math.sin(now * 0.0016 + p.phase));
      ctx.fillStyle = 'rgba(215, 230, 255,' + alpha.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  startRenderLoop();
})();
</script>
</body>
</html>`;
}

/** Crisp SVG preview for the built-in Prism Aurora fallback wallpaper. */
export function buildBuiltinAuroraSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090B12"/>
      <stop offset="52%" stop-color="#11192E"/>
      <stop offset="100%" stop-color="#0B0E18"/>
    </linearGradient>
    <radialGradient id="orbA" cx="30%" cy="32%" r="55%">
      <stop offset="0%" stop-color="#669DF6" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="#669DF6" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orbB" cx="74%" cy="40%" r="50%">
      <stop offset="0%" stop-color="#A58AF8" stop-opacity="0.44"/>
      <stop offset="100%" stop-color="#A58AF8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orbC" cx="50%" cy="78%" r="48%">
      <stop offset="0%" stop-color="#50A37B" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#50A37B" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="640" height="360" fill="url(#bg)"/>
  <rect width="640" height="360" fill="url(#orbA)"/>
  <rect width="640" height="360" fill="url(#orbB)"/>
  <rect width="640" height="360" fill="url(#orbC)"/>
  <g fill="#E2ECFF" fill-opacity="0.35">
    <circle cx="118" cy="84" r="2"/><circle cx="264" cy="62" r="1.6"/>
    <circle cx="448" cy="96" r="2.2"/><circle cx="536" cy="182" r="1.8"/>
    <circle cx="192" cy="244" r="1.5"/><circle cx="382" cy="268" r="2"/>
  </g>
</svg>`;
}
