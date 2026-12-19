import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface ProjectorQrCodeProps {
  value: string;
  customImage?: string;
  alt: string;
  className?: string;
  marginModules?: number;
}

/**
 * Vector SVG QR Code optimized specifically for projectors (e.g. HY300 720p)
 * and Android WebViews:
 * - Lower errorCorrectionLevel ('L') produces larger, fatter modules that survive
 *   lens blur, keystone distortion, and wall texture.
 * - Full ISO-standard 4-module pure white quiet zone prevents light blooming from
 *   obscuring finder patterns.
 * - Pure #000000 on #FFFFFF maximizes contrast ratio on low-contrast LCD projectors.
 * - Single merged <path> keeps DOM tiny and GPU rendering instantaneous.
 */
export const ProjectorQrCode: React.FC<ProjectorQrCodeProps> = ({
  value,
  customImage,
  alt,
  className = 'w-40 h-40',
  marginModules = 4
}) => {
  const vectorData = useMemo(() => {
    if (!value) return null;
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'L' });
      const size = qr.modules.size;
      const total = size + marginModules * 2;
      const data = qr.modules.data;
      const parts: string[] = [];

      // Merge contiguous horizontal dark runs into single rectangles for crisp subpixel rendering
      for (let r = 0; r < size; r++) {
        let c = 0;
        while (c < size) {
          if (data[r * size + c]) {
            const start = c;
            while (c < size && data[r * size + c]) {
              c++;
            }
            const width = c - start;
            parts.push(`M${start + marginModules},${r + marginModules}h${width}v1h-${width}z`);
          } else {
            c++;
          }
        }
      }

      return { total, path: parts.join('') };
    } catch {
      return null;
    }
  }, [value, marginModules]);

  if (customImage && !customImage.includes('qrcode_facil.png')) {
    return (
      <img
        src={customImage}
        alt={alt}
        className={`${className} object-contain bg-white block`}
      />
    );
  }

  if (!vectorData) {
    return null;
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${vectorData.total} ${vectorData.total}`}
      role="img"
      aria-label={alt}
      shapeRendering="crispEdges"
      className={`${className} bg-white block`}
      style={{ backgroundColor: '#ffffff', display: 'block' }}
    >
      <rect width={vectorData.total} height={vectorData.total} fill="#ffffff" />
      <path d={vectorData.path} fill="#000000" />
    </svg>
  );
};
