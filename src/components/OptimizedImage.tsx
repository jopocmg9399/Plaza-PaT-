import React, { useState } from 'react';
import { useDataSaver } from '../context/DataSaverContext';
import { cn, getProxyImageUrl } from '../lib/utils';
import { ImageOff } from 'lucide-react';

interface OptimizedImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  alt?: string;
  fallbackSeed?: string;
  fallbackSrc?: string;
  priority?: boolean;
  objectFit?: 'cover' | 'contain' | 'fill' | 'none' | 'scale-down';
}

export default function OptimizedImage({
  src,
  alt = '',
  fallbackSeed,
  fallbackSrc,
  priority = false,
  objectFit = 'cover',
  className = '',
  width,
  height,
  ...props
}: OptimizedImageProps) {
  const { getOptimizedImageUrl } = useDataSaver();
  const [hasError, setHasError] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  const rawUrl = src ? getOptimizedImageUrl(src, fallbackSeed) : '';
  const initialSrc = rawUrl || getProxyImageUrl(src || undefined);
  const finalSrc = useFallback && fallbackSrc ? fallbackSrc : initialSrc;

  const handleImageError = () => {
    if (fallbackSrc && !useFallback) {
      setUseFallback(true);
    } else {
      setHasError(true);
    }
  };

  if (!finalSrc || hasError) {
    return (
      <div
        className={cn('flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400', className)}
        style={{ width, height }}
      >
        <ImageOff className="w-5 h-5 opacity-40" />
      </div>
    );
  }

  const hasCustomOpacity = /\bopacity-/.test(className);

  return (
    <img
      src={finalSrc}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer"
      onError={handleImageError}
      onLoad={() => setIsLoaded(true)}
      style={{ objectFit }}
      className={cn(
        'transition-opacity duration-200',
        !hasCustomOpacity && (isLoaded ? 'opacity-100' : 'opacity-80'),
        className
      )}
      {...props}
    />
  );
}
