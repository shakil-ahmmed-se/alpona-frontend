export type RealtimeEventType =
  | 'contact:created'
  | 'order:created'
  | 'order:updated'
  | 'inventory:updated'
  | 'social:updated';

export interface RealtimeEvent {
  type: RealtimeEventType;
  payload?: Record<string, unknown>;
  timestamp: string;
}

const API_BASE =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
  '/api/v1';
import { mockDbStore } from '../mockDb';

export function subscribeRealtimeEvents(
  onEvent: (event: RealtimeEvent) => void,
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const token = mockDbStore.loadSession()?.token;
  if (!token) return () => {};
  const source = new EventSource(`${API_BASE}/events/stream?token=${encodeURIComponent(token)}`);
  source.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as RealtimeEvent;
      if (parsed?.type) {
        onEvent(parsed);
      }
    } catch {
      // Ignore malformed SSE frames
    }
  };

  return () => {
    source.close();
  };
}
