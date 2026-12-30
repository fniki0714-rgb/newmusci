import 'dotenv/config';
import express from 'express';
import type {Request, Response} from 'express';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const AUDIUS_BASE = 'https://discoveryprovider.audius.co/v1';
const AUDIUS_APP_NAME = 'vale_music_pwa';

interface ApiTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  coverUrl: string;
  genre?: string;
  source: 'audius' | 'itunes' | 'youtube-match' | 'local';
  sourceId?: string;
  audioUrl: string;
  directAudioUrl?: string;
  isPreview: boolean;
  youtubeUrl?: string;
  year?: string;
}

interface ApiAlbum {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  trackCount: number;
  year?: string;
  genre?: string;
}

interface AudiusTrack {
  id: string;
  title: string;
  duration?: number;
  genre?: string;
  release_date?: string;
  user?: {name?: string};
  artwork?: Record<string, unknown>;
}

interface ItunesResult {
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

function sanitizeFilename(input: string): string {
  return (
    input
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || 'kenga'
  );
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

function cleanTrackTitleForSearch(raw: string): string {
  return raw
    .replace(/\((official|lyric|music|audio|video|hd|4k|visualizer|remaster|live|prod\.?)[^)]*\)/gi, '')
    .replace(/\[(official|lyric|music|audio|video|hd|4k|visualizer|remaster|live|prod\.?)[^\]]*\]/gi, '')
    .replace(/\b(official music video|official video|official audio|lyric video|lyrics)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('169.254.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('[') ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isAllowedAudioHost(rawUrl: string): boolean {
  if (!isSafePublicHttpsUrl(rawUrl)) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'audio-ssl.itunes.apple.com' ||
      host === 'discoveryprovider.audius.co' ||
      host.endsWith('.audius.co') ||
      host.endsWith('.cloudflarestorage.com') ||
      host.endsWith('.monophonic.digital') ||
      host.endsWith('.open-audio-validator.com') ||
      host.endsWith('.figment.io') ||
      host.endsWith('.mzstatic.com')
    );
  } catch {
    return false;
  }
}

function isValidYouTubeUrl(rawUrl: string): URL | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtu.be'
    ) {
      return u;
    }
    return null;
  } catch {
    return null;
  }
}

function mapAudiusTrack(t: AudiusTrack): ApiTrack {
  const year = typeof t.release_date === 'string' ? t.release_date.slice(0, 4) : undefined;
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
    directAudioUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(t.id)}/stream?app_name=${AUDIUS_APP_NAME}`,
    isPreview: false,
    year,
  };
}

function mapItunesTrack(item: ItunesResult): ApiTrack | null {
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

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'ValeMusicPWA/1.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function searchAudius(query: string, limit = 16): Promise<ApiTrack[]> {
  try {
    const url = `${AUDIUS_BASE}/tracks/search?query=${encodeURIComponent(query)}&app_name=${AUDIUS_APP_NAME}&limit=${limit}`;
    const data = await fetchJsonWithTimeout<{data?: AudiusTrack[]}>(url);
    return (data.data || [])
      .filter((t) => typeof t.id === 'string' && t.id.length > 0 && (t.duration || 0) >= 30)
      .slice(0, limit)
      .map(mapAudiusTrack);
  } catch {
    return [];
  }
}

async function searchItunesSongs(query: string, limit = 12): Promise<ApiTrack[]> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=${limit}`;
    const data = await fetchJsonWithTimeout<{results?: ItunesResult[]}>(url);
    return (data.results || [])
      .map(mapItunesTrack)
      .filter((t): t is ApiTrack => t !== null);
  } catch {
    return [];
  }
}

async function searchItunesAlbums(query: string, limit = 14): Promise<ApiAlbum[]> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=album&limit=${limit}`;
    const data = await fetchJsonWithTimeout<{results?: ItunesResult[]}>(url);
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

const app = express();
app.use(express.json({limit: '1mb'}));

// Trending full-length ad-free MP3 tracks
app.get('/api/trending', async (req: Request, res: Response) => {
  const genre = typeof req.query.genre === 'string' ? req.query.genre.trim() : '';
  try {
    const params = new URLSearchParams({
      app_name: AUDIUS_APP_NAME,
      limit: '24',
    });
    if (genre && genre !== 'Të gjitha') {
      params.set('genre', genre);
    }
    let tracks: ApiTrack[] = [];
    for (const base of [AUDIUS_BASE, 'https://api.audius.co/v1']) {
      try {
        const data = await fetchJsonWithTimeout<{data?: AudiusTrack[]}>(
          `${base}/tracks/trending?${params.toString()}`,
        );
        tracks = (data.data || [])
          .filter((t) => typeof t.id === 'string' && (t.duration || 0) >= 45 && (t.duration || 0) <= 900)
          .slice(0, 18)
          .map(mapAudiusTrack);
        if (tracks.length > 0) break;
      } catch {
        // Try backup host
      }
    }

    // Some genres (e.g. "Lo-fi") are not indexed under Audius trending; fall back to search
    if (tracks.length === 0 && genre && genre !== 'Të gjitha') {
      tracks = await searchAudius(genre, 18);
    }
    if (tracks.length === 0) {
      tracks = await searchItunesSongs(genre && genre !== 'Të gjitha' ? genre : 'Dua Lipa', 14);
    }

    // Also include curated albums query for discovery
    const albums = await searchItunesAlbums(genre && genre !== 'Të gjitha' ? genre : 'Dua Lipa', 8);

    res.json({tracks, albums});
  } catch {
    res.status(502).json({error: 'Nuk u arrit të ngarkohen këngët momentalisht.'});
  }
});

// Fast search for songs and albums
app.get('/api/search', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const type = typeof req.query.type === 'string' ? req.query.type : 'all';

  if (!q) {
    res.json({tracks: [], albums: []});
    return;
  }

  try {
    if (type === 'albums') {
      const albums = await searchItunesAlbums(q, 18);
      res.json({tracks: [], albums});
      return;
    }

    const [audiusTracks, itunesTracks, albums] = await Promise.all([
      searchAudius(q, 14),
      searchItunesSongs(q, 10),
      type === 'songs' ? Promise.resolve([]) : searchItunesAlbums(q, 8),
    ]);

    // Show full-length ad-free Audius MP3 tracks first, followed by iTunes tracks
    const tracks = [...audiusTracks, ...itunesTracks];
    res.json({tracks, albums});
  } catch {
    res.status(502).json({error: 'Kërkimi dështoi. Kontrolloni lidhjen e internetit.'});
  }
});

// Album detail and tracklist
app.get('/api/album/:id', async (req: Request, res: Response) => {
  const albumId = String(req.params.id || '').trim();
  if (!/^\d{1,20}$/.test(albumId)) {
    res.status(400).json({error: 'ID e albumit nuk është e vlefshme.'});
    return;
  }

  try {
    const data = await fetchJsonWithTimeout<{results?: ItunesResult[]}>(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(albumId)}&entity=song`,
    );
    const results = data.results || [];
    const collection = results.find((r) => r.wrapperType === 'collection') || results[0];
    if (!collection) {
      res.status(404).json({error: 'Albumi nuk u gjet.'});
      return;
    }

    const tracks = results
      .filter((r) => r.wrapperType === 'track')
      .map(mapItunesTrack)
      .filter((t): t is ApiTrack => t !== null);

    res.json({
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
    });
  } catch {
    res.status(502).json({error: 'Nuk u arrit të hapet albumi.'});
  }
});

// YouTube link metadata import via official oEmbed + audio stream matcher
app.get('/api/youtube/info', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const parsed = isValidYouTubeUrl(rawUrl);
  if (!parsed) {
    res.status(400).json({error: 'Ju lutem vendosni një lidhje të vlefshme nga YouTube ose YouTube Music.'});
    return;
  }

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`;
    const meta = await fetchJsonWithTimeout<{
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    }>(oembedUrl);

    const rawTitle = (meta.title || 'Këngë nga YouTube').trim();
    const author = (meta.author_name || 'YouTube').replace(/\s*-\s*Topic$/i, '').trim();
    const cleaned = cleanTrackTitleForSearch(rawTitle);

    let artist = author;
    let title = cleaned;
    if (cleaned.includes(' - ')) {
      const parts = cleaned.split(' - ');
      artist = parts[0].trim();
      title = parts.slice(1).join(' - ').trim();
    }

    const searchQuery = `${artist} ${title}`.trim();
    const [audiusMatches, itunesMatches] = await Promise.all([
      searchAudius(searchQuery, 4),
      searchItunesSongs(searchQuery, 4),
    ]);

    const bestAudius = audiusMatches[0];
    const bestItunes = itunesMatches[0];
    const coverUrl =
      meta.thumbnail_url && meta.thumbnail_url.startsWith('https://')
        ? meta.thumbnail_url
        : bestAudius?.coverUrl || bestItunes?.coverUrl || '';

    const match = bestAudius || bestItunes || null;
    const track: ApiTrack | null = match
      ? {
          id: `yt_${Buffer.from(parsed.toString()).toString('base64url').slice(0, 16)}`,
          title,
          artist,
          album: bestItunes?.album,
          duration: match.duration,
          coverUrl,
          genre: match.genre || 'YouTube',
          source: 'youtube-match',
          sourceId: match.sourceId,
          audioUrl: match.audioUrl,
          isPreview: match.isPreview,
          youtubeUrl: parsed.toString(),
          year: match.year,
        }
      : null;

    res.json({
      youtube: {
        title,
        artist,
        rawTitle,
        coverUrl,
        url: parsed.toString(),
      },
      track,
      alternatives: [...audiusMatches, ...itunesMatches].slice(0, 6),
    });
  } catch {
    res.status(502).json({error: 'Nuk u arrit të lexohet lidhja e YouTube.'});
  }
});

// Real-time synced LRC lyrics via LRCLIB
app.get('/api/lyrics', async (req: Request, res: Response) => {
  const artist = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 120) : '';
  const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 120) : '';

  if (!title) {
    res.json({syncedLyrics: null, plainLyrics: null});
    return;
  }

  const cleanedTitle = cleanTrackTitleForSearch(title);
  const query = `${artist} ${cleanedTitle}`.trim();

  try {
    // First try direct search on LRCLIB
    const results = await fetchJsonWithTimeout<
      Array<{
        trackName?: string;
        artistName?: string;
        syncedLyrics?: string | null;
        plainLyrics?: string | null;
      }>
    >(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);

    if (Array.isArray(results) && results.length > 0) {
      const synced = results.find((r) => typeof r.syncedLyrics === 'string' && r.syncedLyrics.trim().length > 0);
      const best = synced || results[0];
      res.json({
        syncedLyrics: best.syncedLyrics || null,
        plainLyrics: best.plainLyrics || null,
        matchedTitle: best.trackName || title,
        matchedArtist: best.artistName || artist,
      });
      return;
    }

    res.json({syncedLyrics: null, plainLyrics: null});
  } catch {
    res.json({syncedLyrics: null, plainLyrics: null});
  }
});

// Strict allowlist audio stream proxy (enables Web Audio API EQ + offline caching + MP3 export via ffmpeg)
app.get('/api/audio/proxy', async (req: Request, res: Response) => {
  const source = typeof req.query.source === 'string' ? req.query.source : '';
  const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const isDownload = req.query.download === '1';
  const requestedFormat = req.query.format === 'mp3' ? 'mp3' : '';
  const filename = sanitizeFilename(typeof req.query.filename === 'string' ? req.query.filename : 'kenga');

  let targetUrl = '';
  if (source === 'audius' && /^[A-Za-z0-9_-]{3,40}$/.test(id)) {
    targetUrl = `${AUDIUS_BASE}/tracks/${encodeURIComponent(id)}/stream?app_name=${AUDIUS_APP_NAME}`;
  } else if (rawUrl && isAllowedAudioHost(rawUrl)) {
    targetUrl = rawUrl;
  } else {
    res.status(400).json({error: 'Burimi audio nuk është i lejuar.'});
    return;
  }

  try {
    // Follow redirects manually or verify final URL against allowlist to avoid SSRF via redirect
    const forwardHeaders: Record<string, string> = {
      'User-Agent': 'ValeMusicPWA/1.0',
    };
    if (!isDownload && typeof req.headers.range === 'string') {
      forwardHeaders.Range = req.headers.range;
    }

    const upstream = await fetch(targetUrl, {
      headers: forwardHeaders,
      redirect: 'follow',
    });

    const redirectAllowed =
      source === 'audius' ? isSafePublicHttpsUrl(upstream.url) : isAllowedAudioHost(upstream.url);
    if (!redirectAllowed) {
      await upstream.body?.cancel();
      res.status(403).json({error: 'Hosti audio pas ridrejtimit nuk është i lejuar.'});
      return;
    }

    if (!upstream.ok && upstream.status !== 206) {
      await upstream.body?.cancel();
      res.status(upstream.status).json({error: 'Audio nuk mund të ngarkohet.'});
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
    const isAlreadyMp3 = contentType.includes('mpeg') || contentType.includes('mp3');

    res.setHeader('Access-Control-Allow-Origin', '*');

    // Transcode to real MP3 via ffmpeg when user explicitly downloads a non-MP3 (e.g., m4a) stream as MP3
    if (isDownload && requestedFormat === 'mp3' && !isAlreadyMp3 && upstream.body) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.mp3"`);

      const ff = spawn(
        'ffmpeg',
        ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-vn', '-codec:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', 'pipe:1'],
        {shell: false, stdio: ['pipe', 'pipe', 'ignore']},
      );

      req.on('close', () => {
        if (!ff.killed) ff.kill('SIGTERM');
      });

      const nodeInput = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
      nodeInput.pipe(ff.stdin).on('error', () => {});
      ff.stdout.pipe(res);
      await new Promise<void>((resolve) => {
        ff.on('close', () => resolve());
        ff.on('error', () => resolve());
      });
      return;
    }

    res.status(upstream.status);
    res.setHeader('Content-Type', isAlreadyMp3 ? 'audio/mpeg' : contentType);
    res.setHeader('Accept-Ranges', 'bytes');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (isDownload) {
      const ext = isAlreadyMp3 ? 'mp3' : 'm4a';
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.${ext}"`);
    }

    if (upstream.body) {
      const stream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
      req.on('close', () => {
        stream.destroy();
      });
      await pipeline(stream, res);
    } else {
      res.end();
    }
  } catch {
    if (!res.headersSent) {
      res.status(502).json({error: 'Ndërprerje në transmetimin audio.'});
    } else {
      res.end();
    }
  }
});

// Mount Vite dev middleware in development, static dist in production
async function start() {
  if (!isProduction) {
    process.env.DISABLE_HMR = 'true';
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still calls transport.connect() in /@vite/client when middlewareMode has no WS server.
    // Keep all Vite client exports intact (CSS injection, ErrorOverlay, createHotContext) while skipping the WS handshake.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR WebSocket disabled in middleware mode */ transport.send = async () => {}; transport.invoke = async () => {};',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Valë server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
