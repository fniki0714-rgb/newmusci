export type TrackSource = 'audius' | 'itunes' | 'youtube-match' | 'local';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  coverUrl: string;
  genre?: string;
  source: TrackSource;
  sourceId?: string;
  audioUrl: string;
  directAudioUrl?: string;
  isPreview: boolean;
  youtubeUrl?: string;
  year?: string;
  addedAt?: number;
  sizeBytes?: number;
  mimeType?: string;
  isOffline?: boolean;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  trackCount: number;
  year?: string;
  genre?: string;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface StoredLyrics {
  syncedLyrics: string | null;
  plainLyrics: string | null;
  matchedTitle?: string;
  matchedArtist?: string;
}

export type ThemeMode = 'light' | 'dark' | 'oled';

export type NavTab = 'discover' | 'search' | 'library' | 'equalizer' | 'storage';

export interface EqSettings {
  enabled: boolean;
  presetId: string;
  preampDb: number;
  gains: number[]; // 7 bands: [60, 170, 350, 1000, 3000, 6000, 14000]
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  offlineCount: number;
  offlineBytes: number;
}
