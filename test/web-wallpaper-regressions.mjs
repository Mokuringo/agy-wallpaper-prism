import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimeDir = path.join(root, 'src', 'engine', 'runtime');

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function makeStyle() {
  const props = new Map();
  return {
    opacity: '', transition: '', clipPath: '', transform: '', display: '', background: '', cssText: '',
    setProperty(key, value) { props.set(String(key), String(value)); },
    getPropertyValue(key) { return props.get(String(key)) || ''; },
    removeProperty(key) { props.delete(String(key)); },
  };
}

function changeClassName(node, name, enabled) {
  const names = new Set(String(node.className || '').split(/\s+/).filter(Boolean));
  if (enabled) names.add(name);
  if (!enabled) names.delete(name);
  node.className = [...names].join(' ');
}

function makeClassList(node) {
  return {
    contains: name => String(node.className || '').split(/\s+/).includes(name),
    add: (...names) => names.forEach(name => changeClassName(node, name, true)),
    remove: (...names) => names.forEach(name => changeClassName(node, name, false)),
  };
}

function isAttached(node, rootNode) {
  let current = node;
  while (current) {
    if (current === rootNode) return true;
    current = current.parentNode;
  }
  return false;
}

function setNodeSrc(node, value) {
  node.srcValue = value;
  const loads = node.tagName === 'IFRAME' && value && value !== 'about:blank';
  if (loads) queueMicrotask(() => node.dispatchEvent({ type: 'load' }));
}

function appendNode(parent, child) {
  if (child.parentNode) removeNode(child.parentNode, child);
  child.parentNode = parent;
  parent.children.push(child);
  return child;
}

function removeNode(parent, child) {
  if (!parent) return;
  const index = parent.children.indexOf(child);
  if (index >= 0) parent.children.splice(index, 1);
  child.parentNode = null;
}

function insertNode(parent, child, ref) {
  if (child.parentNode) removeNode(child.parentNode, child);
  child.parentNode = parent;
  const index = ref ? parent.children.indexOf(ref) : -1;
  parent.children.splice(index >= 0 ? index : parent.children.length, 0, child);
  return child;
}

function containsNode(node, target) {
  if (node === target) return true;
  return node.children.some(child => containsNode(child, target));
}

function setNodeAttribute(node, key, value) {
  const text = String(value);
  node.attrs.set(key, text);
  if (key === 'id') node.id = text;
  if (key === 'class') node.className = text;
}

function removeNodeAttribute(node, key) {
  node.attrs.delete(key);
  if (key === 'src') node.srcValue = '';
}

function matchesSelector(node, selector) {
  if (selector.startsWith('#')) return node.id === selector.slice(1);
  if (selector.startsWith('.')) return node.classList.contains(selector.slice(1));
  return node.tagName === selector.toUpperCase();
}

function collectMatches(node, selector, out) {
  for (const child of node.children) {
    if (matchesSelector(child, selector)) out.push(child);
    collectMatches(child, selector, out);
  }
  return out;
}

function queryAll(node, rawSelector) {
  const selectors = String(rawSelector || '').split(',').map(part => part.trim()).filter(Boolean);
  const out = [];
  for (const selector of selectors) collectMatches(node, selector, out);
  return out;
}

function addNodeListener(node, type, fn, options = {}) {
  const list = node.listeners.get(type) || [];
  list.push({ fn, once: Boolean(options.once) });
  node.listeners.set(type, list);
}

function removeNodeListener(node, type, fn) {
  const list = node.listeners.get(type) || [];
  node.listeners.set(type, list.filter(item => item.fn !== fn));
}

function dispatchNodeEvent(node, event) {
  const list = node.listeners.get(event.type) || [];
  for (const item of list.slice()) {
    if (item.once) removeNodeListener(node, event.type, item.fn);
    item.fn.call(node, event);
  }
  return true;
}

function attachNodeDomMethods(node) {
  node.appendChild = child => appendNode(node, child);
  node.insertBefore = (child, ref) => insertNode(node, child, ref);
  node.removeChild = child => removeNode(node, child);
  node.remove = () => removeNode(node.parentNode, node);
  node.contains = target => containsNode(node, target);
  node.setAttribute = (key, value) => setNodeAttribute(node, key, value);
  node.getAttribute = key => (node.attrs.has(key) ? node.attrs.get(key) : null);
  node.hasAttribute = key => node.attrs.has(key);
  node.removeAttribute = key => removeNodeAttribute(node, key);
  node.querySelector = selector => queryAll(node, selector)[0] || null;
  node.querySelectorAll = selector => queryAll(node, selector);
  return node;
}

function attachNodeEventMethods(node) {
  node.addEventListener = (type, fn, options) => addNodeListener(node, type, fn, options);
  node.removeEventListener = (type, fn) => removeNodeListener(node, type, fn);
  node.dispatchEvent = event => dispatchNodeEvent(node, event);
  node.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 });
  return node;
}

function makeNode(tag, getRoot) {
  const el = {
    tagName: String(tag).toUpperCase(), id: '', className: '', textContent: '', style: makeStyle(),
    children: [], parentNode: null, attrs: new Map(), listeners: new Map(), srcValue: '',
  };
  Object.defineProperty(el, 'isConnected', { get: () => isAttached(el, getRoot()) });
  Object.defineProperty(el, 'src', { configurable: true, get: () => el.srcValue, set: value => setNodeSrc(el, String(value || '')) });
  el.classList = makeClassList(el);
  if (el.tagName === 'IFRAME') {
    el.messages = [];
    el.contentWindow = { postMessage(message) { el.messages.push(message); } };
  }
  return attachNodeEventMethods(attachNodeDomMethods(el));
}

function makeDomKit() {
  const kit = { nodes: [] };
  kit.root = makeNode('html', () => kit.root);
  kit.head = makeNode('head', () => kit.root);
  kit.body = makeNode('body', () => kit.root);
  kit.root.appendChild(kit.head);
  kit.root.appendChild(kit.body);
  return kit;
}

function makeDocument(kit) {
  const doc = {
    hidden: false, readyState: 'complete',
    documentElement: kit.root, head: kit.head, body: kit.body,
    createElement(tag) { const node = makeNode(tag, () => kit.root); kit.nodes.push(node); return node; },
    getElementById(id) { return queryAll(kit.root, `#${id}`)[0] || null; },
    querySelector(selector) { return queryAll(kit.root, selector)[0] || null; },
    querySelectorAll(selector) { return queryAll(kit.root, selector); },
    addEventListener() {}, removeEventListener() {}, createTextNode() { return {}; },
  };
  return doc;
}

function makeHostWindow(doc) {
  const win = {
    document: doc, location: { protocol: 'https:', href: 'https://127.0.0.1:9443/' },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, navigator: {},
    fetch: () => Promise.resolve({ ok: true, status: 200 }),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ backgroundColor: 'rgb(7,7,8)', getPropertyValue: () => '' }),
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
    addEventListener() {}, removeEventListener() {}, AbortController, URL,
  };
  win.window = win; win.top = win;
  return win;
}

function bootHost() {
  const kit = makeDomKit();
  const doc = makeDocument(kit);
  const win = makeHostWindow(doc);
  const source = fs.readFileSync(path.join(root, 'src', 'host', 'wallpaper-inject.js'), 'utf8');
  const scope = { window: win, document: doc, location: win.location, getComputedStyle: win.getComputedStyle, setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame: win.cancelAnimationFrame, AbortController, console };
  vm.runInContext(source, vm.createContext(scope), { filename: 'wallpaper-inject-regression.js' });
  return { win, doc, iframes: () => kit.nodes.filter(node => node.tagName === 'IFRAME') };
}

function makeWebItem(id, volume) {
  return {
    id, kind: 'web',
    webUrl: `http://127.0.0.1:9443/web/${id}/index.html`,
    pluginWebUrl: `plugin://prism-check/media-proxy/web/${id}/index.html`,
    properties: [{ name: 'bgm_volume', value: volume }, { name: 'bgm_enabled', value: true }],
  };
}

function makeWebPayload(item, userProps, stateRev) {
  return {
    skinEnabled: true, stateRev, mediaOrigin: 'https://127.0.0.1:9443',
    config: { skinEnabled: true, switchTransition: 'cut', muted: false, volume: 0.45, userProps },
    activeItem: item,
  };
}

async function applyWeb(host, stateRev, item, userProps) {
  host.win.__agyPrism.applyPayload(makeWebPayload(item, userProps, stateRev));
  await sleep(40);
  return host.iframes();
}

function lastAudioConfig(frame) {
  const list = frame.messages.filter(message => message.type === 'audioConfig');
  return list[list.length - 1] || null;
}

function propMessagesOf(frame) {
  return frame.messages.filter(message => message.type === 'props');
}

async function checkLivePropDelivery() {
  const host = bootHost();
  const userProps = { 'web-a': { bgm_volume: 29 }, 'web-b': { bgm_volume: 16 } };
  await applyWeb(host, 2, makeWebItem('web-a', 29), userProps);
  await applyWeb(host, 3, makeWebItem('web-a', 39), { ...userProps, 'web-a': { bgm_volume: 39 } });
  const frames = host.iframes();
  assert.equal(frames.length, 1, 'property save must not remount the active Web iframe');
  assert.equal(JSON.stringify(propMessagesOf(frames[0])), JSON.stringify([{ source: 'agy-prism-stage', type: 'props', props: { bgm_volume: { value: 39 } } }]));
  await applyWeb(host, 4, makeWebItem('web-a', 39), { ...userProps, 'web-a': { bgm_volume: 39 } });
  assert.equal(propMessagesOf(host.iframes()[0]).length, 1, 'unchanged props must not be re-sent');
  await applyWeb(host, 5, makeWebItem('web-b', 16), { ...userProps, 'web-b': { bgm_volume: 17 } });
  assert.equal(host.iframes().length, 2, 'switching wallpaper must still mount a new iframe');
}

async function checkPendingPropDelivery() {
  const host = bootHost();
  const item = makeWebItem('web-a', 29);
  host.win.__agyPrism.applyPayload(makeWebPayload(item, { 'web-a': { bgm_volume: 29 } }, 2));
  item.properties[0].value = 39;
  host.win.__agyPrism.applyPayload(makeWebPayload(item, { 'web-a': { bgm_volume: 39 } }, 3));
  await sleep(40);
  const sent = propMessagesOf(host.iframes()[0]).map(message => message.props);
  const expected = [{ bgm_volume: { value: 39 }, bgm_enabled: { value: true } }];
  assert.equal(JSON.stringify(sent), JSON.stringify(expected), 'pending props must flush after iframe load');
  host.win.__agyPrism.destroy();
}

function makeShimEnv() {
  const captured = [];
  const winListeners = [];
  const pageDocument = { readyState: 'complete', hidden: false, querySelectorAll: () => [], addEventListener() {} };
  const win = {
    document: pageDocument,
    wallpaperPropertyListener: { applyUserProperties: patch => captured.push(patch), setPaused() {} },
    addEventListener(type, fn) { if (type === 'message') winListeners.push(fn); },
  };
  const scope = { window: win, document: pageDocument, setTimeout: fn => fn(), clearTimeout() {}, setInterval, clearInterval, console };
  return { captured, winListeners, scope };
}

async function checkShimPropsMessage() {
  const code = await import(pathToFileURL(path.join(runtimeDir, 'web-shim.mjs')).href);
  const env = makeShimEnv();
  vm.runInNewContext(code.buildWebShimScript({}, { manageMediaAudio: false }), env.scope);
  for (const fn of env.winListeners) {
    fn({ data: { source: 'agy-prism-stage', type: 'props', props: { bgm_volume: { value: 39 } } } });
  }
  assert.equal(JSON.stringify(env.captured[env.captured.length - 1]), JSON.stringify({ bgm_volume: { value: 39 } }));
}

function makeFakeMediaClass() {
  return class FakeMedia {
    constructor(inDom = false) { this._vol = 1; this._muted = false; this._inDom = inDom; this._plays = 0; }
    get volume() { return this._vol; }
    set volume(value) { this._vol = value; }
    get muted() { return this._muted; }
    set muted(value) { this._muted = value; }
    play() { this._plays += 1; return Promise.resolve(); }
  };
}

function makeAudioDocument(domMedia) {
  const docListeners = new Map();
  return {
    readyState: 'complete', hidden: false, docListeners,
    querySelectorAll: selector => (selector.includes('audio') ? domMedia.slice() : []),
    addEventListener(type, fn) { docListeners.set(type, [...(docListeners.get(type) || []), fn]); },
  };
}

function makeAudioWindow(doc, FakeMedia) {
  const winListeners = new Map();
  const win = {
    innerWidth: 1280, innerHeight: 720, document: doc, HTMLMediaElement: FakeMedia,
    addEventListener(type, fn) { winListeners.set(type, [...(winListeners.get(type) || []), fn]); },
  };
  win.window = win;
  const send = data => { for (const fn of winListeners.get('message') || []) fn({ data }); };
  return { win, send };
}

function makeAudioEnv() {
  const FakeMedia = makeFakeMediaClass();
  const domMedia = [];
  const doc = makeAudioDocument(domMedia);
  const { win, send } = makeAudioWindow(doc, FakeMedia);
  return { FakeMedia, domMedia, win, doc, send };
}

async function checkAudioControlBehavior() {
  const code = await import(pathToFileURL(path.join(runtimeDir, 'web-shim.mjs')).href);
  const env = makeAudioEnv();
  const script = code.buildWebShimScript({}, { fps: 30, paused: false, muted: true, volume: 0.4, manageMediaAudio: true });
  vm.runInNewContext(script, {
    window: env.win, document: env.doc, HTMLMediaElement: env.FakeMedia,
    setTimeout, clearTimeout, setInterval, clearInterval, WeakSet, WeakRef, console,
  });
  const pauseCalls = [];
  env.win.wallpaperPropertyListener = { setPaused: value => pauseCalls.push(Boolean(value)) };
  checkManagedAudioVolumes(env);
  checkLifecyclePause(env, pauseCalls);
  checkMasterAudioState(env);
}

function checkMasterAudioState(env) {
  const state = env.win.weGetAudioConfig();
  assert.equal(state.muted, true);
  assert.equal(state.volume, 0);
}

function addDomAudio(env, volume, muted) {
  const audio = new env.FakeMedia(true);
  env.domMedia.push(audio);
  audio.volume = volume;
  audio.muted = muted;
  return audio;
}

function checkManagedAudioVolumes(env) {
  const domAudio = addDomAudio(env, 0.8, false);
  assert.equal(domAudio.volume, 0.8);
  assert.ok(Math.abs(domAudio._vol - 0.32) < 1e-6);
  assert.equal(domAudio._muted, true);
  const authorMuted = addDomAudio(env, 0.9, true);
  env.send({ source: 'agy-prism-stage', type: 'audioConfig', muted: false, volume: 0.5 });
  assert.ok(Math.abs(domAudio._vol - 0.4) < 1e-6);
  assert.equal(domAudio._muted, false);
  assert.equal(authorMuted._muted, true);
  env.domAudio = domAudio;
}

function checkLifecyclePause(env, pauseCalls) {
  pauseCalls.length = 0;
  env.send({ source: 'agy-prism-stage', type: 'we-lifecycle', paused: true, muted: true, volume: 0 });
  assert.deepEqual(pauseCalls, [true]);
  assert.equal(env.domAudio._muted, true);
  assert.equal(env.domAudio._vol, 0);
}

async function checkInjectedAudioOptions() {
  const code = await import(pathToFileURL(path.join(runtimeDir, 'web-shim.mjs')).href);
  const html = code.injectWebWallpaperHtml('<html><head></head><body></body></html>', {
    muted: false, volume: 0.35, manageMediaAudio: true,
  });
  assert.ok(html.includes('muted: false,'));
  assert.ok(html.includes('volume: 0.35,'));
  assert.ok(html.includes('var manageMediaAudio = true;'));
}

function applyIntroPayload(host, item, introItem, userProps) {
  const payload = makeWebPayload(item, userProps, 2);
  payload.config = { ...payload.config, introEnabled: true, introDurationSec: 5, introMuted: true };
  payload.introItem = introItem;
  host.win.__agyPrism.applyPayload(payload);
}

async function checkIntroItemChangeKeepsMuted(host, userProps) {
  applyIntroPayload(host, makeWebItem('web-a', 29), null, userProps);
  await sleep(20);
  const frame = host.doc.getElementById('agy-prism-stage').querySelector('iframe');
  assert.equal(lastAudioConfig(frame).muted, true, 'actual Web overlay lifetime must keep background silent');
}

function dismissIntroAndCheckAudio(host, activeFrame) {
  host.win.__agyPrism.dismissIntro(true);
  const stage = host.doc.getElementById('agy-prism-stage');
  assert.equal(stage.querySelector('iframe'), activeFrame, 'intro dismissal must not remount active Web frame');
  assert.equal(lastAudioConfig(stage.querySelector('iframe')).muted, false, 'background audio must resume after intro dismissal');
}

async function checkIntroPreloadsMutedActiveWebFrame() {
  const host = bootHost();
  const userProps = { 'web-a': { bgm_volume: 29 } };
  applyIntroPayload(host, makeWebItem('web-a', 29), makeWebItem('intro-web', 50), userProps);
  await sleep(60);
  const stage = host.doc.getElementById('agy-prism-stage');
  assert.equal(stage.querySelectorAll('iframe').length, 1, 'background Web frame must be preloaded before intro dismissal');
  assert.equal(lastAudioConfig(stage.querySelector('iframe')).muted, true, 'preloaded background audio must be silent during intro');
  const activeFrame = stage.querySelector('iframe');
  await checkIntroItemChangeKeepsMuted(host, userProps);
  dismissIntroAndCheckAudio(host, activeFrame);
  host.win.__agyPrism.destroy();
}

async function checkSceneLiveIntroMutesActiveWeb() {
  const host = bootHost();
  const introItem = { id: 'intro-scene', kind: 'scene', sceneMode: 'live', sceneLiveUrl: 'http://127.0.0.1:9443/scene-live/intro', pluginSceneLiveUrl: 'plugin://prism/intro-scene' };
  applyIntroPayload(host, makeWebItem('web-a', 29), introItem, { 'web-a': { bgm_volume: 29 } });
  await sleep(60);
  const stage = host.doc.getElementById('agy-prism-stage');
  assert.equal(lastAudioConfig(stage.querySelector('iframe')).muted, true, 'scene-live iframe must hold Web audio during intro');
  host.win.__agyPrism.destroy();
}

function makeStalledAudio() {
  const listeners = new Map();
  return {
    currentTime: 12, readyState: 4, paused: false, muted: false, volume: 0.5,
    loadCalls: 0, playCalls: 0, listeners,
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
    play() { this.playCalls += 1; return Promise.resolve(); },
    load() { this.loadCalls += 1; this.currentTime = 0; listeners.get('loadedmetadata')?.(); },
  };
}

async function makeWatchdogTick(track, audioConfig) {
  const { buildWebAudioWatchdogScript } = await import(pathToFileURL(path.join(runtimeDir, 'web-audio-watchdog.mjs')).href);
  const env = {
    document: { hidden: false, querySelectorAll: () => [track] },
    window: { weGetAudioConfig: () => audioConfig },
  };
  let tick = () => {};
  env.setInterval = fn => { tick = fn; };
  vm.runInNewContext(buildWebAudioWatchdogScript(), env);
  return tick;
}

async function checkStalledAudioRecovery() {
  const track = makeStalledAudio();
  const tick = await makeWatchdogTick(track, { muted: false, volume: 0.45 });
  tick(); tick();
  assert.equal(track.loadCalls, 0);
  tick();
  assert.equal(track.loadCalls, 1);
  assert.equal(track.playCalls, 1);
  assert.equal(track.currentTime, 12);
}

async function checkWatchdogSkipsHostSilence() {
  const hostMutedTrack = makeStalledAudio();
  const mutedTick = await makeWatchdogTick(hostMutedTrack, { muted: true, volume: 0.45 });
  mutedTick(); mutedTick(); mutedTick();
  assert.equal(hostMutedTrack.loadCalls, 0, 'host-muted audio must never be reloaded');
  const zeroVolumeTrack = makeStalledAudio();
  const volumeTick = await makeWatchdogTick(zeroVolumeTrack, { muted: false, volume: 0 });
  volumeTick(); volumeTick(); volumeTick();
  assert.equal(zeroVolumeTrack.loadCalls, 0, 'zero host volume must not trigger audio recovery');
}

async function applyMutedWeb(host, muted) {
  const payload = makeWebPayload(makeWebItem('web-a', 29), { 'web-a': { bgm_volume: 29 } }, 3);
  payload.config = { ...payload.config, muted };
  host.win.__agyPrism.applyPayload(payload);
  await sleep(60);
  return host.iframes()[0];
}

async function checkWebAudioRouting() {
  const audibleHost = bootHost();
  assert.ok((await applyMutedWeb(audibleHost, false)).src.startsWith('http://127.0.0.1'), 'audible Web frame should avoid stalled plugin audio stream');
  audibleHost.win.__agyPrism.destroy();
  const mutedHost = bootHost();
  assert.ok((await applyMutedWeb(mutedHost, true)).src.startsWith('plugin://'), 'muted Web frame should retain plugin proxy behavior');
  mutedHost.win.__agyPrism.destroy();
}

function checkApplyDrawerRefresh() {
  const source = fs.readFileSync(path.join(root, 'src', 'studio-ui', 'app.mjs'), 'utf8');
  const start = source.indexOf("case 'apply-wallpaper':");
  assert.ok(start >= 0, 'apply-wallpaper action is missing');
  const block = source.slice(start);
  const closeAt = block.indexOf('store.drawer = null;');
  const renderAt = block.indexOf('renderActiveSurface();');
  const applyAt = block.indexOf('await applyWallpaperById(id);');
  assert.ok(closeAt >= 0 && closeAt < renderAt && renderAt < applyAt, 'drawer must render closed before async apply');
}

const checks = [
  ['live property update uses web-shim props message without remount', checkLivePropDelivery],
  ['pending Web props flush once after the active iframe loads', checkPendingPropDelivery],
  ['web-shim applies props messages to wallpaperPropertyListener', checkShimPropsMessage],
  ['web-shim applies master audio config and preserves author mute', checkAudioControlBehavior],
  ['web html injects muted/volume/manageMediaAudio options', checkInjectedAudioOptions],
  ['active Web iframe preloads muted during intro and resumes', checkIntroPreloadsMutedActiveWebFrame],
  ['scene-live intro also silences the active Web audio', checkSceneLiveIntroMutesActiveWeb],
  ['audible Web uses loopback HTTP while muted keeps plugin proxy', checkWebAudioRouting],
  ['stalled audible HTML audio reloads and resumes position', checkStalledAudioRecovery],
  ['audio watchdog honors host mute and zero volume', checkWatchdogSkipsHostSilence],
  ['Apply closes the property drawer before the async apply request', checkApplyDrawerRefresh],
];

for (const [label, runCheck] of checks) {
  try {
    await runCheck();
    console.log(`[PASS] ${label}`);
  } catch (error) {
    console.error(`[FAIL] ${label}: ${error.stack || error.message}`);
    process.exitCode = 1;
  }
}
