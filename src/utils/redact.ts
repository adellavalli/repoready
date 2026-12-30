const PREFIX = /^[A-Za-z]{1,8}[-_]/;

export function redactSecret(value: string): string {
  const prefix = PREFIX.exec(value)?.[0] ?? '';
  return `${prefix}••••••••`;
}

export function redactForDisplay(value: string, keep = 3): string {
  if (value.length <= keep * 2) return '•'.repeat(Math.max(4, value.length));
  return `${value.slice(0, keep)}•••${value.slice(-keep)}`;
}
