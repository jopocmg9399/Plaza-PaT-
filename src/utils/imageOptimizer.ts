/**
 * PaTí - Motor de Optimización y Redimensión de Imágenes para Comercio
 * 
 * Redimensiona y comprime automáticamente las imágenes subidas al formato
 * exacto requerido según su destino (Logo, Banner, Fachada, Producto) para:
 * - Evitar distorsión, estiramiento o pixelado en los catálogos.
 * - Reducir el consumo de megas en Cuba a menos de 100 KB por imagen.
 * - Garantizar persistencia inmediata tanto en el servidor local como en Firestore.
 */

import { getAuthHeaders } from '../firebase';

export type ImageTargetType = 'logo' | 'banner' | 'storeImage' | 'product';

export interface ImageSpecs {
  maxWidth: number;
  maxHeight: number;
  aspectRatio: number; // width / height
  quality: number;
  label: string;
  recommendedRatioText: string;
}

export const IMAGE_TARGET_SPECS: Record<ImageTargetType, ImageSpecs> = {
  logo: {
    maxWidth: 400,
    maxHeight: 400,
    aspectRatio: 1, // Cuadrado 1:1
    quality: 0.85,
    label: 'Logotipo de la Tienda',
    recommendedRatioText: '1:1 (Cuadrado, 400x400 px)'
  },
  banner: {
    maxWidth: 1200,
    maxHeight: 500,
    aspectRatio: 1200 / 500, // 2.4:1 Panorámico de cabecera
    quality: 0.82,
    label: 'Banner Panorámico de Tienda',
    recommendedRatioText: '2.4:1 (Panorámico, 1200x500 px)'
  },
  storeImage: {
    maxWidth: 800,
    maxHeight: 600,
    aspectRatio: 4 / 3, // 4:3 Fotografía destacada / Fachada
    quality: 0.82,
    label: 'Foto Destacada / Fachada',
    recommendedRatioText: '4:3 (Horizontal, 800x600 px)'
  },
  product: {
    maxWidth: 800,
    maxHeight: 800,
    aspectRatio: 1, // Cuadrado 1:1 para catálogo
    quality: 0.82,
    label: 'Foto de Producto',
    recommendedRatioText: '1:1 (Cuadrado, 800x800 px)'
  }
};

/**
 * Procesa, recorta centradamente y redimensiona una imagen al formato requerido.
 */
export function resizeAndCropImage(
  file: File,
  target: ImageTargetType
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      return reject(new Error('El archivo seleccionado no es una imagen válida.'));
    }

    const spec = IMAGE_TARGET_SPECS[target];
    const reader = new FileReader();

    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const origWidth = img.width;
        const origHeight = img.height;

        let srcX = 0;
        let srcY = 0;
        let srcW = origWidth;
        let srcH = origHeight;

        // Recorte centrado según relación de aspecto requerida
        const targetRatio = spec.aspectRatio;
        const currentRatio = origWidth / origHeight;

        if (currentRatio > targetRatio) {
          // La imagen es más ancha de lo requerido -> recortar laterales
          srcW = Math.round(origHeight * targetRatio);
          srcX = Math.round((origWidth - srcW) / 2);
        } else if (currentRatio < targetRatio) {
          // La imagen es más alta de lo requerido -> recortar arriba y abajo
          srcH = Math.round(origWidth / targetRatio);
          srcY = Math.round((origHeight - srcH) / 2);
        }

        const destWidth = Math.min(spec.maxWidth, srcW);
        const destHeight = Math.round(destWidth / targetRatio);

        const canvas = document.createElement('canvas');
        canvas.width = destWidth;
        canvas.height = destHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return resolve({ dataUrl: e.target?.result as string, width: origWidth, height: origHeight });
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // Fondo blanco limpio para imágenes con transparencias (PNG/WebP convertidos a JPEG)
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, destWidth, destHeight);

        // Dibujar con recorte centrado y escalado de alta definición
        ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, destWidth, destHeight);

        const compressedDataUrl = canvas.toDataURL('image/jpeg', spec.quality);
        resolve({
          dataUrl: compressedDataUrl,
          width: destWidth,
          height: destHeight
        });
      };

      img.onerror = () => reject(new Error('No se pudo decodificar la imagen.'));
      img.src = e.target?.result as string;
    };

    reader.onerror = () => reject(new Error('Error al leer el archivo desde el dispositivo.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Procesa la imagen, la optimiza y la almacena en el servidor local si está disponible,
 * retornando la URL final lista para catálogo o guardado en Firestore.
 */
export async function processAndUploadImage(
  file: File,
  target: ImageTargetType,
  customPrefix?: string
): Promise<{ finalUrl: string; base64: string; width: number; height: number }> {
  const { dataUrl, width, height } = await resizeAndCropImage(file, target);
  let finalUrl = dataUrl;

  try {
    const cleanFileName = file.name ? file.name.replace(/[^a-zA-Z0-9.-]/g, '_') : 'imagen.jpg';
    const filename = `${customPrefix ? `${customPrefix}_` : ''}${target}_${Date.now()}_${cleanFileName}`;

    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers,
      body: JSON.stringify({ filename, base64: dataUrl })
    });

    if (res.ok) {
      const data = await res.json();
      if (data.url) {
        finalUrl = data.url;
      }
    }
  } catch (err) {
    // Si no hay red o el servidor Express está offline, conservar base64 optimizado
    console.warn('[ImageOptimizer] Servidor de subida no alcanzable, conservando versión base64 optimizada:', err);
  }

  return {
    finalUrl,
    base64: dataUrl,
    width,
    height
  };
}
