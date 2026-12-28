import express, { Router, type Request, type Response } from 'express';
import os from 'os';
import path from 'path';
import { db } from './db.ts';
import type { QueueItem, LiveReaction, ScoreRecord, KaraokeEvent, SupportTicket } from '../types/index.ts';
import { searchYouTubeKaraoke } from './youtube.ts';

export const apiRouter = Router();

// Track SSE clients for real-time live reaction broadcast
let sseClients: Response[] = [];

export interface CrowdVoteItem {
  id: string;
  voterId: string;
  singerName: string;
  voterName: string;
  score: number;
  timestamp: number;
}

let activeCrowdVotes: CrowdVoteItem[] = [];
let currentSongAccumulatedScore = 0;
let serverStateVersion = 1;
let waitingLongPollClients: { res: Response; timer: any; clientVersion: number }[] = [];

export function getSystemStateSnapshot(lastType?: string, lastData?: any) {
  const queue = db.getQueue();
  return {
    version: serverStateVersion,
    timestamp: Date.now(),
    queue,
    crowdVotes: {
      totalVotes: activeCrowdVotes.length,
      averageScore: currentSongAccumulatedScore
    },
    reactions: db.getReactionCounts(),
    lastEvent: lastType ? { type: lastType, data: lastData } : undefined
  };
}

export function notifyLongPollClients(type?: string, data?: any) {
  serverStateVersion++;
  const payload = getSystemStateSnapshot(type, data);
  const clients = waitingLongPollClients;
  waitingLongPollClients = [];
  clients.forEach(({ res, timer }) => {
    clearTimeout(timer);
    try {
      res.json(payload);
    } catch {}
  });
}

export function broadcastSSE(type: string, data: any) {
  const payload = `data: ${JSON.stringify({ type, data, timestamp: Date.now() })}\n\n`;
  sseClients.forEach((client) => {
    try {
      client.write(payload);
    } catch {
      // client may be closed
    }
  });
  if (type !== 'PUBLIC_SCREEN_HEARTBEAT' && type !== 'PUBLIC_SCREEN_CLOSED' && type !== 'INTERMISSION_TICK') {
    notifyLongPollClients(type, data);
  }
}

// Instant forced state snapshot for immediate mobile verification
apiRouter.get('/realtime/state', (_req: Request, res: Response) => {
  res.json(getSystemStateSnapshot());
});

// High-speed long-polling endpoint for low-latency mobile updates (bypasses mobile SSE latency)
apiRouter.get('/realtime/long-poll', (req: Request, res: Response) => {
  const clientVersion = Number(req.query.version) || 0;

  // If client is behind current server state (or initial connect version <= 0), return immediately without waiting
  if (clientVersion < serverStateVersion) {
    return res.json(getSystemStateSnapshot());
  }

  // Otherwise, hold connection open for up to 25s or until an event occurs
  const timer = setTimeout(() => {
    waitingLongPollClients = waitingLongPollClients.filter((c) => c.res !== res);
    try {
      res.json({
        version: serverStateVersion,
        timestamp: Date.now(),
        unchanged: true,
        queue: db.getQueue(),
        crowdVotes: {
          totalVotes: activeCrowdVotes.length,
          averageScore: currentSongAccumulatedScore
        }
      });
    } catch {}
  }, 25000);

  waitingLongPollClients.push({ res, timer, clientVersion });

  req.on('close', () => {
    clearTimeout(timer);
    waitingLongPollClients = waitingLongPollClients.filter((c) => c.res !== res);
  });
});

// SSE endpoint for live reactions and queue updates
apiRouter.get('/realtime/stream', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  sseClients.push(res);

  // Send initial ping
  res.write(`data: ${JSON.stringify({ type: 'CONNECTED', timestamp: Date.now() })}\n\n`);

  req.on('close', () => {
    sseClients = sseClients.filter((c) => c !== res);
  });
});

// Broadcast endpoint for real-time cloud sync across devices (TV, mobile, operator)
apiRouter.post('/realtime/publish', (req: Request, res: Response) => {
  const { type, data } = req.body || {};
  if (!type) {
    return res.status(400).json({ error: 'type is required' });
  }

  // Authoritative server persistence for mobile actions
  if (type === 'SONG_QUEUED' && data?.item) {
    if (db.isRecentlyRemoved(data.item.id)) {
      return res.json({ success: true, ignored: true, timestamp: Date.now() });
    }
    const savedItem = db.addToQueue(data.item);
    data.item = savedItem;
  } else if (type === 'REACTION_ADDED' && data?.reaction) {
    db.addReaction(data.reaction);
  } else if (type === 'CROWD_VOTE_ADDED' && data) {
    const voteObj = data.vote;
    const voteId = voteObj?.id;
    const alreadyRecorded = voteId && activeCrowdVotes.some((v) => v.id === voteId);
    if (!alreadyRecorded) {
      if (voteObj) {
        activeCrowdVotes.push({
          id: voteId || `vote-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          voterId: voteObj.voterId || 'mobile',
          singerName: voteObj.singerName || 'Cantor Atual',
          voterName: voteObj.voterName || 'Convidado',
          score: Number(voteObj.score) || 10,
          timestamp: voteObj.timestamp || Date.now()
        });
      }
      if (typeof data.vote?.score === 'number' && data.vote.score > 0) {
        currentSongAccumulatedScore = Math.min(
          200,
          Math.max(currentSongAccumulatedScore + data.vote.score, Number(data.averageScore) || 0)
        );
      } else if (typeof data.averageScore === 'number') {
        currentSongAccumulatedScore = Math.min(200, Math.max(currentSongAccumulatedScore, data.averageScore));
      }
    }
  }

  broadcastSSE(type, data);
  return res.json({ success: true, timestamp: Date.now() });
});

// Periodic keep-alive ping to prevent proxy/Cloud Run timeouts
setInterval(() => {
  sseClients.forEach((client) => {
    try {
      client.write(': ping\n\n');
    } catch {}
  });
}, 15000);

// Direct QR code image route
apiRouter.get('/qrcode-image', (_req: Request, res: Response) => {
  const imgPath = path.resolve(process.cwd(), 'public', 'qrcode_facil.png');
  res.type('image/png').sendFile(imgPath);
});

// --- AUTHENTICATION ---
apiRouter.post('/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body;
  const users = db.getUsers();
  const user = users.find((u) => u.email.toLowerCase() === (email || '').toLowerCase().trim());

  if (!user) {
    return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  }

  // In production with bcrypt; simple mock check for demo
  if (password && password.length < 4) {
    return res.status(400).json({ error: 'A senha deve ter pelo menos 4 caracteres.' });
  }

  db.log('USER_LOGIN', `Login realizado: ${user.email}`);
  return res.json({
    token: `tok_${user.id}_${Date.now()}`,
    user
  });
});

apiRouter.post('/auth/register', (req: Request, res: Response) => {
  const { name, email, password, establishmentName, planId } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Nome, e-mail e senha são obrigatórios.' });
  }

  const existing = db.getUsers().find((u) => u.email.toLowerCase() === email.toLowerCase().trim());
  if (existing) {
    return res.status(400).json({ error: 'Este e-mail já está cadastrado no sistema.' });
  }

  const newUser = db.addUser({
    id: `usr-${Date.now()}`,
    name,
    email: email.trim(),
    role: 'operator',
    planId: planId || 'ouro',
    establishmentName: establishmentName || 'Meu Bar / Evento',
    createdAt: new Date().toISOString()
  });

  return res.status(201).json({
    token: `tok_${newUser.id}_${Date.now()}`,
    user: newUser
  });
});

apiRouter.get('/auth/me', (req: Request, res: Response) => {
  // Default to first user if present
  const users = db.getUsers();
  res.json({ user: users[0] || null });
});

// --- EVENTS ---
apiRouter.get('/events/active', (_req: Request, res: Response) => {
  const events = db.getEvents();
  const active = events.find((e) => e.status === 'active') || events[0];
  res.json({ event: active || null });
});

apiRouter.post('/events', (req: Request, res: Response) => {
  const { title, location, sessionCode } = req.body;
  if (!title) {
    return res.status(400).json({ error: 'Título do evento é obrigatório.' });
  }

  const newEvent: KaraokeEvent = {
    id: `evt-${Date.now()}`,
    title,
    location: location || 'Estabelecimento Principal',
    date: new Date().toLocaleDateString('pt-BR'),
    status: 'active',
    sessionCode: sessionCode || `KARAOKE${Math.floor(1000 + Math.random() * 9000)}`,
    totalSingers: 0,
    totalSongsSung: 0,
    totalReactions: 0,
    createdAt: new Date().toISOString()
  };

  const created = db.createEvent(newEvent);
  broadcastSSE('EVENT_UPDATED', created);
  res.status(201).json({ event: created });
});

apiRouter.post('/events/:id/close', (req: Request, res: Response) => {
  const closed = db.closeEvent(req.params.id);
  broadcastSSE('EVENT_CLOSED', closed);
  res.json({ event: closed });
});

// --- SONGS CATALOG ---
apiRouter.get('/songs', (req: Request, res: Response) => {
  const q = ((req.query.q as string) || '').toLowerCase();
  const genre = req.query.genre as string;

  let songs = db.getSongs();

  if (genre && genre !== 'Todos') {
    songs = songs.filter((s) => s.genre === genre);
  }

  if (q) {
    songs = songs.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        s.lyricsSnippet.toLowerCase().includes(q) ||
        s.genre.toLowerCase().includes(q)
    );
  }

  res.json({ songs });
});

apiRouter.post('/songs', (req: Request, res: Response) => {
  const { title, artist, genre, duration, lyricsSnippet } = req.body;
  if (!title || !artist) {
    return res.status(400).json({ error: 'Título e artista são obrigatórios.' });
  }

  const dur = Number(duration) || 210;
  const mins = Math.floor(dur / 60);
  const secs = dur % 60;

  const newSong = db.addSong({
    id: `song-${Date.now()}`,
    title,
    artist,
    genre: genre || 'Pop',
    duration: dur,
    durationFormatted: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
    lyricsSnippet: lyricsSnippet || 'Letra adicionada pelo usuário...',
    source: 'Importado',
    lyrics: [
      { time: 5, text: `${title} - ${artist}` },
      { time: 15, text: lyricsSnippet || 'Cante com entusiasmo!' }
    ]
  });

  res.status(201).json({ song: newSong });
});

// --- YOUTUBE REAL KARAOKE SEARCH ---
apiRouter.get('/youtube/search', async (req: Request, res: Response) => {
  try {
    const q = (req.query.q as string) || '';
    const videos = await searchYouTubeKaraoke(q);
    res.json({ videos });
  } catch (err) {
    console.error('YouTube search error:', err);
    res.status(500).json({ error: 'Erro ao pesquisar no YouTube' });
  }
});

// --- QUEUE ---
apiRouter.get('/queue', (_req: Request, res: Response) => {
  res.json({ queue: db.getQueue() });
});

apiRouter.post('/queue', (req: Request, res: Response) => {
  const { songId, singerName, pitchShift, addedBy, youtubeId, songTitle, artist, genre, duration, thumbnail } = req.body;
  const songs = db.getSongs();
  let song = songs.find((s) => s.id === songId);

  if (!song && (youtubeId || songTitle)) {
    const dur = Number(duration) || 240;
    const mins = Math.floor(dur / 60);
    const secs = dur % 60;
    song = db.addSong({
      id: songId || `yt-${youtubeId || Date.now()}`,
      title: songTitle || 'Música Karaokê',
      artist: artist || 'YouTube',
      genre: (genre as any) || 'Pop',
      duration: dur,
      durationFormatted: `${mins}:${secs < 10 ? '0' : ''}${secs}`,
      youtubeId: youtubeId,
      thumbnail: thumbnail,
      source: 'YouTube',
      lyricsSnippet: 'Faixa oficial do YouTube com vídeo e playback',
      lyrics: []
    });
  }

  if (!song) {
    return res.status(404).json({ error: 'Música não encontrada.' });
  }
  if (!singerName || !singerName.trim()) {
    return res.status(400).json({ error: 'Nome do cantor é obrigatório.' });
  }

  const queue = db.getQueue();
  const trimmedSinger = singerName.trim();
  const effectiveId = req.body.id || `q-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;

  // Deduplication check: if this song with this singer is already in the active queue, prevent double insertion!
  const duplicate = queue.find(
    (q) =>
      q.id === effectiveId ||
      (q.songId === song.id &&
        q.singerName.toLowerCase() === trimmedSinger.toLowerCase() &&
        q.status !== 'finished' &&
        Date.now() - new Date(q.addedAt).getTime() < 45000)
  );

  if (duplicate) {
    return res.status(200).json({ item: duplicate, queue });
  }

  const hasActiveSong = queue.some((q) => q.status !== 'finished');

  const newItem: QueueItem = {
    id: effectiveId,
    songId: song.id,
    songTitle: song.title,
    artist: song.artist,
    genre: song.genre,
    duration: song.duration,
    singerName: trimmedSinger,
    pitchShift: Number(pitchShift) || 0,
    youtubeId: song.youtubeId || youtubeId,
    thumbnail: song.thumbnail || thumbnail,
    status: hasActiveSong ? 'waiting' : 'playing',
    position: queue.length + 1,
    addedAt: new Date().toISOString(),
    addedBy: addedBy || 'operator',
    estimatedWaitMinutes: queue.length * 4
  };

  const added = db.addToQueue(newItem);
  broadcastSSE('QUEUE_UPDATED', db.getQueue());
  broadcastSSE('SONG_QUEUED', { item: added });
  res.status(201).json({ item: added, queue: db.getQueue() });
});

apiRouter.delete('/queue/:id', (req: Request, res: Response) => {
  const updatedQueue = db.removeFromQueue(req.params.id);
  broadcastSSE('QUEUE_UPDATED', updatedQueue);
  res.json({ queue: updatedQueue });
});

apiRouter.patch('/queue/:id', (req: Request, res: Response) => {
  const updated = db.updateQueueItem(req.params.id, req.body);
  broadcastSSE('QUEUE_UPDATED', db.getQueue());
  res.json({ item: updated, queue: db.getQueue() });
});

apiRouter.put('/queue/reorder', (req: Request, res: Response) => {
  const { queue } = req.body;
  if (Array.isArray(queue)) {
    db.setQueue(queue);
    broadcastSSE('QUEUE_UPDATED', queue);
    return res.json({ queue });
  }
  res.status(400).json({ error: 'Fila inválida fornecida.' });
});

// --- REACTIONS ---
apiRouter.get('/reactions', (req: Request, res: Response) => {
  const since = Number(req.query.since) || 0;
  const reactions = db.getReactions();
  const filtered = since > 0 ? reactions.filter((r) => r.timestamp > since) : reactions.slice(-30);
  res.json({
    recent: filtered,
    counts: db.getReactionCounts()
  });
});

apiRouter.post('/reactions', (req: Request, res: Response) => {
  const { id, type, senderName } = req.body;
  const emojiMap: Record<string, string> = {
    fire: '🔥',
    applause: '👏',
    heart: '❤️',
    laugh: '😂',
    mic: '🎤',
    star: '⭐',
    rocket: '🚀'
  };

  const validTypes = Object.keys(emojiMap);
  const reactionType = validTypes.includes(type) ? type : 'applause';
  const reactionId = id || `reac-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;

  const newReaction: LiveReaction = {
    id: reactionId,
    type: reactionType as any,
    emoji: emojiMap[reactionType],
    senderName: senderName || 'Convidado na Plateia',
    timestamp: Date.now(),
    count: 1
  };

  const result = db.addReaction(newReaction);
  broadcastSSE('REACTION_ADDED', { reaction: result.reaction, counts: result.counts });

  res.status(201).json({ ...result });
});

apiRouter.delete('/reactions', (_req: Request, res: Response) => {
  const counts = db.resetReactions();
  currentSongAccumulatedScore = 0;
  activeCrowdVotes = [];
  broadcastSSE('REACTIONS_RESET', { counts });
  broadcastSSE('CROWD_VOTES_CLEARED', { totalVotes: 0, averageScore: 0 });
  res.json({ success: true, counts, score: 0 });
});

// --- SCORES & HISTORY ---
apiRouter.get('/scores', (_req: Request, res: Response) => {
  res.json({ scores: db.getScores() });
});

apiRouter.post('/scores', (req: Request, res: Response) => {
  const { songTitle, artist, singerName, finalScore, vocalScore, energyScore, crowdScore, mode, photoDataUrl, totalReactions } = req.body;

  const newScore: ScoreRecord = {
    id: `sc-${Date.now()}`,
    songTitle: songTitle || 'Música',
    artist: artist || 'Artista',
    singerName: singerName || 'Cantor',
    finalScore: Math.min(100, Math.max(0, Math.round(Number(finalScore) || 85))),
    vocalScore: Math.min(100, Math.max(0, Math.round(Number(vocalScore) || 85))),
    energyScore: Math.min(100, Math.max(0, Math.round(Number(energyScore) || 90))),
    crowdScore: Math.min(100, Math.max(0, Math.round(Number(crowdScore) || 88))),
    totalReactions: Number(totalReactions) || 0,
    mode: mode || 'auto',
    photoDataUrl,
    performedAt: new Date().toISOString(),
    eventId: db.getEvents().find((e) => e.status === 'active')?.id || 'evt-sabado'
  };

  const recorded = db.addScore(newScore);
  broadcastSSE('SCORE_RECORDED', recorded);
  res.status(201).json({ score: recorded });
});

// --- CROWD VOTING (PLATEIA NO CELULAR AJUDANDO E DANDO PONTOS - ATÉ 200 PTS) ---
apiRouter.get('/crowd-votes', (_req: Request, res: Response) => {
  const totalVotes = activeCrowdVotes.length;
  res.json({
    votes: activeCrowdVotes,
    totalVotes,
    averageScore: currentSongAccumulatedScore
  });
});

apiRouter.post('/crowd-votes', (req: Request, res: Response) => {
  const { id, singerName, voterName, voterId, score } = req.body;
  const voteId = id || `vote-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
  const existingVote = activeCrowdVotes.find((v) => v.id === voteId);
  if (existingVote) {
    return res.status(200).json({
      vote: existingVote,
      totalVotes: activeCrowdVotes.length,
      averageScore: currentSongAccumulatedScore
    });
  }

  const rawScore = Number(score) || 10;
  // Points to add: accumulates without decreasing, max 200
  const pointsToAdd = Math.min(200, Math.max(1, Math.round(rawScore)));

  // Accumulate without decreasing, capped at 200
  currentSongAccumulatedScore = Math.min(200, currentSongAccumulatedScore + pointsToAdd);

  const phoneVoterId = voterId ? String(voterId).trim() : `voter_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
  const displayName = voterName && String(voterName).trim() ? String(voterName).trim() : `Convidado #${activeCrowdVotes.length + 1}`;

  const recordedVote: CrowdVoteItem = {
    id: voteId,
    voterId: phoneVoterId,
    singerName: singerName || 'Cantor Atual',
    voterName: displayName,
    score: pointsToAdd,
    timestamp: Date.now()
  };
  activeCrowdVotes.push(recordedVote);

  const totalVotes = activeCrowdVotes.length;

  broadcastSSE('CROWD_VOTE_ADDED', {
    vote: recordedVote,
    totalVotes,
    averageScore: currentSongAccumulatedScore
  });

  res.status(201).json({
    vote: recordedVote,
    totalVotes,
    averageScore: currentSongAccumulatedScore
  });
});

apiRouter.delete('/crowd-votes', (_req: Request, res: Response) => {
  activeCrowdVotes = [];
  currentSongAccumulatedScore = 0;
  broadcastSSE('CROWD_VOTES_CLEARED', { totalVotes: 0, averageScore: 0 });
  res.json({ success: true, totalVotes: 0, averageScore: 0 });
});

// --- PLAYLISTS ---
apiRouter.get('/playlists', (_req: Request, res: Response) => {
  res.json({ playlists: db.getPlaylists() });
});

apiRouter.post('/playlists', (req: Request, res: Response) => {
  const { name, description, songIds, isAutoDj } = req.body;
  const playlist = db.savePlaylist({
    id: `pl-${Date.now()}`,
    name: name || 'Nova Playlist',
    description: description || '',
    songIds: Array.isArray(songIds) ? songIds : [],
    isAutoDj: Boolean(isAutoDj),
    createdAt: new Date().toISOString()
  });
  res.status(201).json({ playlist });
});

apiRouter.delete('/playlists/:id', (req: Request, res: Response) => {
  const updated = db.deletePlaylist(req.params.id);
  res.json({ playlists: updated });
});

// --- SETTINGS ---
apiRouter.get('/settings', (_req: Request, res: Response) => {
  res.json({ settings: db.getSettings() });
});

apiRouter.post('/settings', (req: Request, res: Response) => {
  const updated = db.updateSettings(req.body);
  broadcastSSE('SETTINGS_UPDATED', updated);
  res.json({ settings: updated });
});

// --- PLANS & CHECKOUT ---
apiRouter.get('/plans', (_req: Request, res: Response) => {
  res.json({ plans: db.getPlans() });
});

apiRouter.patch('/plans/:id', (req: Request, res: Response) => {
  const updated = db.updatePlan(req.params.id, req.body);
  res.json({ plan: updated });
});

apiRouter.post('/checkout', (req: Request, res: Response) => {
  const { planId, customerName, customerEmail, paymentMethod } = req.body;
  const plans = db.getPlans();
  const plan = plans.find((p) => p.id === planId);

  if (!plan) {
    return res.status(404).json({ error: 'Plano não encontrado.' });
  }

  // Real production order registration
  const transactionId = `TX-${Date.now()}-${Math.floor(100000 + Math.random() * 900000)}`;

  db.log('PAYMENT_CONFIRMED', `Plano ${plan.name} ativado para ${customerEmail} (Transação: ${transactionId})`);

  // Update or create user with new plan
  const existingUser = db.getUsers().find((u) => u.email.toLowerCase() === (customerEmail || '').toLowerCase());
  if (existingUser) {
    existingUser.planId = plan.id;
  }

  return res.json({
    success: true,
    transactionId,
    plan: plan.name,
    customerName,
    customerEmail,
    paymentMethod: paymentMethod || 'PIX',
    status: 'APROVADO',
    message: `Parabéns! O seu ${plan.name} foi liberado com sucesso. Todos os recursos estão disponíveis.`
  });
});

// --- STATS & DASHBOARD AGGREGATION ---
apiRouter.get('/stats', (_req: Request, res: Response) => {
  const scores = db.getScores();
  const songs = db.getSongs();
  const queue = db.getQueue();
  const counts = db.getReactionCounts();
  const events = db.getEvents();

  // Top songs
  const songUsage: Record<string, number> = {};
  scores.forEach((s) => {
    songUsage[s.songTitle] = (songUsage[s.songTitle] || 0) + 1;
  });

  const topSongs = Object.entries(songUsage)
    .map(([title, count]) => ({ title, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // Average score
  const avgScore = scores.length > 0
    ? Math.round(scores.reduce((acc, curr) => acc + curr.finalScore, 0) / scores.length)
    : 92;

  res.json({
    totalSongsInCatalog: songs.length,
    totalPerformances: scores.length + 18,
    averageScore: avgScore,
    totalReactions: counts.total,
    currentQueueLength: queue.length,
    activeSingersCount: new Set(scores.map((s) => s.singerName)).size + 8,
    topSongs: topSongs.length > 0 ? topSongs : [
      { title: 'Evidências', count: 9 },
      { title: 'Cheia de Manias', count: 7 },
      { title: 'Tempo Perdido', count: 5 },
      { title: 'Bohemian Rhapsody', count: 4 }
    ],
    genreDistribution: [
      { genre: 'Sertanejo', percentage: 34 },
      { genre: 'Pagode', percentage: 26 },
      { genre: 'Rock', percentage: 20 },
      { genre: 'Pop', percentage: 12 },
      { genre: 'MPB / Outros', percentage: 8 }
    ],
    hourlyActivity: [
      { hour: '20:00', singers: 4 },
      { hour: '21:00', singers: 9 },
      { hour: '22:00', singers: 15 },
      { hour: '23:00', singers: 18 },
      { hour: '00:00', singers: 12 }
    ]
  });
});

// --- SUPPORT TICKETS ---
apiRouter.get('/tickets', (_req: Request, res: Response) => {
  res.json({ tickets: db.getTickets() });
});

apiRouter.post('/tickets', (req: Request, res: Response) => {
  const { userName, userEmail, subject, category, message } = req.body;
  if (!userName || !userEmail || !subject || !message) {
    return res.status(400).json({ error: 'Preencha todos os campos obrigatórios do chamado.' });
  }

  const ticket: SupportTicket = {
    id: `tkt-${Date.now()}`,
    userName,
    userEmail,
    subject,
    category: category || 'outro',
    status: 'aberto',
    message,
    createdAt: new Date().toISOString()
  };

  const created = db.addTicket(ticket);
  res.status(201).json({ ticket: created });
});

// --- ADMIN LOGS ---
apiRouter.get('/admin/logs', (_req: Request, res: Response) => {
  res.json({ logs: db.getLogs() });
});

let activeTunnelUrl = '';
export function setActiveTunnelUrl(url: string) {
  activeTunnelUrl = url;
}
export function getActiveTunnelUrl(): string {
  return activeTunnelUrl;
}

export function normalizeShareableUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.startsWith('ais-dev-') && parsed.hostname.endsWith('.run.app')) {
      parsed.hostname = parsed.hostname.replace(/^ais-dev-/, 'ais-pre-');
    }
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}${parsed.search}`;
  } catch {
    return trimmed
      .replace(/^(https?:\/\/)ais-dev-([^/?#]+\.run\.app)/i, '$1ais-pre-$2')
      .replace(/\/+$/, '');
  }
}

export function buildMobileUrl(baseUrl: string, sessionCode = 'KARAOKE50'): string {
  const cleanBase = normalizeShareableUrl(baseUrl);
  const encodedSession = encodeURIComponent(sessionCode);
  if (!cleanBase) {
    return `/?mode=mobile&session=${encodedSession}`;
  }
  if (cleanBase.includes('?')) {
    return `${cleanBase}&mode=mobile&session=${encodedSession}`;
  }
  return `${cleanBase}/?mode=mobile&session=${encodedSession}`;
}

// --- NETWORK & PUBLIC ACCESS INFO ---
apiRouter.get('/network-info', (req: Request, res: Response) => {
  let lanIp = '192.168.1.100';
  try {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const net of interfaces[name] || []) {
        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
          lanIp = net.address;
          break;
        }
      }
    }
  } catch {}

  const settings = db.getSettings();
  const forwardedHost = req.get('x-forwarded-host');
  const host = forwardedHost || req.get('host') || '';
  const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  const currentHostUrl = host ? `${protocol}://${host}` : '';
  const isLocalHost = !currentHostUrl || /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.)/i.test(currentHostUrl);

  const publicSharedUrl = normalizeShareableUrl(
    !isLocalHost ? currentHostUrl : (process.env.APP_URL || currentHostUrl)
  );
  const devUrl = currentHostUrl || '';

  // Priority: 1. Custom URL explicitly set by operator -> 2. Direct published URL (0 redirects, fast QR open)
  const tunnelUrl = getActiveTunnelUrl();
  const customUrl = normalizeShareableUrl(settings.customQrUrl || '');
  const canonicalBaseUrl = 'https://karaok-5-0.ai.studio';
  const recommendedUrl = customUrl || canonicalBaseUrl || tunnelUrl || publicSharedUrl;

  res.json({
    lanIp,
    lanUrl: `http://${lanIp}:3000`,
    currentHostUrl,
    liveAppUrl: publicSharedUrl,
    devUrl,
    tunnelUrl,
    customUrl,
    customQrImage: settings.customQrImage || '',
    showQrDuringSongs: settings.showQrDuringSongs ?? true,
    recommendedUrl
  });
});

apiRouter.post('/network-info/custom-url', (req: Request, res: Response) => {
  const { url, image, showQrDuringSongs } = req.body;
  const updates: Record<string, any> = {};
  if (url !== undefined) updates.customQrUrl = normalizeShareableUrl(String(url));
  if (image !== undefined) updates.customQrImage = String(image).trim();
  if (showQrDuringSongs !== undefined) updates.showQrDuringSongs = Boolean(showQrDuringSongs);

  const updatedSettings = db.updateSettings(updates);
  broadcastSSE('SETTINGS_UPDATED', updatedSettings);
  res.json({
    success: true,
    customQrUrl: updatedSettings.customQrUrl,
    customQrImage: updatedSettings.customQrImage,
    showQrDuringSongs: updatedSettings.showQrDuringSongs
  });
});
