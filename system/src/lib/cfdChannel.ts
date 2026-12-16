// Real-Time Customer-Facing Display (CFD) BroadcastChannel + LocalStorage Bridge (C-16, N-06)

import type { CfdBroadcastPayload } from '../types/pos';

const CHANNEL_NAME = 'freshmart_pos_cfd_v2';
const STORAGE_KEY = 'freshmart_pos_cfd_latest';

let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

export function broadcastToCfd(payload: CfdBroadcastPayload): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota issues
  }
  try {
    getChannel()?.postMessage(payload);
  } catch {
    // ignore channel errors
  }
}

export function loadLatestCfdPayload(): CfdBroadcastPayload | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CfdBroadcastPayload) : null;
  } catch {
    return null;
  }
}

export function subscribeToCfd(onPayload: (payload: CfdBroadcastPayload) => void): () => void {
  const ch = getChannel();
  const handleMessage = (ev: MessageEvent<CfdBroadcastPayload>) => {
    if (ev.data) onPayload(ev.data);
  };
  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === STORAGE_KEY && ev.newValue) {
      try {
        onPayload(JSON.parse(ev.newValue) as CfdBroadcastPayload);
      } catch {
        // ignore
      }
    }
  };
  ch?.addEventListener('message', handleMessage);
  window.addEventListener('storage', handleStorage);
  return () => {
    ch?.removeEventListener('message', handleMessage);
    window.removeEventListener('storage', handleStorage);
  };
}
