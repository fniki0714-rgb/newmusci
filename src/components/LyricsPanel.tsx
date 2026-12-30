import {useEffect, useMemo, useRef, useState} from 'react';
import {Edit3, Save, X} from 'lucide-react';
import {findActiveLyricIndex, getPlainLines, parseLrc} from '../lib/lyrics';
import {formatDuration} from '../lib/storage';
import type {StoredLyrics, Track} from '../types/music';

interface LyricsPanelProps {
  track: Track | null;
  lyrics: StoredLyrics | null;
  loading: boolean;
  currentTime: number;
  onSeek: (time: number) => void;
  onSaveCustomLyrics: (lyrics: StoredLyrics) => void;
  large?: boolean;
}

export function LyricsPanel({
  track,
  lyrics,
  loading,
  currentTime,
  onSeek,
  onSaveCustomLyrics,
  large = false,
}: LyricsPanelProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  const syncedLines = useMemo(() => parseLrc(lyrics?.syncedLyrics), [lyrics?.syncedLyrics]);
  const plainLines = useMemo(() => getPlainLines(lyrics), [lyrics]);
  const activeIndex = useMemo(
    () => findActiveLyricIndex(syncedLines, currentTime),
    [syncedLines, currentTime],
  );

  useEffect(() => {
    setEditing(false);
  }, [track?.id]);

  useEffect(() => {
    if (activeIndex >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex]);

  const startEdit = () => {
    setDraft(lyrics?.syncedLyrics || lyrics?.plainLyrics || '');
    setEditing(true);
  };

  const handleSave = () => {
    const trimmed = draft.trim();
    const isLrc = /\[\d{1,2}:\d{2}/.test(trimmed);
    onSaveCustomLyrics({
      syncedLyrics: isLrc ? trimmed : null,
      plainLyrics: isLrc ? null : trimmed || null,
      matchedTitle: track?.title,
      matchedArtist: track?.artist,
    });
    setEditing(false);
  };

  if (!track) {
    return (
      <div className="flex flex-col items-center justify-center h-full py-12 px-6 text-center text-sm text-[var(--ink-muted)]">
        Zgjidhni një këngë për të parë tekstin në kohë reale.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border)] shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--ink-muted)]">
            {syncedLines.length > 0 ? 'Tekst i sinkronizuar në kohë reale' : 'Teksti i këngës'}
          </div>
          <div className="text-sm font-semibold text-[var(--ink)] truncate">{track.title}</div>
        </div>
        {!editing ? (
          <button
            type="button"
            onClick={startEdit}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{syncedLines.length > 0 || plainLines.length > 0 ? 'Ndrysho' : 'Shto tekst'}</span>
          </button>
        ) : (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)] cursor-pointer min-h-[36px]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Ruaj</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
              aria-label="Anulo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {editing ? (
        <div className="flex-1 flex flex-col gap-2 pt-3 min-h-0">
          <p className="text-xs text-[var(--ink-muted)]">
            Shkruani tekstin ose formatin LRC (p.sh. <span className="font-mono-tabular">[00:12.50] Rreshti i parë</span>) për sinkronizim automatik.
          </p>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="[00:05.00] Rreshti i parë i këngës..."
            className="flex-1 min-h-[200px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent)] resize-none font-mono-tabular leading-relaxed"
          />
        </div>
      ) : loading ? (
        <div className="flex-1 flex items-center justify-center py-12 text-sm text-[var(--ink-muted)]">
          Duke kërkuar tekstin...
        </div>
      ) : syncedLines.length > 0 ? (
        <div className="flex-1 overflow-y-auto py-6 space-y-1.5 pr-1">
          {syncedLines.map((line, i) => {
            const isActive = i === activeIndex;
            const isPast = activeIndex >= 0 && i < activeIndex;
            return (
              <button
                key={`${line.time}-${i}`}
                ref={isActive ? activeLineRef : undefined}
                type="button"
                onClick={() => onSeek(line.time)}
                className={`group flex w-full items-baseline gap-3 text-left rounded-lg px-2 py-2 transition-all duration-200 cursor-pointer ${
                  isActive
                    ? large
                      ? 'text-[var(--ink)] text-xl sm:text-2xl font-semibold bg-[var(--accent-soft)]'
                      : 'text-[var(--accent)] text-base font-semibold bg-[var(--accent-soft)]'
                    : isPast
                      ? large
                        ? 'text-[var(--ink-muted)] text-lg font-medium hover:text-[var(--ink)]'
                        : 'text-[var(--ink-muted)] text-sm hover:text-[var(--ink)]'
                      : large
                        ? 'text-[var(--ink-subtle)] text-lg font-medium hover:text-[var(--ink)]'
                        : 'text-[var(--ink-subtle)] text-sm hover:text-[var(--ink)]'
                }`}
              >
                <span className="font-mono-tabular text-[11px] text-[var(--ink-subtle)] opacity-0 group-hover:opacity-100 shrink-0 transition-opacity">
                  {formatDuration(line.time)}
                </span>
                <span className="leading-snug flex-1">{line.text}</span>
              </button>
            );
          })}
        </div>
      ) : plainLines.length > 0 ? (
        <div className="flex-1 overflow-y-auto py-5 space-y-3 pr-1">
          {plainLines.map((line, i) => (
            <p
              key={i}
              className={`${
                large ? 'text-lg leading-relaxed' : 'text-sm leading-relaxed'
              } text-[var(--ink)]`}
            >
              {line}
            </p>
          ))}
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 text-center">
          <p className="text-sm text-[var(--ink-muted)]">
            Nuk u gjet tekst automatik për këtë këngë.
          </p>
          <button
            type="button"
            onClick={startEdit}
            className="mt-4 px-4 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer min-h-[44px]"
          >
            Shto tekstin manualisht
          </button>
        </div>
      )}
    </div>
  );
}
