import { describe, expect, it } from 'vitest';
import { parseMacMemoryPressureUsedPct, parseMacVmStatUsedPct } from '../electron/memoryTelemetry';

describe('macOS Accurate Memory Telemetry Parsers', () => {
  it('parses memory_pressure -Q free percentage into real used percentage', () => {
    const sample = `The system has 34359738368 (2097152 pages with a page size of 16384).\nSystem-wide memory free percentage: 53%\n`;
    expect(parseMacMemoryPressureUsedPct(sample)).toBe(47);
    expect(parseMacMemoryPressureUsedPct('System-wide memory free percentage: 12%')).toBe(88);
    expect(parseMacMemoryPressureUsedPct('unrelated output')).toBeNull();
  });

  it('parses vm_stat output excluding reclaimable inactive/speculative/purgeable pages', () => {
    const vmStat = `
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                    56193.
Pages active:                                 514757.
Pages inactive:                               515455.
Pages speculative:                              3058.
Pages wired down:                             348548.
Pages purgeable:                               12582.
`;
    const total32Gb = 34359738368;
    const pct = parseMacVmStatUsedPct(vmStat, total32Gb);
    // Available = (56193 + 515455 + 3058 + 12582) / 2097152 = 28% -> used = 72% (never falsely 99-100%!)
    expect(pct).toBe(72);
    expect(parseMacVmStatUsedPct('', total32Gb)).toBeNull();
  });
});
