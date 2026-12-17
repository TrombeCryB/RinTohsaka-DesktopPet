import { it, expect, vi, afterEach } from 'vitest';
import { AiBrainManager, DEFAULT_AI_BRAIN_CONFIG } from '../electron/aiBrain';
vi.mock('electron', () => ({ desktopCapturer: {}, powerMonitor: {} }));
afterEach(() => vi.unstubAllGlobals());
it('only attaches an image with permission and a request', async () => {
  const ai = new AiBrainManager();
  const stub = vi.spyOn(ai, 'captureScreenJpegDataUrl').mockResolvedValue('data:image/jpeg;base64,TEST');
  const post = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ choices: [{ message: { content: '{"replyJp":"はい","replyCn":"好"}' } }] }),
  );
  vi.stubGlobal('fetch', post);
  for (const [allowScreenVision, requestScreen] of [
    [false, true],
    [true, false],
    [true, true],
  ]) {
    const result = await ai.runCompanionTurn({ ...DEFAULT_AI_BRAIN_CONFIG, allowScreenVision }, { requestScreen });
    const sent = JSON.parse(String(post.mock.calls.at(-1)![1].body));
    expect(result.usedScreenVision).toBe(allowScreenVision && requestScreen);
    expect(JSON.stringify(sent.messages)).toContain(
      allowScreenVision && requestScreen ? 'data:image/jpeg' : 'user',
    );
    expect(JSON.stringify(sent).includes('data:image/jpeg')).toBe(allowScreenVision && requestScreen);
  }
  expect(stub).toHaveBeenCalledOnce();
});
