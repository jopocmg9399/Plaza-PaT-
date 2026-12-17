import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function formatLocation(location: any) {
  if (!location) return '';
  const { municipality, province, locality } = location;
  const parts = [];
  if (locality && locality.trim()) parts.push(locality.trim());
  if (municipality && municipality.trim()) parts.push(municipality.trim());
  if (province && province.trim()) parts.push(province.trim());
  return parts.join(', ') + (parts.length > 0 ? ', Cuba' : 'Cuba');
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function cleanPackagingName(name: string | undefined | null): string {
  if (!name) return '';
  return name.replace(/\s*[xX]\s*\d+\s*$/, '').trim();
}

export function getProxyImageUrl(url: string | undefined | null): string {
  if (!url || typeof url !== 'string') return '';
  let trimmedUrl = url.trim();
  if (!trimmedUrl || trimmedUrl.includes('picsum.photos')) return '';

  if (
    trimmedUrl.includes('photo-1583947215259-38e31be8751f') ||
    trimmedUrl.includes('photo-1585829365295-ab7cd400c167')
  ) {
    return '/detergente_multiuso.jpg';
  }
  if (
    trimmedUrl.includes('photo-1607006314644-88cb2066d120') ||
    trimmedUrl.includes('photo-1607006482602-763321528659')
  ) {
    return '/jabon_bano.jpg';
  }
  if (trimmedUrl.includes('photo-1551462147-ff29053bfc14')) {
    return '/frijoles_negros.jpg';
  }

  // Si ya es un asset local o data url o ya tiene proxy, retornar directo
  if (trimmedUrl.startsWith('/') || trimmedUrl.startsWith('data:') || trimmedUrl.startsWith('/api/proxy-image')) {
    return trimmedUrl;
  }

  // Google Drive conversion
  if (trimmedUrl.includes('drive.google.com') || trimmedUrl.includes('docs.google.com')) {
    const match = trimmedUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
                  trimmedUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
                  trimmedUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (match && match[1]) {
      const googleDirect = `https://lh3.googleusercontent.com/d/${match[1]}`;
      return `/api/proxy-image?url=${encodeURIComponent(googleDirect)}`;
    }
  }

  // Servicios de Google y Firebase bloqueados para IPs de Cuba: usar proxy de servidor transparente
  if (
    trimmedUrl.includes('googleusercontent.com') ||
    trimmedUrl.includes('firebasestorage.googleapis.com') ||
    trimmedUrl.includes('storage.googleapis.com') ||
    trimmedUrl.includes('googleapis.com') ||
    trimmedUrl.includes('firebaseio.com')
  ) {
    return `/api/proxy-image?url=${encodeURIComponent(trimmedUrl)}`;
  }

  return trimmedUrl;
}

export function getWebPImageUrl(url: string | undefined | null, width = 600, quality = 80): string {
  const rawUrl = getProxyImageUrl(url);
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/api/proxy-image')) {
    return rawUrl;
  }
  // Google UserContent (lh3.googleusercontent.com) -> -rw flag produces WebP automatically
  if (rawUrl.includes('googleusercontent.com')) {
    const baseUrl = rawUrl.split('=')[0];
    return `${baseUrl}=w${width}-rw`;
  }
  // Unsplash images
  if (rawUrl.includes('images.unsplash.com') || rawUrl.includes('unsplash.com')) {
    const cleanUrl = rawUrl.split('?')[0];
    return `${cleanUrl}?fm=webp&w=${width}&q=${quality}&fit=crop`;
  }
  // Picsum Photos
  if (rawUrl.includes('picsum.photos')) {
    if (rawUrl.includes('.webp')) return rawUrl;
    return `${rawUrl.replace(/\/\d+\/\d+/, `/${width}/${width}`)}.webp`;
  }
  return rawUrl;
}

/**
 * Normalizes text for search comparison:
 * - Converts to lower case
 * - Strips accents / diacritics (á -> a, é -> e, etc.)
 * - Replaces punctuation with whitespace
 */
export function normalizeSearchText(text?: string | null): string {
  if (!text || typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if all search query tokens match the combined target strings.
 * Supports multi-word matching e.g. "cerveza cristal" or "arroz 1kg".
 */
export function matchesSearchTokens(
  targets: (string | undefined | null | number)[],
  queryText: string
): boolean {
  const normalizedQuery = normalizeSearchText(queryText);
  if (!normalizedQuery) return true;
  
  const tokens = normalizedQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;

  const combinedTarget = normalizeSearchText(
    targets
      .filter((t): t is string | number => t !== undefined && t !== null)
      .map(String)
      .join(' ')
  );
  const targetWords = combinedTarget.split(' ').filter(Boolean);

  return tokens.every((token) =>
    targetWords.some(
      (word) =>
        word === token ||
        word.startsWith(token) ||
        (token.length >= 4 && word.includes(token))
    )
  );
}

/**
 * Converts text to uppercase while keeping the exact brand spelling "PaTí" / "PaTí+".
 */
export function formatBrandUpper(text?: string | null, fallback = 'PaTí'): string {
  const source = (text || fallback).trim();
  if (!source) return fallback;
  return source
    .toUpperCase()
    .replace(/(^|[^A-Za-zÀ-ÖØ-öø-ÿ0-9_])PAT[IÍ](\+?)(?=[^A-Za-zÀ-ÖØ-öø-ÿ0-9_]|$)/g, '$1PaTí$2');
}
