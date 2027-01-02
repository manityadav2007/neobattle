'use client';

import { useEffect, useId, useRef, useState } from 'react';

interface LogoAssetProps {
  className?: string;
}

export default function LogoAsset({ className = '' }: LogoAssetProps) {
  const [hasError, setHasError] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const gradientId = useId();

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) {
      setHasError(true);
    }
  }, []);

  if (hasError) {
    return (
      <span
        role="img"
        aria-label="NEOBATTLE"
        className={`inline-flex items-center justify-center select-none ${className}`}
      >
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-auto max-w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#f97316" />
            </linearGradient>
          </defs>
          <path
            d="M32 6L10 15V31C10 44.5 19.5 55.2 32 58.5C44.5 55.2 54 44.5 54 31V15L32 6Z"
            fill="rgba(18, 18, 26, 0.9)"
            stroke={`url(#${gradientId})`}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <text
            x="32"
            y="40"
            textAnchor="middle"
            fill="#ffffff"
            fontFamily="var(--font-display), sans-serif"
            fontWeight="900"
            fontSize="22"
            letterSpacing="1"
          >
            NB
          </text>
        </svg>
      </span>
    );
  }

  return (
    <img
      ref={imgRef}
      src="/logo/image_21332e.jpg"
      alt="NEOBATTLE"
      onError={() => setHasError(true)}
      className={`mix-blend-screen object-contain ${className}`}
    />
  );
}
