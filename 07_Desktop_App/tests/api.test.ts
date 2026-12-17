import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { LocalAgentApiServer } from '../electron/apiServer';

describe('Local Authenticated Agent HTTP API (Section 18)', () => {
  let server: LocalAgentApiServer;
  let baseUrl = '';
  const token = 'test-rin-secret-token-1234567890';
  const receivedCommands: { cmd: string; payload: Record<string, unknown> }[] = [];

  beforeAll(async () => {
    server = new LocalAgentApiServer(
      {
        getStatus: () => ({ coreState: 'Idle', skinId: 'Skin_00_Default', expression: 'Neutral' }),
        getSkins: () => ['Skin_00_Default', 'Skin_01_LabCoat'],
        getExpressions: () => ['Neutral', 'Tsundere', 'Smile'],
        getMotions: () => ['idle', 'nod'],
        getVoices: () => [{ id: 'expr_tsundere', expression: 'Tsundere' }],
        onCommand: (cmd, payload) => {
          receivedCommands.push({ cmd, payload });
          return { delivered: true, cmd };
        },
        onShow: () => {},
        onHide: () => {},
      },
      0,
      token,
    );
    const info = await server.start();
    baseUrl = `http://${info.host}:${info.port}`;
  });

  afterAll(async () => {
    await server.stop();
  });

  it('allows public health check and blocks unauthenticated requests with 401', async () => {
    const h = await fetch(`${baseUrl}/api/health`);
    expect(h.status).toBe(200);

    const s = await fetch(`${baseUrl}/api/status`);
    expect(s.status).toBe(401);
  });

  it('serves status, skins, expressions, motions, and voices with valid Bearer token', async () => {
    const headers = { Authorization: `Bearer ${token}` };
    for (const ep of ['/api/status', '/api/skins', '/api/expressions', '/api/motions', '/api/voices']) {
      const r = await fetch(`${baseUrl}${ep}`, { headers });
      expect(r.status).toBe(200);
      const j = await r.json();
      expect(j.ok).toBe(true);
    }
  });

  it('validates POST payloads and rejects malformed input with 400', async () => {
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const bad = await fetch(`${baseUrl}/api/look-at`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ x: 99, y: 0 }),
    });
    expect(bad.status).toBe(400);

    const good = await fetch(`${baseUrl}/api/expression`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ expression: 'Tsundere', playVoice: true }),
    });
    expect(good.status).toBe(200);
    expect(receivedCommands.some((c) => c.cmd === 'expression' && c.payload.expression === 'Tsundere')).toBe(true);

    const speak = await fetch(`${baseUrl}/api/speak`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ voiceId: 'evt_electronic', expression: 'Neutral' }),
    });
    expect(speak.status).toBe(200);
  });
});
