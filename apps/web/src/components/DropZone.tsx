import { useRef, useState } from 'react';
import { UploadIcon } from './Icons';

interface DropZoneProps {
  onFiles: (files: File[]) => void;
  disabled: boolean;
  hint: string;
}

export function DropZone({ onFiles, disabled, hint }: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const pick = () => {
    if (!disabled) inputRef.current?.click();
  };

  return (
    <div
      className={`dropzone ${dragging ? 'is-dragging' : ''} ${disabled ? 'is-disabled' : ''}`}
      onClick={pick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          pick();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        if (disabled) return;
        const dropped = Array.from(event.dataTransfer.files);
        if (dropped.length > 0) onFiles(dropped);
      }}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const selected = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (selected.length > 0) onFiles(selected);
        }}
      />
      <div className="dropzone-icon" aria-hidden>
        <UploadIcon size={26} />
      </div>
      <p className="dropzone-title">{disabled ? 'Waiting for the other device' : 'Drop files here'}</p>
      <p className="dropzone-hint">{hint}</p>
    </div>
  );
}
