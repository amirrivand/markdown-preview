const PREFIX_GZIP = 'v1.';
const PREFIX_RAW = 'v1r.';
const HASH_PARAM = 't';

/** Conservative ceiling for browser URL hashes (~1.5 MB). */
export const MAX_SHARE_URL_LENGTH = 1_500_000;

function bytesToBase64Url(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const binary = atob(normalized + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  void writer.write(copy).then(() => writer.close());
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  void writer.write(copy).then(() => writer.close());
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export async function encodeShareToken(src: string): Promise<string> {
  const rawBytes = new TextEncoder().encode(src);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await gzipBytes(rawBytes);
      return PREFIX_GZIP + bytesToBase64Url(compressed);
    } catch {
      /* fall back to raw UTF-8 base64url */
    }
  }
  return PREFIX_RAW + bytesToBase64Url(rawBytes);
}

export async function decodeShareToken(token: string): Promise<string | null> {
  const trimmed = token.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.startsWith(PREFIX_GZIP)) {
      if (typeof DecompressionStream === 'undefined') return null;
      const bytes = base64UrlToBytes(trimmed.slice(PREFIX_GZIP.length));
      const plain = await gunzipBytes(bytes);
      return new TextDecoder().decode(plain);
    }
    if (trimmed.startsWith(PREFIX_RAW)) {
      const bytes = base64UrlToBytes(trimmed.slice(PREFIX_RAW.length));
      return new TextDecoder().decode(bytes);
    }
    return null;
  } catch {
    return null;
  }
}

export function extractShareTokenFromHash(hash: string): string | null {
  if (!hash) return null;
  const clean = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!clean) return null;
  // Fast path for `#t=...`
  if (clean.startsWith(`${HASH_PARAM}=`)) {
    const val = clean.slice(HASH_PARAM.length + 1).split('&')[0];
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  }
  try {
    const params = new URLSearchParams(clean);
    return params.get(HASH_PARAM);
  } catch {
    return null;
  }
}

export type ShareBuildResult =
  | { ok: true; url: string; tokenLength: number }
  | { ok: false; reason: 'empty' | 'too-large' | 'error' };

export async function buildShareUrl(src: string): Promise<ShareBuildResult> {
  if (!src.trim()) return { ok: false, reason: 'empty' };
  try {
    const token = await encodeShareToken(src);
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}#${HASH_PARAM}=${token}`;
    if (url.length > MAX_SHARE_URL_LENGTH) {
      return { ok: false, reason: 'too-large' };
    }
    return { ok: true, url, tokenLength: token.length };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
