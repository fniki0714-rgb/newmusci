import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  Compass,
  Download,
  HardDrive,
  Heart,
  Library,
  Link2,
  ListMusic,
  Mic2,
  Moon,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  MoonStar,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import {CoverArt} from './components/CoverArt';
import {EqualizerView} from './components/EqualizerView';
import {LyricsPanel} from './components/LyricsPanel';
import {NowPlayingSheet} from './components/NowPlayingSheet';
import {PlaylistModal} from './components/PlaylistModal';
import {PWAInstallButton} from './components/PWAInstallButton';
import {StorageView} from './components/StorageView';
import {TrackRow} from './components/TrackRow';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {
  apiGetAlbum,
  apiGetLyrics,
  apiGetTrending,
  apiGetYouTubeInfo,
  apiSearch,
  resolveDirectAudioUrl,
} from './lib/api';
import {audioEngine, DEFAULT_EQ_SETTINGS} from './lib/audioEngine';
import {
  clearAllOfflineTracks,
  deletePlaylist,
  downloadTrackForOffline,
  exportLibraryBackup,
  formatDuration,
  getCachedLyrics,
  getOfflineAudioBlob,
  getStorageInfo,
  importLocalAudioFiles,
  listFavorites,
  listOfflineTracks,
  listPlaylists,
  listRecentTracks,
  putFavorite,
  recordRecentTrack,
  removeFavorite,
  removeOfflineTrack,
  saveAudioToDeviceStorage,
  saveCachedLyrics,
  savePlaylist,
} from './lib/storage';
import type {
  Album,
  EqSettings,
  NavTab,
  Playlist,
  StorageEstimateInfo,
  StoredLyrics,
  ThemeMode,
  Track,
} from './types/music';

const DISCOVER_GENRES = ['Të gjitha', 'Electronic', 'Pop', 'Hip-Hop/Rap', 'Ambient', 'Lo-fi', 'R&B/Soul'];

const THEME_STORAGE_KEY = 'vale_theme_mode';
const EQ_STORAGE_KEY = 'vale_eq_settings';
const BG_SAFE_STORAGE_KEY = 'vale_bg_safe_mode';
const RECENT_SEARCH_KEY = 'vale_recent_searches';

function readBackgroundSafe(): boolean {
  try {
    const val = localStorage.getItem(BG_SAFE_STORAGE_KEY);
    if (val === 'false') return false;
  } catch {
    // Ignore storage error
  }
  return true;
}

function readSavedTheme(): ThemeMode {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'oled') return val;
  } catch {
    // Ignore storage error
  }
  return 'dark';
}

function readSavedEq(): EqSettings {
  try {
    const raw = localStorage.getItem(EQ_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EqSettings>;
      if (Array.isArray(parsed.gains) && parsed.gains.length === 7) {
        return {
          enabled: Boolean(parsed.enabled),
          presetId: typeof parsed.presetId === 'string' ? parsed.presetId : 'custom',
          preampDb: Number(parsed.preampDb || 0),
          gains: parsed.gains.map((g) => Math.max(-12, Math.min(12, Number(g || 0)))),
        };
      }
    }
  } catch {
    // Ignore storage error
  }
  return DEFAULT_EQ_SETTINGS;
}

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((s) => typeof s === 'string').slice(0, 6);
    }
  } catch {
    // Ignore storage error
  }
  return [];
}

export default function App() {
  const isOnline = useOnlineStatus();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  // Navigation & Theme
  const [activeTab, setActiveTab] = useState<NavTab>('discover');
  const [themeMode, setThemeMode] = useState<ThemeMode>(readSavedTheme);
  const [eqSettings, setEqSettings] = useState<EqSettings>(readSavedEq);
  const [backgroundSafe, setBackgroundSafe] = useState<boolean>(readBackgroundSafe);
  const pendingResumeRef = useRef<{time: number; play: boolean; src: string} | null>(null);

  // Discovery
  const [selectedGenre, setSelectedGenre] = useState<string>('Të gjitha');
  const [trendingTracks, setTrendingTracks] = useState<Track[]>([]);
  const [discoverAlbums, setDiscoverAlbums] = useState<Album[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(true);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Search & YouTube Import
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<'songs' | 'albums' | 'youtube'>('songs');
  const [searchTracks, setSearchTracks] = useState<Track[]>([]);
  const [searchAlbums, setSearchAlbums] = useState<Album[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(readRecentSearches);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeLoading, setYoutubeLoading] = useState(false);
  const [youtubeResult, setYoutubeResult] = useState<{
    title: string;
    artist: string;
    coverUrl: string;
    url: string;
    track: Track | null;
    alternatives: Track[];
  } | null>(null);

  // Album Detail View
  const [selectedAlbum, setSelectedAlbum] = useState<{album: Album; tracks: Track[]} | null>(null);
  const [albumLoading, setAlbumLoading] = useState(false);

  // Library / Offline / Playlists
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [favorites, setFavorites] = useState<Track[]>([]);
  const [offlineTracks, setOfflineTracks] = useState<Track[]>([]);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [storageInfo, setStorageInfo] = useState<StorageEstimateInfo>({
    usageBytes: 0,
    quotaBytes: 0,
    offlineCount: 0,
    offlineBytes: 0,
  });
  const [libraryFilter, setLibraryFilter] = useState<'favorites' | 'offline' | 'recent' | string>('favorites');
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [playlistModalTrack, setPlaylistModalTrack] = useState<Track | null>(null);
  const [downloadProgressMap, setDownloadProgressMap] = useState<Record<string, number>>({});

  // Playback State
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('off');
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [showDesktopLyrics, setShowDesktopLyrics] = useState(false);

  // Lyrics State
  const [lyrics, setLyrics] = useState<StoredLyrics | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);

  // Toast notifications
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const favoriteIds = useMemo(() => new Set(favorites.map((t) => t.id)), [favorites]);
  const offlineIds = useMemo(() => new Set(offlineTracks.map((t) => t.id)), [offlineTracks]);

  // Apply theme mode to <html> and meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'oled');
    let metaColor = '#f5f6f7';
    if (themeMode === 'dark') {
      root.classList.add('dark');
      metaColor = '#0e1014';
    } else if (themeMode === 'oled') {
      root.classList.add('dark', 'oled');
      metaColor = '#020304';
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', metaColor);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // Ignore storage error
    }
  }, [themeMode]);

  // Persist & apply EQ settings
  useEffect(() => {
    audioEngine.applySettings(eqSettings);
    try {
      localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify(eqSettings));
    } catch {
      // Ignore storage error
    }
  }, [eqSettings]);

  // Load persisted IndexedDB data on mount
  const refreshLocalLibrary = useCallback(async () => {
    try {
      const [pls, favs, off, rec, info] = await Promise.all([
        listPlaylists(),
        listFavorites(),
        listOfflineTracks(),
        listRecentTracks(),
        getStorageInfo(),
      ]);
      setPlaylists(pls);
      setFavorites(favs);
      setOfflineTracks(off);
      setRecentTracks(rec);
      setStorageInfo(info);
    } catch {
      // Ignore IndexedDB load error on restricted environments
    }
  }, []);

  useEffect(() => {
    refreshLocalLibrary();
  }, [refreshLocalLibrary]);

  // Load trending tracks via /api/trending with automatic direct CORS fallback
  useEffect(() => {
    let active = true;
    const loadTrending = async () => {
      setDiscoverLoading(true);
      setDiscoverError(null);
      try {
        const data = await apiGetTrending(selectedGenre);
        if (active) {
          setTrendingTracks(data.tracks);
          setDiscoverAlbums(data.albums);
        }
      } catch {
        if (active) {
          setDiscoverError('Nuk u arrit të lidhet me serverin audio.');
        }
      } finally {
        if (active) setDiscoverLoading(false);
      }
    };
    void loadTrending();
    return () => {
      active = false;
    };
  }, [selectedGenre, reloadKey]);

  // Debounced fast search for songs and albums
  useEffect(() => {
    if (searchFilter === 'youtube') return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchTracks([]);
      setSearchAlbums([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const data = await apiSearch(q, searchFilter);
        setSearchTracks(data.tracks);
        setSearchAlbums(data.albums);
        setRecentSearches((prev) => {
          const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 6);
          try {
            localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
      } catch {
        // Filter offline tracks as instant fallback when network fails
        const ql = q.toLowerCase();
        setSearchTracks(
          offlineTracks.filter(
            (t) => t.title.toLowerCase().includes(ql) || t.artist.toLowerCase().includes(ql),
          ),
        );
        setSearchAlbums([]);
      } finally {
        setSearchLoading(false);
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [searchQuery, searchFilter, offlineTracks]);

  // Sync audio element volume
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = muted ? 0 : volume;
    }
  }, [volume, muted]);

  // Fetch synced lyrics whenever current track changes (cached in IndexedDB for offline!)
  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    const loadLyrics = async () => {
      setLyricsLoading(true);
      const cached = await getCachedLyrics(currentTrack.id);
      if (cached && !cancelled) {
        setLyrics(cached);
        setLyricsLoading(false);
        return;
      }
      try {
        const data = await apiGetLyrics(currentTrack.artist, currentTrack.title);
        if (!cancelled) {
          setLyrics(data);
          if (data.syncedLyrics || data.plainLyrics) {
            await saveCachedLyrics(currentTrack.id, data);
          }
        }
      } catch {
        if (!cancelled) setLyrics(null);
      } finally {
        if (!cancelled) setLyricsLoading(false);
      }
    };
    void loadLyrics();
    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  // Cleanup blob URL on unmount
  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
    };
  }, []);

  // Persist background safe mode preference
  useEffect(() => {
    try {
      localStorage.setItem(BG_SAFE_STORAGE_KEY, String(backgroundSafe));
    } catch {
      // Ignore storage error
    }
  }, [backgroundSafe]);

  // Restore src/time/playing after switching between Direct Background Mode and EQ Mode
  useEffect(() => {
    const pending = pendingResumeRef.current;
    const audio = audioRef.current;
    if (!pending || !audio) return;
    pendingResumeRef.current = null;
    if (!pending.src) return;
    audio.src = pending.src;
    if (!backgroundSafe) {
      audioEngine.connect(audio);
      audioEngine.applySettings(eqSettings);
    }
    const restore = () => {
      if (pending.time > 0 && Number.isFinite(pending.time)) {
        audio.currentTime = pending.time;
      }
      if (pending.play) {
        audioEngine.setWantPlaying(true);
        void audio.play().catch(() => {});
      }
    };
    if (audio.readyState >= 1) {
      restore();
    } else {
      audio.addEventListener('loadedmetadata', restore, {once: true});
    }
  }, [backgroundSafe, eqSettings]);

  const handleToggleBackgroundSafe = useCallback(() => {
    const audio = audioRef.current;
    if (audio && currentTrack && audio.src) {
      pendingResumeRef.current = {
        src: audio.src,
        time: audio.currentTime,
        play: !audio.paused,
      };
    }
    if (!backgroundSafe) {
      audioEngine.disconnect();
    }
    setBackgroundSafe((prev) => {
      const next = !prev;
      showToast(
        next
          ? 'Dëgjimi në sfond u aktivizua për përdorim me aplikacione të tjera.'
          : 'Barazimi audio me 7 breza u aktivizua.',
      );
      return next;
    });
  }, [backgroundSafe, currentTrack, showToast]);

  // Keep UI & MediaSession synced when returning from Snapchat / Instagram / WhatsApp / lock screen
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const audio = audioRef.current;
        if (audio) {
          setCurrentTime(audio.currentTime);
          setIsPlaying(!audio.paused);
          if (!audio.paused && !backgroundSafe) {
            void audioEngine.resume();
          }
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [backgroundSafe]);

  // Core playTrack handler (uses IndexedDB offline Blob first & avoids blocking audio.play() in background)
  const playTrack = useCallback(
    async (track: Track, list?: Track[]) => {
      const audio = audioRef.current;
      if (!audio) return;

      if (currentTrack?.id === track.id) {
        if (isPlaying) {
          audioEngine.setWantPlaying(false);
          audio.pause();
          setIsPlaying(false);
        } else {
          if (!backgroundSafe) {
            audioEngine.connect(audio);
            void audioEngine.resume();
          }
          audioEngine.setWantPlaying(true);
          try {
            await audio.play();
            setIsPlaying(true);
          } catch {
            showToast('Audio nuk mund të luhet momentalisht.');
          }
        }
        return;
      }

      if (list && list.length > 0) {
        setQueue(list);
      }

      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.duration || 0);

      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }

      try {
        const offlineBlob = await getOfflineAudioBlob(track.id);
        let src = track.audioUrl;
        let fallbackSrc = '';
        if (offlineBlob) {
          const objectUrl = URL.createObjectURL(offlineBlob);
          activeObjectUrlRef.current = objectUrl;
          src = objectUrl;
        } else {
          fallbackSrc = resolveDirectAudioUrl(track);
          if (!src && !fallbackSrc) {
            showToast('Ky skedar nuk është i disponueshëm offline.');
            setIsPlaying(false);
            return;
          }
          if (!src) src = fallbackSrc;
        }

        audio.crossOrigin = 'anonymous';
        audio.src = src;
        if (!backgroundSafe) {
          audioEngine.connect(audio);
          void audioEngine.resume();
        }
        audioEngine.setWantPlaying(true);
        try {
          await audio.play();
        } catch (playErr) {
          // If /api/audio/proxy failed (e.g. static PWA host), retry directly from CORS audio stream
          if (fallbackSrc && fallbackSrc !== src) {
            audio.src = fallbackSrc;
            await audio.play();
          } else {
            throw playErr;
          }
        }
        setIsPlaying(true);

        void recordRecentTrack(track).catch(() => {});
        setRecentTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 30));
      } catch {
        audioEngine.setWantPlaying(false);
        setIsPlaying(false);
        showToast('Nuk u arrit të luhet kjo këngë. Provoni një tjetër.');
      }
    },
    [currentTrack, isPlaying, backgroundSafe, showToast],
  );

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (isPlaying) {
      audioEngine.setWantPlaying(false);
      audio.pause();
      setIsPlaying(false);
    } else {
      if (!backgroundSafe) {
        audioEngine.connect(audio);
        void audioEngine.resume();
      }
      audioEngine.setWantPlaying(true);
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        showToast('Audio nuk mund të rifillojë.');
      }
    }
  }, [currentTrack, isPlaying, backgroundSafe, showToast]);

  const playNext = useCallback(() => {
    if (queue.length === 0 || !currentTrack) return;
    if (repeatMode === 'one' && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioEngine.setWantPlaying(true);
      void audioRef.current.play().catch(() => {});
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    if (shuffle && queue.length > 1) {
      let nextIdx = idx;
      while (nextIdx === idx) nextIdx = Math.floor(Math.random() * queue.length);
      void playTrack(queue[nextIdx]);
      return;
    }
    const nextIdx = idx + 1;
    if (nextIdx < queue.length) {
      void playTrack(queue[nextIdx]);
    } else if (repeatMode === 'all') {
      void playTrack(queue[0]);
    } else {
      audioEngine.setWantPlaying(false);
      setIsPlaying(false);
    }
  }, [queue, currentTrack, repeatMode, shuffle, playTrack]);

  const playPrev = useCallback(() => {
    if (!audioRef.current || !currentTrack) return;
    if (audioRef.current.currentTime > 4) {
      audioRef.current.currentTime = 0;
      return;
    }
    if (queue.length === 0) return;
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    void playTrack(queue[prevIdx]);
  }, [queue, currentTrack, playTrack]);

  const handleSeek = useCallback((time: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = time;
    setCurrentTime(time);
  }, []);

  // Full Media Session API for uninterrupted background playback, lock-screen controls & notification shade
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    const artwork = currentTrack.coverUrl
      ? [
          {src: currentTrack.coverUrl, sizes: '512x512', type: 'image/jpeg'},
          {src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png'},
        ]
      : [
          {src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png'},
          {src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png'},
        ];

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'Valë',
        artwork,
      });
    } catch {
      // Ignore MediaMetadata constructor issues on older WebViews
    }

    const setHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported action on this browser
      }
    };

    setHandler('play', () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (!backgroundSafe) {
        audioEngine.connect(audio);
        void audioEngine.resume();
      }
      audioEngine.setWantPlaying(true);
      void audio.play().catch(() => {});
    });
    setHandler('pause', () => {
      audioEngine.setWantPlaying(false);
      audioRef.current?.pause();
    });
    setHandler('stop', () => {
      audioEngine.setWantPlaying(false);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
    });
    setHandler('previoustrack', playPrev);
    setHandler('nexttrack', playNext);
    setHandler('seekbackward', (details) => {
      const offset = details.seekOffset || 10;
      if (audioRef.current) {
        handleSeek(Math.max(0, audioRef.current.currentTime - offset));
      }
    });
    setHandler('seekforward', (details) => {
      const offset = details.seekOffset || 10;
      if (audioRef.current) {
        const maxDur = Number.isFinite(audioRef.current.duration)
          ? audioRef.current.duration
          : currentTrack.duration || 0;
        handleSeek(Math.min(maxDur, audioRef.current.currentTime + offset));
      }
    });
    setHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && audioRef.current) {
        handleSeek(details.seekTime);
      }
    });
  }, [currentTrack, backgroundSafe, playPrev, playNext, handleSeek]);

  // Keep OS MediaSession playbackState & lock-screen progress scrubber synced
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = currentTrack
      ? isPlaying
        ? 'playing'
        : 'paused'
      : 'none';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    const total = duration > 0 ? duration : currentTrack.duration || 0;
    if (typeof navigator.mediaSession.setPositionState === 'function' && total > 0) {
      try {
        navigator.mediaSession.setPositionState({
          duration: total,
          playbackRate: 1,
          position: Math.min(Math.max(0, currentTime), total),
        });
      } catch {
        // Ignore invalid position state
      }
    }
  }, [currentTrack, currentTime, duration]);

  // Favorites
  const handleToggleFavorite = useCallback(
    async (track: Track) => {
      if (favoriteIds.has(track.id)) {
        await removeFavorite(track.id);
        setFavorites((prev) => prev.filter((t) => t.id !== track.id));
        showToast('U hoq nga të pëlqyerat');
      } else {
        await putFavorite(track);
        setFavorites((prev) => [{...track, addedAt: Date.now()}, ...prev.filter((t) => t.id !== track.id)]);
        showToast('U shtua te të pëlqyerat');
      }
    },
    [favoriteIds, showToast],
  );

  // Offline download
  const handleDownloadOffline = useCallback(
    async (track: Track) => {
      if (offlineIds.has(track.id)) {
        showToast('Kënga është tashmë e ruajtur offline.');
        return;
      }
      setDownloadProgressMap((prev) => ({...prev, [track.id]: 1}));
      try {
        const saved = await downloadTrackForOffline(track, (pct) => {
          setDownloadProgressMap((prev) => ({...prev, [track.id]: pct}));
        });
        setOfflineTracks((prev) => [saved, ...prev.filter((t) => t.id !== saved.id)]);
        const info = await getStorageInfo();
        setStorageInfo(info);
        showToast(`"${track.title}" u ruajt për dëgjim offline.`);
      } catch {
        showToast('Shkarkimi offline dështoi. Kontrolloni lidhjen.');
      } finally {
        setDownloadProgressMap((prev) => {
          const next = {...prev};
          delete next[track.id];
          return next;
        });
      }
    },
    [offlineIds, showToast],
  );

  const handleRemoveOffline = useCallback(
    async (trackId: string) => {
      await removeOfflineTrack(trackId);
      setOfflineTracks((prev) => prev.filter((t) => t.id !== trackId));
      const info = await getStorageInfo();
      setStorageInfo(info);
      showToast('U hoq nga memoria offline.');
    },
    [showToast],
  );

  // Save real MP3 file directly to phone internal storage
  const handleSaveToPhone = useCallback(
    async (track: Track) => {
      showToast('Duke përgatitur skedarin MP3...');
      try {
        const fileName = await saveAudioToDeviceStorage(track);
        showToast(`U ruajt në telefon: ${fileName}`);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          showToast('Ruajtja e skedarit MP3 dështoi.');
        }
      }
    },
    [showToast],
  );

  // Playlists
  const handleCreatePlaylist = async (name: string, initialTrack?: Track) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = Date.now();
    const playlist: Playlist = {
      id: `pl_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      tracks: initialTrack ? [initialTrack] : [],
      createdAt: now,
      updatedAt: now,
    };
    await savePlaylist(playlist);
    setPlaylists((prev) => [playlist, ...prev]);
    setNewPlaylistName('');
    setLibraryFilter(playlist.id);
    showToast(`Lista "${trimmed}" u krijua.`);
  };

  const handleToggleTrackInPlaylist = async (playlistId: string, track: Track) => {
    const pl = playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const exists = pl.tracks.some((t) => t.id === track.id);
    const updated: Playlist = {
      ...pl,
      tracks: exists ? pl.tracks.filter((t) => t.id !== track.id) : [...pl.tracks, track],
      updatedAt: Date.now(),
    };
    await savePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));
    showToast(exists ? `U hoq nga "${pl.name}"` : `U shtua te "${pl.name}"`);
  };

  const handleDeletePlaylist = async (id: string) => {
    await deletePlaylist(id);
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    if (libraryFilter === id) setLibraryFilter('favorites');
    showToast('Lista u fshi.');
  };

  // Download all tracks in current playlist for offline
  const handleDownloadPlaylistOffline = async (tracksToSave: Track[]) => {
    const missing = tracksToSave.filter((t) => !offlineIds.has(t.id));
    if (missing.length === 0) {
      showToast('Të gjitha këngët e kësaj liste janë tashmë offline.');
      return;
    }
    showToast(`Duke shkarkuar ${missing.length} këngë offline...`);
    for (const track of missing) {
      await handleDownloadOffline(track);
    }
  };

  // Local MP3 file import
  const handleImportFiles = async (files: FileList) => {
    try {
      const imported = await importLocalAudioFiles(files);
      if (imported.length > 0) {
        setOfflineTracks((prev) => [...imported, ...prev]);
        const info = await getStorageInfo();
        setStorageInfo(info);
        showToast(`U importuan ${imported.length} skedarë MP3 nga telefoni.`);
      }
    } catch {
      showToast('Importimi i skedarëve dështoi.');
    }
  };

  // Backup export & import
  const handleExportBackup = async () => {
    await exportLibraryBackup(playlists, favorites);
    showToast('Kopja rezervë e listave u shkarkua.');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {playlists?: Playlist[]; favorites?: Track[]};
      if (Array.isArray(parsed.playlists)) {
        for (const pl of parsed.playlists) {
          if (pl && typeof pl.id === 'string' && typeof pl.name === 'string' && Array.isArray(pl.tracks)) {
            await savePlaylist(pl);
          }
        }
      }
      if (Array.isArray(parsed.favorites)) {
        for (const fav of parsed.favorites) {
          if (fav && typeof fav.id === 'string' && typeof fav.title === 'string') {
            await putFavorite(fav);
          }
        }
      }
      await refreshLocalLibrary();
      showToast('Listat u rikthyen me sukses.');
    } catch {
      showToast('Skedari JSON nuk është i vlefshëm.');
    }
  };

  const handleClearOffline = async () => {
    await clearAllOfflineTracks();
    setOfflineTracks([]);
    const info = await getStorageInfo();
    setStorageInfo(info);
    showToast('Memoria offline u pastrua.');
  };

  // Album open
  const openAlbum = async (album: Album) => {
    setAlbumLoading(true);
    setSelectedAlbum({album, tracks: []});
    try {
      const data = await apiGetAlbum(album.id);
      setSelectedAlbum(data);
    } catch {
      showToast('Nuk u arrit të hapet albumi.');
      setSelectedAlbum(null);
    } finally {
      setAlbumLoading(false);
    }
  };

  // YouTube link import
  const handleYoutubeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = youtubeUrl.trim();
    if (!url) return;
    setYoutubeLoading(true);
    setYoutubeResult(null);
    try {
      const data = await apiGetYouTubeInfo(url);
      setYoutubeResult({
        title: data.youtube.title,
        artist: data.youtube.artist,
        coverUrl: data.youtube.coverUrl,
        url: data.youtube.url,
        track: data.track || null,
        alternatives: data.alternatives || [],
      });
    } catch {
      showToast('Nuk u arrit të lexohet lidhja e YouTube.');
    } finally {
      setYoutubeLoading(false);
    }
  };

  // Custom lyrics save
  const handleSaveCustomLyrics = async (next: StoredLyrics) => {
    if (!currentTrack) return;
    setLyrics(next);
    await saveCachedLyrics(currentTrack.id, next);
    showToast('Teksti u ruajt offline.');
  };

  // Theme cycle helper
  const cycleTheme = () => {
    setThemeMode((prev) => (prev === 'dark' ? 'oled' : prev === 'oled' ? 'light' : 'dark'));
  };

  const themeLabel =
    themeMode === 'oled' ? 'Errësirë' : themeMode === 'dark' ? 'Natë' : 'Ditë';

  // Active library tracks
  const activePlaylistObj = playlists.find((p) => p.id === libraryFilter) || null;
  const displayedLibraryTracks = useMemo(() => {
    if (libraryFilter === 'favorites') return favorites;
    if (libraryFilter === 'offline') return offlineTracks;
    if (libraryFilter === 'recent') return recentTracks;
    return activePlaylistObj?.tracks || [];
  }, [libraryFilter, favorites, offlineTracks, recentTracks, activePlaylistObj]);

  const navItems: Array<{id: NavTab; label: string; icon: typeof Compass}> = [
    {id: 'discover', label: 'Zbulo', icon: Compass},
    {id: 'search', label: 'Kërko', icon: Search},
    {id: 'library', label: 'Biblioteka', icon: Library},
    {id: 'equalizer', label: 'Barazimi', icon: Sliders},
    {id: 'storage', label: 'Memoria', icon: HardDrive},
  ];

  const renderTrackList = (tracks: Track[], removeFromPlId?: string, showSize = false) => (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
      {tracks.map((track, idx) => (
        <TrackRow
          key={track.id}
          track={track}
          index={idx}
          isCurrent={currentTrack?.id === track.id}
          isPlaying={isPlaying}
          isFavorite={favoriteIds.has(track.id)}
          isOffline={offlineIds.has(track.id)}
          downloadProgress={downloadProgressMap[track.id]}
          showSize={showSize}
          onPlay={() => playTrack(track, tracks)}
          onToggleFavorite={() => handleToggleFavorite(track)}
          onDownloadOffline={() => handleDownloadOffline(track)}
          onRemoveOffline={
            offlineIds.has(track.id) && libraryFilter === 'offline'
              ? () => handleRemoveOffline(track.id)
              : undefined
          }
          onSaveToPhone={() => handleSaveToPhone(track)}
          onAddToPlaylist={() => setPlaylistModalTrack(track)}
          onRemoveFromPlaylist={
            removeFromPlId
              ? () => handleToggleTrackInPlaylist(removeFromPlId, track)
              : undefined
          }
        />
      ))}
    </div>
  );

  const safeDuration = duration > 0 ? duration : currentTrack?.duration || 0;

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--canvas)] text-[var(--ink)]">
      {/* Native Audio element (uses OS media daemon directly in Background Mode, or Web Audio EQ when opted in) */}
      <audio
        key={backgroundSafe ? 'direct' : 'eq'}
        ref={audioRef}
        preload="auto"
        playsInline
        crossOrigin="anonymous"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onEnded={playNext}
        onPause={() => {
          setIsPlaying(false);
        }}
        onPlay={() => {
          setIsPlaying(true);
          audioEngine.setWantPlaying(true);
        }}
      />

      {/* Offline Banner */}
      {!isOnline && (
        <div className="bg-[var(--surface-elevated)] border-b border-[var(--border)] px-4 py-2 text-xs text-[var(--ink)] flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>Modaliteti offline — po përdoren këngët e ruajtura në telefon.</span>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-[var(--border)] bg-[var(--surface)] px-4 py-6 sticky top-0 h-dvh">
          <div className="flex items-center justify-between px-2 mb-8">
            <button
              type="button"
              onClick={() => {
                setSelectedAlbum(null);
                setActiveTab('discover');
              }}
              className="text-xl font-bold tracking-tight text-[var(--ink)] cursor-pointer whitespace-nowrap"
            >
              Valë
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap"
              title="Ndrysho modalitetin e ndriçimit (Natë / Errësirë OLED / Ditë)"
            >
              {themeMode === 'light' ? (
                <Sun className="w-3.5 h-3.5" />
              ) : themeMode === 'oled' ? (
                <MoonStar className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
              <span>{themeLabel}</span>
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id && !selectedAlbum;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedAlbum(null);
                    setActiveTab(item.id);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Playlists quick list */}
          <div className="mt-8 pt-6 border-t border-[var(--border)] flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between px-2 mb-2">
              <span className="text-xs font-medium text-[var(--ink-subtle)]">Listat e mia</span>
              <button
                type="button"
                onClick={() => {
                  setSelectedAlbum(null);
                  setActiveTab('library');
                }}
                className="p-1 text-[var(--ink-subtle)] hover:text-[var(--ink)] cursor-pointer"
                title="Krijo listë të re"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto space-y-0.5 flex-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedAlbum(null);
                  setLibraryFilter('favorites');
                  setActiveTab('library');
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
              >
                <span className="truncate">Të pëlqyerat</span>
                <span className="font-mono-tabular text-xs text-[var(--ink-subtle)]">{favorites.length}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedAlbum(null);
                  setLibraryFilter('offline');
                  setActiveTab('library');
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
              >
                <span className="truncate">Offline</span>
                <span className="font-mono-tabular text-xs text-[var(--ink-subtle)]">{offlineTracks.length}</span>
              </button>
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    setSelectedAlbum(null);
                    setLibraryFilter(pl.id);
                    setActiveTab('library');
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
                >
                  <span className="truncate">{pl.name}</span>
                  <span className="font-mono-tabular text-xs text-[var(--ink-subtle)]">{pl.tracks.length}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-[var(--border)]">
            <PWAInstallButton />
          </div>
        </aside>

        {/* Main Scrollable Viewport */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Compact Mobile Header */}
          <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-4 px-4 h-13 border-b border-[var(--border)] bg-[var(--player-bg)] backdrop-blur-md pt-safe">
            <button
              type="button"
              onClick={() => {
                setSelectedAlbum(null);
                setActiveTab('discover');
              }}
              className="text-lg font-bold tracking-tight text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Valë
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={cycleTheme}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 min-h-[36px] text-xs font-medium text-[var(--ink)] whitespace-nowrap cursor-pointer"
                aria-label="Ndrysho temën"
              >
                {themeMode === 'light' ? (
                  <Sun className="w-3.5 h-3.5" />
                ) : themeMode === 'oled' ? (
                  <MoonStar className="w-3.5 h-3.5" />
                ) : (
                  <Moon className="w-3.5 h-3.5" />
                )}
                <span>{themeLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedAlbum(null);
                  setActiveTab('storage');
                }}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                aria-label="Memoria e telefonit"
              >
                <HardDrive className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Page Body */}
          <main className="flex-1 px-4 sm:px-8 lg:px-10 py-6 sm:py-8 pb-36 lg:pb-28 max-w-6xl w-full mx-auto">
            {selectedAlbum ? (
              <div className="space-y-6">
                <button
                  type="button"
                  onClick={() => setSelectedAlbum(null)}
                  className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer min-h-[40px]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Kthehu</span>
                </button>

                <div className="flex flex-col sm:flex-row items-start sm:items-end gap-6 pb-6 border-b border-[var(--border)]">
                  <CoverArt
                    src={selectedAlbum.album.coverUrl}
                    alt={selectedAlbum.album.title}
                    size="xl"
                    className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl border border-[var(--border)]"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="text-xs font-medium text-[var(--ink-muted)]">
                      Album{selectedAlbum.album.year ? ` · ${selectedAlbum.album.year}` : ''}
                      {selectedAlbum.album.genre ? ` · ${selectedAlbum.album.genre}` : ''}
                    </div>
                    <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-[var(--ink)]">
                      {selectedAlbum.album.title}
                    </h1>
                    <p className="text-sm text-[var(--ink-muted)]">
                      {selectedAlbum.album.artist} · {selectedAlbum.tracks.length || selectedAlbum.album.trackCount} këngë
                    </p>
                    {selectedAlbum.tracks.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => playTrack(selectedAlbum.tracks[0], selectedAlbum.tracks)}
                          className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-strong)] transition-colors min-h-[44px] cursor-pointer"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          <span>Luaj albumin</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPlaylistOffline(selectedAlbum.tracks)}
                          className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] transition-colors min-h-[44px] cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          <span>Shkarko offline</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {albumLoading ? (
                  <p className="py-12 text-center text-sm text-[var(--ink-muted)]">Duke ngarkuar këngët e albumit...</p>
                ) : selectedAlbum.tracks.length > 0 ? (
                  renderTrackList(selectedAlbum.tracks)
                ) : (
                  <p className="py-12 text-center text-sm text-[var(--ink-muted)]">Nuk u gjetën këngë të luajtshme për këtë album.</p>
                )}
              </div>
            ) : activeTab === 'discover' ? (
              <div className="space-y-8">
                {/* Editorial Hero Banner */}
                <section className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[#0e1014] text-white min-h-[220px] sm:min-h-[250px] flex items-end">
                  <img
                    src="/src/assets/images/hero_acoustic_waves_1798643486820.jpg"
                    alt="Valë akustike"
                    className="absolute inset-0 w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
                  <div className="relative z-10 p-6 sm:p-8 max-w-2xl space-y-3">
                    <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight leading-tight text-balance">
                      Dëgjo muzikë pa reklama, edhe offline.
                    </h1>
                    <p className="text-sm text-white/80 max-w-lg leading-relaxed">
                      Krijo lista MP3 të preferuara, shkarko këngë në memorien e telefonit, përsos tingullin me barazuesin audio dhe ndiq tekstin në kohë reale.
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (trendingTracks.length > 0) {
                            playTrack(trendingTracks[0], trendingTracks);
                          } else {
                            setActiveTab('search');
                          }
                        }}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#1db885] px-5 py-2.5 text-sm font-medium text-[#06150f] hover:bg-[#26cc95] transition-colors min-h-[44px] cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Fillo dëgjimin</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchFilter('youtube');
                          setActiveTab('search');
                        }}
                        className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-black/40 backdrop-blur-xs px-4 py-2.5 text-sm font-medium text-white hover:bg-black/60 transition-colors min-h-[44px] cursor-pointer whitespace-nowrap"
                      >
                        <Link2 className="w-4 h-4" />
                        <span>Importo nga YouTube</span>
                      </button>
                    </div>
                  </div>
                </section>

                {/* Mobile PWA Install Banner if not installed */}
                <div className="lg:hidden">
                  <PWAInstallButton />
                </div>

                {/* Quick Genre Filter */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                  {DISCOVER_GENRES.map((genre) => {
                    const active = selectedGenre === genre;
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => setSelectedGenre(genre)}
                        className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer ${
                          active
                            ? 'bg-[var(--accent)] text-white'
                            : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>

                {/* Offline quick strip if user has saved tracks */}
                {offlineTracks.length > 0 && (
                  <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setLibraryFilter('offline');
                        setActiveTab('library');
                      }}
                      className="flex items-center gap-4 p-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-elevated)] transition-colors text-left cursor-pointer"
                    >
                      <img
                        src="/src/assets/images/cover_offline_vault_1798643486735.jpg"
                        alt="Offline"
                        className="w-16 h-16 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ink)]">Shkarkimet offline</div>
                        <div className="text-xs text-[var(--ink-muted)] font-mono-tabular mt-0.5">
                          {offlineTracks.length} këngë gati pa internet
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setLibraryFilter('favorites');
                        setActiveTab('library');
                      }}
                      className="flex items-center gap-4 p-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-elevated)] transition-colors text-left cursor-pointer"
                    >
                      <img
                        src="/src/assets/images/cover_night_playlist_1798643485431.jpg"
                        alt="Të pëlqyerat"
                        className="w-16 h-16 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--ink)]">Këngët e preferuara</div>
                        <div className="text-xs text-[var(--ink-muted)] font-mono-tabular mt-0.5">
                          {favorites.length} këngë të pëlqyera
                        </div>
                      </div>
                    </button>
                  </section>
                )}

                {/* Trending Full-Length Tracks */}
                <section className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-lg font-semibold text-[var(--ink)]">Të dëgjuarat tani</h2>
                    <span className="text-xs text-[var(--ink-muted)]">MP3 të plota · Pa reklama</span>
                  </div>

                  {discoverLoading ? (
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--ink-muted)]">
                      Duke ngarkuar këngët...
                    </div>
                  ) : trendingTracks.length > 0 ? (
                    renderTrackList(trendingTracks)
                  ) : offlineTracks.length > 0 ? (
                    renderTrackList(offlineTracks)
                  ) : (
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center space-y-3">
                      <p className="text-sm text-[var(--ink-muted)]">
                        {discoverError || 'Nuk u gjetën këngë për këtë kategori momentalisht.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setReloadKey((k) => k + 1)}
                        className="inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-strong)] transition-colors min-h-[42px] cursor-pointer"
                      >
                        Provo përsëri
                      </button>
                    </div>
                  )}
                </section>

                {/* Albums Carousel */}
                {discoverAlbums.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-lg font-semibold text-[var(--ink)]">Albume të përzgjedhura</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {discoverAlbums.map((album) => (
                        <button
                          key={album.id}
                          type="button"
                          onClick={() => openAlbum(album)}
                          className="group text-left space-y-2 focus-visible:outline-none cursor-pointer"
                        >
                          <div className="aspect-square rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--surface)]">
                            <CoverArt
                              src={album.coverUrl}
                              alt={album.title}
                              size="lg"
                              className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[var(--ink)] truncate">
                              {album.title}
                            </div>
                            <div className="text-xs text-[var(--ink-muted)] truncate">
                              {album.artist}
                              {album.year ? ` · ${album.year}` : ''}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ) : activeTab === 'search' ? (
              <div className="space-y-6 max-w-4xl">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink)]">
                    Kërko shpejt
                  </h1>
                  <p className="mt-1 text-sm text-[var(--ink-muted)]">
                    Gjeni këngë të plota, albume ose importoni direkt një lidhje nga YouTube.
                  </p>
                </div>

                {/* Segmented Search Mode */}
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => setSearchFilter('songs')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[40px] ${
                      searchFilter === 'songs'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Këngë
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchFilter('albums')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[40px] ${
                      searchFilter === 'albums'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Albume
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchFilter('youtube')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[40px] ${
                      searchFilter === 'youtube'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    YouTube Link
                  </button>
                </div>

                {searchFilter === 'youtube' ? (
                  <div className="space-y-6">
                    <form
                      onSubmit={handleYoutubeSubmit}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
                    >
                      <div className="text-sm font-medium text-[var(--ink)]">
                        Ngjitni lidhjen e këngës nga YouTube ose YouTube Music
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <div className="relative flex-1">
                          <Link2 className="w-4 h-4 text-[var(--ink-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="url"
                            value={youtubeUrl}
                            onChange={(e) => setYoutubeUrl(e.target.value)}
                            placeholder="https://www.youtube.com/watch?v=..."
                            className="w-full min-h-[46px] rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] pl-10 pr-4 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent)]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={youtubeLoading}
                          className="rounded-xl bg-[var(--accent)] px-5 min-h-[46px] text-sm font-medium text-white hover:bg-[var(--accent-strong)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {youtubeLoading ? 'Duke lexuar...' : 'Gjej audion'}
                        </button>
                      </div>
                      <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                        Ne lexojmë titullin, artistin dhe kopertinën e lidhjes dhe e lidhim automatikisht me versionin audio MP3 pa reklama që mund ta dëgjoni dhe shkarkoni offline.
                      </p>
                    </form>

                    {youtubeResult && (
                      <div className="space-y-4">
                        <div className="flex items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                          <CoverArt
                            src={youtubeResult.coverUrl}
                            alt={youtubeResult.title}
                            size="lg"
                            className="w-20 h-20 rounded-xl"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs text-[var(--ink-muted)]">Importuar nga YouTube</div>
                            <div className="text-base font-semibold text-[var(--ink)] truncate">
                              {youtubeResult.title}
                            </div>
                            <div className="text-sm text-[var(--ink-muted)] truncate">
                              {youtubeResult.artist}
                            </div>
                          </div>
                          {youtubeResult.track && (
                            <button
                              type="button"
                              onClick={() => playTrack(youtubeResult.track!, [youtubeResult.track!, ...youtubeResult.alternatives])}
                              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 min-h-[44px] text-sm font-medium text-white hover:bg-[var(--accent-strong)] shrink-0 cursor-pointer"
                            >
                              <Play className="w-4 h-4 fill-current" />
                              <span>Luaj</span>
                            </button>
                          )}
                        </div>

                        {youtubeResult.track ? (
                          <div className="space-y-2">
                            <div className="text-xs font-medium text-[var(--ink-muted)]">
                              Përputhja më e mirë audio
                            </div>
                            {renderTrackList([youtubeResult.track])}
                          </div>
                        ) : (
                          <p className="text-sm text-[var(--ink-muted)]">
                            Nuk u gjet një burim publik audio automatikisht për këtë lidhje. Mund ta shtoni skedarin MP3 direkt nga memoria te seksioni Memoria.
                          </p>
                        )}

                        {youtubeResult.alternatives.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-xs font-medium text-[var(--ink-muted)]">
                              Alternativa të ngjashme
                            </div>
                            {renderTrackList(youtubeResult.alternatives)}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="w-4 h-4 text-[var(--ink-subtle)] absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={
                          searchFilter === 'albums'
                            ? 'Kërko albume ose artistë...'
                            : 'Kërko këngë, artistë ose zhanre...'
                        }
                        autoFocus
                        className="w-full min-h-[48px] rounded-xl border border-[var(--border)] bg-[var(--surface)] pl-11 pr-10 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--ink-subtle)] hover:text-[var(--ink)] cursor-pointer"
                          aria-label="Pastro kërkimin"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {!searchQuery && recentSearches.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-medium text-[var(--ink-muted)]">Kërkimet e fundit</div>
                        <div className="flex flex-wrap gap-2">
                          {recentSearches.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => setSearchQuery(q)}
                              className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer min-h-[36px]"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {searchLoading && (
                      <div className="py-8 text-center text-sm text-[var(--ink-muted)]">Duke kërkuar...</div>
                    )}

                    {!searchLoading && searchQuery && searchTracks.length === 0 && searchAlbums.length === 0 && (
                      <div className="py-12 text-center text-sm text-[var(--ink-muted)]">
                        Nuk u gjet asnjë rezultat për “{searchQuery}”.
                      </div>
                    )}

                    {searchAlbums.length > 0 && (
                      <section className="space-y-3">
                        <h2 className="text-base font-semibold text-[var(--ink)]">Albume</h2>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                          {searchAlbums.map((album) => (
                            <button
                              key={album.id}
                              type="button"
                              onClick={() => openAlbum(album)}
                              className="group text-left space-y-2 cursor-pointer"
                            >
                              <div className="aspect-square rounded-xl overflow-hidden border border-[var(--border)] bg-[var(--surface)]">
                                <CoverArt
                                  src={album.coverUrl}
                                  alt={album.title}
                                  size="lg"
                                  className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                                />
                              </div>
                              <div>
                                <div className="text-sm font-medium text-[var(--ink)] truncate">{album.title}</div>
                                <div className="text-xs text-[var(--ink-muted)] truncate">
                                  {album.artist}
                                  {album.year ? ` · ${album.year}` : ''}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    {searchTracks.length > 0 && searchFilter === 'songs' && (
                      <section className="space-y-3">
                        <div className="flex items-baseline justify-between">
                          <h2 className="text-base font-semibold text-[var(--ink)]">Këngë</h2>
                          <span className="font-mono-tabular text-xs text-[var(--ink-muted)]">
                            {searchTracks.length} rezultate
                          </span>
                        </div>
                        {renderTrackList(searchTracks)}
                      </section>
                    )}
                  </>
                )}
              </div>
            ) : activeTab === 'library' ? (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink)]">
                      Biblioteka dhe listat
                    </h1>
                    <p className="mt-1 text-sm text-[var(--ink-muted)]">
                      Organizoni këngët e preferuara, shkarkimet offline dhe listat tuaja personale.
                    </p>
                  </div>
                </div>

                {/* Create Playlist Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreatePlaylist(newPlaylistName);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="Krijo listë të re të preferuar..."
                    className="flex-1 min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 min-h-[44px] text-sm font-medium text-white hover:bg-[var(--accent-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Krijo listë</span>
                  </button>
                </form>

                {/* Filter Tabs */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('favorites')}
                    className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer transition-colors ${
                      libraryFilter === 'favorites'
                        ? 'bg-[var(--accent)] text-white'
                        : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Të pëlqyerat · {favorites.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('offline')}
                    className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer transition-colors ${
                      libraryFilter === 'offline'
                        ? 'bg-[var(--accent)] text-white'
                        : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Offline · {offlineTracks.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('recent')}
                    className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer transition-colors ${
                      libraryFilter === 'recent'
                        ? 'bg-[var(--accent)] text-white'
                        : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Të fundit · {recentTracks.length}
                  </button>
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => setLibraryFilter(pl.id)}
                      className={`px-3.5 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer transition-colors ${
                        libraryFilter === pl.id
                          ? 'bg-[var(--accent)] text-white'
                          : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {pl.name} · {pl.tracks.length}
                    </button>
                  ))}
                </div>

                {/* Active Playlist Header Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <ListMusic className="w-5 h-5 text-[var(--accent)] shrink-0" />
                    <h2 className="text-lg font-semibold truncate">
                      {libraryFilter === 'favorites'
                        ? 'Të pëlqyerat'
                        : libraryFilter === 'offline'
                          ? 'Shkarkimet offline'
                          : libraryFilter === 'recent'
                            ? 'Dëgjuar së fundmi'
                            : activePlaylistObj?.name || 'Listë'}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {displayedLibraryTracks.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => playTrack(displayedLibraryTracks[0], displayedLibraryTracks)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-strong)] min-h-[38px] cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Luaj të gjitha</span>
                        </button>
                        {libraryFilter !== 'offline' && (
                          <button
                            type="button"
                            onClick={() => handleDownloadPlaylistOffline(displayedLibraryTracks)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] min-h-[38px] cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Shkarko listën</span>
                          </button>
                        )}
                      </>
                    )}
                    {activePlaylistObj && (
                      <button
                        type="button"
                        onClick={() => handleDeletePlaylist(activePlaylistObj.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)] min-h-[38px] cursor-pointer"
                        title="Fshi listën"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {displayedLibraryTracks.length === 0 ? (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--ink-muted)]">
                    Kjo listë është bosh. Kërkoni këngë dhe shtojini me një prekje.
                  </div>
                ) : (
                  renderTrackList(
                    displayedLibraryTracks,
                    activePlaylistObj?.id,
                    libraryFilter === 'offline',
                  )
                )}
              </div>
            ) : activeTab === 'equalizer' ? (
              <EqualizerView
                settings={eqSettings}
                isPlaying={isPlaying}
                backgroundSafe={backgroundSafe}
                onToggleBackgroundSafe={handleToggleBackgroundSafe}
                onChange={(next) => {
                  setEqSettings(next);
                  if (next.enabled && backgroundSafe) {
                    handleToggleBackgroundSafe();
                  }
                }}
              />
            ) : (
              <StorageView
                storageInfo={storageInfo}
                offlineTracks={offlineTracks}
                currentTrackId={currentTrack?.id}
                isPlaying={isPlaying}
                favoriteIds={favoriteIds}
                onImportFiles={handleImportFiles}
                onExportBackup={handleExportBackup}
                onImportBackup={handleImportBackup}
                onClearOffline={handleClearOffline}
                onPlayTrack={playTrack}
                onToggleFavorite={handleToggleFavorite}
                onRemoveOffline={handleRemoveOffline}
                onSaveToPhone={handleSaveToPhone}
                onAddToPlaylist={(track) => setPlaylistModalTrack(track)}
              />
            )}
          </main>
        </div>

        {/* Desktop Right-Hand Real-Time Synced Lyrics Drawer */}
        {showDesktopLyrics && (
          <aside className="hidden xl:flex flex-col w-88 shrink-0 border-l border-[var(--border)] bg-[var(--surface)] p-5 sticky top-0 h-dvh pb-24">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-[var(--ink-subtle)]">Paneli i tekstit</span>
              <button
                type="button"
                onClick={() => setShowDesktopLyrics(false)}
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                aria-label="Mbyll tekstin"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <LyricsPanel
                track={currentTrack}
                lyrics={lyrics}
                loading={lyricsLoading}
                currentTime={currentTime}
                onSeek={handleSeek}
                onSaveCustomLyrics={handleSaveCustomLyrics}
              />
            </div>
          </aside>
        )}
      </div>

      {/* Persistent Desktop Bottom Player Bar */}
      <footer className="hidden lg:flex fixed bottom-0 left-0 right-0 z-40 h-20 items-center gap-6 border-t border-[var(--border)] bg-[var(--player-bg)] backdrop-blur-md px-6">
        {/* Track Info */}
        <button
          type="button"
          onClick={() => currentTrack && setNowPlayingOpen(true)}
          className="flex items-center gap-3 w-72 shrink-0 min-w-0 text-left cursor-pointer"
        >
          <CoverArt
            src={currentTrack?.coverUrl}
            alt={currentTrack?.title || 'Pa këngë'}
            size="sm"
            className="w-12 h-12 rounded-lg border border-[var(--border)]"
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-[var(--ink)] truncate">
              {currentTrack ? currentTrack.title : 'Zgjidhni një këngë'}
            </div>
            <div className="text-xs text-[var(--ink-muted)] truncate">
              {currentTrack ? currentTrack.artist : 'Valë · Pa reklama'}
            </div>
          </div>
        </button>

        {/* Center Transport + Seek */}
        <div className="flex-1 flex flex-col items-center gap-1.5 max-w-xl mx-auto">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShuffle((s) => !s)}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                shuffle ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
              aria-label="Përzierje"
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={playPrev}
              className="p-2 rounded-lg text-[var(--ink)] hover:bg-[var(--surface-elevated)] cursor-pointer"
              aria-label="Kënga e mëparshme"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              disabled={!currentTrack}
              className="w-10 h-10 rounded-full bg-[var(--accent)] text-white flex items-center justify-center hover:bg-[var(--accent-strong)] disabled:opacity-40 transition-colors cursor-pointer"
              aria-label={isPlaying ? 'Ndalo' : 'Luaj'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={playNext}
              className="p-2 rounded-lg text-[var(--ink)] hover:bg-[var(--surface-elevated)] cursor-pointer"
              aria-label="Kënga tjetër"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
            <button
              type="button"
              onClick={() =>
                setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
              }
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                repeatMode !== 'off'
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
              aria-label="Përsëritje"
            >
              {repeatMode === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center gap-3 w-full">
            <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)] w-10 text-right">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={safeDuration || 1}
              step={0.1}
              value={Math.min(currentTime, safeDuration || 1)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="vale-slider flex-1"
              aria-label="Pozicioni i këngës"
            />
            <span className="font-mono-tabular text-[11px] text-[var(--ink-muted)] w-10">
              {formatDuration(safeDuration)}
            </span>
          </div>
        </div>

        {/* Right Utilities */}
        <div className="flex items-center justify-end gap-2 w-72 shrink-0">
          {currentTrack && (
            <button
              type="button"
              onClick={() => handleToggleFavorite(currentTrack)}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                favoriteIds.has(currentTrack.id)
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
              aria-label="Pëlqe"
            >
              <Heart
                className={`w-4 h-4 ${favoriteIds.has(currentTrack.id) ? 'fill-current' : ''}`}
              />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth >= 1280) {
                setShowDesktopLyrics((v) => !v);
              } else if (currentTrack) {
                setNowPlayingOpen(true);
              }
            }}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              showDesktopLyrics
                ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
            title="Teksti në kohë reale"
            aria-label="Teksti në kohë reale"
          >
            <Mic2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
            aria-label="Zëri"
          >
            {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            onChange={(e) => {
              setMuted(false);
              setVolume(Number(e.target.value));
            }}
            className="vale-slider w-20"
            aria-label="Volumi"
          />
        </div>
      </footer>

      {/* Mobile Compact Mini-Player docked above bottom nav */}
      {currentTrack && (
        <div className="lg:hidden fixed bottom-16 left-0 right-0 z-40 px-2 pb-1">
          <div className="flex items-center gap-2.5 h-14 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--player-bg)] backdrop-blur-md shadow-lg">
            <button
              type="button"
              onClick={() => setNowPlayingOpen(true)}
              className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
            >
              <CoverArt
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                size="xs"
                className="w-10 h-10 rounded-lg"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[var(--ink)] truncate">
                  {currentTrack.title}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] truncate">
                  {currentTrack.artist}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleToggleFavorite(currentTrack)}
              className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg cursor-pointer ${
                favoriteIds.has(currentTrack.id) ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'
              }`}
              aria-label="Pëlqe"
            >
              <Heart
                className={`w-4 h-4 ${favoriteIds.has(currentTrack.id) ? 'fill-current' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[var(--accent)] text-white cursor-pointer"
              aria-label={isPlaying ? 'Ndalo' : 'Luaj'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 grid grid-cols-4 h-16 items-center border-t border-[var(--border)] bg-[var(--player-bg)] backdrop-blur-md pb-safe">
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id && !selectedAlbum;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedAlbum(null);
                setActiveTab(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-colors cursor-pointer ${
                active ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.7} />
              <span className="text-[11px] font-medium tracking-tight leading-none mt-0.5">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Full-Screen Now Playing Sheet (with Synced Lyrics & Spectrum) */}
      <NowPlayingSheet
        open={nowPlayingOpen}
        track={currentTrack}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        shuffle={shuffle}
        repeatMode={repeatMode}
        isFavorite={currentTrack ? favoriteIds.has(currentTrack.id) : false}
        isOffline={currentTrack ? offlineIds.has(currentTrack.id) : false}
        downloadProgress={currentTrack ? downloadProgressMap[currentTrack.id] : undefined}
        lyrics={lyrics}
        lyricsLoading={lyricsLoading}
        onClose={() => setNowPlayingOpen(false)}
        onTogglePlay={togglePlay}
        onPrev={playPrev}
        onNext={playNext}
        onSeek={handleSeek}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() =>
          setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
        }
        onToggleFavorite={() => currentTrack && handleToggleFavorite(currentTrack)}
        onDownloadOffline={() => currentTrack && handleDownloadOffline(currentTrack)}
        onSaveToPhone={() => currentTrack && handleSaveToPhone(currentTrack)}
        onAddToPlaylist={() => currentTrack && setPlaylistModalTrack(currentTrack)}
        onOpenEqualizer={() => setActiveTab('equalizer')}
        onSaveCustomLyrics={handleSaveCustomLyrics}
      />

      {/* Add to Playlist Modal */}
      <PlaylistModal
        track={playlistModalTrack}
        playlists={playlists}
        onClose={() => setPlaylistModalTrack(null)}
        onToggleTrackInPlaylist={handleToggleTrackInPlaylist}
        onCreatePlaylistWithTrack={(name, track) => handleCreatePlaylist(name, track)}
      />

      {/* Quiet Toast Feedback */}
      {toast && (
        <div className="fixed top-16 lg:top-6 left-1/2 -translate-x-1/2 z-[60] max-w-[90vw] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] shadow-xl text-center">
          {toast}
        </div>
      )}
    </div>
  );
}
