import {useState} from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  HardDriveDownload,
  Heart,
  ListPlus,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
} from 'lucide-react';
import {formatDuration} from '../lib/storage';
import type {StoredLyrics, Track} from '../types/music';
import {CoverArt} from './CoverArt';
import {LyricsPanel} from './LyricsPanel';
import {SpectrumCanvas} from './SpectrumCanvas';

interface NowPlayingSheetProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  isFavorite: boolean;
  isOffline: boolean;
  downloadProgress?: number;
  lyrics: StoredLyrics | null;
  lyricsLoading: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: () => void;
  onDownloadOffline: () => void;
  onSaveToPhone: () => void;
  onAddToPlaylist: () => void;
  onOpenEqualizer: () => void;
  onSaveCustomLyrics: (lyrics: StoredLyrics) => void;
}

export function NowPlayingSheet({
  open,
  track,
  isPlaying,
  currentTime,
  duration,
  shuffle,
  repeatMode,
  isFavorite,
  isOffline,
  downloadProgress,
  lyrics,
  lyricsLoading,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onDownloadOffline,
  onSaveToPhone,
  onAddToPlaylist,
  onOpenEqualizer,
  onSaveCustomLyrics,
}: NowPlayingSheetProps) {
  const [showLyrics, setShowLyrics] = useState(false);

  if (!open || !track) return null;

  const isDownloading =
    typeof downloadProgress === 'number' && downloadProgress >= 0 && downloadProgress < 100;
  const safeDuration = duration > 0 ? duration : track.duration || 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--canvas)] text-[var(--ink)] pt-safe pb-safe">
      {/* Top Sheet Header */}
      <div className="flex items-center justify-between gap-4 px-4 sm:px-8 h-16 shrink-0 border-b border-[var(--border)]">
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
          aria-label="Mbyll luajtësin"
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-elevated)]">
          <button
            type="button"
            onClick={() => setShowLyrics(false)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              !showLyrics
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            Kënga
          </button>
          <button
            type="button"
            onClick={() => setShowLyrics(true)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              showLyrics
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Mic2 className="w-3.5 h-3.5" />
            <span>Teksti</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenEqualizer();
          }}
          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
          title="Barazimi audio"
          aria-label="Barazimi audio"
        >
          <Sliders className="w-5 h-5" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-hidden px-6 sm:px-10 py-6 flex flex-col justify-center max-w-2xl w-full mx-auto">
        {showLyrics ? (
          <LyricsPanel
            track={track}
            lyrics={lyrics}
            loading={lyricsLoading}
            currentTime={currentTime}
            onSeek={onSeek}
            onSaveCustomLyrics={onSaveCustomLyrics}
            large
          />
        ) : (
          <div className="flex flex-col items-center gap-6 my-auto">
            <div className="w-full max-w-[300px] sm:max-w-[340px] aspect-square rounded-2xl overflow-hidden border border-[var(--border)] shadow-xl">
              <CoverArt
                src={track.coverUrl}
                alt={track.title}
                size="xl"
                className="w-full h-full"
              />
            </div>

            <div className="w-full max-w-[340px]">
              <SpectrumCanvas isPlaying={isPlaying} height={44} barCount={32} />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="px-6 sm:px-10 pb-6 pt-3 max-w-2xl w-full mx-auto shrink-0 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ink)] truncate">
              {track.title}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--ink-muted)] truncate">
              {track.artist}
              {track.album ? ` · ${track.album}` : ''}
              {track.isPreview ? ' · Provë 30s' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleFavorite}
            className={`min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
              isFavorite ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
            aria-label={isFavorite ? 'Hiq nga të pëlqyerat' : 'Shto te të pëlqyerat'}
          >
            <Heart className={`w-6 h-6 ${isFavorite ? 'fill-current' : ''}`} strokeWidth={1.8} />
          </button>
        </div>

        {/* Seek Bar */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={safeDuration || 1}
            step={0.1}
            value={Math.min(currentTime, safeDuration || 1)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="vale-slider w-full"
            aria-label="Pozicioni i këngës"
          />
          <div className="flex items-center justify-between font-mono-tabular text-xs text-[var(--ink-muted)]">
            <span>{formatDuration(currentTime)}</span>
            <span>{formatDuration(safeDuration)}</span>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex items-center justify-between gap-2 max-w-sm mx-auto">
          <button
            type="button"
            onClick={onToggleShuffle}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
              shuffle ? 'text-[var(--accent)] bg-[var(--accent-soft)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
            aria-label="Përzierje"
          >
            <Shuffle className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onPrev}
            className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
            aria-label="Kënga e mëparshme"
          >
            <SkipBack className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className="w-16 h-16 rounded-full bg-[var(--accent)] text-white flex items-center justify-center hover:bg-[var(--accent-strong)] active:scale-95 transition-all cursor-pointer shadow-lg"
            aria-label={isPlaying ? 'Ndalo' : 'Luaj'}
          >
            {isPlaying ? (
              <Pause className="w-7 h-7 fill-current" />
            ) : (
              <Play className="w-7 h-7 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-xl text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
            aria-label="Kënga tjetër"
          >
            <SkipForward className="w-6 h-6 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
              repeatMode !== 'off'
                ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
            aria-label="Përsëritje"
          >
            {repeatMode === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
          </button>
        </div>

        {/* Utility Row: Offline, Save MP3 to Phone, Playlist */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onDownloadOffline}
            disabled={isDownloading || isOffline}
            className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-medium transition-colors min-h-[44px] cursor-pointer whitespace-nowrap ${
              isOffline
                ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-[var(--ink)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            {isDownloading ? (
              <span className="font-mono-tabular">{downloadProgress}%</span>
            ) : isOffline ? (
              <>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Offline</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span>Shkarko</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onSaveToPhone}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-medium text-[var(--ink)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] transition-colors min-h-[44px] cursor-pointer whitespace-nowrap"
          >
            <HardDriveDownload className="w-4 h-4 shrink-0" />
            <span>Ruaj MP3</span>
          </button>

          <button
            type="button"
            onClick={onAddToPlaylist}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-medium text-[var(--ink)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] transition-colors min-h-[44px] cursor-pointer whitespace-nowrap"
          >
            <ListPlus className="w-4 h-4 shrink-0" />
            <span>Listë</span>
          </button>
        </div>
      </div>
    </div>
  );
}
