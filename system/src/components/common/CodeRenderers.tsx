import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';

export const BarcodeSvg: React.FC<{
  value: string;
  height?: number;
  width?: number;
  displayValue?: boolean;
  className?: string;
}> = ({ value, height = 42, width = 1.5, displayValue = true, className = '' }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      const format = /^\d{13}$/.test(value) ? 'EAN13' : 'CODE128';
      JsBarcode(svgRef.current, value, {
        format,
        height,
        width,
        displayValue,
        fontSize: 11,
        margin: 4,
        background: 'transparent',
        lineColor: '#0f172a',
      });
    } catch {
      try {
        JsBarcode(svgRef.current, value, {
          format: 'CODE128',
          height,
          width,
          displayValue,
          fontSize: 11,
          margin: 4,
          background: 'transparent',
          lineColor: '#0f172a',
        });
      } catch {
        // fallback ignored
      }
    }
  }, [value, height, width, displayValue]);

  return <svg ref={svgRef} className={`max-w-full ${className}`} />;
};

export const QrCodeImg: React.FC<{
  value: string;
  size?: number;
  className?: string;
}> = ({ value, size = 160, className = '' }) => {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) return;
    QRCode.toDataURL(value, { width: size, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!src) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`rounded-lg bg-slate-100 animate-pulse ${className}`}
      />
    );
  }

  return <img src={src} alt="QR Code" width={size} height={size} className={`rounded-lg ${className}`} />;
};
