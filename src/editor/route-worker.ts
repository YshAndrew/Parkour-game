/**
 * 路线计算 Worker：把 240×32 的可达图计算挪出主线程，避免编辑大图时掉帧。
 * 消息协议：{ id, rows, env } → { id, route }。
 * 失败（浏览器不支持 module worker / 加载异常）时由 editor-main 回退同步计算。
 */

import { buildRouteGraph } from '../core/route-graph.ts';
import type { RouteResult } from '../core/route-graph.ts';
import type { PhysicsEnv } from '../core/physics-env.ts';

export interface RouteRequest {
  id: number;
  rows: string[];
  env: PhysicsEnv;
}

export interface RouteReply {
  id: number;
  route: RouteResult;
}

// DOM lib 下 self 是 Window 类型（postMessage 需要 targetOrigin），
// 这里按 Worker 作用域的实际接口收窄，避免类型冲突。
const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<RouteRequest>) => void) | null;
  postMessage: (msg: RouteReply) => void;
};

ctx.onmessage = (e: MessageEvent<RouteRequest>) => {
  const { id, rows, env } = e.data;
  ctx.postMessage({ id, route: buildRouteGraph(rows, env) });
};
