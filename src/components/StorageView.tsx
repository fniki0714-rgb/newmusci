import {useRef} from 'react';
import {
  Download,
  FileUp,
  FolderOpen,
  HardDrive,
  Save,
  Trash2,
} from 'lucide-react';
import {formatBytes} from '../lib/storage';
import type {StorageEstimateInfo, Track} from '../types/music';
import {TrackRow} from './TrackRow';

interface StorageViewProps {
  storageInfo: StorageEstimateInfo;
  offlineTracks: Track[];
  currentTrackId?: string;
  isPlaying: boolean;
  favoriteIds: Set<string>;
  onImportFiles: (files: FileList) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onClearOffline: () => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onRemoveOffline: (trackId: string) => void;
  onSaveToPhone: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
}

export function StorageView({
  storageInfo,
  offlineTracks,
  currentTrackId,
  isPlaying,
  favoriteIds,
  onImportFiles,
  onExportBackup,
  onImportBackup,
  onClearOffline,
  onPlayTrack,
  onToggleFavorite,
  onRemoveOffline,
  onSaveToPhone,
  onAddToPlaylist,
}: StorageViewProps) {
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const usedPercent =
    storageInfo.quotaBytes > 0
      ? Math.min(100, Math.max(2, (storageInfo.usageBytes / storageInfo.quotaBytes) * 100))
      : 0;

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Memoria e telefonit dhe offline
        </h1>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)] max-w-2xl">
          Menaxhoni këngët e shkarkuara për dëgjim pa internet, importoni skedarë MP3 nga memoria e brendshme e telefonit dhe ruani kopje rezervë të listave.
        </p>
      </div>

      {/* Storage Summary */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" strokeWidth={1.8} />
            </div>
            <div>
              <div className="text-sm font-medium text-[var(--ink)]">Hapësira e përdorur offline</div>
              <div className="mt-0.5 text-xs text-[var(--ink-muted)] font-mono-tabular">
                {storageInfo.offlineCount} këngë · {formatBytes(storageInfo.offlineBytes)} të ruajtura
                {storageInfo.quotaBytes > 0 ? ` / ${formatBytes(storageInfo.quotaBytes)} në dispozicion` : ''}
              </div>
            </div>
          </div>

          {offlineTracks.length > 0 && (
            <button
              type="button"
              onClick={onClearOffline}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)] hover:border-[var(--danger)]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Pastro</span>
            </button>
          )}
        </div>

        <div className="h-2 w-full rounded-full bg-[var(--surface-elevated)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
            style={{width: `${offlineTracks.length > 0 ? Math.max(3, usedPercent) : 0}%`}}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav,.ogg"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onImportFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-medium text-white hover:bg-[var(--accent-strong)] transition-colors min-h-[48px] cursor-pointer"
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span>Importo MP3 nga telefoni</span>
          </button>

          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors min-h-[48px] cursor-pointer"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>Eksporto listat (JSON)</span>
          </button>

          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportBackup(file);
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors min-h-[48px] cursor-pointer"
          >
            <FileUp className="w-4 h-4 shrink-0" />
            <span>Rikthe listat</span>
          </button>
        </div>
      </div>

      {/* Offline Tracks List */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-[var(--ink)]">
            Këngët e ruajtura offline
          </h2>
          <span className="text-xs font-mono-tabular text-[var(--ink-muted)]">
            {offlineTracks.length} skedarë
          </span>
        </div>

        {offlineTracks.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
            <img
              src="/src/assets/images/cover_offline_vault_1798643486735.jpg"
              alt="Arkiva offline"
              className="mx-auto w-24 h-24 rounded-2xl object-cover opacity-90"
            />
            <p className="mt-4 text-sm font-medium text-[var(--ink)]">
              Ende nuk keni shkarkuar këngë për dëgjim offline
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)] max-w-sm mx-auto">
              Prekni ikonën e shkarkimit te çdo këngë ose importoni skedarët MP3 direkt nga memoria e brendshme e telefonit.
            </p>
            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              className="mt-5 inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer min-h-[44px]"
            >
              <Download className="w-4 h-4" />
              <span>Zgjidh skedarë MP3</span>
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            {offlineTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                isCurrent={currentTrackId === track.id}
                isPlaying={isPlaying}
                isFavorite={favoriteIds.has(track.id)}
                isOffline={true}
                showSize={true}
                onPlay={() => onPlayTrack(track, offlineTracks)}
                onToggleFavorite={() => onToggleFavorite(track)}
                onDownloadOffline={() => onSaveToPhone(track)}
                onRemoveOffline={() => onRemoveOffline(track.id)}
                onSaveToPhone={() => onSaveToPhone(track)}
                onAddToPlaylist={() => onAddToPlaylist(track)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
