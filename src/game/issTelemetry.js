// Live ISS Telemetry Client (NASA / Lightstreamer ISSLIVE)
// Subscribes to NODE3000005 (Node 3 Urine Tank Fill Level %) and detects recycling drops.

import { LightstreamerClient, Subscription } from 'lightstreamer-client-web';

export class IssUrineMonitor {
  constructor({ onUpdate, onRecycleDrop } = {}) {
    this.onUpdate = onUpdate;
    this.onRecycleDrop = onRecycleDrop;
    this.status = 'CONNECTING';
    this.level = null;
    this.prevLevel = null;
    this.lastUpdated = null;
    this.recycleCount = 0;
    this.client = null;
    this.subscription = null;
  }

  start() {
    if (this.client) return;
    try {
      const client = new LightstreamerClient('https://push.lightstreamer.com', 'ISSLIVE');
      client.connectionOptions.setRetryDelay(5000);
      client.addListener({
        onStatusChange: (newStatus) => {
          if (newStatus.startsWith('CONNECTED:')) {
            this.status = 'LIVE';
          } else if (newStatus.startsWith('DISCONNECTED')) {
            this.status = 'OFFLINE';
          } else {
            this.status = 'CONNECTING';
          }
          this.onUpdate?.(this.getSnapshot());
        },
        onServerError: () => {
          this.status = 'OFFLINE';
          this.onUpdate?.(this.getSnapshot());
        }
      });

      const sub = new Subscription('MERGE', ['NODE3000005'], ['Value', 'TimeStamp']);
      sub.setRequestedSnapshot('yes');
      sub.addListener({
        onItemUpdate: (update) => {
          const raw = update.getValue('Value');
          const parsed = Number.parseFloat(raw);
          if (!Number.isFinite(parsed)) return;

          const prev = this.level;
          this.prevLevel = prev;
          this.level = parsed;
          this.lastUpdated = Date.now();
          this.status = 'LIVE';

          if (prev !== null && parsed < prev - 0.005) {
            this.recycleCount += 1;
            this.onRecycleDrop?.(prev, parsed);
          }
          this.onUpdate?.(this.getSnapshot());
        }
      });

      client.connect();
      client.subscribe(sub);
      this.client = client;
      this.subscription = sub;
    } catch {
      this.status = 'OFFLINE';
      this.onUpdate?.(this.getSnapshot());
    }
  }

  getSnapshot() {
    return {
      status: this.status,
      level: this.level,
      prevLevel: this.prevLevel,
      lastUpdated: this.lastUpdated,
      recycleCount: this.recycleCount
    };
  }
}
