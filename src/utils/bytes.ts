const UNITS: Record<string, number> = { b: 1, kb: 1000, mb: 1000 ** 2, gb: 1000 ** 3, kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3 };

export function parseByteSize(input: string | number, label = 'size'): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) throw new Error(`${label} must be a non-negative number`);
    return Math.floor(input);
  }
  const match = /^\s*(\d+(?:\.\d+)?)\s*([a-z]*)\s*$/i.exec(input);
  if (!match) throw new Error(`${label} must look like 1024, "512KB" or "10MB" (got "${input}")`);
  const amount = Number.parseFloat(match[1] as string);
  const unit = (match[2] ?? '').toLowerCase() || 'b';
  const multiplier = UNITS[unit];
  if (multiplier === undefined) throw new Error(`${label} has an unknown unit "${unit}"`);
  return Math.floor(amount * multiplier);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[index]}`;
}
