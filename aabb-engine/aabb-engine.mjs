// ESM wrapper：复用 aabb-engine.js（UMD）的同一实现，浏览器与 Node 均可用。
import './aabb-engine.js';

const PE = globalThis.AABBPlatformer;
if (!PE) throw new Error('aabb-engine.mjs: 无法加载 aabb-engine.js');

export default PE;
export const { Platformer, createPlatformer, DEFAULT_TUNING, TILE, GRAVITY, MAX_FALL } = PE;
