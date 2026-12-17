/**
 * Project RIN — Local Authenticated HTTP & WebSocket External Agent API (Section 18)
 * Strictly bound to 127.0.0.1 with Bearer token auth, Zod schema validation, token-bucket rate limiting,
 * and ZERO arbitrary shell execution.
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';

const ExpressionSchema = z.object({
  expression: z.string().min(1).max(40),
  secondary: z.string().min(1).max(40).optional(),
  secondaryWeight: z.number().min(0).max(1).optional(),
  playVoice: z.boolean().optional(),
});

const MotionSchema = z.object({
  motion: z.string().min(1).max(40),
  prop: z.string().min(1).max(40).optional(),
});

const SkinSchema = z.object({
  skinId: z.string().min(1).max(64),
});

const SpeakSchema = z.object({
  text: z.string().max(400).optional(),
  voiceId: z.string().min(1).max(64).optional(),
  expression: z.string().min(1).max(40).optional(),
  audioUrl: z.string().url().max(1024).optional(),
  audioBase64: z.string().max(10 * 1024 * 1024).optional(),
  mimeType: z.string().max(64).optional(),
  useColabTts: z.boolean().optional(),
  speaker: z.enum(['rin', 'electronic', 'phone']).optional(),
  language: z.enum(['Chinese', 'Japanese', 'English']).optional(),
});

const LookAtSchema = z.object({
  x: z.number().min(-1).max(1),
  y: z.number().min(-1).max(1),
  durationMs: z.number().min(100).max(30000).optional(),
});

const NotificationSchema = z.object({
  title: z.string().max(100).optional(),
  text: z.string().min(1).max(400),
  expression: z.string().min(1).max(40).optional(),
  voiceId: z.string().min(1).max(64).optional(),
  agentStatus: z.enum(['idle', 'working', 'thinking', 'completed', 'failed', 'waiting']).optional(),
});

const StateSchema = z.object({
  state: z.enum([
    'Idle', 'Observing', 'Thinking', 'Working', 'Talking', 'Annoyed',
    'Dragging', 'Walking', 'Sitting', 'Sleeping', 'Waking', 'ChangingSkin',
  ]).optional(),
  agentStatus: z.enum(['idle', 'working', 'thinking', 'completed', 'failed', 'waiting']).optional(),
});

export interface AgentApiCallbacks {
  getStatus: () => Promise<Record<string, unknown>> | Record<string, unknown>;
  getSkins: () => unknown[];
  getExpressions: () => unknown[];
  getMotions: () => string[];
  getVoices: () => unknown[];
  onCommand: (cmd: string, payload: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
  onShow: () => void;
  onHide: () => void;
}

export class LocalAgentApiServer {
  private server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private clients = new Set<WebSocket>();
  private port: number;
  private token: string;
  private callbacks: AgentApiCallbacks;

  // Token-bucket rate limiter (60 req / 10s per loopback client)
  private bucketTokens = 60;
  private lastRefill = Date.now();

  constructor(callbacks: AgentApiCallbacks, port = 38474, token?: string) {
    this.callbacks = callbacks;
    this.port = port;
    this.token = token || this.loadOrCreateToken();
  }

  private loadOrCreateToken(): string {
    const dir = path.join(process.env.PET_DATA_DIR || os.tmpdir(), 'rintohsakadesktoppet');
    const tokFile = path.join(dir, 'api_token');
    try {
      if (fs.existsSync(tokFile)) {
        const existing = fs.readFileSync(tokFile, 'utf-8').trim();
        if (existing.length >= 24) return existing;
      }
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const fresh = crypto.randomBytes(24).toString('hex');
      fs.writeFileSync(tokFile, fresh, { mode: 0o600 });
      return fresh;
    } catch {
      return crypto.randomBytes(24).toString('hex');
    }
  }

  getInfo(): { host: string; port: number; token: string } {
    return { host: '127.0.0.1', port: this.port, token: this.token };
  }

  private consumeRateLimit(): boolean {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000;
    this.bucketTokens = Math.min(60, this.bucketTokens + elapsed * 6);
    this.lastRefill = now;
    if (this.bucketTokens < 1) return false;
    this.bucketTokens -= 1;
    return true;
  }

  private isAuthorized(req: http.IncomingMessage, urlObj: URL): boolean {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      const provided = header.slice(7).trim();
      return this.safeEqual(provided, this.token);
    }
    const qTok = urlObj.searchParams.get('token');
    if (qTok) return this.safeEqual(qTok, this.token);
    return false;
  }

  private safeEqual(a: string, b: string): boolean {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  }

  private readJsonBody(req: http.IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
      let total = 0;
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > 12 * 1024 * 1024) {
          reject(new Error('Payload too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (chunks.length === 0) return resolve({});
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')));
        } catch {
          reject(new Error('Invalid JSON body'));
        }
      });
      req.on('error', reject);
    });
  }

  private sendJson(res: http.ServerResponse, status: number, body: unknown): void {
    const data = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  }

  broadcast(event: string, data: unknown): void {
    const msg = JSON.stringify({ event, data, ts: Date.now() });
    for (const ws of this.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(msg);
      }
    }
  }

  async start(): Promise<{ host: string; port: number; token: string }> {
    if (this.server) return this.getInfo();

    this.server = http.createServer(async (req, res) => {
      try {
        const urlObj = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
        const pathname = urlObj.pathname;
        const method = (req.method || 'GET').toUpperCase();

        if (!this.consumeRateLimit()) {
          return this.sendJson(res, 429, { ok: false, error: 'Rate limit exceeded' });
        }

        // Public health ping without leaking sensitive data
        if (method === 'GET' && pathname === '/api/health') {
          return this.sendJson(res, 200, { ok: true, service: 'Project RIN', version: '1.0.0' });
        }

        // All operational routes require Bearer token authentication
        if (!this.isAuthorized(req, urlObj)) {
          return this.sendJson(res, 401, { ok: false, error: 'Unauthorized: provide Authorization: Bearer <token>' });
        }

        if (method === 'GET' && pathname === '/api/status') {
          const status = await this.callbacks.getStatus();
          return this.sendJson(res, 200, { ok: true, ...status });
        }
        if (method === 'GET' && pathname === '/api/skins') {
          return this.sendJson(res, 200, { ok: true, skins: this.callbacks.getSkins() });
        }
        if (method === 'GET' && pathname === '/api/expressions') {
          return this.sendJson(res, 200, { ok: true, expressions: this.callbacks.getExpressions() });
        }
        if (method === 'GET' && pathname === '/api/motions') {
          return this.sendJson(res, 200, { ok: true, motions: this.callbacks.getMotions() });
        }
        if (method === 'GET' && pathname === '/api/voices') {
          return this.sendJson(res, 200, { ok: true, voices: this.callbacks.getVoices() });
        }

        if (method === 'POST') {
          const rawBody = await this.readJsonBody(req);

          if (pathname === '/api/expression') {
            const parsed = ExpressionSchema.safeParse(rawBody);
            if (!parsed.success) return this.sendJson(res, 400, { ok: false, error: parsed.error.issues });
            const out = await this.callbacks.onCommand('expression', parsed.data);
            return this.sendJson(res, 200, { ok: true, ...out });
          }
          if (pathname === '/api/motion') {
            const parsed = MotionSchema.safeParse(rawBody);
            if (!parsed.success) return this.sendJson(res, 400, { ok: false, error: parsed.error.issues });
            const out = await this.callbacks.onCommand('motion', parsed.data);
            return this.sendJson(res, 200, { ok: true, ...out });
          }
          if (pathname === '/api/skin') {
            const parsed = SkinSchema.safeParse(rawBody);
            if (!parsed.success) return this.sendJson(res, 400, { ok: false, error: parsed.error.issues });
            const out = await this.callbacks.onCommand('skin', parsed.data);
            return this.sendJson(res, 200, { ok: true, ...out });
          }
          if (pathname === '/api/speak') {
            const parsed = SpeakSchema.safeParse(rawBody);
            if (!parsed.success) return this.sendJson(res, 400, { ok: false, error: parsed.error.issues });
            const out = await this.callbacks.onCommand('speak', parsed.data);
            return this.sendJson(res, 200, { ok: true, ...out });
          }
          if (pathname === '/api/look-at') {
            const parsed = LookAtSchema.safeParse(rawBody);
            if (!parsed.success) return this.sendJson(res, 400, { ok: false, error: parsed.error.issues });
            const out = await this.callbacks.onCommand('look-at', parsed.data);
            return this.sendJson(res, 200, { ok: true, ...out });
          }
          if (pathname === '/api/notification') {
            const parsed = NotificationSchema.safeParse(rawBody);
            if (!parsed.success) return this.sendJson(res, 400, { ok: false, error: parsed.error.issues });
            const out = await this.callbacks.onCommand('notification', parsed.data);
            return this.sendJson(res, 200, { ok: true, ...out });
          }
          if (pathname === '/api/state') {
            const parsed = StateSchema.safeParse(rawBody);
            if (!parsed.success) return this.sendJson(res, 400, { ok: false, error: parsed.error.issues });
            const out = await this.callbacks.onCommand('state', parsed.data);
            return this.sendJson(res, 200, { ok: true, ...out });
          }
          if (pathname === '/api/show') {
            this.callbacks.onShow();
            return this.sendJson(res, 200, { ok: true, visible: true });
          }
          if (pathname === '/api/hide') {
            this.callbacks.onHide();
            return this.sendJson(res, 200, { ok: true, visible: false });
          }
        }

        return this.sendJson(res, 404, { ok: false, error: `Route not found: ${method} ${pathname}` });
      } catch (err: any) {
        return this.sendJson(res, 400, { ok: false, error: err?.message || 'Bad request' });
      }
    });

    this.wss = new WebSocketServer({ noServer: true });
    this.server.on('upgrade', (req, socket, head) => {
      const urlObj = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
      if (urlObj.pathname !== '/ws' || !this.isAuthorized(req, urlObj)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      this.wss!.handleUpgrade(req, socket, head, (ws) => {
        this.clients.add(ws);
        ws.on('close', () => this.clients.delete(ws));
        ws.on('message', async (raw) => {
          try {
            const msg = JSON.parse(raw.toString('utf-8'));
            if (msg?.cmd && typeof msg.cmd === 'string') {
              const allowed = new Set(['expression', 'motion', 'skin', 'speak', 'look-at', 'notification', 'state']);
              if (allowed.has(msg.cmd)) {
                const result = await this.callbacks.onCommand(msg.cmd, msg.payload ?? {});
                ws.send(JSON.stringify({ ok: true, id: msg.id, result }));
              }
            }
          } catch {}
        });
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && this.port !== 0) {
          this.port = 0;
          this.server!.listen(0, '127.0.0.1', () => resolve());
        } else {
          reject(err);
        }
      });
      this.server!.listen(this.port, '127.0.0.1', () => {
        const addr = this.server!.address();
        if (addr && typeof addr === 'object') this.port = addr.port;
        resolve();
      });
    });

    return this.getInfo();
  }

  async stop(): Promise<void> {
    for (const ws of this.clients) {
      try { ws.close(); } catch {}
    }
    this.clients.clear();
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    if (this.server) {
      await new Promise<void>((resolve) => this.server!.close(() => resolve()));
      this.server = null;
    }
  }
}
