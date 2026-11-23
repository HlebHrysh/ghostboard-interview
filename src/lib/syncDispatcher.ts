// Utility to broadcast updates locally (via BroadcastChannel) AND remotely (via SSE API)

export function dispatchSyncUpdate(
  broadcastChannel: BroadcastChannel | null, 
  action: string, 
  payload: Record<string, unknown>
) {
  // 1. Local broadcast (for detached HUDs on the same computer)
  if (broadcastChannel) {
    if (action === 'addOrUpdateQA') {
      broadcastChannel.postMessage({ type: 'NEW_QA', qa: payload.qa });
    } else if (action === 'setLiveTranscript') {
      broadcastChannel.postMessage({ type: 'TRANSCRIPT_UPDATE', transcript: payload.text });
    } else if (action === 'syncAll') {
      broadcastChannel.postMessage({ 
        type: 'SYNC_ALL', 
        qas: payload.qas, 
        isCapturing: payload.isCapturing,
        sttStatus: payload.sttStatus
      });
    }
  }

  // 2. Remote broadcast (for Mobile Companion via SSE)
  // Fire and forget fetch mapped to /api/ai/interview-sync action contract
  if (typeof window !== 'undefined') {
    let body: Record<string, unknown> | null = null;
    if (action === 'addOrUpdateQA' && payload.qa) {
      body = { action: 'ADD_OR_UPDATE_QA', qa: payload.qa, activeId: payload.activeId };
    } else if (action === 'setLiveTranscript' && typeof payload.text === 'string') {
      body = { action: 'LIVE_TRANSCRIPT', text: payload.text };
    } else if (action === 'syncAll' && Array.isArray(payload.qas)) {
      body = {
        action: 'SYNC_ALL',
        qas: payload.qas,
        isCapturing: payload.isCapturing,
        sttStatus: payload.sttStatus,
        sessionDuration: payload.sessionDuration,
        activeId: payload.activeId,
      };
    } else {
      body = { action, ...payload };
    }

    fetch('/api/ai/interview-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => {});
  }
}
