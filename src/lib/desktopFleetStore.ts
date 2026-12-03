import { createHash } from 'crypto';
import {
  BoundedCache,
  getOperationalRedis,
  getOrCreateGlobalBoundedCache,
} from './boundedCache';

export interface DesktopNode {
  nodeId: string;
  userId: string;
  userEmail: string;
  userPlan: string;
  appVersion: string;
  platform: 'darwin' | 'win32' | 'linux' | string;
  state: 'launcher' | 'stealth' | 'ticker';
  isCapturing: boolean;
  sttStatus: 'connected' | 'reconnecting' | 'idle' | 'disconnected';
  micStatus: 'active' | 'muted' | 'error';
  audioLatencyMs: number;
  ip?: string;
  lastSeen: number;
  startedAt: number;
}

export interface DesktopFleetStats {
  totalNodes: number;
  onlineNodes: number;
  inSessionNodes: number;
  osBreakdown: {
    macos: number;
    windows: number;
    linux: number;
  };
  avgLatencyMs: number;
  activeVersions: Record<string, number>;
}

const FLEET_TTL_SEC = 86_400; // 24 hours
const FLEET_MAX_AGE_MS = FLEET_TTL_SEC * 1000;
const REDIS_FLEET_KEY = 'ghostboard:desktop:fleet';
const HYDRATE_THROTTLE_MS = 2_000;

// 45 seconds timeout before considering node offline
const NODE_OFFLINE_THRESHOLD_MS = 45000;
// Maximum nodes stored in memory to prevent memory exhaustion DoS
export const MAX_DESKTOP_NODES = 2500;

const desktopNodes = getOrCreateGlobalBoundedCache<string, DesktopNode>(
  '__desktopNodes',
  {
    maxEntries: MAX_DESKTOP_NODES,
    ttlMs: FLEET_MAX_AGE_MS,
  }
);

const deletedTombstones = new BoundedCache<string, number>({
  maxEntries: 1_000,
  ttlMs: 15_000,
});

let lastFleetHydrateAt = 0;

async function persistDesktopNodeToRedis(node: DesktopNode): Promise<void> {
  const redis = getOperationalRedis();
  if (!redis) return;
  try {
    await redis.hset(REDIS_FLEET_KEY, { [node.nodeId]: JSON.stringify(node) });
    await redis.expire(REDIS_FLEET_KEY, FLEET_TTL_SEC);
  } catch {
    // Non-blocking fallback to L1 memory
  }
}

async function deleteDesktopNodeFromRedis(nodeId: string): Promise<void> {
  const redis = getOperationalRedis();
  if (!redis) return;
  try {
    await redis.hdel(REDIS_FLEET_KEY, nodeId);
  } catch {
    // Non-blocking fallback
  }
}

function parseDesktopNode(raw: unknown): DesktopNode | null {
  if (!raw) return null;
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Partial<DesktopNode>;
  if (
    typeof obj.nodeId !== 'string' ||
    typeof obj.userId !== 'string' ||
    typeof obj.lastSeen !== 'number'
  ) {
    return null;
  }
  return obj as DesktopNode;
}

export async function hydrateDesktopFleetFromRedis(force = false): Promise<void> {
  const redis = getOperationalRedis();
  if (!redis) return;

  const now = Date.now();
  if (!force && now - lastFleetHydrateAt < HYDRATE_THROTTLE_MS) {
    return;
  }
  lastFleetHydrateAt = now;

  try {
    const hash = await redis.hgetall<Record<string, DesktopNode | string>>(
      REDIS_FLEET_KEY
    );
    if (!hash || typeof hash !== 'object') return;

    const staleIds: string[] = [];
    for (const [id, rawVal] of Object.entries(hash)) {
      const remote = parseDesktopNode(rawVal);
      if (!remote) {
        staleIds.push(id);
        continue;
      }
      if (deletedTombstones.has(remote.nodeId)) {
        continue;
      }
      if (now - remote.lastSeen > FLEET_MAX_AGE_MS) {
        staleIds.push(id);
        continue;
      }
      const local = desktopNodes.peek(remote.nodeId);
      if (!local || remote.lastSeen >= local.lastSeen) {
        desktopNodes.setSilent(remote.nodeId, remote);
      }
    }

    if (staleIds.length > 0) {
      await redis.hdel(REDIS_FLEET_KEY, ...staleIds).catch(() => {});
    }
  } catch {
    // Non-blocking fallback to L1 memory
  }
}

function enforceStoreCapacity(now: number) {
  if (desktopNodes.size < MAX_DESKTOP_NODES) return;

  // 1. Evict all offline nodes
  for (const [id, node] of desktopNodes.entries()) {
    if (now - node.lastSeen > NODE_OFFLINE_THRESHOLD_MS) {
      desktopNodes.delete(id);
    }
  }

  // 2. If still at or over capacity, evict the oldest nodes (LRU)
  if (desktopNodes.size >= MAX_DESKTOP_NODES) {
    const sorted = Array.from(desktopNodes.entries()).sort(
      ([, a], [, b]) => a.lastSeen - b.lastSeen
    );
    // Remove the oldest 10% or at least 1 entry
    const toRemove = Math.max(1, Math.floor(MAX_DESKTOP_NODES * 0.1));
    for (let i = 0; i < toRemove && i < sorted.length; i++) {
      desktopNodes.delete(sorted[i][0]);
    }
  }
}

export interface RegisterDesktopNodeInput {
  nodeId?: string;
  userId: string;
  userEmail: string;
  userPlan?: string;
  appVersion?: string;
  platform?: string;
  state?: 'launcher' | 'stealth' | 'ticker';
  isCapturing?: boolean;
  sttStatus?: 'connected' | 'reconnecting' | 'idle' | 'disconnected';
  micStatus?: 'active' | 'muted' | 'error';
  audioLatencyMs?: number;
  ip?: string;
}

function upsertLocalDesktopNode(data: RegisterDesktopNodeInput): DesktopNode {
  const now = Date.now();
  // If no nodeId provided, generate deterministic or random node ID
  const nodeId = data.nodeId || createHash('sha256').update(`${data.userId}-${data.platform}-${data.ip || ''}`).digest('hex').slice(0, 12);

  deletedTombstones.delete(nodeId);
  const existing = desktopNodes.get(nodeId);

  const node: DesktopNode = {
    nodeId,
    userId: data.userId,
    userEmail: data.userEmail,
    userPlan: data.userPlan || existing?.userPlan || 'pro',
    appVersion: data.appVersion || existing?.appVersion || '1.0.0',
    platform: data.platform || existing?.platform || 'unknown',
    state: data.state || existing?.state || 'launcher',
    isCapturing: data.isCapturing ?? existing?.isCapturing ?? false,
    sttStatus: data.sttStatus || existing?.sttStatus || 'idle',
    micStatus: data.micStatus || existing?.micStatus || 'active',
    audioLatencyMs: data.audioLatencyMs ?? existing?.audioLatencyMs ?? 28,
    ip: data.ip || existing?.ip,
    lastSeen: now,
    startedAt: existing?.startedAt || now,
  };

  if (!existing) {
    enforceStoreCapacity(now);
  }

  desktopNodes.set(nodeId, node);
  return node;
}

export function registerOrUpdateDesktopNode(data: RegisterDesktopNodeInput): DesktopNode {
  const node = upsertLocalDesktopNode(data);
  void persistDesktopNodeToRedis(node);
  return node;
}

export async function registerOrUpdateDesktopNodeAsync(
  data: RegisterDesktopNodeInput
): Promise<DesktopNode> {
  const node = upsertLocalDesktopNode(data);
  await persistDesktopNodeToRedis(node);
  return node;
}

export function removeDesktopNode(nodeId: string): boolean {
  deletedTombstones.set(nodeId, Date.now());
  const removed = desktopNodes.delete(nodeId);
  void deleteDesktopNodeFromRedis(nodeId);
  return removed;
}

export async function removeDesktopNodeAsync(nodeId: string): Promise<boolean> {
  deletedTombstones.set(nodeId, Date.now());
  const removedLocal = desktopNodes.delete(nodeId);
  let removedRemote = false;
  const redis = getOperationalRedis();
  if (redis) {
    try {
      removedRemote = (await redis.hdel(REDIS_FLEET_KEY, nodeId)) > 0;
    } catch {
      // Best-effort remote removal
    }
  }
  return removedLocal || removedRemote;
}

export function getDesktopNode(nodeId: string): DesktopNode | undefined {
  return desktopNodes.get(nodeId);
}

export async function getDesktopNodeAsync(nodeId: string): Promise<DesktopNode | undefined> {
  await hydrateDesktopFleetFromRedis();
  return desktopNodes.get(nodeId);
}

export function listDesktopNodes(): DesktopNode[] {
  const now = Date.now();
  const nodes = Array.from(desktopNodes.values());
  // Sort: online first, then by lastSeen desc
  return nodes.sort((a, b) => {
    const aOnline = now - a.lastSeen < NODE_OFFLINE_THRESHOLD_MS;
    const bOnline = now - b.lastSeen < NODE_OFFLINE_THRESHOLD_MS;
    if (aOnline && !bOnline) return -1;
    if (!aOnline && bOnline) return 1;
    return b.lastSeen - a.lastSeen;
  });
}

export async function listDesktopNodesAsync(): Promise<DesktopNode[]> {
  await hydrateDesktopFleetFromRedis();
  return listDesktopNodes();
}

export function getDesktopFleetStats(): DesktopFleetStats {
  const now = Date.now();
  const allNodes = Array.from(desktopNodes.values());
  const onlineNodes = allNodes.filter((n) => now - n.lastSeen < NODE_OFFLINE_THRESHOLD_MS);
  const inSessionNodes = onlineNodes.filter((n) => n.state === 'stealth' || n.state === 'ticker' || n.isCapturing);

  const osBreakdown = { macos: 0, windows: 0, linux: 0 };
  const activeVersions: Record<string, number> = {};
  let totalLatency = 0;
  let latencySamples = 0;

  for (const node of onlineNodes) {
    const plat = (node.platform || '').toLowerCase();
    if (plat.includes('darwin') || plat.includes('mac')) {
      osBreakdown.macos++;
    } else if (plat.includes('win')) {
      osBreakdown.windows++;
    } else {
      osBreakdown.linux++;
    }

    if (node.appVersion) {
      activeVersions[node.appVersion] = (activeVersions[node.appVersion] || 0) + 1;
    }

    if (typeof node.audioLatencyMs === 'number' && node.audioLatencyMs > 0) {
      totalLatency += node.audioLatencyMs;
      latencySamples++;
    }
  }

  const avgLatencyMs = latencySamples > 0 ? Math.round(totalLatency / latencySamples) : 24;

  return {
    totalNodes: allNodes.length,
    onlineNodes: onlineNodes.length,
    inSessionNodes: inSessionNodes.length,
    osBreakdown,
    avgLatencyMs,
    activeVersions,
  };
}

export async function getDesktopFleetStatsAsync(): Promise<DesktopFleetStats> {
  await hydrateDesktopFleetFromRedis();
  return getDesktopFleetStats();
}

export function cleanupStaleDesktopNodes(maxAgeMs = 24 * 60 * 60 * 1000) {
  const now = Date.now();
  for (const [id, node] of desktopNodes.entries()) {
    if (now - node.lastSeen > maxAgeMs) {
      desktopNodes.delete(id);
      void deleteDesktopNodeFromRedis(id);
    }
  }
}
