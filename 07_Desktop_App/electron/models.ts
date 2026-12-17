import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export type ModelInfo = { id: string; nameCn: string; kind: string; bundled?: boolean };
export type ModelData = {
  kind: string;
  bytes: Uint8Array;
  background?: ModelData;
  atlas?: string;
  pages?: Record<string, Uint8Array>;
};

function read(file: string, limit = 64) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > limit * 1024 * 1024 || !stat.size) throw Error('文件为空、过大或不是普通文件');
  return fs.readFileSync(file);
}

export function modelData(file: string): ModelData {
  const base = file.replace(/\.skel\.txt$/i, '.skel');
  const kind = path.extname(base).slice(1).toLowerCase();
  if (!['p2lrt', 'png', 'webp', 'json', 'skel'].includes(kind)) throw Error('不支持此模型格式');
  const bytes = read(file, 128);
  if (kind !== 'skel' && kind !== 'json') return { kind, bytes };
  const stem = base.slice(0, -kind.length);
  const atlasFile = [stem + 'atlas', stem + 'atlas.txt'].find((f) => fs.existsSync(f));
  if (!atlasFile) throw Error('缺少与骨骼同名的 .atlas 或 .atlas.txt 文件');
  const atlas = read(atlasFile, 4).toString('utf8');
  const pages: Record<string, Uint8Array> = {};
  let total = 0;
  for (const block of atlas.trim().split(/\r?\n\s*\r?\n/)) {
    const name = block.split(/\r?\n/)[0].trim();
    if (!/^[^\\/:]+\.(png|jpg|jpeg|webp)$/i.test(name)) throw Error('图集只支持同目录图片');
    pages[name] = read(path.join(path.dirname(file), name));
    if ((total += pages[name].length) > 128 * 1024 * 1024 || Object.keys(pages).length > 16)
      throw Error('图集过大');
  }
  return { kind, bytes, atlas, pages };
}

export class ModelLibrary {
  private files: Record<string, string> = {};
  private builtins: (ModelInfo & { file: string; background?: string })[] = [];
  constructor(
    private index: string,
    private dir = '',
  ) {
    if (dir && fs.existsSync(path.join(dir, 'index.json'))) {
      const items = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
      this.builtins = items.map((m: any) => ({ ...m, kind: path.extname(m.file).slice(1), bundled: true }));
    }
    if (fs.existsSync(index)) this.files = JSON.parse(fs.readFileSync(index, 'utf8'));
  }
  list(): ModelInfo[] {
    return [
      ...this.builtins,
      ...Object.entries(this.files).map(([id, file]) => ({
        id,
        nameCn: path.basename(file),
        kind: path
          .extname(file.replace(/\.skel\.txt$/i, '.skel'))
          .slice(1)
          .toLowerCase(),
      })),
    ];
  }
  add(file: string) {
    modelData(file);
    const id = createHash('sha256').update(file).digest('hex').slice(0, 20);
    this.files[id] = file;
    this.save();
    return id;
  }
  remove(id: string) {
    delete this.files[id];
    this.save();
  }
  load(id: string) {
    const asset = this.builtins.find((m) => m.id === id);
    if (asset) {
      const model = modelData(path.join(this.dir, asset.file));
      if (asset.background) model.background = modelData(path.join(this.dir, asset.background));
      return model;
    }
    if (!Object.hasOwn(this.files, id)) throw Error('请选择已导入的模型');
    return modelData(this.files[id]);
  }
  private save() {
    fs.writeFileSync(this.index, JSON.stringify(this.files), { mode: 0o600 });
  }
}
