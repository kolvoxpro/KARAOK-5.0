import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { DEFAULT_PUBLIC_QR_URL, QR_DARK_COLOR, QR_LIGHT_COLOR } from '../utils/url';

interface ProjectorQrCodeProps {
  value: string;
  customImage?: string;
  alt: string;
  className?: string;
  marginModules?: number;
  sizePx?: number;
  sizeCss?: string;
  dataUrlOverride?: string;
}

/**
 * Projector-safe, anti-glare QR Code for HY300 (720p) & legacy Android WebViews:
 * - Renders a crisp client-side PNG via <img> (never expands full-screen even if
 *   utility CSS is unsupported by an older WebView).
 * - Uses #000000 on soft matte #c5cbd3 so smartphone cameras do not blow out with
 *   white glare when pointing at a dark karaoke video on a projector.
 * - Uses errorCorrectionLevel 'L' + margin 4 + width 540 (exact integer scale for
 *   the canonical 45-module URL).
 */
export const ProjectorQrCode: React.FC<ProjectorQrCodeProps> = ({
  value,
  customImage,
  alt,
  className = '',
  marginModules = 4,
  sizePx = 112,
  sizeCss,
  dataUrlOverride
}) => {
  const [generatedDataUrl, setGeneratedDataUrl] = useState<string>('');
  const [failed, setFailed] = useState<boolean>(false);

  const effectiveValue = value || DEFAULT_PUBLIC_QR_URL;
  const hasValidCustomImage = Boolean(customImage && !customImage.includes('qrcode_facil.png'));
  const dimension = sizeCss || `${sizePx}px`;
  const dataUrl = dataUrlOverride || generatedDataUrl;

  useEffect(() => {
    if (hasValidCustomImage || dataUrlOverride) {
      if (!dataUrlOverride) {
        setGeneratedDataUrl('');
      }
      setFailed(false);
      return;
    }

    let cancelled = false;
    setFailed(false);

    QRCode.toDataURL(effectiveValue, {
      width: 540,
      margin: marginModules,
      errorCorrectionLevel: 'L',
      color: {
        dark: QR_DARK_COLOR,
        light: QR_LIGHT_COLOR
      }
    })
      .then((url) => {
        if (!cancelled) {
          setGeneratedDataUrl(url);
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
  }, [effectiveValue, marginModules, hasValidCustomImage, dataUrlOverride]);

  const boxStyle: React.CSSProperties = {
    width: dimension,
    height: dimension,
    maxWidth: '100%',
    maxHeight: '100%',
    aspectRatio: '1 / 1',
    display: 'block',
    backgroundColor: QR_LIGHT_COLOR,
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
        className={`${className} object-contain block`}
        style={boxStyle}
      />
    );
  }

  if (failed) {
    return (
      <div
        className={`${className} text-neutral-900 flex items-center justify-center text-xs font-bold p-2 text-center`}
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
        className={`${className} block`}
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
      className={`${className} object-contain block`}
      style={boxStyle}
    />
  );
};
