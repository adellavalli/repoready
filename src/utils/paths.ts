import path from 'node:path';

export function toPosixPath(value: string): string {
  return value.split(path.sep).join('/').split('\\').join('/');
}

export function toRelativePosix(root: string, absolute: string): string {
  return toPosixPath(path.relative(root, absolute));
}

export function isWithinRoot(root: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  if (relative === '') return true;
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}

export function looksBinary(buffer: Uint8Array): boolean {
  const limit = Math.min(buffer.length, 8192);
  for (let i = 0; i < limit; i += 1) {
    if (buffer[i] === 0) return true;
  }
  return false;
}
