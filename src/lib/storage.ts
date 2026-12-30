import type {Playlist, StorageEstimateInfo, StoredLyrics, Track} from '../types/music';
import {apiGetLyrics, resolveDirectAudioUrl} from './api';

const DB_NAME = 'vale_music_db';
const DB_VERSION = 1;

const STORE_OFFLINE = 'offlineTracks';
const STORE_PLAYLISTS = 'playlists';
const STORE_FAVORITES = 'favorites';
const STORE_RECENT = 'recentTracks';
const STORE_LYRICS = 'lyricsCache';

interface OfflineRecord {
  id: string;
  track: Track;
  audioBlob: Blob;
  sizeBytes: number;
  mimeType: string;
  savedAt: number;
  lyrics?: StoredLyrics | null;
}

interface RecentRecord {
  id: string;
  track: Track;
  playedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_OFFLINE)) {
        db.createObjectStore(STORE_OFFLINE, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) {
        db.createObjectStore(STORE_PLAYLISTS, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_FAVORITES)) {
        db.createObjectStore(STORE_FAVORITES, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_RECENT)) {
        db.createObjectStore(STORE_RECENT, {keyPath: 'id'});
      }
      if (!db.objectStoreNames.contains(STORE_LYRICS)) {
        db.createObjectStore(STORE_LYRICS, {keyPath: 'id'});
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function idbGetAll<T>(storeName: string): Promise<T[]> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve((req.result || []) as T[]);
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbPut<T>(storeName: string, value: T): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

function idbDelete(storeName: string, key: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

function idbClear(storeName: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }),
  );
}

// Offline audio tracks
export async function listOfflineTracks(): Promise<Track[]> {
  const records = await idbGetAll<OfflineRecord>(STORE_OFFLINE);
  return records
    .sort((a, b) => b.savedAt - a.savedAt)
    .map((rec) => ({
      ...rec.track,
      isOffline: true,
      sizeBytes: rec.sizeBytes,
      mimeType: rec.mimeType,
      addedAt: rec.savedAt,
    }));
}

export async function getOfflineAudioBlob(trackId: string): Promise<Blob | null> {
  const rec = await idbGet<OfflineRecord>(STORE_OFFLINE, trackId);
  return rec?.audioBlob || null;
}

export async function saveOfflineTrack(
  track: Track,
  audioBlob: Blob,
  lyrics?: StoredLyrics | null,
): Promise<Track> {
  const record: OfflineRecord = {
    id: track.id,
    track: {
      ...track,
      isOffline: true,
      sizeBytes: audioBlob.size,
      mimeType: audioBlob.type || 'audio/mpeg',
    },
    audioBlob,
    sizeBytes: audioBlob.size,
    mimeType: audioBlob.type || 'audio/mpeg',
    savedAt: Date.now(),
    lyrics: lyrics ?? null,
  };
  await idbPut(STORE_OFFLINE, record);
  if (lyrics) {
    await saveCachedLyrics(track.id, lyrics);
  }
  return {
    ...record.track,
    addedAt: record.savedAt,
  };
}

export async function removeOfflineTrack(trackId: string): Promise<void> {
  await idbDelete(STORE_OFFLINE, trackId);
}

export async function clearAllOfflineTracks(): Promise<void> {
  await idbClear(STORE_OFFLINE);
}

// Download track from server proxy (with direct CORS fallback) and save into IndexedDB
export async function downloadTrackForOffline(
  track: Track,
  onProgress?: (pct: number) => void,
): Promise<Track> {
  const candidates = [track.audioUrl, resolveDirectAudioUrl(track)].filter(
    (u, i, arr) => Boolean(u) && arr.indexOf(u) === i,
  );
  let res: Response | null = null;
  for (const url of candidates) {
    try {
      const attempt = await fetch(url);
      const ct = attempt.headers.get('content-type') || '';
      if (attempt.ok && !ct.includes('text/html')) {
        res = attempt;
        break;
      }
    } catch {
      // Try next candidate
    }
  }
  if (!res) {
    throw new Error('Shkarkimi dështoi.');
  }

  const contentLength = Number(res.headers.get('content-length') || 0);
  const contentType = res.headers.get('content-type') || 'audio/mpeg';

  let blob: Blob;
  if (res.body) {
    const reader = res.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let received = 0;
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(new Uint8Array(value));
        received += value.byteLength;
        if (contentLength > 0 && onProgress) {
          onProgress(Math.min(99, Math.round((received / contentLength) * 100)));
        }
      }
    }
    blob = new Blob(chunks, {type: contentType});
  } else {
    blob = await res.blob();
  }

  onProgress?.(100);

  // Also cache synced lyrics quietly so lyrics work offline
  let lyrics: StoredLyrics | null = null;
  try {
    const fetched = await apiGetLyrics(track.artist, track.title);
    if (fetched.syncedLyrics || fetched.plainLyrics) {
      lyrics = fetched;
    }
  } catch {
    lyrics = null;
  }

  return saveOfflineTrack(track, blob, lyrics);
}

// Save real audio file directly to phone/computer internal storage
export async function saveAudioToDeviceStorage(track: Track): Promise<string> {
  const safeName = `${track.artist} - ${track.title}`
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  let blob = await getOfflineAudioBlob(track.id);
  let ext = 'mp3';

  if (blob) {
    ext = blob.type.includes('mp4') || blob.type.includes('m4a') ? 'm4a' : blob.type.includes('wav') ? 'wav' : 'mp3';
  } else {
    const sep = track.audioUrl.includes('?') ? '&' : '?';
    const proxyDownloadUrl = `${track.audioUrl}${sep}download=1&format=mp3&filename=${encodeURIComponent(safeName)}`;
    const directUrl = resolveDirectAudioUrl(track);
    const candidates = [proxyDownloadUrl, directUrl].filter(
      (u, i, arr) => Boolean(u) && arr.indexOf(u) === i,
    );
    let okRes: Response | null = null;
    for (const candidate of candidates) {
      try {
        const attempt = await fetch(candidate);
        const ct = attempt.headers.get('content-type') || '';
        if (attempt.ok && !ct.includes('text/html')) {
          okRes = attempt;
          ext = ct.includes('mp4') || ct.includes('m4a') ? 'm4a' : 'mp3';
          break;
        }
      } catch {
        // Try next candidate
      }
    }
    if (!okRes) {
      throw new Error('Nuk u arrit të ruhet skedari audio.');
    }
    blob = await okRes.blob();
  }

  const fileName = `${safeName || 'kenga'}.${ext}`;

  // Use native File System Access API when supported (Android Chrome / Desktop Chrome)
  const pickerWin = window as unknown as {
    showSaveFilePicker?: (opts: {
      suggestedName: string;
      types: Array<{description: string; accept: Record<string, string[]>}>;
    }) => Promise<{
      createWritable: () => Promise<{write: (data: Blob) => Promise<void>; close: () => Promise<void>}>;
    }>;
  };

  if (typeof pickerWin.showSaveFilePicker === 'function') {
    try {
      const handle = await pickerWin.showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: 'Skedar audio',
            accept: {'audio/mpeg': ['.mp3'], 'audio/mp4': ['.m4a']},
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return fileName;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw err;
      }
      // Fallback to standard download link below
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
  return fileName;
}

// Import local MP3 / audio files directly from phone internal storage
export async function importLocalAudioFiles(files: FileList | File[]): Promise<Track[]> {
  const imported: Track[] = [];
  for (const file of Array.from(files)) {
    const rawName = file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
    let artist = 'Skedar lokal';
    let title = rawName || 'Këngë lokale';
    if (rawName.includes(' - ')) {
      const parts = rawName.split(' - ');
      artist = parts[0].trim();
      title = parts.slice(1).join(' - ').trim();
    }

    const duration = await readAudioDuration(file);
    const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const track: Track = {
      id,
      title,
      artist,
      album: 'Memoria e telefonit',
      duration,
      coverUrl: '/src/assets/images/cover_offline_vault_1798643486735.jpg',
      genre: 'MP3 Lokal',
      source: 'local',
      audioUrl: '',
      isPreview: false,
      isOffline: true,
      sizeBytes: file.size,
      mimeType: file.type || 'audio/mpeg',
    };
    const saved = await saveOfflineTrack(track, file);
    imported.push(saved);
  }
  return imported;
}

function readAudioDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (secs: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(secs) ? Math.round(secs) : 0);
    };
    audio.addEventListener('loadedmetadata', () => done(audio.duration));
    audio.addEventListener('error', () => done(0));
    audio.src = url;
  });
}

// Playlists
export async function listPlaylists(): Promise<Playlist[]> {
  const items = await idbGetAll<Playlist>(STORE_PLAYLISTS);
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function savePlaylist(playlist: Playlist): Promise<void> {
  await idbPut(STORE_PLAYLISTS, playlist);
}

export async function deletePlaylist(id: string): Promise<void> {
  await idbDelete(STORE_PLAYLISTS, id);
}

// Favorites
export async function listFavorites(): Promise<Track[]> {
  const items = await idbGetAll<Track>(STORE_FAVORITES);
  return items.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
}

export async function putFavorite(track: Track): Promise<void> {
  await idbPut(STORE_FAVORITES, {...track, addedAt: Date.now()});
}

export async function removeFavorite(trackId: string): Promise<void> {
  await idbDelete(STORE_FAVORITES, trackId);
}

// Recently played
export async function listRecentTracks(): Promise<Track[]> {
  const items = await idbGetAll<RecentRecord>(STORE_RECENT);
  return items.sort((a, b) => b.playedAt - a.playedAt).slice(0, 30).map((r) => r.track);
}

export async function recordRecentTrack(track: Track): Promise<void> {
  await idbPut(STORE_RECENT, {id: track.id, track, playedAt: Date.now()});
}

// Lyrics cache
export async function getCachedLyrics(trackId: string): Promise<StoredLyrics | null> {
  const rec = await idbGet<{id: string; lyrics: StoredLyrics}>(STORE_LYRICS, trackId);
  return rec?.lyrics || null;
}

export async function saveCachedLyrics(trackId: string, lyrics: StoredLyrics): Promise<void> {
  await idbPut(STORE_LYRICS, {id: trackId, lyrics});
}

// Storage estimate
export async function getStorageInfo(): Promise<StorageEstimateInfo> {
  const records = await idbGetAll<OfflineRecord>(STORE_OFFLINE);
  const offlineBytes = records.reduce((sum, r) => sum + (r.sizeBytes || 0), 0);
  let usageBytes = offlineBytes;
  let quotaBytes = 0;

  if (navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage ?? offlineBytes;
      quotaBytes = est.quota ?? 0;
    } catch {
      // Ignore storage estimate failure
    }
  }

  return {
    usageBytes,
    quotaBytes,
    offlineCount: records.length,
    offlineBytes,
  };
}

// Export & Import playlists backup JSON
export async function exportLibraryBackup(playlists: Playlist[], favorites: Track[]): Promise<void> {
  const payload = {
    app: 'Valë',
    version: 1,
    exportedAt: new Date().toISOString(),
    playlists,
    favorites,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vale-lista-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1000);
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
