import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { createWallpaperPrismEngine } from '../src/engine/index.mjs';
import {
  computeScenePropsHash,
  evaluateSceneVisible,
  extractSceneVideoPayload,
  inspectSceneContainer,
  resolveSceneActiveCacheNames,
} from '../src/engine/pkg-scene.mjs';
import { buildWebAudioWatchdogScript } from '../src/engine/runtime/web-audio-watchdog.mjs';

function makePkgBuffer(entries) {
  const magic = Buffer.from('PKGV0002', 'ascii');
  const headerChunks = [Buffer.alloc(4)];
  headerChunks[0].writeUInt32LE(magic.length, 0);
  headerChunks.push(magic);
  const countBuf = Buffer.alloc(4);
  countBuf.writeUInt32LE(entries.length, 0);
  headerChunks.push(countBuf);

  let offset = 0;
  const dataChunks = [];
  for (const item of entries) {
    const pathBuf = Buffer.from(item.path, 'utf8');
    const pathLen = Buffer.alloc(4);
    pathLen.writeUInt32LE(pathBuf.length, 0);
    const meta = Buffer.alloc(8);
    meta.writeUInt32LE(offset, 0);
    meta.writeUInt32LE(item.data.length, 4);
    headerChunks.push(pathLen, pathBuf, meta);
    dataChunks.push(item.data);
    offset += item.data.length;
  }
  return Buffer.concat([...headerChunks, ...dataChunks]);
}

function i32(v) {
  const b = Buffer.alloc(4);
  b.writeInt32LE(v, 0);
  return b;
}

function makeTexVideo(tagByte, payloadSize) {
  const mp4 = Buffer.alloc(payloadSize, tagByte);
  Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]).copy(mp4, 0);
  return Buffer.concat([
    Buffer.from('TEXV0005\0', 'ascii'),
    Buffer.from('TEXI0001\0', 'ascii'),
    i32(0),      // format
    i32(0x20),   // flags (video)
    i32(1920),   // texWidth
    i32(1080),   // texHeight
    i32(1920),   // imgWidth
    i32(1080),   // imgHeight
    i32(0),      // unk
    Buffer.from('TEXB0004\0', 'ascii'),
    i32(1),      // imageCount
    i32(-1),     // freeImageFormat
    i32(1),      // isVideoMp4
    i32(1),      // mipCount
    i32(1920),   // mipW
    i32(1080),   // mipH
    i32(0),      // isLz4Compressed
    i32(0),      // decompressedSize
    i32(mp4.length),
    mp4,
  ]);
}

async function runTests() {
  let passed = 0;
  async function test(name, fn) {
    await fn();
    passed += 1;
    console.log(`[PASS] ${name}`);
  }

  await test('evaluateSceneVisible supports visible.user object condition, boolean binding and static fallback', () => {
    const condVis = { user: { name: 'scene_variant', condition: '0' }, value: true };
    assert.equal(evaluateSceneVisible(condVis, { scene_variant: '0' }), true);
    assert.equal(evaluateSceneVisible(condVis, { scene_variant: '1' }), false);
    assert.equal(evaluateSceneVisible(condVis, { scene_variant: { value: '0' } }), true);
    assert.equal(evaluateSceneVisible(condVis, null), true);

    const boolVis = { user: 'show_fx', value: false };
    assert.equal(evaluateSceneVisible(boolVis, { show_fx: true }), true);
    assert.equal(evaluateSceneVisible(boolVis, { show_fx: false }), false);
    assert.equal(evaluateSceneVisible(boolVis, {}), false);

    assert.equal(evaluateSceneVisible({ value: false }, { other: 1 }), false);
    assert.notEqual(computeScenePropsHash({ a: '0' }), computeScenePropsHash({ a: '1' }));
  });

  await test('multi-video scene.pkg selects visible.user video instead of largest .tex and isolates disk cache', () => {
    const work = mkdtempSync(join(tmpdir(), 'prism-issue26-'));
    try {
      const cacheDir = join(work, 'cache');
      const pkgPath = join(work, 'scene.pkg');
      const smallDefaultVideo = makeTexVideo(0x41, 1024);
      const largeAltVideo = makeTexVideo(0x42, 4096);

      const sceneJson = {
        objects: [
          {
            id: 10,
            name: 'scene_a',
            image: 'models/scene_a.json',
            visible: { user: { name: 'scene_variant', condition: '0' }, value: true },
          },
          {
            id: 20,
            name: 'scene_b',
            image: 'models/scene_b.json',
            visible: { user: { name: 'scene_variant', condition: '1' }, value: false },
          },
        ],
      };

      const pkgBuf = makePkgBuffer([
        { path: 'scene.json', data: Buffer.from(JSON.stringify(sceneJson), 'utf8') },
        { path: 'models/scene_a.json', data: Buffer.from(JSON.stringify({ material: 'materials/scene_a.json' }), 'utf8') },
        { path: 'models/scene_b.json', data: Buffer.from(JSON.stringify({ material: 'materials/scene_b.json' }), 'utf8') },
        { path: 'materials/scene_a.json', data: Buffer.from(JSON.stringify({ passes: [{ textures: ['scene_a'] }] }), 'utf8') },
        { path: 'materials/scene_b.json', data: Buffer.from(JSON.stringify({ passes: [{ textures: ['scene_b'] }] }), 'utf8') },
        { path: 'materials/scene_a.tex', data: smallDefaultVideo },
        { path: 'materials/scene_b.tex', data: largeAltVideo },
      ]);
      writeFileSync(pkgPath, pkgBuf);

      const infoA = inspectSceneContainer(pkgPath, { userProps: { scene_variant: '0' } });
      assert.equal(infoA.hasVideo, true);
      assert.equal(infoA.videoSource.relPath, 'materials/scene_a.tex');

      const infoB = inspectSceneContainer(pkgPath, { userProps: { scene_variant: '1' } });
      assert.equal(infoB.hasVideo, true);
      assert.equal(infoB.videoSource.relPath, 'materials/scene_b.tex');

      const payA = extractSceneVideoPayload(pkgPath, { cacheDir, userProps: { scene_variant: '0' } });
      const payB = extractSceneVideoPayload(pkgPath, { cacheDir, userProps: { scene_variant: '1' } });
      assert.equal(payA.kind, 'file');
      assert.equal(payB.kind, 'file');
      assert.notEqual(payA.absPath, payB.absPath);
      assert.equal(existsSync(payA.absPath), true);
      assert.equal(existsSync(payB.absPath), true);

      const keepA = resolveSceneActiveCacheNames(pkgPath, { userProps: { scene_variant: '0' } });
      const baseA = payA.absPath.split(/[\\/]/).pop();
      const baseB = payB.absPath.split(/[\\/]/).pop();
      assert.equal(keepA.has(baseA), true);
      assert.equal(keepA.has(baseB), false);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  await test('engine updates Scene mediaUrl ?pv= hash on userProps change and clearHistoricalCache keeps active variant', async () => {
    const work = mkdtempSync(join(tmpdir(), 'prism-issue26-eng-'));
    let engine = null;
    try {
      const dataDir = join(work, 'data');
      const steamRoot = join(work, 'steam');
      const sceneDir = join(steamRoot, 'steamapps', 'workshop', 'content', '431960', '999001');
      mkdirSync(sceneDir, { recursive: true });

      const smallDefaultVideo = makeTexVideo(0x51, 1024);
      const largeAltVideo = makeTexVideo(0x52, 4096);
      const sceneJson = {
        objects: [
          {
            id: 1,
            name: 'variant_a',
            image: 'models/a.json',
            visible: { user: { name: 'scene_variant', condition: '0' }, value: true },
          },
          {
            id: 2,
            name: 'variant_b',
            image: 'models/b.json',
            visible: { user: { name: 'scene_variant', condition: '1' }, value: false },
          },
        ],
      };
      const pkgBuf = makePkgBuffer([
        { path: 'scene.json', data: Buffer.from(JSON.stringify(sceneJson), 'utf8') },
        { path: 'models/a.json', data: Buffer.from(JSON.stringify({ material: 'materials/a.json' }), 'utf8') },
        { path: 'models/b.json', data: Buffer.from(JSON.stringify({ material: 'materials/b.json' }), 'utf8') },
        { path: 'materials/a.json', data: Buffer.from(JSON.stringify({ passes: [{ textures: ['a'] }] }), 'utf8') },
        { path: 'materials/b.json', data: Buffer.from(JSON.stringify({ passes: [{ textures: ['b'] }] }), 'utf8') },
        { path: 'materials/a.tex', data: smallDefaultVideo },
        { path: 'materials/b.tex', data: largeAltVideo },
      ]);
      writeFileSync(join(sceneDir, 'scene.pkg'), pkgBuf);
      writeFileSync(
        join(sceneDir, 'project.json'),
        JSON.stringify({
          title: 'Multi Variant Scene',
          type: 'scene',
          file: 'scene.json',
          general: {
            properties: {
              scene_variant: {
                type: 'combo',
                text: 'Variant',
                value: '0',
                options: [
                  { label: 'A', value: '0' },
                  { label: 'B', value: '1' },
                ],
              },
            },
          },
        }),
      );

      engine = await createWallpaperPrismEngine({
        dataDir,
        steamRoot,
        includeDefaultPictures: false,
        allowLegacyMigration: false,
      });
      const lib = await engine.listLibrary(true);
      const item = lib.items.find((x) => x.title === 'Multi Variant Scene');
      assert.ok(item, 'Expected multi-variant scene item');
      await engine.applyWallpaper(item.id);

      const url0 = engine.getActiveItem().mediaUrl;
      assert.match(url0, /[?&]pv=[0-9a-f]{10}/);
      const res0 = await fetch(url0);
      assert.equal(res0.status, 200);
      const buf0 = Buffer.from(await res0.arrayBuffer());
      assert.equal(buf0.length, 1024);

      await engine.updateUserProps(item.id, { scene_variant: '1' });
      const url1 = engine.getActiveItem().mediaUrl;
      assert.match(url1, /[?&]pv=[0-9a-f]{10}/);
      assert.notEqual(url0, url1);

      const res1 = await fetch(url1);
      assert.equal(res1.status, 200);
      const buf1 = Buffer.from(await res1.arrayBuffer());
      assert.equal(buf1.length, 4096);

      // Add a stale file in scene-media/ and verify clearHistoricalCache keeps only active variant B
      const sceneMediaDir = join(engine.store.getCacheDir(), 'scene-media');
      writeFileSync(join(sceneMediaDir, 'stale-old-wallpaper.mp4'), Buffer.alloc(512, 0x99));
      const beforeFiles = readdirSync(sceneMediaDir);
      assert.ok(beforeFiles.length >= 3, `Expected >=3 cached files before prune, got ${beforeFiles.length}`);

      const cleared = await engine.clearHistoricalCache();
      assert.equal(cleared.removedFiles, 2);
      assert.equal(cleared.keptFiles, 1);
      assert.ok(cleared.freedBytes >= 1024 + 512);
      const afterFiles = readdirSync(sceneMediaDir);
      assert.equal(afterFiles.length, 1);
    } finally {
      if (engine) await engine.close();
      rmSync(work, { recursive: true, force: true });
    }
  });

  await test('web-audio-watchdog skips resume play() if muted or hidden before loadedmetadata fires', () => {
    let timerCb = null;
    const audioConfig = { muted: false, volume: 0.8 };
    const listeners = new Map();
    let playCalls = 0;
    let loadCalls = 0;
    const track = {
      paused: false,
      muted: false,
      ended: false,
      volume: 1,
      readyState: 4,
      seeking: false,
      currentTime: 5.2,
      addEventListener(type, fn) { listeners.set(type, fn); },
      removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
      load() { loadCalls += 1; this.paused = true; },
      play() { playCalls += 1; this.paused = false; return Promise.resolve(); },
    };
    const sandbox = {
      window: { weGetAudioConfig: () => audioConfig },
      document: { hidden: false, querySelectorAll: () => [track] },
      setInterval: (fn) => { timerCb = fn; return 1; },
      WeakMap,
      Number,
    };
    vm.runInNewContext(buildWebAudioWatchdogScript(), sandbox);
    assert.equal(typeof timerCb, 'function');

    // Trigger stall (initial sample + 2 stalled samples)
    timerCb();
    timerCb();
    timerCb();
    assert.equal(loadCalls, 1);
    assert.equal(typeof listeners.get('loadedmetadata'), 'function');

    // Mute host before loadedmetadata arrives
    audioConfig.muted = true;
    listeners.get('loadedmetadata')();
    assert.equal(playCalls, 0, 'Expected watchdog not to call play() when host muted during reload');
  });

  console.log(`\nAll ${passed} Scene userProps & watchdog regression tests passed.`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
