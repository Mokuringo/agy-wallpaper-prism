/**
 * Wallpaper Engine Multi-Layer Scene Compositor & MDLV/MDLS/MDLA Puppet Skeletal Engine (`scene-puppet.mjs`)
 *
 * Implements Issue #24:
 * 1. Binary parser for Wallpaper Engine `.mdl` puppet files:
 *    - `MDLV0013..MDLV0023` (52-byte & 80-byte vertex layouts: pos, 4 bone indices, 4 bone weights, UV + uint16 triangle indices)
 *    - `MDLS0002..MDLS0004` (bone parent hierarchy, 4x4 bind-pose matrices, inverse bind poses, base bone depth)
 *    - `MDLA0002..MDLA0006` (animations with loop/mirror/single playback, per-bone TRS keyframes & dynamic depth offset tracks)
 * 2. Multi-layer `scene.json` graph resolver:
 *    - `general.orthogonalprojection` canvas, parent-child transform & visibility propagation
 *    - Skips `engine.timeOfDay` night-filter alpha scripts so daytime scenes are not darkened
 *    - Resolves `models/*.json` -> `materials/*.json` -> `.tex` textures & blending modes
 * 3. High-resolution static multi-layer compositor (with Frame-0 puppet skinning & depth-sorted triangle rasterization)
 * 4. Live WebGL2 scene bundle builder for `/scene-live/<token>` (30/60fps GPU Linear Blend Skinning via RGBA32F bone texture)
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';

const MAX_COMPOSITE_EDGE = 1920;
const MAX_SCENE_LAYERS = 128;
const MAX_PUPPET_BONES = 128;
const MAX_PUPPET_VERTICES = 65536;
const MAX_PUPPET_INDICES = 262144;
const MAX_ANIM_FRAMES = 4096;

/* -------------------------------------------------------------------------- */
/* Minimal 4x4 Column-Major Matrix Utilities                                  */
/* -------------------------------------------------------------------------- */

export function mat4Identity() {
  const m = new Float32Array(16);
  m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
  return m;
}

export function mat4Multiply(a, b, out = new Float32Array(16)) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  for (let col = 0; col < 4; col += 1) {
    const o = col * 4;
    const b0 = b[o], b1 = b[o + 1], b2 = b[o + 2], b3 = b[o + 3];
    out[o] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[o + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[o + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[o + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

export function mat4Invert(a) {
  const out = new Float32Array(16);
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return mat4Identity();
  det = 1 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

export function mat4FromTRS(tx, ty, tz, rx, ry, rz, sx, sy, sz) {
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);

  // R = Rz * Ry * Rx
  const r00 = cz * cy;
  const r01 = cz * syr * sxr - szr * cx;
  const r02 = cz * syr * cx + szr * sxr;
  const r10 = szr * cy;
  const r11 = szr * syr * sxr + cz * cx;
  const r12 = szr * syr * cx - cz * sxr;
  const r20 = -syr;
  const r21 = cy * sxr;
  const r22 = cy * cx;

  const m = new Float32Array(16);
  m[0] = r00 * sx; m[1] = r10 * sx; m[2] = r20 * sx; m[3] = 0;
  m[4] = r01 * sy; m[5] = r11 * sy; m[6] = r21 * sy; m[7] = 0;
  m[8] = r02 * sz; m[9] = r12 * sz; m[10] = r22 * sz; m[11] = 0;
  m[12] = tx; m[13] = ty; m[14] = tz; m[15] = 1;
  return m;
}

function decomposeBindTRS(m) {
  const tx = m[12] || 0;
  const ty = m[13] || 0;
  const tz = m[14] || 0;
  const sx = Math.hypot(m[0], m[1], m[2]) || 1;
  const sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const sz = Math.hypot(m[8], m[9], m[10]) || 1;
  const r00 = m[0] / sx, r10 = m[1] / sx, r20 = m[2] / sx;
  const r21 = m[6] / sy, r22 = m[10] / sz;
  const ry = Math.asin(Math.max(-1, Math.min(1, -r20)));
  const rx = Math.atan2(r21, r22);
  const rz = Math.atan2(r10, r00);
  return { tx, ty, tz, rx, ry, rz, sx, sy, sz };
}

/* -------------------------------------------------------------------------- */
/* Binary MDL Parser (`MDLV` / `MDLS` / `MDLA`)                               */
/* -------------------------------------------------------------------------- */

function findMagicOffsets(bytes) {
  const hits = [];
  const len = bytes.byteLength;
  for (let i = 0; i <= len - 9; i += 1) {
    if (bytes[i] === 0x4d && bytes[i + 1] === 0x44 && bytes[i + 8] === 0x00) {
      const c2 = bytes[i + 2];
      const c3 = bytes[i + 3];
      if (c2 >= 0x41 && c2 <= 0x5a && c3 >= 0x41 && c3 <= 0x5a) {
        let digits = true;
        for (let d = 4; d < 8; d += 1) {
          if (bytes[i + d] < 0x30 || bytes[i + d] > 0x39) {
            digits = false;
            break;
          }
        }
        if (digits) {
          const tag = String.fromCharCode(
            bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3],
            bytes[i + 4], bytes[i + 5], bytes[i + 6], bytes[i + 7],
          );
          hits.push({ tag, prefix: tag.slice(0, 4), version: Number(tag.slice(4)), offset: i });
        }
      }
    }
  }
  return hits;
}

function readCString(bytes, pos, maxEnd) {
  let end = pos;
  const limit = Math.min(bytes.byteLength, maxEnd);
  while (end < limit && bytes[end] !== 0) end += 1;
  const text = Buffer.from(bytes.buffer, bytes.byteOffset + pos, Math.max(0, end - pos)).toString('utf8');
  return { text, nextPos: Math.min(limit, end + 1) };
}

function validateMeshBlock(view, vLenPos, stride, uvOffset, sectionEnd) {
  if (vLenPos + 4 > sectionEnd) return null;
  const vByteLen = view.getUint32(vLenPos, true);
  if (vByteLen === 0 || vByteLen % stride !== 0) return null;
  const vCount = vByteLen / stride;
  if (vCount < 3 || vCount > MAX_PUPPET_VERTICES) return null;
  const vDataStart = vLenPos + 4;
  const iLenPos = vDataStart + vByteLen;
  if (iLenPos + 4 > sectionEnd) return null;
  const iByteLen = view.getUint32(iLenPos, true);
  if (iByteLen === 0 || iByteLen % 6 !== 0) return null;
  const iCount = iByteLen / 2;
  if (iCount < 3 || iCount > MAX_PUPPET_INDICES) return null;
  const iDataStart = iLenPos + 4;
  if (iDataStart + iByteLen > sectionEnd) return null;

  // Sample vertices for finite positions, plausible weights & UVs
  const sampleV = Math.min(vCount, 24);
  const stepV = Math.max(1, Math.floor(vCount / sampleV));
  for (let i = 0; i < vCount; i += stepV) {
    const o = vDataStart + i * stride;
    const x = view.getFloat32(o, true);
    const y = view.getFloat32(o + 4, true);
    const z = view.getFloat32(o + 8, true);
    const u = view.getFloat32(o + uvOffset, true);
    const v = view.getFloat32(o + uvOffset + 4, true);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
    if (Math.abs(x) > 1e6 || Math.abs(y) > 1e6 || Math.abs(z) > 1e6) return null;
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < -8 || u > 9 || v < -8 || v > 9) return null;
  }

  // Validate all triangle indices are within vertexCount
  for (let i = 0; i < iCount; i += 1) {
    const idx = view.getUint16(iDataStart + i * 2, true);
    if (idx >= vCount) return null;
  }

  return { vDataStart, vCount, stride, uvOffset, iDataStart, iCount, endOffset: iDataStart + iByteLen };
}

function parseMdlvSection(bytes, view, mdlvHit, sectionEnd) {
  const version = mdlvHit.version;
  // Prefer canonical stride for version first: MDLV0021+ uses 80-byte stride (UV at +72),
  // MDLV0013..0020 uses 52-byte stride (UV at +44). Also allow fallback between both.
  const strideOrder = version >= 21
    ? [{ stride: 80, uvOffset: 72 }, { stride: 52, uvOffset: 44 }]
    : [{ stride: 52, uvOffset: 44 }, { stride: 80, uvOffset: 72 }];

  // Locate material C-string (starts after 9-byte magic + 12-byte header)
  const startScan = mdlvHit.offset + 9;
  const maxScan = Math.min(sectionEnd - 16, mdlvHit.offset + 1024);

  let found = null;
  // Fast path: jump past 3 DWORDs + material C-string + 2 DWORDs
  if (startScan + 12 < sectionEnd) {
    const matStr = readCString(bytes, startScan + 12, sectionEnd);
    const candidateOffsets = [matStr.nextPos + 8, matStr.nextPos + 4, matStr.nextPos + 12, matStr.nextPos];
    for (const cfg of strideOrder) {
      for (const off of candidateOffsets) {
        if (off >= startScan && off < maxScan) {
          const hit = validateMeshBlock(view, off, cfg.stride, cfg.uvOffset, sectionEnd);
          if (hit) { found = hit; break; }
        }
      }
      if (found) break;
    }
  }

  // Heuristic scan fallback (handles extra header fields across MDLV versions)
  if (!found) {
    for (const cfg of strideOrder) {
      for (let off = startScan; off < maxScan; off += 1) {
        const hit = validateMeshBlock(view, off, cfg.stride, cfg.uvOffset, sectionEnd);
        if (hit) { found = hit; break; }
      }
      if (found) break;
    }
  }

  if (!found) return null;

  const { vDataStart, vCount, stride, uvOffset, iDataStart, iCount } = found;
  const positions = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const boneIndices = new Uint16Array(vCount * 4);
  const boneWeights = new Float32Array(vCount * 4);

  for (let i = 0; i < vCount; i += 1) {
    const o = vDataStart + i * stride;
    positions[i * 3] = view.getFloat32(o, true);
    positions[i * 3 + 1] = view.getFloat32(o + 4, true);
    positions[i * 3 + 2] = view.getFloat32(o + 8, true);

    const bi0 = view.getUint32(o + 12, true);
    const bi1 = view.getUint32(o + 16, true);
    const bi2 = view.getUint32(o + 20, true);
    const bi3 = view.getUint32(o + 24, true);
    const bw0 = view.getFloat32(o + 28, true);
    const bw1 = view.getFloat32(o + 32, true);
    const bw2 = view.getFloat32(o + 36, true);
    const bw3 = view.getFloat32(o + 40, true);

    boneIndices[i * 4] = bi0 < MAX_PUPPET_BONES ? bi0 : 0;
    boneIndices[i * 4 + 1] = bi1 < MAX_PUPPET_BONES ? bi1 : 0;
    boneIndices[i * 4 + 2] = bi2 < MAX_PUPPET_BONES ? bi2 : 0;
    boneIndices[i * 4 + 3] = bi3 < MAX_PUPPET_BONES ? bi3 : 0;

    const w0 = Number.isFinite(bw0) && bw0 > 0 ? bw0 : 0;
    const w1 = Number.isFinite(bw1) && bw1 > 0 ? bw1 : 0;
    const w2 = Number.isFinite(bw2) && bw2 > 0 ? bw2 : 0;
    const w3 = Number.isFinite(bw3) && bw3 > 0 ? bw3 : 0;
    const sum = w0 + w1 + w2 + w3;
    if (sum > 1e-5) {
      boneWeights[i * 4] = w0 / sum;
      boneWeights[i * 4 + 1] = w1 / sum;
      boneWeights[i * 4 + 2] = w2 / sum;
      boneWeights[i * 4 + 3] = w3 / sum;
    } else {
      boneWeights[i * 4] = 1;
    }

    uvs[i * 2] = view.getFloat32(o + uvOffset, true);
    uvs[i * 2 + 1] = view.getFloat32(o + uvOffset + 4, true);
  }

  const indices = new Uint16Array(iCount);
  for (let i = 0; i < iCount; i += 1) {
    indices[i] = view.getUint16(iDataStart + i * 2, true);
  }

  return { version, vertexCount: vCount, indexCount: iCount, stride, positions, uvs, boneIndices, boneWeights, indices };
}

function parseMdlsSection(bytes, view, mdlsHit, sectionEnd) {
  if (!mdlsHit) return [];
  let pos = mdlsHit.offset + 9;
  if (pos + 8 > sectionEnd) return [];
  // u32 sectionEndOrLength (often equals next section offset or remaining bytes)
  pos += 4;
  const numBones = view.getUint32(pos, true);
  pos += 4;
  if (numBones === 0 || numBones > MAX_PUPPET_BONES) return [];

  const bones = [];
  for (let b = 0; b < numBones; b += 1) {
    if (pos >= sectionEnd) break;
    const nameRes = readCString(bytes, pos, sectionEnd);
    pos = nameRes.nextPos;
    if (pos + 12 > sectionEnd) break;
    const flags = view.getUint32(pos, true); pos += 4;
    const parent = view.getInt32(pos, true); pos += 4;
    const matByteLen = view.getUint32(pos, true); pos += 4;
    if (matByteLen < 64 || pos + matByteLen > sectionEnd) break;

    const localBind = new Float32Array(16);
    for (let k = 0; k < 16; k += 1) {
      localBind[k] = view.getFloat32(pos + k * 4, true);
    }
    pos += matByteLen;

    // Optional bone-tail data (MDLS0002 has a 1-byte/C-string tail; MDLS0003/0004 may store a float depth or constraint string)
    let baseDepth = localBind[14] || 0;
    if (mdlsHit.version >= 4 && pos + 4 <= sectionEnd) {
      // Peek if there is a trailing C-string (printable or 0x00) vs float depth
      const b0 = bytes[pos];
      if (b0 === 0) {
        pos += 1;
      } else {
        const tailStr = readCString(bytes, pos, Math.min(sectionEnd, pos + 128));
        pos = tailStr.nextPos;
      }
      if (pos + 4 <= sectionEnd) {
        // Check if next 4 bytes look like a bone depth float rather than next bone's flags/parent
        const maybeDepth = view.getFloat32(pos, true);
        const remainingBones = numBones - b - 1;
        const minNeedForRest = remainingBones * 77;
        if (
          remainingBones >= 0 &&
          sectionEnd - (pos + 4) >= minNeedForRest &&
          Number.isFinite(maybeDepth) &&
          Math.abs(maybeDepth) < 1e4 &&
          bytes[pos] !== 0
        ) {
          // Only consume if the following byte is plausible start of next bone name or end of bones
          if (remainingBones === 0 || (pos + 4 < sectionEnd && (bytes[pos + 4] === 0 || (bytes[pos + 4] >= 0x20 && bytes[pos + 4] < 0x7f)))) {
            baseDepth = maybeDepth;
            pos += 4;
          }
        }
      }
    } else if (pos < sectionEnd) {
      const tailStr = readCString(bytes, pos, Math.min(sectionEnd, pos + 128));
      pos = tailStr.nextPos;
    }

    bones.push({
      index: b,
      name: nameRes.text,
      flags,
      parent: parent >= -1 && parent < numBones ? parent : -1,
      localBind,
      bindTRS: decomposeBindTRS(localBind),
      baseDepth,
      worldBind: mat4Identity(),
      invWorldBind: mat4Identity(),
    });
  }

  // Compute world bind pose and inverse bind pose in hierarchy order
  for (let b = 0; b < bones.length; b += 1) {
    const bone = bones[b];
    if (bone.parent >= 0 && bone.parent < b) {
      mat4Multiply(bones[bone.parent].worldBind, bone.localBind, bone.worldBind);
    } else {
      bone.worldBind.set(bone.localBind);
    }
    bone.invWorldBind = mat4Invert(bone.worldBind);
  }

  return bones;
}

function parseMdlaSection(bytes, view, mdlaHit, sectionEnd, numBonesHint) {
  if (!mdlaHit) return [];
  let pos = mdlaHit.offset + 9;
  if (pos + 8 > sectionEnd) return [];
  pos += 4; // section end offset / byte length
  const numAnims = view.getUint32(pos, true);
  pos += 4;
  if (numAnims === 0 || numAnims > 256) return [];

  const animations = [];
  for (let a = 0; a < numAnims; a += 1) {
    if (pos + 8 > sectionEnd) break;
    const id = view.getUint32(pos, true);
    pos += 4;

    // Between id and name there is a version-dependent 0..4 byte field (e.g. 0x000000 in MDLA0003)
    while (pos < sectionEnd && bytes[pos] === 0 && pos < mdlaHit.offset + sectionEnd) {
      // Advance over leading null padding before animation name (at most 4 bytes)
      if (pos + 1 < sectionEnd && bytes[pos + 1] !== 0) { pos += 1; break; }
      pos += 1;
      if (pos - (mdlaHit.offset + 17) > 8 && animations.length === 0) break;
    }
    const nameRes = readCString(bytes, pos, sectionEnd);
    pos = nameRes.nextPos;
    const modeRes = readCString(bytes, pos, sectionEnd);
    pos = modeRes.nextPos;

    if (pos + 16 > sectionEnd) break;
    const fpsRaw = view.getFloat32(pos, true); pos += 4;
    const fps = Number.isFinite(fpsRaw) && fpsRaw > 0 && fpsRaw <= 240 ? fpsRaw : 30;
    const numFrames = view.getUint32(pos, true); pos += 4;
    const extraFlags = view.getUint32(pos, true); pos += 4;
    const numTracks = view.getUint32(pos, true); pos += 4;

    if (numFrames === 0 || numFrames > MAX_ANIM_FRAMES || numTracks === 0 || numTracks > MAX_PUPPET_BONES) {
      break;
    }

    const tracks = [];
    for (let t = 0; t < numTracks; t += 1) {
      if (pos + 8 > sectionEnd) break;
      const trackFlags = view.getUint32(pos, true); pos += 4;
      const dataByteLen = view.getUint32(pos, true); pos += 4;
      if (dataByteLen === 0 || pos + dataByteLen > sectionEnd) break;

      // Determine frame stride: 36 bytes (9 floats: pos3, rot3, scale3) or 40 bytes (10 floats: +depthOffset)
      let strideFloats = 9;
      let frameCount = Math.floor(dataByteLen / 36);
      if (dataByteLen % 40 === 0 && (dataByteLen / 40 === numFrames || dataByteLen / 40 === numFrames + 1)) {
        strideFloats = 10;
        frameCount = dataByteLen / 40;
      } else if (dataByteLen % 36 === 0) {
        strideFloats = 9;
        frameCount = dataByteLen / 36;
      } else {
        const approx = Math.round(dataByteLen / Math.max(1, numFrames));
        strideFloats = approx >= 40 ? 10 : 9;
        frameCount = Math.floor(dataByteLen / (strideFloats * 4));
      }

      const frames = new Float32Array(frameCount * 10);
      const strideBytes = strideFloats * 4;
      for (let f = 0; f < frameCount; f += 1) {
        const fo = pos + f * strideBytes;
        const dst = f * 10;
        frames[dst] = view.getFloat32(fo, true);
        frames[dst + 1] = view.getFloat32(fo + 4, true);
        frames[dst + 2] = view.getFloat32(fo + 8, true);
        frames[dst + 3] = view.getFloat32(fo + 12, true);
        frames[dst + 4] = view.getFloat32(fo + 16, true);
        frames[dst + 5] = view.getFloat32(fo + 20, true);
        frames[dst + 6] = view.getFloat32(fo + 24, true);
        frames[dst + 7] = view.getFloat32(fo + 28, true);
        frames[dst + 8] = view.getFloat32(fo + 32, true);
        frames[dst + 9] = strideFloats >= 10 ? view.getFloat32(fo + 36, true) : 0;
      }
      pos += dataByteLen;

      tracks.push({
        boneIndex: t < (numBonesHint || numTracks) ? t : trackFlags,
        frameCount,
        frames, // packed 10 floats/frame: tx,ty,tz, rx,ry,rz, sx,sy,sz, depthOffset
      });
    }

    // Optional MDLA0006 trailing per-bone dynamic depth offset track block
    if (mdlaHit.version >= 6 && pos + 8 <= sectionEnd) {
      const extraCount = view.getUint32(pos, true);
      if (extraCount > 0 && extraCount <= numTracks) {
        let probe = pos + 4;
        let ok = true;
        const depthTracks = [];
        for (let dt = 0; dt < extraCount; dt += 1) {
          if (probe + 8 > sectionEnd) { ok = false; break; }
          const bIdx = view.getUint32(probe, true); probe += 4;
          const bLen = view.getUint32(probe, true); probe += 4;
          if (bLen === 0 || bLen % 4 !== 0 || probe + bLen > sectionEnd) { ok = false; break; }
          const cnt = bLen / 4;
          const vals = new Float32Array(cnt);
          for (let f = 0; f < cnt; f += 1) vals[f] = view.getFloat32(probe + f * 4, true);
          probe += bLen;
          depthTracks.push({ boneIndex: bIdx, vals });
        }
        if (ok) {
          for (const dt of depthTracks) {
            const tr = tracks[dt.boneIndex] || tracks.find((x) => x.boneIndex === dt.boneIndex);
            if (tr) {
              const n = Math.min(tr.frameCount, dt.vals.length);
              for (let f = 0; f < n; f += 1) tr.frames[f * 10 + 9] = dt.vals[f];
            }
          }
          pos = probe;
        }
      }
    }

    const modeLower = String(modeRes.text || 'loop').toLowerCase();
    const mode = modeLower === 'mirror' || modeLower === 'single' ? modeLower : 'loop';

    animations.push({
      id,
      name: nameRes.text,
      mode,
      fps,
      numFrames,
      extraFlags,
      tracks,
    });
  }

  return animations;
}

/**
 * Parse a Wallpaper Engine `.mdl` puppet binary into mesh, skeleton (`MDLS`), and animations (`MDLA`).
 */
export function parseMdlPuppet(mdlInput) {
  const bytes = mdlInput instanceof Uint8Array ? mdlInput : new Uint8Array(mdlInput);
  if (bytes.byteLength < 32) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const hits = findMagicOffsets(bytes);
  const mdlvHit = hits.find((h) => h.prefix === 'MDLV');
  if (!mdlvHit) return null;

  const mdlsHit = hits.find((h) => h.prefix === 'MDLS' && h.offset > mdlvHit.offset) || null;
  const mdlaHit = hits.find((h) => h.prefix === 'MDLA' && h.offset > mdlvHit.offset) || null;

  const nextAfter = (hit) => {
    const nxt = hits.find((h) => h.offset > hit.offset);
    return nxt ? nxt.offset : bytes.byteLength;
  };

  const mesh = parseMdlvSection(bytes, view, mdlvHit, nextAfter(mdlvHit));
  if (!mesh) return null;

  const bones = mdlsHit ? parseMdlsSection(bytes, view, mdlsHit, nextAfter(mdlsHit)) : [];
  const animations = mdlaHit ? parseMdlaSection(bytes, view, mdlaHit, nextAfter(mdlaHit), bones.length) : [];

  return {
    mdlvVersion: mdlvHit.version,
    mdlsVersion: mdlsHit ? mdlsHit.version : 0,
    mdlaVersion: mdlaHit ? mdlaHit.version : 0,
    mesh,
    bones,
    animations,
  };
}

/**
 * Sample a frame index for an animation at `timeSec` honoring `loop` / `mirror` / `single`.
 */
function sampleAnimFrame(anim, rate, timeSec) {
  const maxIdx = Math.max(0, (anim.numFrames || 1) - 1);
  if (maxIdx === 0) return 0;
  const raw = Math.max(0, timeSec) * (anim.fps || 30) * (Number.isFinite(rate) ? rate : 1);
  if (anim.mode === 'single') return Math.min(maxIdx, raw);
  if (anim.mode === 'mirror') {
    const span = maxIdx * 2;
    const m = ((raw % span) + span) % span;
    return m <= maxIdx ? m : span - m;
  }
  const period = anim.numFrames || 1;
  return ((raw % period) + period) % period;
}

/**
 * Evaluate skeletal skinning matrices & per-bone effective depths at `timeSec`.
 * Supports both non-additive (base assembly/pose) and additive (sway/breathing) animation layers.
 */
export function evaluatePuppetPose(mdl, animationLayers = [], timeSec = 0) {
  const bones = mdl?.bones || [];
  const numBones = bones.length;
  if (numBones === 0) {
    return { skinMatrices: mat4Identity(), boneDepths: new Float32Array([0]) };
  }

  const poseTRS = bones.map((b) => ({ ...b.bindTRS, depth: b.baseDepth || 0 }));
  const anims = mdl.animations || [];
  const animById = new Map(anims.map((a) => [a.id, a]));

  const visibleLayers = Array.isArray(animationLayers)
    ? animationLayers.filter((l) => l && l.visible !== false && (l.blend == null || Number(l.blend) > 0.001))
    : [];

  // Process non-additive layers first (assembling parts into pose), then additive layers on top
  const orderedLayers = [
    ...visibleLayers.filter((l) => !l.additive),
    ...visibleLayers.filter((l) => Boolean(l.additive)),
  ];

  for (const layer of orderedLayers) {
    const anim = animById.get(Number(layer.animation)) || (anims.length === 1 ? anims[0] : null);
    if (!anim || !anim.tracks || anim.tracks.length === 0) continue;

    const blend = Math.max(0, Math.min(1, Number(layer.blend ?? 1)));
    const rate = Number.isFinite(Number(layer.rate)) ? Number(layer.rate) : 1;
    const f = sampleAnimFrame(anim, rate, timeSec);
    const f0 = Math.floor(f);
    const frac = f - f0;

    for (let t = 0; t < anim.tracks.length; t += 1) {
      const tr = anim.tracks[t];
      const bIdx = tr.boneIndex;
      if (bIdx < 0 || bIdx >= numBones || tr.frameCount === 0) continue;
      const i0 = Math.min(f0, tr.frameCount - 1);
      const i1 = Math.min(f0 + 1, tr.frameCount - 1);
      const o0 = i0 * 10;
      const o1 = i1 * 10;
      const fr = tr.frames;

      const tx = fr[o0] + (fr[o1] - fr[o0]) * frac;
      const ty = fr[o0 + 1] + (fr[o1 + 1] - fr[o0 + 1]) * frac;
      const tz = fr[o0 + 2] + (fr[o1 + 2] - fr[o0 + 2]) * frac;
      const rx = fr[o0 + 3] + (fr[o1 + 3] - fr[o0 + 3]) * frac;
      const ry = fr[o0 + 4] + (fr[o1 + 4] - fr[o0 + 4]) * frac;
      const rz = fr[o0 + 5] + (fr[o1 + 5] - fr[o0 + 5]) * frac;
      const sx = fr[o0 + 6] + (fr[o1 + 6] - fr[o0 + 6]) * frac;
      const sy = fr[o0 + 7] + (fr[o1 + 7] - fr[o0 + 7]) * frac;
      const sz = fr[o0 + 8] + (fr[o1 + 8] - fr[o0 + 8]) * frac;
      const dOff = fr[o0 + 9] + (fr[o1 + 9] - fr[o0 + 9]) * frac;

      const dst = poseTRS[bIdx];
      const bind = bones[bIdx].bindTRS;

      if (layer.additive) {
        dst.tx += (tx - bind.tx) * blend;
        dst.ty += (ty - bind.ty) * blend;
        dst.tz += (tz - bind.tz) * blend;
        dst.rx += (rx - bind.rx) * blend;
        dst.ry += (ry - bind.ry) * blend;
        dst.rz += (rz - bind.rz) * blend;
        dst.sx *= 1 + ((sx / (bind.sx || 1)) - 1) * blend;
        dst.sy *= 1 + ((sy / (bind.sy || 1)) - 1) * blend;
        dst.sz *= 1 + ((sz / (bind.sz || 1)) - 1) * blend;
        dst.depth += dOff * blend;
      } else {
        dst.tx = dst.tx + (tx - dst.tx) * blend;
        dst.ty = dst.ty + (ty - dst.ty) * blend;
        dst.tz = dst.tz + (tz - dst.tz) * blend;
        dst.rx = dst.rx + (rx - dst.rx) * blend;
        dst.ry = dst.ry + (ry - dst.ry) * blend;
        dst.rz = dst.rz + (rz - dst.rz) * blend;
        dst.sx = dst.sx + (sx - dst.sx) * blend;
        dst.sy = dst.sy + (sy - dst.sy) * blend;
        dst.sz = dst.sz + (sz - dst.sz) * blend;
        dst.depth = (bones[bIdx].baseDepth || 0) + dOff * blend;
      }
    }
  }

  const worldPoses = new Array(numBones);
  const skinMatrices = new Float32Array(numBones * 16);
  const boneDepths = new Float32Array(numBones);

  for (let b = 0; b < numBones; b += 1) {
    const p = poseTRS[b];
    const localM = mat4FromTRS(p.tx, p.ty, p.tz, p.rx, p.ry, p.rz, p.sx, p.sy, p.sz);
    const parent = bones[b].parent;
    const worldM = (parent >= 0 && parent < b) ? mat4Multiply(worldPoses[parent], localM) : localM;
    worldPoses[b] = worldM;
    const skinM = mat4Multiply(worldM, bones[b].invWorldBind);
    skinMatrices.set(skinM, b * 16);
    boneDepths[b] = p.depth + worldM[14];
  }

  return { skinMatrices, boneDepths };
}

/* -------------------------------------------------------------------------- */
/* Lightweight Pure-JS PNG -> RGBA Decoder (for PNG-inside-TEX compositing)   */
/* -------------------------------------------------------------------------- */

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function decodePngToRgba(pngBytes) {
  const buf = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
  if (buf.byteLength < 33) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let plte = null;
  let trns = null;
  const idatChunks = [];

  let pos = 8;
  while (pos + 12 <= buf.byteLength) {
    const len = view.getUint32(pos, false);
    const type = String.fromCharCode(buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]);
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.byteLength) break;

    if (type === 'IHDR' && len >= 13) {
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
      interlace = buf[dataStart + 12];
    } else if (type === 'PLTE') {
      plte = buf.subarray(dataStart, dataEnd);
    } else if (type === 'tRNS') {
      trns = buf.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    pos = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || width * height > 32 * 1024 * 1024) return null;
  if (bitDepth !== 8 || interlace !== 0) return null;
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : (colorType === 0 || colorType === 3) ? 1 : 0;
  if (channels === 0 || idatChunks.length === 0) return null;

  const compressed = Buffer.concat(idatChunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  let raw;
  try {
    raw = inflateSync(compressed);
  } catch {
    return null;
  }

  const stride = width * channels;
  if (raw.byteLength < (stride + 1) * height) return null;
  const unfilt = new Uint8Array(stride * height);

  for (let y = 0; y < height; y += 1) {
    const filterType = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let x = 0; x < stride; x += 1) {
      const val = raw[srcRow + x];
      const a = x >= channels ? unfilt[dstRow + x - channels] : 0;
      const b = y > 0 ? unfilt[prevRow + x] : 0;
      const c = (x >= channels && y > 0) ? unfilt[prevRow + x - channels] : 0;
      let out = val;
      if (filterType === 1) out = (val + a) & 0xff;
      else if (filterType === 2) out = (val + b) & 0xff;
      else if (filterType === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) out = (val + paethPredictor(a, b, c)) & 0xff;
      unfilt[dstRow + x] = out;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  if (colorType === 6) {
    rgba.set(unfilt);
  } else if (colorType === 2) {
    for (let i = 0, s = 0, d = 0; i < width * height; i += 1, s += 3, d += 4) {
      rgba[d] = unfilt[s]; rgba[d + 1] = unfilt[s + 1]; rgba[d + 2] = unfilt[s + 2]; rgba[d + 3] = 255;
    }
  } else if (colorType === 4) {
    for (let i = 0, s = 0, d = 0; i < width * height; i += 1, s += 2, d += 4) {
      const g = unfilt[s];
      rgba[d] = g; rgba[d + 1] = g; rgba[d + 2] = g; rgba[d + 3] = unfilt[s + 1];
    }
  } else if (colorType === 0) {
    for (let i = 0, d = 0; i < width * height; i += 1, d += 4) {
      const g = unfilt[i];
      rgba[d] = g; rgba[d + 1] = g; rgba[d + 2] = g; rgba[d + 3] = 255;
    }
  } else if (colorType === 3 && plte) {
    for (let i = 0, d = 0; i < width * height; i += 1, d += 4) {
      const idx = unfilt[i];
      rgba[d] = plte[idx * 3] || 0;
      rgba[d + 1] = plte[idx * 3 + 1] || 0;
      rgba[d + 2] = plte[idx * 3 + 2] || 0;
      rgba[d + 3] = trns && idx < trns.length ? trns[idx] : 255;
    }
  }
  return { width, height, rgba };
}

/* -------------------------------------------------------------------------- */
/* Scene Container Virtual File Reader & `scene.json` Layer Graph             */
/* -------------------------------------------------------------------------- */

function normRel(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/');
}

function createSceneReader(fileOrDirAbs, { parsePkgFile, readPkgFileEntry, preloadedPkgEntries = null }) {
  const st = statSync(fileOrDirAbs);
  const isPkg = st.isFile() && fileOrDirAbs.toLowerCase().endsWith('.pkg');
  const rootDir = isPkg ? dirname(fileOrDirAbs) : fileOrDirAbs;
  let pkgEntries = null;
  let pkgMap = null;

  if (isPkg) {
    pkgEntries = Array.isArray(preloadedPkgEntries) ? preloadedPkgEntries : parsePkgFile(fileOrDirAbs);
    pkgMap = new Map();
    for (const e of pkgEntries) {
      pkgMap.set(normRel(e.path).toLowerCase(), e);
    }
  }

  return {
    isPkg,
    readBytes(relPath) {
      const key = normRel(relPath).toLowerCase();
      if (!key) return null;
      if (isPkg && pkgMap) {
        const entry = pkgMap.get(key);
        if (entry) {
          try {
            return readPkgFileEntry(fileOrDirAbs, entry);
          } catch {
            return null;
          }
        }
      }
      const abs = join(rootDir, normRel(relPath));
      if (existsSync(abs)) {
        try {
          if (statSync(abs).isFile()) return readFileSync(abs);
        } catch {
          return null;
        }
      }
      return null;
    },
    readJson(relPath) {
      const buf = this.readBytes(relPath);
      if (!buf) return null;
      try {
        return JSON.parse(Buffer.from(buf).toString('utf8').replace(/^\uFEFF/, ''));
      } catch {
        return null;
      }
    },
  };
}

function unwrapVal(v) {
  if (v && typeof v === 'object' && !Array.isArray(v) && 'value' in v) return v.value;
  return v;
}

function parseVec(raw, fallback) {
  const val = unwrapVal(raw);
  if (typeof val === 'string') {
    const parts = val.trim().split(/\s+/).map(Number);
    return fallback.map((fb, idx) => (Number.isFinite(parts[idx]) ? parts[idx] : fb));
  }
  if (Array.isArray(val)) {
    return fallback.map((fb, idx) => (Number.isFinite(Number(val[idx])) ? Number(val[idx]) : fb));
  }
  return fallback.slice();
}

function hasNightOrTimeOfDayScript(alphaRaw) {
  if (!alphaRaw || typeof alphaRaw !== 'object') return false;
  const script = typeof alphaRaw.script === 'string' ? alphaRaw.script : '';
  if (!script) return false;
  return /engine\.timeOfDay/i.test(script);
}

function resolveMaterialTexRel(texName) {
  const clean = normRel(texName);
  if (!clean) return '';
  if (clean.toLowerCase().endsWith('.tex')) return clean;
  if (clean.toLowerCase().startsWith('materials/')) return `${clean}.tex`;
  return `materials/${clean}.tex`;
}

const SKIP_SHADER_RE = /(?:^|\/)(?:water|ripple|mask|lut|flow|blur|bloom|godray|chromatic|distortion|reflection|refraction)/i;

/**
 * Parse `scene.json` into an ordered list of visible renderable layers (static quads + puppet `.mdl` meshes).
 */
export function parseSceneGraph(fileOrDirAbs, deps) {
  const reader = createSceneReader(fileOrDirAbs, deps);
  const sceneJson = reader.readJson('scene.json');
  if (!sceneJson || !Array.isArray(sceneJson.objects)) return null;

  const ortho = sceneJson.general?.orthogonalprojection || {};
  const hasExplicitOrtho = Number(ortho.width) > 0 && Number(ortho.height) > 0;
  const orthoWidth = Number(ortho.width) > 0 ? Number(ortho.width) : 1920;
  const orthoHeight = Number(ortho.height) > 0 ? Number(ortho.height) : 1080;
  const clearColor = parseVec(sceneJson.general?.clearcolor, [0, 0, 0]);

  const byId = new Map();
  for (const obj of sceneJson.objects) {
    if (obj && obj.id != null) byId.set(obj.id, obj);
  }

  const isVisibleRecursive = (obj) => {
    let cur = obj;
    for (let depth = 0; cur && depth < 32; depth += 1) {
      if (typeof deps?.evaluateSceneVisible === 'function') {
        if (!deps.evaluateSceneVisible(cur.visible, deps.userProps)) return false;
      } else {
        const vis = unwrapVal(cur.visible);
        if (vis === false || vis === 0 || vis === 'false') return false;
      }
      cur = cur.parent != null ? byId.get(cur.parent) : null;
    }
    return true;
  };

  const resolveWorldTransform = (obj) => {
    const chain = [];
    let cur = obj;
    for (let depth = 0; cur && depth < 32; depth += 1) {
      chain.push(cur);
      cur = cur.parent != null ? byId.get(cur.parent) : null;
    }
    chain.reverse();
    let ox = 0, oy = 0, oz = 0;
    let sx = 1, sy = 1, sz = 1;
    let rx = 0, ry = 0, rz = 0;
    for (let i = 0; i < chain.length; i += 1) {
      const node = chain[i];
      const no = parseVec(node.origin, [0, 0, 0]);
      const ns = parseVec(node.scale, [1, 1, 1]);
      const na = parseVec(node.angles, [0, 0, 0]);
      if (i === 0) {
        ox = no[0]; oy = no[1]; oz = no[2];
        sx = ns[0]; sy = ns[1]; sz = ns[2];
        rx = na[0]; ry = na[1]; rz = na[2];
      } else {
        const cosZ = Math.cos(rz);
        const sinZ = Math.sin(rz);
        const lx = no[0] * sx;
        const ly = no[1] * sy;
        ox += lx * cosZ - ly * sinZ;
        oy += lx * sinZ + ly * cosZ;
        oz += no[2] * sz;
        sx *= ns[0]; sy *= ns[1]; sz *= ns[2];
        rx += na[0]; ry += na[1]; rz += na[2];
      }
    }
    return { origin: [ox, oy, oz], scale: [sx, sy, sz], angles: [rx, ry, rz] };
  };

  const layers = [];
  let puppetCount = 0;
  let animatedPuppetCount = 0;

  for (const obj of sceneJson.objects) {
    if (layers.length >= MAX_SCENE_LAYERS) break;
    if (!obj || typeof obj.image !== 'string' || !obj.image.trim()) continue;
    if (!isVisibleRecursive(obj)) continue;
    if (hasNightOrTimeOfDayScript(obj.alpha)) continue;

    const imgRel = normRel(obj.image);
    if (/^models\/util\//i.test(imgRel)) continue;

    const alphaRaw = unwrapVal(obj.alpha);
    const alpha = alphaRaw == null ? 1 : Math.max(0, Math.min(1, Number(alphaRaw)));
    if (!Number.isFinite(alpha) || alpha <= 0.002) continue;

    const modelJson = reader.readJson(imgRel);
    if (!modelJson || typeof modelJson.material !== 'string') continue;

    const matJson = reader.readJson(modelJson.material);
    const pass0 = Array.isArray(matJson?.passes) ? matJson.passes[0] : null;
    if (!pass0) continue;

    const shader = String(pass0.shader || '').trim();
    if (shader && SKIP_SHADER_RE.test(shader)) continue;

    const tex0 = Array.isArray(pass0.textures) ? pass0.textures[0] : '';
    const texRel = resolveMaterialTexRel(tex0);
    if (!texRel) continue;

    const blendingRaw = String(pass0.blending || 'translucent').toLowerCase();
    const blending = ['normal', 'translucent', 'additive', 'multiply', 'screen'].includes(blendingRaw)
      ? blendingRaw
      : 'translucent';

    const sizeVec = parseVec(obj.size, [Number(modelJson.width) || 0, Number(modelJson.height) || 0]);
    const xform = resolveWorldTransform(obj);
    const colorVec = parseVec(obj.color, [1, 1, 1]);

    let puppet = null;
    if (typeof modelJson.puppet === 'string' && modelJson.puppet.trim()) {
      const mdlBytes = reader.readBytes(modelJson.puppet);
      if (mdlBytes) {
        puppet = parseMdlPuppet(mdlBytes);
        if (puppet) {
          puppetCount += 1;
          if (puppet.bones.length > 0 && puppet.animations.length > 0 && Array.isArray(obj.animationlayers) && obj.animationlayers.some((a) => a && a.visible !== false)) {
            animatedPuppetCount += 1;
          }
        }
      }
    }

    const animationLayers = Array.isArray(obj.animationlayers)
      ? obj.animationlayers.map((al) => ({
        animation: Number(al.animation),
        rate: Number.isFinite(Number(al.rate)) ? Number(al.rate) : 1,
        blend: Number.isFinite(Number(al.blend)) ? Number(al.blend) : 1,
        additive: Boolean(al.additive),
        visible: al.visible !== false,
      }))
      : [];

    layers.push({
      id: obj.id ?? layers.length,
      name: String(obj.name || ''),
      texRel,
      blending,
      alpha,
      color: colorVec,
      size: sizeVec,
      origin: xform.origin,
      scale: xform.scale,
      angles: xform.angles,
      puppet,
      animationLayers,
    });
  }

  return {
    reader,
    orthoWidth,
    orthoHeight,
    clearColor,
    layers,
    puppetCount,
    hasExplicitOrtho,
    animatedPuppetCount,
  };
}

/* -------------------------------------------------------------------------- */
/* CPU Multi-Layer Compositor (Quad + Frame-0 Skinned Puppet Triangles)       */
/* -------------------------------------------------------------------------- */

function decodeTexToRgba(texBytes, decodeTexImageCandidate) {
  const dec = decodeTexImageCandidate(texBytes);
  if (!dec) return null;
  if (!dec.encoded && dec.rgba && dec.width > 0 && dec.height > 0) {
    return { width: dec.width, height: dec.height, rgba: dec.rgba };
  }
  if (dec.encoded && dec.bytes && dec.mime === 'image/png') {
    return decodePngToRgba(dec.bytes);
  }
  return null;
}

function sampleTexBilinear(tex, u, v, outRgba) {
  const w = tex.width;
  const h = tex.height;
  if (u < 0 || u > 1 || v < 0 || v > 1) {
    outRgba[3] = 0;
    return;
  }
  const fx = u * (w - 1);
  const fy = v * (h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = x0 + 1 < w ? x0 + 1 : x0;
  const y1 = y0 + 1 < h ? y0 + 1 : y0;
  const tx = fx - x0;
  const ty = fy - y0;
  const rgba = tex.rgba;
  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  outRgba[0] = rgba[i00] * w00 + rgba[i10] * w10 + rgba[i01] * w01 + rgba[i11] * w11;
  outRgba[1] = rgba[i00 + 1] * w00 + rgba[i10 + 1] * w10 + rgba[i01 + 1] * w01 + rgba[i11 + 1] * w11;
  outRgba[2] = rgba[i00 + 2] * w00 + rgba[i10 + 2] * w10 + rgba[i01 + 2] * w01 + rgba[i11 + 2] * w11;
  outRgba[3] = rgba[i00 + 3] * w00 + rgba[i10 + 3] * w10 + rgba[i01 + 3] * w01 + rgba[i11 + 3] * w11;
}

function blendPixel(dst, dOff, sr, sg, sb, sa, blending) {
  if (sa <= 0.001) return;
  const dr = dst[dOff];
  const dg = dst[dOff + 1];
  const db = dst[dOff + 2];
  const da = dst[dOff + 3] / 255;

  if (blending === 'additive') {
    dst[dOff] = Math.min(255, dr + sr * sa);
    dst[dOff + 1] = Math.min(255, dg + sg * sa);
    dst[dOff + 2] = Math.min(255, db + sb * sa);
    dst[dOff + 3] = Math.min(255, Math.round((da + sa * (1 - da)) * 255));
    return;
  }
  if (blending === 'multiply') {
    const mr = (dr * sr) / 255;
    const mg = (dg * sg) / 255;
    const mb = (db * sb) / 255;
    dst[dOff] = dr + (mr - dr) * sa;
    dst[dOff + 1] = dg + (mg - dg) * sa;
    dst[dOff + 2] = db + (mb - db) * sa;
    dst[dOff + 3] = Math.min(255, Math.round((da + sa * (1 - da)) * 255));
    return;
  }
  if (blending === 'screen') {
    const scr = 255 - ((255 - dr) * (255 - sr)) / 255;
    const scg = 255 - ((255 - dg) * (255 - sg)) / 255;
    const scb = 255 - ((255 - db) * (255 - sb)) / 255;
    dst[dOff] = dr + (scr - dr) * sa;
    dst[dOff + 1] = dg + (scg - dg) * sa;
    dst[dOff + 2] = db + (scb - db) * sa;
    dst[dOff + 3] = Math.min(255, Math.round((da + sa * (1 - da)) * 255));
    return;
  }

  // Standard alpha over (translucent / normal)
  const effA = blending === 'normal' ? Math.min(1, sa) : sa;
  const outA = effA + da * (1 - effA);
  if (outA <= 1e-5) return;
  const invOutA = 1 / outA;
  dst[dOff] = (sr * effA + dr * da * (1 - effA)) * invOutA;
  dst[dOff + 1] = (sg * effA + dg * da * (1 - effA)) * invOutA;
  dst[dOff + 2] = (sb * effA + db * da * (1 - effA)) * invOutA;
  dst[dOff + 3] = Math.min(255, Math.round(outA * 255));
}

function drawQuadLayer(canvas, outW, outH, orthoW, orthoH, layer, tex) {
  const w = layer.size[0] > 0 ? layer.size[0] : tex.width;
  const h = layer.size[1] > 0 ? layer.size[1] : tex.height;
  const [ox, oy] = layer.origin;
  const [sx, sy] = layer.scale;
  const rz = layer.angles[2] || 0;
  if (Math.abs(sx) < 1e-5 || Math.abs(sy) < 1e-5 || w <= 0 || h <= 0) return;

  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);
  const hw = (w * 0.5) * sx;
  const hh = (h * 0.5) * sy;

  // Compute bounding box in output pixel space
  const corners = [
    [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh],
  ];
  let minPx = outW, maxPx = -1, minPy = outH, maxPy = -1;
  for (const [cx, cy] of corners) {
    const wx = ox + cx * cosZ - cy * sinZ;
    const wy = oy + cx * sinZ + cy * cosZ;
    const px = (wx / orthoW) * outW;
    const py = ((orthoH - wy) / orthoH) * outH;
    if (px < minPx) minPx = px;
    if (px > maxPx) maxPx = px;
    if (py < minPy) minPy = py;
    if (py > maxPy) maxPy = py;
  }

  const xStart = Math.max(0, Math.floor(minPx));
  const xEnd = Math.min(outW - 1, Math.ceil(maxPx));
  const yStart = Math.max(0, Math.floor(minPy));
  const yEnd = Math.min(outH - 1, Math.ceil(maxPy));
  if (xStart > xEnd || yStart > yEnd) return;

  const invSx = 1 / sx;
  const invSy = 1 / sy;
  const invW = 1 / w;
  const invH = 1 / h;
  const layerAlpha = layer.alpha;
  const cr = layer.color[0] ?? 1;
  const cg = layer.color[1] ?? 1;
  const cb = layer.color[2] ?? 1;
  const blending = layer.blending;
  const sample = new Float32Array(4);

  for (let py = yStart; py <= yEnd; py += 1) {
    const wy = orthoH - ((py + 0.5) / outH) * orthoH;
    const dy = wy - oy;
    const rowOff = py * outW * 4;
    for (let px = xStart; px <= xEnd; px += 1) {
      const wx = ((px + 0.5) / outW) * orthoW;
      const dx = wx - ox;
      const lx = (dx * cosZ + dy * sinZ) * invSx;
      const ly = (-dx * sinZ + dy * cosZ) * invSy;
      const u = lx * invW + 0.5;
      const v = 0.5 - ly * invH;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      sampleTexBilinear(tex, u, v, sample);
      const sa = (sample[3] / 255) * layerAlpha;
      if (sa <= 0.002) continue;
      blendPixel(canvas, rowOff + px * 4, sample[0] * cr, sample[1] * cg, sample[2] * cb, sa, blending);
    }
  }
}

function drawPuppetLayerFrame0(canvas, outW, outH, orthoW, orthoH, layer, tex) {
  const mdl = layer.puppet;
  if (!mdl || !mdl.mesh) return;
  const { vertexCount, indexCount, positions, uvs, boneIndices, boneWeights, indices } = mdl.mesh;
  const { skinMatrices, boneDepths } = evaluatePuppetPose(mdl, layer.animationLayers, 0);
  const numBones = mdl.bones.length;

  const [ox, oy] = layer.origin;
  const [sx, sy] = layer.scale;
  const rz = layer.angles[2] || 0;
  const cosZ = Math.cos(rz);
  const sinZ = Math.sin(rz);

  // Skin all vertices and project to output pixel space
  const screenX = new Float32Array(vertexCount);
  const screenY = new Float32Array(vertexCount);
  const vertDepth = new Float32Array(vertexCount);

  for (let i = 0; i < vertexCount; i += 1) {
    const px = positions[i * 3];
    const py = positions[i * 3 + 1];
    const pz = positions[i * 3 + 2];

    let lx = 0, ly = 0, lz = 0;
    let dSum = 0;
    if (numBones > 0) {
      for (let k = 0; k < 4; k += 1) {
        const w = boneWeights[i * 4 + k];
        if (w <= 1e-6) continue;
        const b = Math.min(numBones - 1, boneIndices[i * 4 + k]);
        const mo = b * 16;
        lx += w * (skinMatrices[mo] * px + skinMatrices[mo + 4] * py + skinMatrices[mo + 8] * pz + skinMatrices[mo + 12]);
        ly += w * (skinMatrices[mo + 1] * px + skinMatrices[mo + 5] * py + skinMatrices[mo + 9] * pz + skinMatrices[mo + 13]);
        lz += w * (skinMatrices[mo + 2] * px + skinMatrices[mo + 6] * py + skinMatrices[mo + 10] * pz + skinMatrices[mo + 14]);
        dSum += w * boneDepths[b];
      }
    } else {
      lx = px; ly = py; lz = pz;
    }

    const slx = lx * sx;
    const sly = ly * sy;
    const wx = ox + slx * cosZ - sly * sinZ;
    const wy = oy + slx * sinZ + sly * cosZ;
    screenX[i] = (wx / orthoW) * outW;
    screenY[i] = ((orthoH - wy) / orthoH) * outH;
    vertDepth[i] = dSum + lz;
  }

  // Build & depth-sort triangles back-to-front
  const triCount = Math.floor(indexCount / 3);
  const tris = new Array(triCount);
  for (let t = 0; t < triCount; t += 1) {
    const i0 = indices[t * 3];
    const i1 = indices[t * 3 + 1];
    const i2 = indices[t * 3 + 2];
    const depth = (vertDepth[i0] + vertDepth[i1] + vertDepth[i2]) / 3;
    tris[t] = { i0, i1, i2, depth, order: t };
  }
  tris.sort((a, b) => (a.depth !== b.depth ? a.depth - b.depth : a.order - b.order));

  const layerAlpha = layer.alpha;
  const cr = layer.color[0] ?? 1;
  const cg = layer.color[1] ?? 1;
  const cb = layer.color[2] ?? 1;
  const blending = layer.blending;
  const sample = new Float32Array(4);

  for (let t = 0; t < triCount; t += 1) {
    const { i0, i1, i2 } = tris[t];
    const x0 = screenX[i0], y0 = screenY[i0];
    const x1 = screenX[i1], y1 = screenY[i1];
    const x2 = screenX[i2], y2 = screenY[i2];

    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-4) continue;
    const invArea = 1 / area;

    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(outW - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(outH - 1, Math.ceil(Math.max(y0, y1, y2)));
    if (minX > maxX || minY > maxY) continue;

    const u0 = uvs[i0 * 2], v0 = uvs[i0 * 2 + 1];
    const u1 = uvs[i1 * 2], v1 = uvs[i1 * 2 + 1];
    const u2 = uvs[i2 * 2], v2 = uvs[i2 * 2 + 1];

    for (let py = minY; py <= maxY; py += 1) {
      const cy = py + 0.5;
      const rowOff = py * outW * 4;
      for (let px = minX; px <= maxX; px += 1) {
        const cx = px + 0.5;
        const w0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) * invArea;
        if (w0 < -1e-4) continue;
        const w1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) * invArea;
        if (w1 < -1e-4) continue;
        const w2 = 1 - w0 - w1;
        if (w2 < -1e-4) continue;

        const u = w0 * u0 + w1 * u1 + w2 * u2;
        const v = w0 * v0 + w1 * v1 + w2 * v2;
        sampleTexBilinear(tex, u, v, sample);
        const sa = (sample[3] / 255) * layerAlpha;
        if (sa <= 0.002) continue;
        blendPixel(canvas, rowOff + px * 4, sample[0] * cr, sample[1] * cg, sample[2] * cb, sa, blending);
      }
    }
  }
}

/**
 * Composite a multi-layer or puppet `scene.json` wallpaper into a single high-res RGBA buffer.
 * Returns `null` if the scene only has 0-1 plain layers without puppets (caller should use fast single-tex path).
 */
export function compositeSceneToRgba(fileOrDirAbs, deps) {
  const graph = parseSceneGraph(fileOrDirAbs, deps);
  if (!graph) return null;
  if (!graph.hasExplicitOrtho && graph.puppetCount === 0) return null;
  if (graph.layers.length < 2 && graph.puppetCount === 0) return null;

  const { reader, orthoWidth, orthoHeight, clearColor, layers } = graph;
  const maxEdge = Math.max(orthoWidth, orthoHeight);
  const scaleDown = maxEdge > MAX_COMPOSITE_EDGE ? MAX_COMPOSITE_EDGE / maxEdge : 1;
  const outW = Math.max(16, Math.round(orthoWidth * scaleDown));
  const outH = Math.max(16, Math.round(orthoHeight * scaleDown));

  const canvas = new Uint8Array(outW * outH * 4);
  const bgR = Math.round(Math.max(0, Math.min(1, clearColor[0] || 0)) * 255);
  const bgG = Math.round(Math.max(0, Math.min(1, clearColor[1] || 0)) * 255);
  const bgB = Math.round(Math.max(0, Math.min(1, clearColor[2] || 0)) * 255);
  for (let i = 0; i < outW * outH * 4; i += 4) {
    canvas[i] = bgR;
    canvas[i + 1] = bgG;
    canvas[i + 2] = bgB;
    canvas[i + 3] = 255;
  }

  const texCache = new Map();
  let drawnLayers = 0;

  for (const layer of layers) {
    const texKey = layer.texRel.toLowerCase();
    let tex = texCache.get(texKey);
    if (tex === undefined) {
      const texBytes = reader.readBytes(layer.texRel);
      tex = texBytes ? decodeTexToRgba(texBytes, deps.decodeTexImageCandidate) : null;
      texCache.set(texKey, tex);
    }
    if (!tex) continue;

    if (layer.puppet) {
      drawPuppetLayerFrame0(canvas, outW, outH, orthoWidth, orthoHeight, layer, tex);
    } else {
      drawQuadLayer(canvas, outW, outH, orthoWidth, orthoHeight, layer, tex);
    }
    drawnLayers += 1;
  }

  if (drawnLayers === 0) return null;
  return {
    width: outW,
    height: outH,
    rgba: canvas,
    drawnLayers,
    puppetCount: graph.puppetCount,
    animatedPuppetCount: graph.animatedPuppetCount,
  };
}

/**
 * Build a JSON-serializable live WebGL2 rendering bundle for `/scene-live/<token>` when the scene
 * contains animated puppet `.mdl` layers (or multi-layer puppet scenes).
 */
export function buildSceneLiveBundle(fileOrDirAbs, deps) {
  const graph = parseSceneGraph(fileOrDirAbs, deps);
  if (!graph || graph.puppetCount === 0) return null;

  const texIndexByKey = new Map();
  const textures = [];
  const getTexIdx = (texRel) => {
    const key = texRel.toLowerCase();
    if (texIndexByKey.has(key)) return texIndexByKey.get(key);
    const idx = textures.length;
    texIndexByKey.set(key, idx);
    textures.push(texRel);
    return idx;
  };

  const outLayers = [];
  for (const layer of graph.layers) {
    const texBytes = graph.reader.readBytes(layer.texRel);
    if (!texBytes) continue;
    const texIdx = getTexIdx(layer.texRel);
    const base = {
      id: layer.id,
      name: layer.name,
      texIndex: texIdx,
      blending: layer.blending,
      alpha: layer.alpha,
      color: layer.color,
      size: layer.size,
      origin: layer.origin,
      scale: layer.scale,
      angles: layer.angles,
    };

    if (layer.puppet) {
      const mdl = layer.puppet;
      base.puppet = {
        mdlvVersion: mdl.mdlvVersion,
        mdlsVersion: mdl.mdlsVersion,
        mdlaVersion: mdl.mdlaVersion,
        vertexCount: mdl.mesh.vertexCount,
        positions: Array.from(mdl.mesh.positions),
        uvs: Array.from(mdl.mesh.uvs),
        boneIndices: Array.from(mdl.mesh.boneIndices),
        boneWeights: Array.from(mdl.mesh.boneWeights),
        indices: Array.from(mdl.mesh.indices),
        bones: mdl.bones.map((b) => ({
          parent: b.parent,
          baseDepth: b.baseDepth,
          bindTRS: b.bindTRS,
          invWorldBind: Array.from(b.invWorldBind),
        })),
        animations: mdl.animations.map((a) => ({
          id: a.id,
          mode: a.mode,
          fps: a.fps,
          numFrames: a.numFrames,
          tracks: a.tracks.map((tr) => ({
            boneIndex: tr.boneIndex,
            frameCount: tr.frameCount,
            frames: Array.from(tr.frames),
          })),
        })),
        animationLayers: layer.animationLayers,
      };
    }
    outLayers.push(base);
  }

  if (outLayers.length === 0) return null;
  return {
    orthoWidth: graph.orthoWidth,
    orthoHeight: graph.orthoHeight,
    clearColor: graph.clearColor,
    puppetCount: graph.puppetCount,
    animatedPuppetCount: graph.animatedPuppetCount,
    textures,
    layers: outLayers,
  };
}

/**
 * Extract a single scene texture by relative path as a PNG/JPEG/WebP buffer for `/scene-tex/<token>/<idx>`.
 */
export function extractSceneLayerTexture(fileOrDirAbs, texRel, deps) {
  const reader = createSceneReader(fileOrDirAbs, deps);
  const texBytes = reader.readBytes(texRel);
  if (!texBytes) return null;
  const dec = deps.decodeTexImageCandidate(texBytes);
  if (!dec) return null;
  return deps.materializeDecodedTexImage(dec);
}
