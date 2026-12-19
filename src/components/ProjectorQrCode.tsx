import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface ProjectorQrCodeProps {
  value: string;
  customImage?: string;
  alt: string;
  className?: string;
  marginModules?: number;
  sizePx?: number;
  sizeCss?: string;
}

/**
 * Projector-safe, high-contrast QR Code for HY300 (720p) & legacy Android WebViews:
 * - Renders a crisp client-side PNG via <img> (universally supported, never expands
 *   full-screen even if utility CSS is unsupported by an older WebView).
 * - Uses errorCorrectionLevel 'L' for larger, fatter modules that survive lens blur
 *   and wall texture.
 * - Supports fluid sizeCss (e.g. clamp(...)) so it fits high-DPI projector viewports
 *   without ever looking giant or getting clipped.
 */
export const ProjectorQrCode: React.FC<ProjectorQrCodeProps> = ({
  value,
  customImage,
  alt,
  className = '',
  marginModules = 3,
  sizePx = 112,
  sizeCss
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [failed, setFailed] = useState<boolean>(false);

  const hasValidCustomImage = Boolean(customImage && !customImage.includes('qrcode_facil.png'));
  const dimension = sizeCss || `${sizePx}px`;

  useEffect(() => {
    if (hasValidCustomImage || !value) {
      setDataUrl('');
      setFailed(false);
      return;
    }

    let cancelled = false;
    setFailed(false);

    QRCode.toDataURL(value, {
      width: 512,
      margin: marginModules,
      errorCorrectionLevel: 'L',
      color: {
        dark: '#000000',
        light: '#ffffff'
      }
    })
      .then((url) => {
        if (!cancelled) {
          setDataUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [value, marginModules, hasValidCustomImage]);

  const boxStyle: React.CSSProperties = {
    width: dimension,
    height: dimension,
    maxWidth: '100%',
    maxHeight: '100%',
    aspectRatio: '1 / 1',
    display: 'block',
    backgroundColor: '#ffffff',
    objectFit: 'contain',
    imageRendering: 'auto'
  };

  if (hasValidCustomImage && customImage) {
    return (
      <img
        src={customImage}
        alt={alt}
        width={sizePx}
        height={sizePx}
        className={`${className} object-contain bg-white block`}
        style={boxStyle}
      />
    );
  }

  if (failed || !value) {
    return (
      <div
        className={`${className} bg-white text-neutral-900 flex items-center justify-center text-xs font-bold p-2 text-center`}
        style={{
          ...boxStyle,
          color: '#171717',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        QR Code indisponível
      </div>
    );
  }

  if (!dataUrl) {
    return (
      <div
        className={`${className} bg-white block`}
        style={boxStyle}
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={sizePx}
      height={sizePx}
      className={`${className} object-contain bg-white block`}
      style={boxStyle}
    />
  );
};
