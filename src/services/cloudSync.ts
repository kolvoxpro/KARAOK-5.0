/**
 * Real-time Multi-Device Cloud Synchronization for Karaokê 5.0
 * Connects any mobile phones (iOS / Android / 4G / 5G / WiFi), tablets,
 * laptops, TVs, and operator consoles seamlessly across different domains
 * (ais-dev, ais-pre, localhost, or production) with ultra-low latency (<50ms).
 */

const APPLET_ID = '2aa9c5b5-3c54-4029-aac4-fbcf26ac6193';
const DEFAULT_SESSION = 'KARAOKE50';

function getTopicName(sessionCode = DEFAULT_SESSION): string {
  const cleanCode = (sessionCode || DEFAULT_SESSION).replace(/[^a-zA-Z0-9_-]/g, '');
  return `karaoke50_${APPLET_ID.slice(0, 8)}_${cleanCode}`;
}

import { safeStorage } from '../utils/storage';

export interface SyncMessage {
  type: string;
  data: any;
  senderId?: string;
  timestamp: number;
}

type MessageHandler = (msg: SyncMessage) => void;

class CloudSyncService {
  private handlers: Set<MessageHandler> = new Set();
  private localEventSource: EventSource | null = null;
  private cloudEventSource: EventSource | null = null;
  private currentTopic: string = getTopicName();
  private broadcastChannel: BroadcastChannel | null = null;
  private seenMessageKeys: Set<string> = new Set();
  private clientId: string = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  private reconnectCloudTimer: any = null;
  private reconnectLocalTimer: any = null;
  private pollInterval: any = null;

  constructor() {
    if (typeof window !== 'undefined') {
      // 1. Cross-tab BroadcastChannel for same-device instant communication
      try {
        if ('BroadcastChannel' in window) {
          this.broadcastChannel = new BroadcastChannel('karaoke50_channel');
          this.broadcastChannel.onmessage = (e) => {
            if (e.data && e.data.type) {
              this.handleIncoming({
                type: e.data.type,
                data: e.data.data,
                senderId: e.data.senderId || 'local_tab',
                timestamp: e.data.timestamp || Date.now()
              });
            }
          };
        }
      } catch {}

      // 2. Start global cloud relay and local server streams
      this.connectCloudStream();
      this.connectLocalStream();

      // 3. Keep-alive catch-up polling every 8s
      this.pollInterval = setInterval(() => {
        this.pollRecentMessages().catch(() => {});
      }, 8000);

      // Re-poll on visibility change / window focus
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.pollRecentMessages().catch(() => {});
        }
      });
      window.addEventListener('online', () => {
        this.connectCloudStream();
        this.connectLocalStream();
        this.pollRecentMessages().catch(() => {});
      });
    }
  }

  public setSession(sessionCode: string) {
    const newTopic = getTopicName(sessionCode);
    if (newTopic !== this.currentTopic) {
      this.currentTopic = newTopic;
      this.connectCloudStream();
    }
  }

  public getTopic(): string {
    return this.currentTopic;
  }

  /**
   * Connect to Global Real-time Cloud Relay (ntfy.sh SSE)
   * Connects mobile phones and operator across ANY domain (ais-pre vs ais-dev),
   * ANY network (4G/5G mobile vs home WiFi) with zero authentication barriers.
   */
  private connectCloudStream() {
    if (typeof window === 'undefined') return;

    if (this.cloudEventSource) {
      try {
        this.cloudEventSource.close();
      } catch {}
      this.cloudEventSource = null;
    }

    clearTimeout(this.reconnectCloudTimer);

    try {
      const url = `https://ntfy.sh/${this.currentTopic}/sse`;
      this.cloudEventSource = new EventSource(url);

      this.cloudEventSource.onmessage = (event) => {
        try {
          const raw = JSON.parse(event.data);
          if (raw && raw.event === 'message' && raw.message) {
            const inner = typeof raw.message === 'string' ? JSON.parse(raw.message) : raw.message;
            if (inner && inner.type) {
              // Ignore self-echo
              if (inner.senderId && inner.senderId === this.clientId) {
                return;
              }
              this.handleIncoming(inner);
            }
          }
        } catch {}
      };

      this.cloudEventSource.onerror = () => {
        try {
          this.cloudEventSource?.close();
        } catch {}
        this.cloudEventSource = null;
        this.reconnectCloudTimer = setTimeout(() => {
          this.connectCloudStream();
        }, 4000);
      };
    } catch {}
  }

  /**
   * Connect to Local Server SSE (/api/realtime/stream)
   */
  private connectLocalStream() {
    if (typeof window === 'undefined') return;

    if (this.localEventSource) {
      try {
        this.localEventSource.close();
      } catch {}
      this.localEventSource = null;
    }

    clearTimeout(this.reconnectLocalTimer);

    try {
      this.localEventSource = new EventSource('/api/realtime/stream');

      this.localEventSource.onmessage = (event) => {
        try {
          const raw = JSON.parse(event.data);
          if (raw && raw.type && raw.type !== 'CONNECTED') {
            if (raw.senderId && raw.senderId === this.clientId) {
              return;
            }
            this.handleIncoming(raw);
          }
        } catch {}
      };

      this.localEventSource.onerror = () => {
        try {
          this.localEventSource?.close();
        } catch {}
        this.localEventSource = null;
        this.reconnectLocalTimer = setTimeout(() => {
          this.connectLocalStream();
        }, 5000);
      };
    } catch {}
  }

  /**
   * Process and deduplicate incoming sync messages
   */
  private handleIncoming(msg: SyncMessage) {
    if (!msg || !msg.type) return;

    // Unique deduplication key
    const specificId =
      msg.data?.item?.id ||
      msg.data?.reaction?.id ||
      msg.data?.vote?.id ||
      (msg.type === 'QUEUE_UPDATED' && Array.isArray(msg.data) ? `q_len_${msg.data.length}` : '') ||
      '';

    const msgKey = `${msg.type}_${specificId}_${msg.timestamp || 0}`;

    if (this.seenMessageKeys.has(msgKey)) {
      return; // Deduplicate
    }

    this.seenMessageKeys.add(msgKey);
    if (this.seenMessageKeys.size > 300) {
      const arr = Array.from(this.seenMessageKeys);
      this.seenMessageKeys = new Set(arr.slice(-150));
    }

    this.notifyHandlers(msg);
  }

  /**
   * Poll recent messages from global cloud relay to recover any missed packets
   */
  public async pollRecentMessages(): Promise<SyncMessage[]> {
    if (typeof window === 'undefined') return [];
    try {
      const res = await fetch(`https://ntfy.sh/${this.currentTopic}/json?since=30s&poll=1`);
      if (res.ok) {
        const text = await res.text();
        const lines = text.trim().split('\n');
        const retrieved: SyncMessage[] = [];
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const raw = JSON.parse(line);
            if (raw.event === 'message' && raw.message) {
              const inner = typeof raw.message === 'string' ? JSON.parse(raw.message) : raw.message;
              if (inner && inner.type && inner.senderId !== this.clientId) {
                this.handleIncoming(inner);
                retrieved.push(inner);
              }
            }
          } catch {}
        }
        return retrieved;
      }
    } catch {}
    return [];
  }

  public subscribe(handler: MessageHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  private notifyHandlers(msg: SyncMessage) {
    this.handlers.forEach((h) => {
      try {
        h(msg);
      } catch (err) {
        console.error('Error in sync handler:', err);
      }
    });
  }

  /**
   * Broadcast message to ALL devices globally across separate networks and tabs
   */
  public async publish(type: string, data: any) {
    const payload: SyncMessage = {
      type,
      data,
      senderId: this.clientId,
      timestamp: Date.now()
    };

    // Mark our own message key as seen so we don't process it if echoed
    const specificId =
      data?.item?.id ||
      data?.reaction?.id ||
      data?.vote?.id ||
      (type === 'QUEUE_UPDATED' && Array.isArray(data) ? `q_len_${data.length}` : '') ||
      '';
    const msgKey = `${type}_${specificId}_${payload.timestamp}`;
    this.seenMessageKeys.add(msgKey);

    // 1. Notify local handlers immediately (0ms latency for sender tab)
    this.notifyHandlers(payload);

    // 2. Broadcast to other tabs on the same computer via BroadcastChannel
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(payload);
      } catch {}
    }

    // 3. LocalStorage update to trigger storage events across windows/monitors instantly
    try {
      if (type === 'REACTION_ADDED' && data?.reaction) {
        safeStorage.setItem('karaoke50_live_reaction', JSON.stringify({ reaction: data.reaction, timestamp: Date.now() }));
      } else if (type === 'CROWD_VOTE_ADDED' && data) {
        safeStorage.setItem('karaoke50_live_crowd_vote', JSON.stringify({ ...data, timestamp: Date.now() }));
      } else if (type === 'QUEUE_UPDATED' && Array.isArray(data)) {
        safeStorage.setItem('karaoke50_offline_queue', JSON.stringify(data));
      } else if (type === 'SONG_QUEUED' && data?.item) {
        try {
          const raw = safeStorage.getItem('karaoke50_offline_queue');
          const current = raw ? JSON.parse(raw) : [];
          if (Array.isArray(current) && !current.some((q) => q.id === data.item.id)) {
            safeStorage.setItem('karaoke50_offline_queue', JSON.stringify([...current, data.item]));
          }
        } catch {}
      }
    } catch {}

    const jsonString = JSON.stringify(payload);

    // 4. Publish to server route so backend broadcasts to all SSE/Long-Poll clients & persists to DB
    try {
      fetch('/api/realtime/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: jsonString
      }).catch(() => {});
    } catch {}

    // 5. Best-effort post to cloud topic
    try {
      fetch(`https://ntfy.sh/${this.currentTopic}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: jsonString
      }).catch(() => {});
    } catch {}
  }
}

export const cloudSync = new CloudSyncService();
