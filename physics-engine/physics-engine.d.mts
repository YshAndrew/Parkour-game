/**
 * physics-engine 的 TypeScript 声明（项目侧补充，引擎实现不变）。
 * 仅覆盖 Parkour-game 与无头仿真实际用到的 API；其余导出按 any 处理。
 */

export interface Vec2 { x: number; y: number }

export interface MatterBody {
  id: number;
  label: string;
  isStatic: boolean;
  isSensor: boolean;
  position: Vec2;
  velocity: Vec2;
  angle: number;
  angularVelocity: number;
  bounds: { min: Vec2; max: Vec2 };
  vertices: Vec2[];
  parts: MatterBody[];
  friction: number;
  frictionStatic: number;
  restitution: number;
  frictionAir: number;
  collisionFilter: { category: number; mask: number; group: number };
  plugin: Record<string, any>;
  [key: string]: any;
}

export interface MatterContact {
  body: MatterBody;
  other: MatterBody;
  nx: number;
  ny: number;
  pair: any;
}

export interface RaycastHit {
  body: MatterBody;
  part: MatterBody;
  point: Vec2;
  normal: Vec2;
  distance: number;
  fraction: number;
}

export interface ContactOptions {
  includeSensors?: boolean;
  minNormalY?: number;
  filter?: (body: MatterBody) => boolean;
}

export interface PhysicsWorldOptions {
  gravity?: number;
  gravityPx?: number;
  fixedDt?: number;
  maxStepsPerFrame?: number;
  timeScale?: number;
  airDrag?: Record<string, any>;
  frictionless?: boolean;
  antiTunneling?: boolean;
  bounds?: Record<string, any> | null;
  sleeping?: boolean;
  positionIterations?: number;
  velocityIterations?: number;
  Matter?: any;
}

export interface PhysicsWorld {
  Matter: any;
  engine: any;
  world: any;
  fixedDt: number;
  maxStepsPerFrame: number;
  timeScale: number;
  accumulator: number;
  time: number;
  steps: number;
  readonly alpha: number;
  addBox(x: number, y: number, w: number, h: number, opts?: Record<string, any>): MatterBody;
  addCircle(x: number, y: number, r: number, opts?: Record<string, any>): MatterBody;
  addPolygon(x: number, y: number, verts: Vec2[], opts?: Record<string, any>): MatterBody;
  addGround(x: number, y: number, w?: number, h?: number, opts?: Record<string, any>): MatterBody;
  add(item: any): any;
  remove(item: any): any;
  clear(): any;
  bodies(): MatterBody[];
  bodyById(idOrLabel: number | string): MatterBody | null;
  step(): { broken: any[]; boundsHits: number; ccdCount: number; dt: number };
  advance(dtMs: number): number;
  setGravity(ms2: number): this;
  getGravity(): number;
  setGravityPx(pxPerSec2: number): this;
  setTimeScale(scale: number): this;
  setFrictionless(on: boolean): boolean;
  setVelocityPx(body: MatterBody, vxPerSec: number, vyPerSec: number): MatterBody;
  setVelocityMs(body: MatterBody, vxMs: number, vyMs: number): MatterBody;
  setVelocity(body: MatterBody, vxPerSec: number, vyPerSec: number): MatterBody;
  addVelocityPx(body: MatterBody, dvxPerSec: number, dvyPerSec: number): MatterBody;
  getVelocityPx(body: MatterBody): Vec2;
  getVelocityMs(body: MatterBody): Vec2;
  setPosition(body: MatterBody, x: number, y: number): MatterBody;
  setAngle(body: MatterBody, angle: number): MatterBody;
  setStatic(body: MatterBody, isStatic: boolean): MatterBody;
  setForce(body: MatterBody, fxN: number, fyN: number): MatterBody;
  clearForce(body: MatterBody): MatterBody;
  isGrounded(body: MatterBody, opts?: ContactOptions): boolean;
  contacts(body: MatterBody, opts?: ContactOptions): MatterContact[];
  raycast(start: Vec2, end: Vec2, opts?: Record<string, any>): RaycastHit | null;
  on(evt: string, fn: (payload: any) => void): () => void;
  off(evt: string, fn: (payload: any) => void): void;
  toJSON(extra?: any): any;
  load(data: any): any;
}

export const G0: number;
export const PX_PER_M: number;
export const VEL_TO_MS: number;
export const IMPULSE_TO_N: number;
export const FORCE_TO_MATTER: number;
export const SPRING_K_TO_MATTER: number;
export const FIXED_DT: number;
export const PX_PER_SECOND: number;
export const SCHEMA_VERSION: any;
export const PhysicsWorld: new (options?: PhysicsWorldOptions) => PhysicsWorld;

export function createWorld(options?: PhysicsWorldOptions): PhysicsWorld;
export function bindMatter(M: any): any;
export function clamp(v: number, lo: number, hi: number): number;
export function num(v: unknown, fallback: number): number;
export function polygonCentroid(verts: Vec2[]): Vec2;
export function rampVertices(w: number, h: number, isLeft: boolean): Vec2[];
export function raycast(engine: any, start: Vec2, end: Vec2, opts?: Record<string, any>): RaycastHit | null;
export function isGrounded(engine: any, body: MatterBody, opts?: ContactOptions): boolean;
export function getContacts(engine: any, body: MatterBody, opts?: ContactOptions): MatterContact[];
export function setFrictionless(M: any, engine: any, on: boolean): boolean;
export function stepSimulation(M: any, engine: any, opts?: Record<string, any>): any;
export function clearEngineState(engine: any): void;
export function localVertices(body: MatterBody): Vec2[];
export function cloneBody(body: MatterBody): MatterBody;

declare const PE: {
  G0: number; PX_PER_M: number; VEL_TO_MS: number; IMPULSE_TO_N: number;
  FORCE_TO_MATTER: number; SPRING_K_TO_MATTER: number; FIXED_DT: number; PX_PER_SECOND: number;
  createWorld: typeof createWorld; bindMatter: typeof bindMatter; clamp: typeof clamp; num: typeof num;
  polygonCentroid: typeof polygonCentroid; rampVertices: typeof rampVertices;
  raycast: typeof raycast; isGrounded: typeof isGrounded; getContacts: typeof getContacts;
  setFrictionless: typeof setFrictionless; stepSimulation: typeof stepSimulation;
  clearEngineState: typeof clearEngineState; localVertices: typeof localVertices; cloneBody: typeof cloneBody;
  PhysicsWorld: typeof PhysicsWorld;
  [key: string]: any;
};
export default PE;
