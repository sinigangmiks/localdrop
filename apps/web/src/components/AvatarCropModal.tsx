import { useCallback, useEffect, useRef, useState } from 'react';

interface AvatarCropModalProps {
  open: boolean;
  imageUrl: string | null;
  onCancel: () => void;
  onSave: (dataUrl: string) => void;
}

const STAGE_SIZE = 260;
const EXPORT_SIZE = 384;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function exportCroppedCanvas(
  img: HTMLImageElement,
  panX: number,
  panY: number,
  zoom: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = EXPORT_SIZE;
  canvas.height = EXPORT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const nw = img.naturalWidth || 1;
  const nh = img.naturalHeight || 1;
  const baseScale = Math.max(STAGE_SIZE / nw, STAGE_SIZE / nh);
  const dispW = nw * baseScale * zoom;
  const dispH = nh * baseScale * zoom;
  const outScale = EXPORT_SIZE / STAGE_SIZE;

  const dw = dispW * outScale;
  const dh = dispH * outScale;
  const dx = EXPORT_SIZE / 2 + panX * outScale - dw / 2;
  const dy = EXPORT_SIZE / 2 + panY * outScale - dh / 2;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, dw, dh);

  const webp = canvas.toDataURL('image/webp', 0.9);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', 0.9);
}

export function AvatarCropModal({ open, imageUrl, onCancel, onSave }: AvatarCropModalProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const [dims, setDims] = useState<{ w: number; h: number }>({ w: STAGE_SIZE, h: STAGE_SIZE });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);

  const clampPan = useCallback(
    (nextX: number, nextY: number, nextZoom: number, w = dims.w, h = dims.h) => {
      const baseScale = Math.max(STAGE_SIZE / w, STAGE_SIZE / h);
      const dispW = w * baseScale * nextZoom;
      const dispH = h * baseScale * nextZoom;
      const maxX = Math.max(0, (dispW - STAGE_SIZE) / 2);
      const maxY = Math.max(0, (dispH - STAGE_SIZE) / 2);
      return {
        x: clamp(nextX, -maxX, maxX),
        y: clamp(nextY, -maxY, maxY),
      };
    },
    [dims.h, dims.w],
  );

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSaving(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [imageUrl, onCancel, open]);

  if (!open || !imageUrl) return null;

  const baseScale = Math.max(STAGE_SIZE / dims.w, STAGE_SIZE / dims.h);
  const dispW = dims.w * baseScale * zoom;
  const dispH = dims.h * baseScale * zoom;

  const handleZoomChange = (nextZoomRaw: number) => {
    const nextZoom = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
    setZoom(nextZoom);
    setPan((prev) => clampPan(prev.x, prev.y, nextZoom));
  };

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img || saving) return;
    setSaving(true);
    try {
      const dataUrl = exportCroppedCanvas(img, pan.x, pan.y, zoom);
      onSave(dataUrl);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="overlay fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-crop-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="sheet crop-sheet">
        <div className="row-head">
          <div>
            <span className="eyebrow">Profile photo</span>
            <h2 id="avatar-crop-title">Adjust &amp; crop</h2>
          </div>
          <button
            type="button"
            className="btn ghost btn-sm"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            Reset
          </button>
        </div>

        <div
          className="crop-stage"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              originX: pan.x,
              originY: pan.y,
            };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            setPan(clampPan(drag.originX + dx, drag.originY + dy, zoom));
          }}
          onPointerUp={(event) => {
            if (dragRef.current?.pointerId === event.pointerId) {
              dragRef.current = null;
            }
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
          onWheel={(event) => {
            event.preventDefault();
            const delta = -event.deltaY * 0.002;
            handleZoomChange(zoom + delta);
          }}
        >
          <img
            ref={imgRef}
            src={imageUrl}
            alt="Crop preview"
            draggable={false}
            className="crop-image"
            style={{
              width: dispW,
              height: dispH,
              transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
            }}
            onLoad={(event) => {
              const el = event.currentTarget;
              const nw = el.naturalWidth || STAGE_SIZE;
              const nh = el.naturalHeight || STAGE_SIZE;
              setDims({ w: nw, h: nh });
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          />
          <div className="crop-mask" aria-hidden />
        </div>

        <label className="crop-zoom-row">
          <span>Zoom</span>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.02}
            value={zoom}
            onChange={(event) => handleZoomChange(Number(event.target.value))}
            aria-label="Zoom avatar"
          />
          <span className="crop-zoom-val">{zoom.toFixed(1)}×</span>
        </label>

        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={saving} onClick={handleConfirm}>
            {saving ? 'Saving…' : 'Crop & save'}
          </button>
        </div>
      </div>
    </div>
  );
}
