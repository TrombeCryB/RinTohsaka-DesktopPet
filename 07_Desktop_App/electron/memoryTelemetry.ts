/**
 * Project RIN — Accurate Cross-Platform Memory Telemetry Parser
 * On macOS, Node's os.freemem() only counts completely untouched `Pages free` (often 1-2%),
 * falsely reporting 98-100% RAM usage even on a healthy idle Mac.
 * These pure parsers read macOS `memory_pressure -Q` (kernel free %) and `vm_stat`
 * (excluding reclaimable inactive/speculative/purgeable pages) accurately.
 */

export function parseMacMemoryPressureUsedPct(stdout: string): number | null {
  const m = /System-wide memory free percentage:\s*(\d+(?:\.\d+)?)%/i.exec(stdout || '');
  if (!m) return null;
  const freePct = Number(m[1]);
  if (!Number.isFinite(freePct)) return null;
  return Math.max(0, Math.min(100, Math.round(100 - freePct)));
}

export function parseMacVmStatUsedPct(stdout: string, totalBytes: number): number | null {
  if (!stdout || !totalBytes || totalBytes <= 0) return null;
  const pageMatch = /page size of\s+(\d+)\s+bytes/i.exec(stdout);
  const pageSize = pageMatch ? Number(pageMatch[1]) : 16384;
  if (!Number.isFinite(pageSize) || pageSize <= 0) return null;

  const readPages = (label: string): number => {
    const re = new RegExp(`${label}:\\s*(\\d+)`, 'i');
    const m = re.exec(stdout);
    return m ? Number(m[1]) : 0;
  };

  const free = readPages('Pages free');
  const inactive = readPages('Pages inactive');
  const speculative = readPages('Pages speculative');
  const purgeable = readPages('Pages purgeable');
  const availableBytes = (free + inactive + speculative + purgeable) * pageSize;
  if (availableBytes <= 0) return null;

  const usedPct = Math.round(((totalBytes - availableBytes) / totalBytes) * 100);
  return Math.max(0, Math.min(100, usedPct));
}
