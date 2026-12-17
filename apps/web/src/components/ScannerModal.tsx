import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';

interface ScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScanned: (payload: string) => void;
}

export function ScannerModal({ open, onClose, onScanned }: ScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not available in this browser. Enter the 6-character code instead.');
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;

    const scanFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          });
          if (decoded?.data) {
            onScanned(decoded.data);
            return;
          }
        }
      }
      rafId = window.requestAnimationFrame(scanFrame);
    };

    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((mediaStream) => {
        if (cancelled) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = mediaStream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = mediaStream;
          void video.play().catch(() => undefined);
        }
        rafId = window.requestAnimationFrame(scanFrame);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Camera permission was denied or no camera was found.');
        }
      });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onScanned, open]);

  if (!open) return null;

  return (
    <div
      className="overlay fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="web-scanner-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet">
        <div className="row-head">
          <div>
            <span className="eyebrow">Scan QR code</span>
            <h2 id="web-scanner-title">Point your camera at a LocalDrop QR</h2>
          </div>
          <button type="button" className="btn ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
        </div>

        {error ? (
          <div className="banner" role="alert" style={{ marginTop: 16 }}>
            <span>{error}</span>
          </div>
        ) : (
          <div className="scanner-stage">
            <video ref={videoRef} playsInline muted className="scanner-video" />
            <div className="scanner-reticle" aria-hidden />
            <canvas ref={canvasRef} hidden />
          </div>
        )}

        <p className="sheet-note" style={{ marginTop: 12 }}>
          Works with QR codes shown on both LocalDrop Web and the Android APK.
        </p>
      </div>
    </div>
  );
}
