/**
 * Real-time Multi-Device Cloud Synchronization for Karaokê 5.0
 * Connects any mobile phones (iOS / Android / 4G / 5G / WiFi), tablets,
 * laptops, TVs, and operator consoles seamlessly across different domains
 * (ais-dev, ais-pre, localhost, or production) with ultra-low latency (<50ms).
 *
 * Primary cross-device transport: MQTT 3.1.1 over Secure WebSocket (no polling, no 60 req/5min limit).
 * Secondary backup: ntfy.sh SSE + rare catch-up (only for critical user actions, never high-frequency ticks).
 */

import { safeStorage } from '../utils/storage';
import { MqttWsRelay } from './mqttRelay';

const APPLET_ID = '2aa9c5b5-3c54-4029-aac4-fbcf26ac6193';
const DEFAULT_SESSION = 'KARAOKE50';

function getInitialSessionCode(): string {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('session');
      if (fromUrl && fromUrl.trim()) return fromUrl.trim();
    } catch {}
  }
  return DEFAULT_SESSION;
}

function getTopicName(sessionCode = DEFAULT_SESSION): string {
  const cleanCode = (sessionCode || DEFAULT_SESSION).replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
  return `karaoke50_${APPLET_ID.slice(0, 8)}_${cleanCode || DEFAULT_SESSION}`;
}

function getMqttTopicName(sessionCode = DEFAULT_SESSION): string {
  const cleanCode = (sessionCode || DEFAULT_SESSION).replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase();
  return `karaoke50/${APPLET_ID.slice(0, 8)}/${cleanCode || DEFAULT_SESSION}`;
}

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
  private mqttRelay: MqttWsRelay | null = null;
  private currentSession: string = getInitialSessionCode();
  private currentTopic: string = getTopicName(this.currentSession);
  private currentMqttTopic: string = getMqttTopicName(this.currentSession);
  private broadcastChannel: BroadcastChannel | null = null;
  private seenMessageKeys: Set<string> = new Set();
  private clientId: string = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  private reconnectCloudTimer: any = null;
  private reconnectLocalTimer: any = null;
  private lastNtfyPollAt: number = 0;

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

      // 2. Primary cross-device real-time transport: MQTT over Secure WebSocket
      this.connectMqttRelay();

      // 3. Secondary backup: ntfy.sh SSE (no aggressive polling!) + local server SSE
      this.connectCloudStream();
      this.connectLocalStream();

      // Reconnect / light catch-up on visibility change or network restore
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          if (!this.mqttRelay?.isConnected()) {
            this.connectMqttRelay();
          }
          if (!this.cloudEventSource) {
            this.connectCloudStream();
          }
          if (!this.localEventSource) {
            this.connectLocalStream();
          }
          this.pollRecentMessages().catch(() => {});
        }
      });

      window.addEventListener('online', () => {
        this.connectMqttRelay();
        this.connectCloudStream();
        this.connectLocalStream();
        this.pollRecentMessages().catch(() => {});
      });
    }
  }

  public setSession(sessionCode: string) {
    const clean = (sessionCode || DEFAULT_SESSION).trim();
    const newTopic = getTopicName(clean);
    const newMqttTopic = getMqttTopicName(clean);
    if (newTopic !== this.currentTopic) {
      this.currentSession = clean;
      this.currentTopic = newTopic;
      this.currentMqttTopic = newMqttTopic;
      this.mqttRelay?.setTopic(newMqttTopic);
      this.connectCloudStream();
    }
  }

  public getTopic(): string {
    return this.currentTopic;
  }

  public getClientId(): string {
    return this.clientId;
  }

  private connectMqttRelay() {
    if (typeof window === 'undefined') return;
    if (this.mqttRelay) {
      if (this.mqttRelay.isConnected()) return;
      this.mqttRelay.destroy();
      this.mqttRelay = null;
    }

    try {
      this.mqttRelay = new MqttWsRelay(this.currentMqttTopic, this.clientId, (payloadText) => {
        try {
          const inner = JSON.parse(payloadText);
          if (inner && inner.type) {
            if (inner.senderId && inner.senderId === this.clientId) {
              return;
            }
            this.handleIncoming(inner);
          }
        } catch {}
      });
    } catch {}
  }

  /**
   * Secondary backup stream via ntfy.sh SSE (1 persistent connection, zero polling spam)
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
        }, 15000);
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

  private buildDedupKey(msg: SyncMessage): string {
    const specificId =
      msg.data?.item?.id ||
      msg.data?.reaction?.id ||
      msg.data?.vote?.id ||
      '';
    if (specificId) {
      return `${msg.type}_${specificId}`;
    }
    const queueHint =
      msg.type === 'QUEUE_UPDATED' && Array.isArray(msg.data)
        ? `q_len_${msg.data.length}`
        : '';
    return `${msg.type}_${queueHint}_${msg.senderId || ''}_${msg.timestamp || 0}`;
  }

  /**
   * Process and deduplicate incoming sync messages
   */
  private handleIncoming(msg: SyncMessage) {
    if (!msg || !msg.type) return;

    const msgKey = this.buildDedupKey(msg);
    if (this.seenMessageKeys.has(msgKey)) {
      return;
    }

    this.seenMessageKeys.add(msgKey);
    if (this.seenMessageKeys.size > 400) {
      const arr = Array.from(this.seenMessageKeys);
      this.seenMessageKeys = new Set(arr.slice(-200));
    }

    this.notifyHandlers(msg);
  }

  /**
   * Throttled catch-up poll on startup/visibility/online (at most once every 20s)
   * so we never hit ntfy.sh's 60 requests / 5 minutes rate limit.
   */
  public async pollRecentMessages(): Promise<SyncMessage[]> {
    if (typeof window === 'undefined') return [];
    const now = Date.now();
    if (now - this.lastNtfyPollAt < 20000) return [];
    this.lastNtfyPollAt = now;

    try {
      const res = await fetch(`https://ntfy.sh/${this.currentTopic}/json?since=2m&poll=1`);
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
   * Broadcast message to ALL devices globally across separate networks and domains
   */
  public async publish(type: string, data: any) {
    const payload: SyncMessage = {
      type,
      data,
      senderId: this.clientId,
      timestamp: Date.now()
    };

    const msgKey = this.buildDedupKey(payload);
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
            const hasActive = current.some((q) => q && q.status !== 'finished');
            const safeItem = hasActive ? { ...data.item, status: 'waiting' } : data.item;
            safeStorage.setItem('karaoke50_offline_queue', JSON.stringify([...current, safeItem]));
          }
        } catch {}
      }
    } catch {}

    // Skip high-frequency local-only heartbeats/ticks for HTTP server publish and external cloud relays
    const isLocalOnly =
      type === 'PUBLIC_SCREEN_HEARTBEAT' ||
      type === 'PUBLIC_SCREEN_CLOSED' ||
      type === 'INTERMISSION_TICK';

    if (isLocalOnly) return;

    const jsonString = JSON.stringify(payload);

    // 4. Publish to local backend route (same-origin SSE/Long-Poll + DB persistence)
    try {
      fetch('/api/realtime/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: jsonString
      }).catch(() => {});
    } catch {}

    // 5. Primary cross-device relay: MQTT over WSS (instant, unlimited, works across ais-pre <-> ais-dev)
    if (this.mqttRelay) {
      this.mqttRelay.publish(jsonString);
    }

    // 6. Backup HTTP push to ntfy.sh ONLY for critical song queue events
    // (preserves ntfy.sh 250 msg/day quota for recovery if a tab opens later)
    const isCriticalQueueEvent = type === 'SONG_QUEUED' || type === 'QUEUE_UPDATED' || type === 'SONG_STARTED';
    if (isCriticalQueueEvent) {
      try {
        fetch(`https://ntfy.sh/${this.currentTopic}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: jsonString
        }).catch(() => {});
      } catch {}
    }
  }
}

export const cloudSync = new CloudSyncService();
