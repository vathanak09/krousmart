import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';

interface R2ElementImgProps {
  url: string;
  proxyUrl?: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  loading?: 'lazy' | 'eager';
  draggable?: boolean;
  /** Force same-origin proxy URL (e.g. during html-to-image PNG export for CORS-safe canvas). */
  preferProxy?: boolean;
  fallbackClassName?: string;
}

/**
 * Renders a Cloudflare R2 element image WITHOUT `crossOrigin="anonymous"` so direct R2 URLs
 * display immediately even when bucket GET CORS headers are absent.
 * Automatically falls back once to the signed same-origin proxy URL if direct loading fails.
 */
export const R2ElementImg: React.FC<R2ElementImgProps> = ({
  url,
  proxyUrl,
  alt,
  className = '',
  style,
  loading,
  draggable = false,
  preferProxy = false,
  fallbackClassName = '',
}) => {
  const initialSrc = preferProxy && proxyUrl ? proxyUrl : url;
  const alternateSrc = preferProxy && proxyUrl ? url : proxyUrl;

  const [src, setSrc] = useState(initialSrc);
  const [triedAlternate, setTriedAlternate] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const nextInitial = preferProxy && proxyUrl ? proxyUrl : url;
    setSrc(nextInitial);
    setTriedAlternate(false);
    setFailed(false);
  }, [url, proxyUrl, preferProxy]);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-0.5 text-slate-400 bg-slate-100/80 rounded ${fallbackClassName || className}`}
        title={`មិនអាចបង្ហាញរូបភាព៖ ${alt}`}
      >
        <ImageOff className="w-4 h-4 opacity-70" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      draggable={draggable}
      className={className}
      style={style}
      onError={() => {
        if (!triedAlternate && alternateSrc && alternateSrc !== src) {
          setTriedAlternate(true);
          setSrc(alternateSrc);
        } else {
          setFailed(true);
        }
      }}
    />
  );
};
