import React, { useState } from 'react';
import { ARTIFACT_CATALOG } from '../game/catalog';
import { ArtifactType } from '../game/types';

export const DragonHeartIcon: React.FC<{ className?: string }> = React.memo(({ className = 'w-full h-full' }) => (
  <svg viewBox="0 0 64 64" className={className} aria-label="Драконье сердце">
    <circle cx="32" cy="32" r="30" fill="#2b1212" stroke="#c8962e" strokeWidth="3" />
    <path
      d="M32 50 C32 50 14 38 14 24.5 C14 17.5 19.5 13 25.5 13 C28.8 13 31 15 32 17.5 C33 15 35.2 13 38.5 13 C44.5 13 50 17.5 50 24.5 C50 38 32 50 32 50 Z"
      fill="#d93829"
      stroke="#ff9b52"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <path d="M22 22 C22 19.5 24 18 26.5 18" stroke="#ffd8b5" strokeWidth="2.5" strokeLinecap="round" fill="none" />
  </svg>
));

interface AssetImgProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const AssetImg: React.FC<AssetImgProps> = React.memo(({ src, alt, className = 'w-full h-full object-cover', fallbackLabel }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-[#18181b] text-[#f4efe4] text-[10px] font-semibold text-center p-1 leading-tight ${className}`}
        title={alt}
      >
        {(fallbackLabel || alt).slice(0, 12)}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setFailed(true)}
      className={className}
    />
  );
});

export const ArtifactIcon: React.FC<{ type: ArtifactType; className?: string }> = React.memo(({ type, className = 'w-full h-full' }) => {
  const meta = ARTIFACT_CATALOG[type];
  if (!meta.image) {
    return <DragonHeartIcon className={className} />;
  }
  return <AssetImg src={meta.image} alt={meta.name} fallbackLabel={meta.name} className={`${className} object-contain`} />;
});

export const DiceSvg: React.FC<{ value: number; className?: string }> = React.memo(({ value, className = 'w-7 h-7' }) => {
  const dots: Record<number, [number, number][]> = {
    1: [[32, 32]],
    2: [[20, 20], [44, 44]],
    3: [[20, 20], [32, 32], [44, 44]],
    4: [[20, 20], [44, 20], [20, 44], [44, 44]],
    5: [[20, 20], [44, 20], [32, 32], [20, 44], [44, 44]],
    6: [[20, 18], [44, 18], [20, 32], [44, 32], [20, 46], [44, 46]],
  };
  const pts = dots[Math.min(6, Math.max(1, value))] || dots[1];
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect x="4" y="4" width="56" height="56" rx="12" fill="#fcf9f2" stroke="#3b3228" strokeWidth="4" />
      {pts.map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy} r="5.5" fill={value === 6 ? '#c0392b' : '#221d17'} />
      ))}
    </svg>
  );
});
