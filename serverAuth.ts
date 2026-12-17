import crypto from 'crypto';
import type { Request, Response } from 'express';
import firebaseConfig from './firebase-applet-config.json';

const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const PLATFORM_ADMIN_EMAILS = new Set<string>(
  [
    'jopocmg9399@gmail.com',
    ...(process.env.PLATFORM_ADMIN_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  ]
);

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isPlatformAdmin: boolean;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;
let inFlightCertFetch: Promise<Record<string, string>> | null = null;

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  const parsed = match ? Number(match[1]) : 3600;
  return Number.isFinite(parsed) && parsed > 60 ? parsed : 3600;
}

async function fetchGoogleSecureTokenCerts(forceRefresh: boolean = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  if (inFlightCertFetch) {
    return inFlightCertFetch;
  }

  inFlightCertFetch = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(SECURETOKEN_CERTS_URL, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching Firebase public certs`);
      }
      const certs = (await res.json()) as Record<string, string>;
      const maxAge = parseMaxAgeSeconds(res.headers.get('cache-control'));
      certCache = {
        certs,
        expiresAt: Date.now() + maxAge * 1000,
      };
      return certs;
    } finally {
      clearTimeout(timer);
      inFlightCertFetch = null;
    }
  })();

  return inFlightCertFetch;
}

function decodeBase64UrlToBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64');
}

function decodeJsonSegment<T = Record<string, any>>(segment: string): T | null {
  try {
    const raw = decodeBase64UrlToBuffer(segment).toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJsonSegment<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeJsonSegment<Record<string, any>>(payloadB64);
  if (!header || !payload) return null;

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;

  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null;

  let certs = await fetchGoogleSecureTokenCerts(false).catch(() => null);
  if (!certs) return null;

  let pemCert = certs[header.kid];
  if (!pemCert) {
    certs = await fetchGoogleSecureTokenCerts(true).catch(() => null);
    if (!certs || !certs[header.kid]) return null;
    pemCert = certs[header.kid];
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureBuf = decodeBase64UrlToBuffer(signatureB64);
  const isSignatureValid = verifier.verify(pemCert, signatureBuf);
  if (!isSignatureValid) return null;

  const email = typeof payload.email === 'string' ? payload.email.toLowerCase().trim() : '';
  const emailVerified = payload.email_verified === true;
  const isPlatformAdmin = Boolean(emailVerified && email && PLATFORM_ADMIN_EMAILS.has(email));

  return {
    uid: payload.sub,
    email,
    emailVerified,
    isPlatformAdmin,
  };
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function verifyOptionalFirebaseAuth(req: Request): Promise<VerifiedFirebaseUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  try {
    return await verifyFirebaseIdToken(token);
  } catch {
    return null;
  }
}

export async function requireFirebaseAuth(
  req: Request,
  res: Response
): Promise<VerifiedFirebaseUser | null> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Autenticación requerida. Inicia sesión con Google.' });
    return null;
  }
  const verified = await verifyOptionalFirebaseAuth(req);
  if (!verified || !verified.emailVerified) {
    res.status(401).json({ error: 'Sesión inválida o expirada. Vuelve a iniciar sesión.' });
    return null;
  }
  return verified;
}

export async function requirePlatformAdmin(
  req: Request,
  res: Response
): Promise<VerifiedFirebaseUser | null> {
  const verified = await requireFirebaseAuth(req, res);
  if (!verified) return null;
  if (!verified.isPlatformAdmin) {
    res.status(403).json({ error: 'Acceso restringido al Administrador de la Plaza.' });
    return null;
  }
  return verified;
}
