/**
 * Browser-compatible shim for Node's 'path' module.
 * Prevents "Module 'path' has been externalized for browser compatibility" runtime errors in Vite client code.
 */

function normalizeArray(parts: string[], allowAboveRoot: boolean): string[] {
  const res: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || p === '.') continue;
    if (p === '..') {
      if (res.length && res[res.length - 1] !== '..') {
        res.pop();
      } else if (allowAboveRoot) {
        res.push('..');
      }
    } else {
      res.push(p);
    }
  }
  return res;
}

export function join(...paths: string[]): string {
  let joined = '';
  for (let i = 0; i < paths.length; ++i) {
    const arg = paths[i];
    if (typeof arg !== 'string') {
      continue;
    }
    if (arg) {
      if (!joined) {
        joined += arg;
      } else {
        joined += '/' + arg;
      }
    }
  }
  return normalize(joined);
}

export function normalize(pathStr: string): string {
  if (typeof pathStr !== 'string') return '';
  const isAbsolute = pathStr.charCodeAt(0) === 47; /* '/' */
  const trailingSlash = pathStr.charCodeAt(pathStr.length - 1) === 47;

  let cleanPath = normalizeArray(pathStr.split('/'), !isAbsolute).join('/');
  if (!cleanPath && !isAbsolute) {
    cleanPath = '.';
  }
  if (cleanPath && trailingSlash) {
    cleanPath += '/';
  }
  return (isAbsolute ? '/' : '') + cleanPath;
}

export function resolve(...paths: string[]): string {
  let resolvedPath = '';
  let resolvedAbsolute = false;

  for (let i = paths.length - 1; i >= -1 && !resolvedAbsolute; i--) {
    const pathStr = i >= 0 ? paths[i] : '/';
    if (typeof pathStr !== 'string' || !pathStr) continue;

    resolvedPath = pathStr + '/' + resolvedPath;
    resolvedAbsolute = pathStr.charCodeAt(0) === 47; /* '/' */
  }

  resolvedPath = normalizeArray(resolvedPath.split('/'), !resolvedAbsolute).join('/');
  return (resolvedAbsolute ? '/' : '') + resolvedPath || '.';
}

export function basename(pathStr: string, ext?: string): string {
  if (typeof pathStr !== 'string') return '';
  let f = pathStr.split('/').pop() || '';
  if (ext && f.endsWith(ext)) {
    f = f.slice(0, -ext.length);
  }
  return f;
}

export function dirname(pathStr: string): string {
  if (typeof pathStr !== 'string') return '.';
  const parts = pathStr.split('/').filter(Boolean);
  if (parts.length <= 1) return pathStr.startsWith('/') ? '/' : '.';
  parts.pop();
  return (pathStr.startsWith('/') ? '/' : '') + parts.join('/');
}

export function extname(pathStr: string): string {
  if (typeof pathStr !== 'string') return '';
  const base = basename(pathStr);
  const idx = base.lastIndexOf('.');
  return idx > 0 ? base.slice(idx) : '';
}

export function isAbsolute(pathStr: string): boolean {
  return typeof pathStr === 'string' && pathStr.startsWith('/');
}

export const sep = '/';
export const delimiter = ':';

export const posix = {
  join,
  normalize,
  resolve,
  basename,
  dirname,
  extname,
  isAbsolute,
  sep,
  delimiter
};

export const win32 = posix;

const pathShim = {
  join,
  normalize,
  resolve,
  basename,
  dirname,
  extname,
  isAbsolute,
  sep,
  delimiter,
  posix,
  win32,
  default: null as any
};

pathShim.default = pathShim;

export default pathShim;
