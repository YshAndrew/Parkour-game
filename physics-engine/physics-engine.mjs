// ESM wrapper：复用 physics-engine.js（UMD）的同一实现，浏览器与 Node 均可用。
import './physics-engine.js';

const PE = globalThis.PhysicsEngine;
if (!PE) throw new Error('physics-engine.mjs: 无法加载 physics-engine.js');

export default PE;

export const {
  G0, PX_PER_M, VEL_TO_MS, IMPULSE_TO_N, FORCE_TO_MATTER, SPRING_K_TO_MATTER,
  screenWallSpecs, boxedBounds,
  clamp, num, polygonCentroid, rampVertices, createRampBody, anchorWorld,
  CURVE_DEFAULTS, createCurve, curveFromThreePoints, curveArcBounds, curveParts, setCurve, deleteCurve,
  projectDrag, projectVelocity, enforceRopes,
  contactForces, analyzeForces, applyCustomForces, kinematics, trackAccel,
  captureMotion, preventTunneling,
  localVertices, cloneBody, makeRope, serializeScene, deserializeScene,
  bindMatter, SCHEMA_VERSION,
  ROPE_DEFAULTS, ropeParts, ropeInfo, setRopeTuning, rebuildRope, ropeTensions, checkRopeBreak, cutRope,
  makePulley, listPulleys, solvePulleys,
  Matter_allBodies, Matter_allConstraints,
  FIXED_DT, PX_PER_SECOND, PhysicsWorld, createWorld, stepSimulation,
  setFrictionless, getContacts, isGrounded, raycast, clearEngineState, resolveMatter,
} = PE;
