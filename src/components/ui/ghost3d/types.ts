export type GhostReaction = 'hat-tip' | 'monocle-scan' | 'spectral-burst' | 'spin-dash';

export interface GhostEngineCallbacks {
  onReady?: () => void;
  onReaction?: (reaction: GhostReaction) => void;
  onContextLost?: () => void;
}

export interface GhostEngineOptions {
  reducedMotion?: boolean;
  callbacks?: GhostEngineCallbacks;
}

export interface GhostSceneController {
  setPointer: (nx: number, ny: number, inside: boolean) => void; // nx, ny in [-1, 1]
  triggerReaction: (reaction?: GhostReaction) => void;
  setHovering: (hovering: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setVisible: (visible: boolean) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}
