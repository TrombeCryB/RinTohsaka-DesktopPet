import { it, expect } from 'vitest';
import { ModelLibrary, modelData } from '../electron/models';
import { CustomVoicePackLoader } from '../electron/customVoicePack';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

it('lists local models across restarts, resolves .skel.txt and prevents atlas traversal', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'model-'));
  try {
    const file = path.join(dir, 'demo.skel.txt'),
      index = path.join(dir, 'library.json');
    fs.writeFileSync(file, 'demo');
    fs.writeFileSync(path.join(dir, 'demo.png'), 'sample');
    const atlas = path.join(dir, 'demo.atlas.txt');
    fs.writeFileSync(atlas, 'demo.png\nsize: 1,1\n');
    const lib = new ModelLibrary(index),
      id = lib.add(file);
    expect(new ModelLibrary(index).load(id).pages?.['demo.png']).toHaveLength(6);
    lib.remove(id);
    expect(fs.existsSync(file)).toBe(true);
    expect(() => lib.load(id)).toThrow();
    fs.writeFileSync(atlas, '../test.png\n');
    expect(() => modelData(file)).toThrow();
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
it('indexes local recordings and ignores external symlinks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-'));
  try {
    fs.mkdirSync(path.join(dir, 'pack'));
    fs.writeFileSync(path.join(dir, 'pack', 'hello.mp3'), 'test');
    fs.symlinkSync(path.join(dir, 'pack', 'hello.mp3'), path.join(dir, 'shortcut.mp3'));
    const r = new CustomVoicePackLoader().loadFromDirectory(dir);
    expect(r.count).toBe(1);
    expect(r.entries[0].subtitle).toBe('hello');
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
