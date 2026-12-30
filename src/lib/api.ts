import type {Album, StoredLyrics, Track} from '../types/music';

const AUDIUS_HOSTS = ['https://api.audius.co/v1', 'https://discoveryprovider.audius.co/v1'];
const AUDIUS_APP_NAME = 'vale_music_pwa';

interface AudiusTrack {
  id: string;
  title?: string;
  duration?: number;
  genre?: string;
  release_date?: string;
  user?: {name?: string};
  artwork?: Record<string, unknown>;
}

interface ItunesItem {
  trackId?: number;
  collectionId?: number;
  trackName?: string;
  collectionName?: string;
  artistName?: string;
  artworkUrl100?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
  trackCount?: number;
  wrapperType?: string;
}

function pickAudiusArt(artwork?: Record<string, unknown>): string {
  if (!artwork) return '';
  const large = artwork['1000x1000'] ?? artwork['480x480'] ?? artwork['150x150'];
  return typeof large === 'string' && large.startsWith('https://') ? large : '';
}

function upscaleItunesArt(url?: string): string {
  if (!url || !url.startsWith('https://')) return '';
  return url.replace(/100x100bb\.(jpg|png)$/i, '600x600bb.$1');
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/\((official|lyric|music|audio|video|hd|4k|visualizer|remaster|live|prod\.?)[^)]*\)/gi, '')
    .replace(/\[(official|lyric|music|audio|video|hd|4k|visualizer|remaster|live|prod\.?)[^\]]*\]/gi, '')
    .replace(/\b(official music video|official video|official audio|lyric video|lyrics)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapAudiusTrack(t: AudiusTrack): Track {
  const direct = `${AUDIUS_HOSTS[0]}/tracks/${encodeURIComponent(t.id)}/stream?app_name=${AUDIUS_APP_NAME}`;
  return {
    id: `audius_${t.id}`,
    title: t.title || 'Pa titull',
    artist: t.user?.name || 'Artist i panjohur',
    duration: Math.max(0, Number(t.duration || 0)),
    coverUrl: pickAudiusArt(t.artwork),
    genre: t.genre || 'Muzikë',
    source: 'audius',
    sourceId: t.id,
    audioUrl: `/api/audio/proxy?source=audius&id=${encodeURIComponent(t.id)}`,
    directAudioUrl: direct,
    isPreview: false,
    year: typeof t.release_date === 'string' ? t.release_date.slice(0, 4) : undefined,
  };
}

function mapItunesTrack(item: ItunesItem): Track | null {
  if (!item.trackId || !item.previewUrl || !item.trackName) return null;
  return {
    id: `itunes_${item.trackId}`,
    title: item.trackName,
    artist: item.artistName || 'Artist i panjohur',
    album: item.collectionName,
    duration: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 30,
    coverUrl: upscaleItunesArt(item.artworkUrl100),
    genre: item.primaryGenreName || 'Muzikë',
    source: 'itunes',
    sourceId: String(item.trackId),
    audioUrl: `/api/audio/proxy?url=${encodeURIComponent(item.previewUrl)}`,
    directAudioUrl: item.previewUrl,
    isPreview: true,
    year: item.releaseDate ? item.releaseDate.slice(0, 4) : undefined,
  };
}

async function fetchJson<T>(url: string, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {signal: controller.signal});
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json') && !contentType.includes('text/javascript')) {
      throw new Error('Non-JSON response');
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchAudiusJson<T>(pathWithQuery: string): Promise<T> {
  let lastErr: unknown;
  for (const host of AUDIUS_HOSTS) {
    try {
      return await fetchJson<T>(`${host}${pathWithQuery}`, 7000);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Audius unreachable');
}

async function searchAudiusDirect(query: string, limit = 16): Promise<Track[]> {
  try {
    const data = await fetchAudiusJson<{data?: AudiusTrack[]}>(
      `/tracks/search?query=${encodeURIComponent(query)}&app_name=${AUDIUS_APP_NAME}&limit=${limit}`,
    );
    return (data.data || [])
      .filter((t) => typeof t.id === 'string' && t.id.length > 0 && (t.duration || 0) >= 30)
      .slice(0, limit)
      .map(mapAudiusTrack);
  } catch {
    return [];
  }
}

async function searchItunesSongsDirect(query: string, limit = 10): Promise<Track[]> {
  try {
    const data = await fetchJson<{results?: ItunesItem[]}>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=${limit}`,
    );
    return (data.results || []).map(mapItunesTrack).filter((t): t is Track => t !== null);
  } catch {
    return [];
  }
}

async function searchItunesAlbumsDirect(query: string, limit = 12): Promise<Album[]> {
  try {
    const data = await fetchJson<{results?: ItunesItem[]}>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=album&limit=${limit}`,
    );
    return (data.results || [])
      .filter((item) => item.collectionId && item.collectionName)
      .map((item) => ({
        id: String(item.collectionId),
        title: item.collectionName || 'Album',
        artist: item.artistName || 'Artist i panjohur',
        coverUrl: upscaleItunesArt(item.artworkUrl100),
        trackCount: Number(item.trackCount || 0),
        year: item.releaseDate ? item.releaseDate.slice(0, 4) : undefined,
        genre: item.primaryGenreName,
      }));
  } catch {
    return [];
  }
}

export async function apiGetTrending(genre: string): Promise<{tracks: Track[]; albums: Album[]}> {
  try {
    const data = await fetchJson<{tracks?: Track[]; albums?: Album[]}>(
      `/api/trending?genre=${encodeURIComponent(genre)}`,
      5500,
    );
    if (Array.isArray(data.tracks) && data.tracks.length > 0) {
      return {tracks: data.tracks, albums: data.albums || []};
    }
  } catch {
    // Fall through to direct CORS-enabled APIs
  }

  // Direct client-side fallback (works on static/PWA/shared hosts even without /api)
  const params = new URLSearchParams({app_name: AUDIUS_APP_NAME, limit: '24'});
  if (genre && genre !== 'Të gjitha') {
    params.set('genre', genre);
  }

  let tracks: Track[] = [];
  try {
    const data = await fetchAudiusJson<{data?: AudiusTrack[]}>(`/tracks/trending?${params.toString()}`);
    tracks = (data.data || [])
      .filter((t) => typeof t.id === 'string' && (t.duration || 0) >= 45 && (t.duration || 0) <= 900)
      .slice(0, 18)
      .map(mapAudiusTrack);
  } catch {
    tracks = [];
  }

  if (tracks.length === 0 && genre && genre !== 'Të gjitha') {
    tracks = await searchAudiusDirect(genre, 18);
  }
  if (tracks.length === 0) {
    tracks = await searchItunesSongsDirect(genre && genre !== 'Të gjitha' ? genre : 'Dua Lipa', 14);
  }

  const albums = await searchItunesAlbumsDirect(genre && genre !== 'Të gjitha' ? genre : 'Dua Lipa', 8);
  if (tracks.length === 0 && albums.length === 0) {
    throw new Error('Nuk u arrit të lidhet me serverin audio.');
  }
  return {tracks, albums};
}

export async function apiSearch(
  query: string,
  type: 'songs' | 'albums' | 'all',
): Promise<{tracks: Track[]; albums: Album[]}> {
  try {
    const data = await fetchJson<{tracks?: Track[]; albums?: Album[]}>(
      `/api/search?q=${encodeURIComponent(query)}&type=${encodeURIComponent(type)}`,
      5500,
    );
    return {tracks: data.tracks || [], albums: data.albums || []};
  } catch {
    // Direct client-side fallback
  }

  if (type === 'albums') {
    const albums = await searchItunesAlbumsDirect(query, 18);
    return {tracks: [], albums};
  }

  const [audiusTracks, itunesTracks, albums] = await Promise.all([
    searchAudiusDirect(query, 14),
    searchItunesSongsDirect(query, 10),
    type === 'songs' ? Promise.resolve([]) : searchItunesAlbumsDirect(query, 8),
  ]);
  return {tracks: [...audiusTracks, ...itunesTracks], albums};
}

export async function apiGetAlbum(albumId: string): Promise<{album: Album; tracks: Track[]}> {
  try {
    return await fetchJson<{album: Album; tracks: Track[]}>(
      `/api/album/${encodeURIComponent(albumId)}`,
      5500,
    );
  } catch {
    // Direct iTunes lookup fallback
  }

  const data = await fetchJson<{results?: ItunesItem[]}>(
    `https://itunes.apple.com/lookup?id=${encodeURIComponent(albumId)}&entity=song`,
  );
  const results = data.results || [];
  const collection = results.find((r) => r.wrapperType === 'collection') || results[0];
  if (!collection) throw new Error('Albumi nuk u gjet.');
  const tracks = results
    .filter((r) => r.wrapperType === 'track')
    .map(mapItunesTrack)
    .filter((t): t is Track => t !== null);

  return {
    album: {
      id: String(collection.collectionId || albumId),
      title: collection.collectionName || 'Album',
      artist: collection.artistName || 'Artist i panjohur',
      coverUrl: upscaleItunesArt(collection.artworkUrl100),
      trackCount: tracks.length || Number(collection.trackCount || 0),
      year: collection.releaseDate ? collection.releaseDate.slice(0, 4) : undefined,
      genre: collection.primaryGenreName,
    },
    tracks,
  };
}

export async function apiGetYouTubeInfo(rawUrl: string): Promise<{
  youtube: {title: string; artist: string; coverUrl: string; url: string};
  track: Track | null;
  alternatives: Track[];
}> {
  try {
    return await fetchJson(`/api/youtube/info?url=${encodeURIComponent(rawUrl)}`, 6000);
  } catch {
    // Direct browser oEmbed fallback
  }

  const meta = await fetchJson<{title?: string; author_name?: string; thumbnail_url?: string}>(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`,
    6000,
  );
  const rawTitle = (meta.title || 'Këngë nga YouTube').trim();
  const author = (meta.author_name || 'YouTube').replace(/\s*-\s*Topic$/i, '').trim();
  const cleaned = cleanTitle(rawTitle);

  let artist = author;
  let title = cleaned;
  if (cleaned.includes(' - ')) {
    const parts = cleaned.split(' - ');
    artist = parts[0].trim();
    title = parts.slice(1).join(' - ').trim();
  }

  const query = `${artist} ${title}`.trim();
  const [audiusMatches, itunesMatches] = await Promise.all([
    searchAudiusDirect(query, 4),
    searchItunesSongsDirect(query, 4),
  ]);

  const best = audiusMatches[0] || itunesMatches[0] || null;
  const coverUrl =
    meta.thumbnail_url && meta.thumbnail_url.startsWith('https://')
      ? meta.thumbnail_url
      : best?.coverUrl || '';

  return {
    youtube: {title, artist, coverUrl, url: rawUrl},
    track: best
      ? {
          ...best,
          id: `yt_${Date.now().toString(36)}`,
          title,
          artist,
          coverUrl,
          source: 'youtube-match',
          youtubeUrl: rawUrl,
        }
      : null,
    alternatives: [...audiusMatches, ...itunesMatches].slice(0, 6),
  };
}

export async function apiGetLyrics(artist: string, title: string): Promise<StoredLyrics> {
  try {
    return await fetchJson<StoredLyrics>(
      `/api/lyrics?artist=${encodeURIComponent(artist)}&title=${encodeURIComponent(title)}`,
      5000,
    );
  } catch {
    // Direct LRCLIB fallback
  }

  try {
    const query = `${artist} ${cleanTitle(title)}`.trim();
    const results = await fetchJson<
      Array<{
        trackName?: string;
        artistName?: string;
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      }>
    >(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, 6000);
    if (Array.isArray(results) && results.length > 0) {
      const synced = results.find((r) => typeof r.syncedLyrics === 'string' && r.syncedLyrics.trim().length > 0);
      const best = synced || results[0];
      return {
        syncedLyrics: best.syncedLyrics || null,
        plainLyrics: best.plainLyrics || null,
        matchedTitle: best.trackName || title,
        matchedArtist: best.artistName || artist,
      };
    }
  } catch {
    // Ignore lyrics error
  }
  return {syncedLyrics: null, plainLyrics: null};
}

export function resolveDirectAudioUrl(track: Track): string {
  if (track.directAudioUrl) return track.directAudioUrl;
  if (track.sourceId && (track.source === 'audius' || track.id.startsWith('audius_'))) {
    return `${AUDIUS_HOSTS[0]}/tracks/${encodeURIComponent(track.sourceId)}/stream?app_name=${AUDIUS_APP_NAME}`;
  }
  if (track.audioUrl.includes('url=')) {
    try {
      const u = new URL(track.audioUrl, window.location.origin);
      const raw = u.searchParams.get('url');
      if (raw && raw.startsWith('https://')) return raw;
    } catch {
      // Ignore
    }
  }
  return track.audioUrl;
}
