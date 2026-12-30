import {
  CheckCircle2,
  Download,
  HardDriveDownload,
  Heart,
  ListPlus,
  Pause,
  Play,
  Trash2,
} from 'lucide-react';
import {formatBytes, formatDuration} from '../lib/storage';
import type {Track} from '../types/music';
import {CoverArt} from './CoverArt';

interface TrackRowProps {
  track: Track;
  index?: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isFavorite: boolean;
  isOffline: boolean;
  downloadProgress?: number;
  onPlay: () => void;
  onToggleFavorite: () => void;
  onDownloadOffline: () => void;
  onRemoveOffline?: () => void;
  onSaveToPhone: () => void;
  onAddToPlaylist: () => void;
  onRemoveFromPlaylist?: () => void;
  showSize?: boolean;
}

export function TrackRow({
  track,
  index,
  isCurrent,
  isPlaying,
  isFavorite,
  isOffline,
  downloadProgress,
  onPlay,
  onToggleFavorite,
  onDownloadOffline,
  onRemoveOffline,
  onSaveToPhone,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  showSize = false,
}: TrackRowProps) {
  const isDownloading = typeof downloadProgress === 'number' && downloadProgress >= 0 && downloadProgress < 100;

  return (
    <div
      className={`group flex items-center gap-3 px-2 sm:px-3 py-2.5 min-h-[64px] border-b border-[var(--border)] transition-colors ${
        isCurrent ? 'bg-[var(--accent-soft)]' : 'hover:bg-[var(--surface-elevated)]'
      }`}
    >
      {/* Index or Cover Art with Play Trigger */}
      <button
        type="button"
        onClick={onPlay}
        className="relative flex items-center gap-3 min-w-0 flex-1 text-left focus-visible:outline-none cursor-pointer"
      >
        {typeof index === 'number' && (
          <span
            className={`hidden sm:inline-flex w-6 justify-end font-mono-tabular text-xs shrink-0 ${
              isCurrent ? 'text-[var(--accent)] font-medium' : 'text-[var(--ink-subtle)]'
            }`}
          >
            {index + 1}
          </span>
        )}

        <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0">
          <CoverArt src={track.coverUrl} alt={track.title} size="sm" className="w-12 h-12" />
          <div
            className={`absolute inset-0 flex items-center justify-center bg-black/50 text-white transition-opacity ${
              isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div
            className={`text-sm font-medium truncate ${
              isCurrent ? 'text-[var(--accent)]' : 'text-[var(--ink)]'
            }`}
          >
            {track.title}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--ink-muted)] truncate">
            <span className="truncate">{track.artist}</span>
            {track.isPreview && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0">Provë 30s</span>
              </>
            )}
            {track.source === 'local' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0">Lokal</span>
              </>
            )}
            {isOffline && track.source !== 'local' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="shrink-0 text-[var(--accent)]">Offline</span>
              </>
            )}
            {showSize && track.sizeBytes ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular shrink-0">{formatBytes(track.sizeBytes)}</span>
              </>
            ) : null}
          </div>
        </div>
      </button>

      {/* Duration */}
      <span className="hidden md:inline-block font-mono-tabular text-xs text-[var(--ink-subtle)] w-11 text-right shrink-0">
        {formatDuration(track.duration)}
      </span>

      {/* Actions */}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onToggleFavorite}
          className={`min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
            isFavorite
              ? 'text-[var(--accent)]'
              : 'text-[var(--ink-subtle)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)]'
          }`}
          title={isFavorite ? 'Hiq nga të pëlqyerat' : 'Shto te të pëlqyerat'}
          aria-label={isFavorite ? 'Hiq nga të pëlqyerat' : 'Shto te të pëlqyerat'}
        >
          <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} strokeWidth={1.8} />
        </button>

        {isDownloading ? (
          <span
            className="min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center font-mono-tabular text-[11px] font-medium text-[var(--accent)]"
            title="Duke shkarkuar offline..."
          >
            {downloadProgress}%
          </span>
        ) : isOffline ? (
          <button
            type="button"
            onClick={onRemoveOffline || onSaveToPhone}
            className="min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-lg text-[var(--accent)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            title={onRemoveOffline ? 'Ruajtur offline (prek për ta hequr)' : 'Ruajtur offline'}
            aria-label="Ruajtur offline"
          >
            <CheckCircle2 className="w-4 h-4" strokeWidth={1.8} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onDownloadOffline}
            className="min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ink-subtle)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            title="Shkarko për dëgjim offline"
            aria-label="Shkarko offline"
          >
            <Download className="w-4 h-4" strokeWidth={1.8} />
          </button>
        )}

        <button
          type="button"
          onClick={onSaveToPhone}
          className="hidden sm:flex min-w-[36px] min-h-[36px] items-center justify-center rounded-lg text-[var(--ink-subtle)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          title="Ruaj skedarin MP3 në memorien e telefonit"
          aria-label="Ruaj skedarin MP3 në telefon"
        >
          <HardDriveDownload className="w-4 h-4" strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={onAddToPlaylist}
          className="min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ink-subtle)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          title="Shto në listë"
          aria-label="Shto në listë"
        >
          <ListPlus className="w-4 h-4" strokeWidth={1.8} />
        </button>

        {onRemoveFromPlaylist && (
          <button
            type="button"
            onClick={onRemoveFromPlaylist}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ink-subtle)] hover:text-[var(--danger)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            title="Hiq nga lista"
            aria-label="Hiq nga lista"
          >
            <Trash2 className="w-4 h-4" strokeWidth={1.8} />
          </button>
        )}
      </div>
    </div>
  );
}
