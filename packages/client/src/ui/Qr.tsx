import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function Qr({ text, size = 132 }: { text: string; size?: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    QRCode.toDataURL(text, { width: size, margin: 1, color: { dark: '#0d1117', light: '#ffffff' } })
      .then(setUrl)
      .catch(() => setUrl(''));
  }, [text, size]);
  if (!url) return null;
  return <img src={url} width={size} height={size} alt="Scan to join" style={{ borderRadius: 8, background: '#fff' }} />;
}
