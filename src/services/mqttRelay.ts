/**
 * Zero-dependency browser-native MQTT 3.1.1 over Secure WebSocket (wss://) client.
 * Provides instant (<50ms), unlimited real-time pub/sub across separate origins
 * (ais-pre on mobile phones <-> ais-dev on PC/TV <-> 4G/5G/WiFi) with zero polling.
 */

const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt'
];

const _nativeEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const _nativeDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;

const encoder = {
  encode(str: string): Uint8Array {
    if (_nativeEncoder) return _nativeEncoder.encode(str);
    const out: number[] = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const next = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (next & 0x3ff));
        out.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }
};

const decoder = {
  decode(bytes: Uint8Array): string {
    if (_nativeDecoder) return _nativeDecoder.decode(bytes);
    let str = '';
    for (let i = 0; i < bytes.length; i++) {
      const c = bytes[i];
      if (c < 0x80) {
        str += String.fromCharCode(c);
      } else if (c < 0xe0 && i + 1 < bytes.length) {
        str += String.fromCharCode(((c & 0x1f) << 6) | (bytes[++i] & 0x3f));
      } else if (c < 0xf0 && i + 2 < bytes.length) {
        str += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f));
      } else if (i + 3 < bytes.length) {
        const cp = ((c & 0x07) << 18) | ((bytes[++i] & 0x3f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f);
        const offset = cp - 0x10000;
        str += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
      }
    }
    return str;
  }
};

function encodeRemainingLength(length: number): number[] {
  const bytes: number[] = [];
  let x = length;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 0x80;
    bytes.push(encodedByte);
  } while (x > 0);
  return bytes;
}

function decodeRemainingLength(data: Uint8Array, offset: number): { length: number; bytesRead: number } | null {
  let multiplier = 1;
  let value = 0;
  let bytesRead = 0;
  while (bytesRead < 4) {
    if (offset + bytesRead >= data.length) return null;
    const encodedByte = data[offset + bytesRead];
    value += (encodedByte & 127) * multiplier;
    bytesRead++;
    if ((encodedByte & 128) === 0) {
      return { length: value, bytesRead };
    }
    multiplier *= 128;
  }
  return null;
}

function encodeUtf8String(str: string): Uint8Array<ArrayBuffer> {
  const bytes = encoder.encode(str);
  const out = new Uint8Array(new ArrayBuffer(2 + bytes.length));
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildPacket(fixedHeader: number, variableAndPayload: Uint8Array): Uint8Array<ArrayBuffer> {
  const remLen = encodeRemainingLength(variableAndPayload.length);
  const out = new Uint8Array(new ArrayBuffer(1 + remLen.length + variableAndPayload.length));
  out[0] = fixedHeader;
  for (let i = 0; i < remLen.length; i++) {
    out[1 + i] = remLen[i];
  }
  out.set(variableAndPayload, 1 + remLen.length);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export class MqttWsRelay {
  private ws: WebSocket | null = null;
  private topic: string;
  private clientId: string;
  private onMessage: (payload: string) => void;
  private brokerIndex = 0;
  private connected = false;
  private destroyed = false;
  private pingTimer: any = null;
  private reconnectTimer: any = null;
  private outbox: string[] = [];
  private packetId = 1;
  private consecutiveFailures = 0;

  constructor(topic: string, clientId: string, onMessage: (payload: string) => void) {
    this.topic = topic;
    this.clientId = `k50_${clientId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 23);
    this.onMessage = onMessage;
    this.connect();
  }

  public isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  public setTopic(newTopic: string) {
    if (newTopic === this.topic) return;
    this.topic = newTopic;
    if (this.isConnected()) {
      this.sendSubscribe();
    }
  }

  public publish(payload: string) {
    if (this.destroyed) return;
    if (this.isConnected()) {
      this.sendPublish(payload);
    } else {
      // Buffer recent critical messages while connecting/reconnecting
      this.outbox.push(payload);
      if (this.outbox.length > 30) {
        this.outbox = this.outbox.slice(-30);
      }
      if (!this.ws && !this.reconnectTimer) {
        this.connect();
      }
    }
  }

  public destroy() {
    this.destroyed = true;
    this.cleanupTimers();
    try {
      this.ws?.close();
    } catch {}
    this.ws = null;
    this.connected = false;
  }

  private cleanupTimers() {
    clearInterval(this.pingTimer);
    clearTimeout(this.reconnectTimer);
    this.pingTimer = null;
    this.reconnectTimer = null;
  }

  private connect() {
    if (this.destroyed || typeof WebSocket === 'undefined') return;
    this.cleanupTimers();

    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }

    const brokerUrl = BROKERS[this.brokerIndex % BROKERS.length];
    let opened = false;

    try {
      const ws = new WebSocket(brokerUrl, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      const connectTimeout = setTimeout(() => {
        if (!this.connected && this.ws === ws) {
          try {
            ws.close();
          } catch {}
        }
      }, 6000);

      ws.onopen = () => {
        opened = true;
        if (this.ws !== ws || this.destroyed) return;
        const protocolName = encodeUtf8String('MQTT');
        const fixedFields = new Uint8Array([
          0x04, // Protocol level 3.1.1
          0x02, // Clean session
          0x00, 0x3c // Keep alive: 60s
        ]);
        const clientIdBytes = encodeUtf8String(this.clientId);
        const body = concatBytes(protocolName, fixedFields, clientIdBytes);
        ws.send(buildPacket(0x10, body));
      };

      ws.onmessage = (event) => {
        if (!(event.data instanceof ArrayBuffer)) return;
        const data = new Uint8Array(event.data);
        this.parseFrames(data, connectTimeout);
      };

      ws.onerror = () => {
        // onclose will handle reconnect
      };

      ws.onclose = () => {
        clearTimeout(connectTimeout);
        if (this.ws === ws) {
          this.ws = null;
        }
        const wasConnected = this.connected;
        this.connected = false;
        clearInterval(this.pingTimer);
        this.pingTimer = null;

        if (this.destroyed) return;

        if (wasConnected || opened) {
          this.consecutiveFailures = 0;
        } else {
          this.consecutiveFailures++;
          // Switch backup broker after 2 failed attempts on current broker
          if (this.consecutiveFailures >= 2) {
            this.brokerIndex = (this.brokerIndex + 1) % BROKERS.length;
            this.consecutiveFailures = 0;
          }
        }

        const delay = wasConnected ? 1500 : Math.min(8000, 1500 * (this.consecutiveFailures + 1));
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
      };
    } catch {
      this.consecutiveFailures++;
      if (this.consecutiveFailures >= 2) {
        this.brokerIndex = (this.brokerIndex + 1) % BROKERS.length;
        this.consecutiveFailures = 0;
      }
      this.reconnectTimer = setTimeout(() => this.connect(), 3000);
    }
  }

  private parseFrames(data: Uint8Array, connectTimeout: any) {
    let offset = 0;
    while (offset < data.length) {
      const header = data[offset];
      const rem = decodeRemainingLength(data, offset + 1);
      if (!rem) break;
      const bodyStart = offset + 1 + rem.bytesRead;
      const bodyEnd = bodyStart + rem.length;
      if (bodyEnd > data.length) break;

      const packetType = header & 0xf0;
      const body = data.subarray(bodyStart, bodyEnd);

      if (packetType === 0x20 && body.length >= 2) {
        // CONNACK
        clearTimeout(connectTimeout);
        if (body[1] === 0x00) {
          this.connected = true;
          this.consecutiveFailures = 0;
          this.sendSubscribe();
          this.flushOutbox();
          this.startPing();
        } else {
          try {
            this.ws?.close();
          } catch {}
        }
      } else if (packetType === 0x30) {
        // PUBLISH
        if (body.length >= 2) {
          const qos = (header & 0x06) >> 1;
          const topicLen = (body[0] << 8) | body[1];
          let payloadOffset = 2 + topicLen;
          if (qos > 0) {
            payloadOffset += 2; // skip packet identifier
          }
          if (payloadOffset <= body.length) {
            const payloadBytes = body.subarray(payloadOffset);
            const payloadText = decoder.decode(payloadBytes);
            if (payloadText) {
              try {
                this.onMessage(payloadText);
              } catch {}
            }
          }
        }
      }

      offset = bodyEnd;
    }
  }

  private sendSubscribe() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const id = this.packetId++ & 0xffff || 1;
    const idBytes = new Uint8Array([(id >> 8) & 0xff, id & 0xff]);
    const topicBytes = encodeUtf8String(this.topic);
    const qosByte = new Uint8Array([0x00]);
    const body = concatBytes(idBytes, topicBytes, qosByte);
    this.ws.send(buildPacket(0x82, body));
  }

  private sendPublish(payload: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const topicBytes = encodeUtf8String(this.topic);
    const payloadBytes = encoder.encode(payload);
    const body = concatBytes(topicBytes, payloadBytes);
    try {
      this.ws.send(buildPacket(0x30, body));
    } catch {}
  }

  private flushOutbox() {
    while (this.outbox.length > 0 && this.isConnected()) {
      const next = this.outbox.shift();
      if (next) this.sendPublish(next);
    }
  }

  private startPing() {
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(new Uint8Array([0xc0, 0x00])); // PINGREQ
        } catch {}
      }
    }, 25000);
  }
}
