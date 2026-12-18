import { useEffect, useState } from 'react';

export interface CommandItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  items: CommandItem[];
  onClose: () => void;
}

export function CommandPalette({ open, items, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q ? items.filter((item) => item.label.toLowerCase().includes(q)) : items;

  return (
    <div
      className="overlay fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cmd-palette-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet cmd-sheet">
        <div className="row-head" style={{ marginBottom: 12 }}>
          <div>
            <span className="eyebrow">Shortcuts</span>
            <h2 id="cmd-palette-title">Quick commands</h2>
          </div>
          <button type="button" className="btn ghost btn-sm" onClick={onClose}>
            Esc
          </button>
        </div>

        <input
          type="text"
          className="cmd-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Type a command…"
          autoFocus
          aria-label="Filter commands"
        />

        <ul className="cmd-list" role="menu">
          {filtered.length === 0 ? (
            <li className="cmd-empty">No matching commands</li>
          ) : (
            filtered.map((item) => (
              <li key={item.id} role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="cmd-item"
                  disabled={item.disabled}
                  onClick={() => {
                    item.run();
                    onClose();
                  }}
                >
                  <span>{item.label}</span>
                  {item.shortcut && <kbd className="cmd-kbd">{item.shortcut}</kbd>}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
