import {useState} from 'react';
import {Check, Plus, X} from 'lucide-react';
import type {Playlist, Track} from '../types/music';

interface PlaylistModalProps {
  track: Track | null;
  playlists: Playlist[];
  onClose: () => void;
  onToggleTrackInPlaylist: (playlistId: string, track: Track) => void;
  onCreatePlaylistWithTrack: (name: string, track: Track) => void;
}

export function PlaylistModal({
  track,
  playlists,
  onClose,
  onToggleTrackInPlaylist,
  onCreatePlaylistWithTrack,
}: PlaylistModalProps) {
  const [newName, setNewName] = useState('');

  if (!track) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylistWithTrack(trimmed, track);
    setNewName('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 text-[var(--ink)] shadow-2xl pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border)] sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold">Shto në listë</h3>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)] truncate">
              {track.title} · {track.artist}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] -m-1 flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] cursor-pointer"
            aria-label="Mbyll"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="mt-4 flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Emri i listës së re..."
            className="flex-1 min-h-[44px] rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 min-h-[44px] text-sm font-medium text-white hover:bg-[var(--accent-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Krijo</span>
          </button>
        </form>

        <div className="mt-4 max-h-64 overflow-y-auto divide-y divide-[var(--border)]">
          {playlists.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--ink-muted)]">
              Ende nuk keni lista të krijuara.
            </p>
          ) : (
            playlists.map((pl) => {
              const hasTrack = pl.tracks.some((t) => t.id === track.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onToggleTrackInPlaylist(pl.id, track)}
                  className="flex w-full items-center justify-between gap-3 py-3 px-2 min-h-[52px] text-left hover:bg-[var(--surface-elevated)] transition-colors rounded-lg cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{pl.name}</div>
                    <div className="text-xs text-[var(--ink-muted)] font-mono-tabular">
                      {pl.tracks.length} këngë
                    </div>
                  </div>
                  <div
                    className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      hasTrack
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'border-[var(--border)]'
                    }`}
                  >
                    {hasTrack && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
