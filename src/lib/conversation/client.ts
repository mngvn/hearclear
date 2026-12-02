// Thin WebSocket client for the conversation protocol (shared/protocol.ts).
import type { ClientMessage, ServerMessage } from '../../../shared/protocol';
import { WS_URL } from '../config';

export class ConversationClient {
  private ws: WebSocket | null = null;
  private queue: Array<string | ArrayBuffer> = [];

  constructor(
    private onMessage: (m: ServerMessage) => void,
    private onClose: (reason: string) => void,
  ) {}

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(WS_URL);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      let opened = false;
      ws.onopen = () => {
        opened = true;
        for (const m of this.queue) ws.send(m);
        this.queue = [];
        resolve();
      };
      ws.onerror = () => {
        if (!opened) reject(new Error(`Can't reach the HearClear server at ${WS_URL}. Is it running?`));
      };
      ws.onclose = (e) => {
        if (opened) this.onClose(e.reason || 'connection closed');
      };
      ws.onmessage = (e) => {
        if (typeof e.data !== 'string') return;
        try {
          this.onMessage(JSON.parse(e.data) as ServerMessage);
        } catch {
          /* ignore malformed */
        }
      };
    });
  }

  send(msg: ClientMessage) {
    this.raw(JSON.stringify(msg));
  }

  sendAudio(pcm: Int16Array) {
    this.raw(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer);
  }

  private raw(data: string | ArrayBuffer) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(data);
    else this.queue.push(data);
  }

  close() {
    this.ws?.close();
    this.ws = null;
  }
}
