import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  Plus,
  Flame,
  Clock,
  Music2,
  Mic2,
  Users,
  CheckCircle2,
  Sparkles,
  Youtube,
  Loader2,
  Radio,
  Check,
  Star,
  Award,
  ThumbsUp,
  Smartphone,
  RefreshCw
} from 'lucide-react';
import { Song, QueueItem, KaraokeEvent } from '../types';
import { api, RealtimeSystemState } from '../services/api';
import { cloudSync } from '../services/cloudSync';

interface MobileGuestViewProps {
  songs: Song[];
  queue: QueueItem[];
  event: KaraokeEvent | null;
  onSongAdded: () => void;
  onBackToOperator?: () => void;
  onOpenTvScreen?: () => void;
}

export const MobileGuestView: React.FC<MobileGuestViewProps> = ({
  queue,
  event,
  onSongAdded,
  onBackToOperator,
  onOpenTvScreen
}) => {
  const [activeTab, setActiveTab] = useState<'acervo' | 'fila' | 'pontuacao' | 'reacoes'>('acervo');
  const [search, setSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('Todos');
  const [youtubeVideos, setYoutubeVideos] = useState<any[]>([]);
  const [loadingYouTube, setLoadingYouTube] = useState(false);

  const [deviceId, setDeviceId] = useState<string>(() => {
    let id = localStorage.getItem('karaoke50_phone_voter_id');
    if (!id) {
      id = `celular_${Math.random().toString(36).substring(2, 7)}_${Date.now().toString(36)}`;
      localStorage.setItem('karaoke50_phone_voter_id', id);
    }
    return id;
  });

  const [guestName, setGuestName] = useState(() => {
    const saved = localStorage.getItem('karaoke50_guest_name');
    if (saved && saved.trim()) return saved.trim();
    const phoneId = localStorage.getItem('karaoke50_phone_voter_id') || 'mesa';
    return `Convidado #${phoneId.slice(-4).toUpperCase()}`;
  });
  const [crowdLiveScore, setCrowdLiveScore] = useState<{ totalVotes: number; averageScore: number }>({
    totalVotes: 0,
    averageScore: 0
  });
  const [modalSong, setModalSong] = useState<any | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [pitchShift, setPitchShift] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [lastReactionSent, setLastReactionSent] = useState<string | null>(null);
  const [lastVoteFeedback, setLastVoteFeedback] = useState<string | null>(null);
  const [mobileIntermission, setMobileIntermission] = useState<{ active: boolean; countdown: number; nextSinger?: string; nextSong?: string }>({ active: false, countdown: 20 });

  const genres = [
    'Todos',
    'Sertanejo',
    'Pagode',
    'Rock',
    'Pop',
    'MPB',
    'Funk',
    'Anos 80',
    'Anos 90',
    'Internacional'
  ];

  const reactions = [
    { type: 'fire', emoji: '🔥', label: 'Fogo', desc: 'Arrebentou no palco!' },
    { type: 'applause', emoji: '👏', label: 'Palmas', desc: 'Aplausos da mesa' },
    { type: 'heart', emoji: '❤️', label: 'Coração', desc: 'Emocionou a plateia' },
    { type: 'laugh', emoji: '😂', label: 'Risos', desc: 'Diversão pura' },
    { type: 'mic', emoji: '🎤', label: 'Canta Muito', desc: 'Afinado demais' },
    { type: 'star', emoji: '⭐', label: 'Nota 10', desc: 'Show impecável' },
    { type: 'rocket', emoji: '🚀', label: 'Espetáculo', desc: 'Voando alto' }
  ];

  // Live search on YouTube
  useEffect(() => {
    let active = true;
    const q = selectedGenre !== 'Todos' && !search
      ? `${selectedGenre} karaoke`
      : search;

    const timer = setTimeout(async () => {
      setLoadingYouTube(true);
      try {
        const videos = await api.searchYouTube(q || 'karaoke');
        if (active) {
          setYoutubeVideos(videos);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoadingYouTube(false);
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, selectedGenre]);

  // Check if guest already has a song in queue
  const myQueueItem = guestName
    ? queue.find((q) => q.singerName.toLowerCase() === guestName.toLowerCase() && q.status !== 'finished')
    : null;

  const [liveQueue, setLiveQueue] = useState<QueueItem[]>(queue);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncTime, setLastSyncTime] = useState<number>(Date.now());
  const serverVersionRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const longPollAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setLiveQueue(queue);
  }, [queue]);

  // Função central de sincronização instantânea
  const forceVerifySystemState = useCallback(async (isManual = false) => {
    if (isManual) {
      setIsSyncing(true);
    }
    try {
      const state = await api.getRealtimeState();
      if (state && isMountedRef.current) {
        if (state.version !== undefined) {
          serverVersionRef.current = Math.max(serverVersionRef.current, state.version);
        }
        if (Array.isArray(state.queue)) {
          setLiveQueue(state.queue);
        }
        if (state.crowdVotes && typeof state.crowdVotes.averageScore === 'number') {
          setCrowdLiveScore(state.crowdVotes);
        }
        setLastSyncTime(Date.now());

        if (state.lastEvent) {
          const { type, data } = state.lastEvent;
          if (type === 'SONG_STARTED' && data?.songId) {
            setLiveQueue((prev) => prev.map((q) => q.id === data.songId ? { ...q, status: 'playing' } : q));
            setCrowdLiveScore({ totalVotes: 0, averageScore: 0 });
            setMobileIntermission({ active: false, countdown: 0 });
          } else if (type === 'INTERMISSION_STARTED' || type === 'INTERMISSION_TICK') {
            setMobileIntermission({
              active: true,
              countdown: data?.countdown || 20,
              nextSinger: data?.nextSinger,
              nextSong: data?.nextSong
            });
          } else if (type === 'INTERMISSION_ENDED') {
            setMobileIntermission({ active: false, countdown: 0 });
          }
        }
      }
    } catch {
      // Fallback: busca fila e votos diretamente se endpoint composto falhar
      try {
        const [q, votes] = await Promise.all([api.getQueue(), api.getCrowdVotes()]);
        if (q && Array.isArray(q) && isMountedRef.current) setLiveQueue(q);
        if (votes && typeof votes.averageScore === 'number' && isMountedRef.current) {
          setCrowdLiveScore(votes);
        }
      } catch {}
    } finally {
      if (isMountedRef.current && isManual) {
        setTimeout(() => setIsSyncing(false), 250);
      }
    }
  }, []);

  // Long-Polling contínuo + Sincronização orientada a eventos
  useEffect(() => {
    isMountedRef.current = true;
    let active = true;

    // 1. Sincronização forçada imediata na montagem
    forceVerifySystemState(false);

    // 2. Loop de Long-Polling ininterrupto (baixa latência < 20ms)
    const runLongPolling = async () => {
      while (active && isMountedRef.current) {
        longPollAbortRef.current = new AbortController();
        try {
          const state = await api.longPollRealtimeState(
            serverVersionRef.current,
            longPollAbortRef.current.signal
          );

          if (state && active && isMountedRef.current) {
            if (state.version !== undefined) {
              serverVersionRef.current = Math.max(serverVersionRef.current, state.version);
            }
            if (Array.isArray(state.queue)) {
              setLiveQueue(state.queue);
            }
            if (state.crowdVotes && typeof state.crowdVotes.averageScore === 'number') {
              setCrowdLiveScore(state.crowdVotes);
            }
            setLastSyncTime(Date.now());

            // Processar eventos em tempo real transmitidos pelo long-poll
            if (state.lastEvent) {
              const { type, data } = state.lastEvent;
              if (type === 'SONG_STARTED' && data?.songId) {
                setLiveQueue((prev) => prev.map((q) => q.id === data.songId ? { ...q, status: 'playing' } : q));
                setCrowdLiveScore({ totalVotes: 0, averageScore: 0 });
                setMobileIntermission({ active: false, countdown: 0 });
              } else if (type === 'INTERMISSION_STARTED' || type === 'INTERMISSION_TICK') {
                setMobileIntermission({
                  active: true,
                  countdown: data?.countdown || 20,
                  nextSinger: data?.nextSinger,
                  nextSong: data?.nextSong
                });
              } else if (type === 'INTERMISSION_ENDED') {
                setMobileIntermission({ active: false, countdown: 0 });
              }
            }
          }
        } catch (err: any) {
          if (err.name === 'AbortError') break;
          // Em caso de instabilidade na rede móvel, aguarda 400ms e retoma
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    };

    runLongPolling();

    // 3. Verificação ao destravar tela do celular ou mudar de app (visibilitychange)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        forceVerifySystemState(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // 4. Verificação ao reconectar internet ou focar janela
    const handleFocus = () => forceVerifySystemState(false);
    const handleOnline = () => forceVerifySystemState(false);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    // 5. Verificação suave periódica em segundo plano (a cada 4000ms) sem bloquear nem piscar a UI
    const backupTimer = setInterval(() => {
      forceVerifySystemState(false);
    }, 4000);

    return () => {
      active = false;
      isMountedRef.current = false;
      longPollAbortRef.current?.abort();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      clearInterval(backupTimer);
    };
  }, [forceVerifySystemState]);

  // Sincronização ao alternar abas no celular
  useEffect(() => {
    forceVerifySystemState(false);
  }, [activeTab, forceVerifySystemState]);

  const currentPlaying = liveQueue.find((q) => q.status === 'playing') || (liveQueue.length > 0 ? liveQueue[0] : null);
  const activeSinger = currentPlaying?.singerName || 'Cantor no Palco';
  const activeSong = currentPlaying?.songTitle || 'Show ao Vivo';
  const upcomingQueue = liveQueue.filter((q) => q.status === 'waiting');

  // Subscribe to real-time cloud sync from operator and other devices
  useEffect(() => {
    const unsub = cloudSync.subscribe((msg) => {
      const { type, data } = msg;
      if (type === 'QUEUE_UPDATED' && Array.isArray(data)) {
        setLiveQueue(data);
      } else if (type === 'PLAYBACK_STATE_SYNC' && data) {
        if (Array.isArray(data.queue)) {
          setLiveQueue(data.queue);
        }
        if (typeof data.crowdAverageScore === 'number') {
          setCrowdLiveScore((prev) => ({
            totalVotes: prev.totalVotes,
            averageScore: data.crowdAverageScore
          }));
        }
        if (typeof data.isIntermission === 'boolean') {
          setMobileIntermission((prev) => ({
            ...prev,
            active: data.isIntermission,
            countdown: data.intermissionCountdown || prev.countdown
          }));
        }
      } else if (type === 'SONG_QUEUED' && data?.item) {
        setLiveQueue((prev) => {
          if (prev.some((q) => q.id === data.item.id || (q.songId === data.item.songId && (q.singerName || '').toLowerCase() === (data.item.singerName || '').toLowerCase() && q.status !== 'finished'))) {
            return prev;
          }
          return [...prev, data.item];
        });
      } else if (type === 'SONG_STARTED' && data) {
        setLiveQueue((prev) => prev.map((q) => q.id === data.songId ? { ...q, status: 'playing' } : q));
        setCrowdLiveScore({ totalVotes: 0, averageScore: 0 });
        setMobileIntermission({ active: false, countdown: 0 });
      } else if (type === 'CROWD_VOTE_ADDED' && data) {
        if (data.averageScore !== undefined) {
          setCrowdLiveScore((prev) => ({
            totalVotes: Math.max(prev.totalVotes, data.totalVotes || 0),
            averageScore: Math.min(200, Math.max(prev.averageScore, data.averageScore))
          }));
        }
      } else if (type === 'CROWD_VOTES_CLEARED') {
        setCrowdLiveScore({ totalVotes: 0, averageScore: 0 });
      } else if (type === 'INTERMISSION_STARTED' || type === 'INTERMISSION_TICK') {
        setMobileIntermission({
          active: true,
          countdown: data?.countdown || 20,
          nextSinger: data?.nextSinger,
          nextSong: data?.nextSong
        });
      } else if (type === 'INTERMISSION_ENDED') {
        setMobileIntermission({ active: false, countdown: 0 });
      }
    });

    // Request active state from operator console immediately on connect
    cloudSync.publish('REQUEST_PLAYBACK_STATE', {});

    return () => unsub();
  }, []);

  const handleSendReaction = async (type: string, emoji: string) => {
    setLastReactionSent(emoji);
    setTimeout(() => setLastReactionSent(null), 1200);

    const sender = guestName.trim() || `Pessoa #${deviceId.slice(-4).toUpperCase()}`;
    const reactionPayload = {
      id: `react-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      type,
      emoji,
      senderName: sender,
      timestamp: Date.now()
    };

    // 1. Publish immediately to cloud relay so TV and Operator receive the emoji reaction
    cloudSync.publish('REACTION_ADDED', { reaction: reactionPayload });

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'REACTION_ADDED', data: { reaction: reactionPayload } });
      } catch {}
    }

    try {
      localStorage.setItem('karaoke50_live_reaction', JSON.stringify({ reaction: reactionPayload }));
      await api.sendReaction(type, sender);
    } catch (err) {
      console.warn('API reaction sync notice:', err);
    } finally {
      forceVerifySystemState(false);
    }
  };

  const handleSendCrowdVote = async (score: number) => {
    const voter = guestName.trim() || `Pessoa #${deviceId.slice(-4).toUpperCase()}`;
    setLastVoteFeedback(`⭐ Enviando +${score} pts para ${activeSinger}...`);

    const newVote = {
      id: `vote-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      voterId: deviceId,
      singerName: activeSinger,
      voterName: voter,
      score,
      timestamp: Date.now()
    };

    // Vai somando sem diminuir, máximo 200 pontos!
    const nextTotal = (crowdLiveScore.totalVotes || 0) + 1;
    const nextScore = Math.min(200, (crowdLiveScore.averageScore || 0) + score);

    setCrowdLiveScore({ totalVotes: nextTotal, averageScore: nextScore });

    // 1. Publish immediately to cloud relay so TV Screen and Operator update instantly!
    cloudSync.publish('CROWD_VOTE_ADDED', { vote: newVote, totalVotes: nextTotal, averageScore: nextScore });

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'CROWD_VOTE_ADDED', data: { vote: newVote, totalVotes: nextTotal, averageScore: nextScore } });
      } catch {}
    }

    try {
      localStorage.setItem('karaoke50_live_crowd_vote', JSON.stringify({
        vote: newVote,
        totalVotes: nextTotal,
        averageScore: nextScore
      }));
      await api.sendCrowdVote(activeSinger, voter, score, deviceId);
    } catch (err) {
      console.warn('API vote sync notice:', err);
    } finally {
      forceVerifySystemState(false);
    }

    setLastVoteFeedback(`⭐ +${score} pts somados! Pontuação na TV: ${nextScore}/200 pts`);
    setTimeout(() => setLastVoteFeedback(null), 5000);
  };

  const handleConfirmAddToQueue = async () => {
    if (!modalSong || submitting) return;
    setModalError(null);
    const singer = guestName.trim() || `Convidado #${deviceId.slice(-4).toUpperCase()}`;
    if (!guestName.trim()) {
      setGuestName(singer);
    }

    const songId = modalSong.id || `yt-${modalSong.youtubeId}`;

    // Prevent duplicate submission from this guest for the same song
    if (liveQueue.some((q) => (q.songId === songId || (modalSong.youtubeId && q.youtubeId === modalSong.youtubeId)) && q.singerName.toLowerCase() === singer.toLowerCase() && q.status !== 'finished')) {
      setModalError('Você já adicionou esta música na fila! Aguarde sua vez.');
      return;
    }

    setSubmitting(true);
    try {
      localStorage.setItem('karaoke50_guest_name', singer);

      const newItem: QueueItem = {
        id: `q-mob-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        songId,
        songTitle: modalSong.title,
        artist: modalSong.artist || modalSong.channel || 'YouTube',
        genre: (selectedGenre !== 'Todos' ? selectedGenre : 'Pop') as any,
        duration: modalSong.duration || 240,
        singerName: singer,
        pitchShift,
        youtubeId: modalSong.youtubeId,
        thumbnail: modalSong.thumbnail,
        status: liveQueue.length === 0 ? 'playing' : 'waiting',
        position: liveQueue.length + 1,
        addedAt: new Date().toISOString(),
        addedBy: 'mobile',
        estimatedWaitMinutes: liveQueue.length * 4
      };

      // 1. Close modal immediately to prevent double click
      setModalSong(null);
      setSuccessMessage(`"${modalSong.title}" adicionada à fila com sucesso!`);

      // 2. Persist via backend API first so server DB has it authoritatively
      let authoritativeItem = newItem;
      try {
        const added = await api.addToQueue(
          songId,
          singer,
          pitchShift,
          'mobile',
          {
            id: newItem.id, // Explicit ID so server does not generate a clone
            youtubeId: modalSong.youtubeId,
            songTitle: modalSong.title,
            artist: modalSong.artist || modalSong.channel || 'YouTube',
            genre: selectedGenre !== 'Todos' ? selectedGenre : 'Pop',
            duration: modalSong.duration || 240,
            thumbnail: modalSong.thumbnail
          }
        );
        if (added) {
          authoritativeItem = added;
        }
      } catch (err) {
        console.warn('Backend addToQueue notice:', err);
      }

      // 3. Publish immediately to cloud relay so Operator Dashboard sees it instantly (<100ms)
      cloudSync.publish('SONG_QUEUED', { item: authoritativeItem });

      // 4. Update mobile local queue state (deduplicated)
      setLiveQueue((prev) => {
        if (prev.some((q) => q.id === authoritativeItem.id || (q.songId === authoritativeItem.songId && (q.singerName || '').toLowerCase() === (authoritativeItem.singerName || '').toLowerCase() && q.status !== 'finished'))) {
          return prev;
        }
        return [...prev, authoritativeItem];
      });

      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        try {
          const ch = new BroadcastChannel('karaoke50_channel');
          ch.postMessage({ type: 'SONG_QUEUED', data: { item: authoritativeItem } });
        } catch {}
      }

      onSongAdded();

      // Sincronização e verificações subsequentes silenciosas para consistência
      forceVerifySystemState(false);
      setTimeout(() => forceVerifySystemState(false), 500);

      setTimeout(() => setSuccessMessage(null), 4000);
      setActiveTab('fila');
    } catch (err: any) {
      setModalError(err.message || 'Erro ao adicionar música.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col max-w-md mx-auto relative border-x border-neutral-800 shadow-2xl selection:bg-rose-500 selection:text-white pb-32">
      {/* Mobile Top Header (Exclusively Guest View - No Operator Links) */}
      <header className="sticky top-0 z-40 bg-neutral-950/95 backdrop-blur-md px-4 py-3 border-b border-neutral-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-rose-500 via-fuchsia-500 to-amber-500 flex items-center justify-center text-white font-black text-xs shadow-md">
            <Youtube className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base font-extrabold font-display text-white leading-tight flex items-center gap-1.5">
              <span>KARAOKÊ</span>
              <span className="text-rose-400">5.0</span>
              <span className="text-[9px] font-mono uppercase bg-neutral-800 text-neutral-300 px-1.5 py-0.5 rounded border border-neutral-700">
                PÚBLICO
              </span>
            </h1>
            <p className="text-[10px] text-neutral-400">
              {event?.title || 'Sessão ao Vivo'} · Código: <strong className="text-cyan-400 font-mono">{event?.sessionCode || 'KARAOKE50'}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onOpenTvScreen && (
            <button
              onClick={onOpenTvScreen}
              className="px-2 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-cyan-300 hover:text-white text-[10px] font-semibold transition-colors cursor-pointer flex items-center gap-1"
              title="Assistir ao Telão da TV"
            >
              <span>📺 Telão TV</span>
            </button>
          )}
          {onBackToOperator && (
            <button
              onClick={onBackToOperator}
              className="px-2 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 hover:text-white text-[10px] font-semibold transition-colors cursor-pointer"
              title="Voltar ao Painel do Operador"
            >
              Voltar ao Painel
            </button>
          )}
          <div className="flex items-center gap-1.5 bg-emerald-950/80 border border-emerald-800 px-2.5 py-1 rounded-lg text-[10px] text-emerald-300 font-bold select-none shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>AO VIVO</span>
          </div>
        </div>
      </header>

      {/* Reconhecimento Individual de Quem Vai Cantar Neste Celular */}
      <div className="bg-gradient-to-r from-neutral-900 via-neutral-900 to-rose-950/40 border-b border-neutral-800 px-4 py-2 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-6 h-6 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
            <Mic2 className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase font-bold text-neutral-400 tracking-wider">
              Cantor neste celular:
            </div>
            <input
              type="text"
              value={guestName}
              onChange={(e) => {
                const val = e.target.value;
                setGuestName(val);
                localStorage.setItem('karaoke50_guest_name', val);
              }}
              placeholder={`Convidado #${deviceId.slice(-4).toUpperCase()} (Toque para colocar seu nome)`}
              className="w-full bg-transparent text-xs font-bold text-white placeholder-neutral-500 focus:outline-none focus:text-cyan-300"
            />
          </div>
        </div>
        <div className="text-[9px] font-mono text-cyan-300 bg-cyan-950/80 px-2 py-1 rounded-lg border border-cyan-800/80 shrink-0 font-bold">
          ID: #{deviceId.slice(-4).toUpperCase()}
        </div>
      </div>

      {/* 4 Main Tabs: Acervo YouTube | Fila em Tempo Real | Média de Pontuação | Reações Recebidas */}
      <nav className="sticky top-[57px] z-30 bg-neutral-900 border-b border-neutral-800 grid grid-cols-4 text-xs font-bold text-center">
        <button
          onClick={() => setActiveTab('acervo')}
          className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition-all ${
            activeTab === 'acervo'
              ? 'border-rose-500 text-rose-400 bg-neutral-950/50'
              : 'border-transparent text-neutral-400 hover:text-white'
          }`}
        >
          <Search className="w-4 h-4" />
          <span className="text-[10px] font-bold">Acervo</span>
        </button>

        <button
          onClick={() => setActiveTab('fila')}
          className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition-all relative ${
            activeTab === 'fila'
              ? 'border-cyan-400 text-cyan-300 bg-neutral-950/50'
              : 'border-transparent text-neutral-400 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          <span className="text-[10px] font-bold">Fila</span>
          {upcomingQueue.length > 0 && (
            <span className="absolute top-1 right-2 w-3.5 h-3.5 rounded-full bg-cyan-400 text-neutral-950 text-[8px] font-black flex items-center justify-center">
              {upcomingQueue.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('pontuacao')}
          className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition-all ${
            activeTab === 'pontuacao'
              ? 'border-amber-400 text-amber-300 bg-neutral-950/50'
              : 'border-transparent text-neutral-400 hover:text-white'
          }`}
        >
          <Star className="w-4 h-4 text-amber-400" />
          <span className="text-[10px] font-bold">Pontuação</span>
        </button>

        <button
          onClick={() => setActiveTab('reacoes')}
          className={`py-2.5 flex flex-col items-center gap-1 border-b-2 transition-all ${
            activeTab === 'reacoes'
              ? 'border-rose-500 text-rose-400 bg-neutral-950/50'
              : 'border-transparent text-neutral-400 hover:text-white'
          }`}
        >
          <Flame className="w-4 h-4 text-rose-500" />
          <span className="text-[10px] font-bold">Reações</span>
        </button>
      </nav>

      {/* Floating feedback for reaction */}
      {lastReactionSent && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-bounce bg-neutral-900 border border-neutral-700 px-4 py-2 rounded-full shadow-2xl flex items-center gap-2">
          <span className="text-2xl">{lastReactionSent}</span>
          <span className="text-xs font-bold text-white">Enviado para a lateral do vídeo na TV!</span>
        </div>
      )}

      {/* Floating feedback for crowd vote */}
      {lastVoteFeedback && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-bounce bg-amber-950 border border-amber-600 px-4 py-2 rounded-full shadow-2xl flex items-center gap-2 max-w-xs text-center">
          <Star className="w-5 h-5 text-amber-400 fill-amber-400 shrink-0" />
          <span className="text-xs font-bold text-amber-200">{lastVoteFeedback}</span>
        </div>
      )}

      {/* Success banner */}
      {successMessage && (
        <div className="m-3 p-3 bg-emerald-950/90 border border-emerald-800 rounded-xl text-xs text-emerald-300 flex items-center gap-2 shadow-lg">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Intermission 10s Countdown Banner on Mobile */}
      {mobileIntermission.active && (
        <div className="m-3 p-3.5 bg-gradient-to-r from-cyan-950 via-neutral-900 to-amber-950/80 border-2 border-cyan-400 rounded-2xl flex items-center justify-between gap-3 shadow-xl animate-fade-in">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-cyan-400 text-neutral-950 flex flex-col items-center justify-center font-black shrink-0 shadow-md">
              <span className="text-xl font-mono leading-none">{mobileIntermission.countdown}</span>
              <span className="text-[8px] uppercase tracking-tighter">SEG</span>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase font-black text-cyan-400 tracking-wider flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-400 animate-spin" />
                <span>PRÓXIMO SHOW EM {mobileIntermission.countdown}s</span>
              </div>
              <div className="text-xs font-black text-white truncate">
                {mobileIntermission.nextSinger || 'Próximo Cantor'}
              </div>
              <div className="text-[11px] text-neutral-400 truncate">
                {mobileIntermission.nextSong ? `Música: ${mobileIntermission.nextSong}` : 'Prepare-se para o palco!'}
              </div>
            </div>
          </div>
          <span className="text-[10px] font-bold text-amber-300 bg-amber-950/80 border border-amber-500/50 px-2 py-1 rounded-lg shrink-0">
            Ao Vivo
          </span>
        </div>
      )}

      {/* Active singer mini-strip (always visible) */}
      {currentPlaying && (
        <div className="m-3 p-3 rounded-2xl bg-neutral-900/90 border border-neutral-800 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            {currentPlaying.thumbnail ? (
              <img
                src={currentPlaying.thumbnail}
                alt={currentPlaying.songTitle}
                className="w-10 h-10 rounded-xl object-cover shrink-0 border border-neutral-800"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-rose-950/70 border border-rose-800 flex items-center justify-center text-rose-400 shrink-0">
                <Music2 className="w-5 h-5 animate-pulse" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[9px] uppercase font-bold text-rose-400 tracking-wider flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                <span>CANTANDO AGORA NA TV</span>
              </div>
              <div className="text-xs font-bold text-white truncate">{currentPlaying.songTitle}</div>
              <div className="text-[11px] text-neutral-400 truncate">{currentPlaying.singerName}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setActiveTab('pontuacao')}
              className="px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-500/50 hover:bg-amber-500/30 text-amber-300 text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer"
            >
              <Star className="w-3.5 h-3.5 fill-amber-400" />
              <span>Dar Pontos</span>
            </button>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800">
              NO PALCO
            </span>
          </div>
        </div>
      )}

      {/* TAB 1: ACERVO KARAOKÊ ONLINE & YOUTUBE */}
      {activeTab === 'acervo' && (
        <div className="flex-1 flex flex-col">
          {/* Guest queue tracker if guest has a song */}
          {myQueueItem && (
            <div className="mx-3 mb-2 p-3 rounded-xl bg-fuchsia-950/40 border border-fuchsia-800/60 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-fuchsia-500 text-neutral-950 font-black flex items-center justify-center text-xs">
                  #{myQueueItem.position}
                </div>
                <div>
                  <div className="text-[10px] text-fuchsia-300 font-bold uppercase">Sua Vez na Fila</div>
                  <div className="text-xs font-bold text-white truncate max-w-[160px]">{myQueueItem.songTitle}</div>
                </div>
              </div>
              <div className="text-right text-[11px] text-neutral-400">
                ~{myQueueItem.estimatedWaitMinutes} min
              </div>
            </div>
          )}

          {/* Search Input */}
          <div className="p-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-neutral-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar karaokê no YouTube (ex: CPM 22, Evidências...)"
                className="w-full bg-neutral-900 border border-neutral-800 rounded-xl pl-10 pr-10 py-3 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500 transition-colors"
              />
              {loadingYouTube && (
                <Loader2 className="w-4 h-4 absolute right-3.5 top-3.5 text-rose-500 animate-spin" />
              )}
            </div>

            {/* Genre filter chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-2.5 no-scrollbar">
              {genres.map((g) => (
                <button
                  key={g}
                  onClick={() => setSelectedGenre(g)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                    selectedGenre === g
                      ? 'bg-rose-500 text-white'
                      : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {/* YouTube Video List */}
          <div className="flex-1 px-3 space-y-2.5">
            <div className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider px-1 flex items-center justify-between">
              <span>{youtubeVideos.length} faixas do YouTube</span>
              <span className="text-rose-400 text-[10px]">Playback Oficial</span>
            </div>

            {youtubeVideos.map((video, idx) => (
              <div
                key={`${video.youtubeId || video.id}-${idx}`}
                className="p-3 rounded-2xl bg-neutral-900/70 border border-neutral-800 hover:border-neutral-700 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="relative w-16 h-12 rounded-lg overflow-hidden shrink-0 bg-neutral-950 border border-neutral-800">
                  <img
                    src={video.thumbnail}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/80 text-[8px] font-mono text-white">
                    {video.durationFormatted}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{video.title}</div>
                  <div className="text-[11px] text-neutral-400 truncate">{video.channel}</div>
                </div>

                <button
                  onClick={() => setModalSong(video)}
                  className="py-1.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1 shadow-sm shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Cantar</span>
                </button>
              </div>
            ))}

            {youtubeVideos.length === 0 && !loadingYouTube && (
              <div className="p-8 text-center text-xs text-neutral-500">
                Nenhuma música encontrada no YouTube. Digite outro nome ou artista.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FILA DE MÚSICA EM TEMPO REAL */}
      {activeTab === 'fila' && (
        <div className="flex-1 p-3 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-neutral-800">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-cyan-400" />
                <span>Fila de Espera ao Vivo</span>
              </h2>
              <p className="text-[11px] text-neutral-400">Acompanhe sua vez de subir ao palco</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => forceVerifySystemState(true)}
                disabled={isSyncing}
                className="px-2 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-cyan-300 hover:text-white text-[10px] font-semibold flex items-center gap-1 transition-all cursor-pointer"
                title="Forçar verificação instantânea da fila"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin text-cyan-400' : ''}`} />
                <span>{isSyncing ? 'Sincronizando...' : 'Atualizar Fila'}</span>
              </button>
              <span className="text-xs font-mono font-bold text-cyan-400 bg-cyan-950 border border-cyan-800 px-2 py-0.5 rounded">
                {upcomingQueue.length} na fila
              </span>
            </div>
          </div>

          {/* Singer position indicator if this user is in queue */}
          {myQueueItem ? (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-fuchsia-950/60 to-neutral-900 border border-fuchsia-800/80 shadow-lg">
              <div className="text-[11px] text-fuchsia-300 font-bold uppercase tracking-wider mb-1">
                SEU LUGAR NA FILA
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-2xl font-black text-white font-display">
                    Posição #{myQueueItem.position}
                  </div>
                  <div className="text-xs text-neutral-300 mt-0.5">
                    Música: <strong className="text-white">{myQueueItem.songTitle}</strong>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-amber-300 font-mono">
                    ~{myQueueItem.estimatedWaitMinutes} min
                  </div>
                  <div className="text-[10px] text-neutral-400">tempo estimado</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-neutral-900/60 border border-neutral-800 text-xs text-neutral-300 flex items-center justify-between">
              <span>Você ainda não pediu sua música.</span>
              <button
                onClick={() => setActiveTab('acervo')}
                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold text-[11px] hover:bg-rose-500"
              >
                Pedir Agora
              </button>
            </div>
          )}

          {/* List of upcoming singers */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider px-1">
              Próximos Cantores
            </div>

            {upcomingQueue.length > 0 ? (
              upcomingQueue.map((item, idx) => (
                <div
                  key={`${item.id}-${idx}`}
                  className="p-3 rounded-xl bg-neutral-900/80 border border-neutral-800 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-neutral-800 text-neutral-300 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{item.singerName}</div>
                      <div className="text-[11px] text-neutral-400 truncate">{item.songTitle} ({item.artist})</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-neutral-400 shrink-0">
                    ~{item.estimatedWaitMinutes}m
                  </span>
                </div>
              ))
            ) : (
              <div className="p-8 text-center rounded-xl bg-neutral-900/40 border border-neutral-800 text-xs text-neutral-500">
                A fila está livre! Seja o próximo a cantar escolhendo sua música no Acervo.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MÉDIA DE PONTUAÇÃO (MÁX 200) */}
      {activeTab === 'pontuacao' && (
        <div className="flex-1 p-4 space-y-4">
          {/* Card de Votação da Plateia para o Cantor Atual */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-950/80 via-neutral-900 to-neutral-900 border border-amber-500/60 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-black text-amber-300 uppercase tracking-wider">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span>Média de Pontuação (Máx 200)</span>
              </div>
              <span className="text-[10px] font-mono bg-amber-950 text-amber-300 border border-amber-700 px-2 py-0.5 rounded-full font-bold">
                PONTUAÇÃO AO VIVO
              </span>
            </div>

            {/* Identificação Individual de Cada Celular */}
            <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider mb-1 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Sua Identificação na Plateia:</span>
                </div>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => {
                    setGuestName(e.target.value);
                    localStorage.setItem('karaoke50_guest_name', e.target.value);
                  }}
                  placeholder={`Pessoa (Celular #${deviceId.slice(-4).toUpperCase()})`}
                  className="w-full bg-neutral-900 border border-neutral-700/80 rounded-lg px-2.5 py-1 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const newId = `celular_${Math.random().toString(36).substring(2, 7)}_${Date.now().toString(36)}`;
                  setDeviceId(newId);
                  localStorage.setItem('karaoke50_phone_voter_id', newId);
                  setGuestName('');
                  localStorage.removeItem('karaoke50_guest_name');
                  setLastVoteFeedback('📱 Novo perfil criado! Outra pessoa nesta mesa pode votar como pessoa diferente agora.');
                  setTimeout(() => setLastVoteFeedback(null), 4000);
                }}
                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[10px] font-bold text-neutral-300 border border-neutral-700 hover:border-amber-400/60 transition-all cursor-pointer"
                title="Criar novo perfil para que outra pessoa na mesma mesa possa votar separadamente"
              >
                + Outra Pessoa
              </button>
            </div>

            <div className="text-xs text-neutral-200">
              Cantor no palco: <strong className="text-amber-300 font-bold">{activeSinger}</strong>{' '}
              <span className="text-neutral-400">({activeSong})</span>. Dê sua nota para subir no telão!
            </div>

            {/* Painel ao Vivo de Pontos (Máximo 200 - Vai somando sem diminuir) */}
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-300 font-bold">Pontuação da Plateia na TV:</span>
                <span className="font-mono font-black text-amber-300 text-sm">
                  {crowdLiveScore.averageScore} / 200 pts
                </span>
              </div>
              <div className="w-full bg-neutral-900 h-2.5 rounded-full overflow-hidden border border-neutral-800">
                <div
                  className="bg-gradient-to-r from-amber-500 via-rose-500 to-yellow-300 h-full transition-all duration-300 rounded-full"
                  style={{ width: `${Math.min(100, (crowdLiveScore.averageScore / 200) * 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-neutral-400 font-mono">
                <span>0 pts</span>
                <span className="text-amber-400 font-bold">{Math.round((crowdLiveScore.averageScore / 200) * 100)}%</span>
                <span>200 pts (MAX)</span>
              </div>
            </div>

            {lastVoteFeedback && (
              <div className="p-2.5 rounded-xl bg-emerald-950/90 border border-emerald-500 text-emerald-300 text-xs font-bold flex items-center gap-2 animate-bounce-in shadow-md">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{lastVoteFeedback}</span>
              </div>
            )}

            {/* Botões de Soma Rápida de Pontos */}
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
                Toque para Somar Pontos ao Cantor:
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: '+10 Pts', pts: 10 },
                  { label: '+25 Pts', pts: 25 },
                  { label: '+50 Pts', pts: 50 },
                  { label: '+100 Pts', pts: 100 }
                ].map((item) => (
                  <button
                    key={item.label}
                    onClick={() => handleSendCrowdVote(item.pts)}
                    className="py-2.5 rounded-xl bg-neutral-900 hover:bg-amber-500 hover:text-neutral-950 active:scale-95 border border-amber-500/40 font-black text-xs text-amber-300 transition-all flex flex-col items-center justify-center gap-0.5 shadow-sm cursor-pointer"
                  >
                    <span className="text-sm">⭐</span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              {/* Botão Especial Pontuação Máxima 200 Pts */}
              <button
                onClick={() => handleSendCrowdVote(200)}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-300 hover:from-amber-400 hover:to-yellow-300 active:scale-95 text-neutral-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-amber-500/30 cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>+200 Pts (Pontuação Máxima / Show Lendário!)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: REAÇÕES RECEBIDAS (SEM LIMITES) */}
      {activeTab === 'reacoes' && (
        <div className="flex-1 p-4 space-y-4">
          <div className="text-center space-y-1 pt-1">
            <h2 className="text-base font-extrabold text-white flex items-center justify-center gap-1.5 font-display">
              <Flame className="w-5 h-5 text-rose-500 fill-rose-500" />
              <span>Reações Recebidas (Sem Limites)</span>
            </h2>
            <p className="text-xs text-neutral-400 max-w-xs mx-auto">
              Toque quantas vezes quiser! Reações ilimitadas que sobem em tempo real no telão e no painel de Reações Recebidas ao enviar emojis.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {reactions.map((r) => (
              <button
                key={r.type}
                onClick={() => handleSendReaction(r.type, r.emoji)}
                className="p-3.5 rounded-2xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 active:scale-[0.98] transition-all flex items-center justify-between text-left group shadow-sm cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="text-3xl group-hover:scale-125 transition-transform">
                    {r.emoji}
                  </span>
                  <div>
                    <div className="text-xs font-bold text-white">{r.label}</div>
                    <div className="text-[11px] text-neutral-400">{r.desc}</div>
                  </div>
                </div>

                <span className="px-3 py-1.5 rounded-xl bg-neutral-800 group-hover:bg-rose-600 group-hover:text-white text-[11px] font-bold text-neutral-300 transition-colors">
                  Enviar
                </span>
              </button>
            ))}
          </div>

          <div className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800 text-[11px] text-neutral-400 text-center">
            💡 Dica: Toque quantas vezes quiser no mesmo emoji! As reações sobem continuamente sem limites.
          </div>
        </div>
      )}

      {/* Bottom Sticky Reaction Quick Bar (Accessible from all tabs) */}
      <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-40 bg-neutral-950/95 backdrop-blur-md border-t border-neutral-800 px-3 py-2">
        <div className="text-[10px] text-center text-neutral-400 mb-1 font-semibold uppercase tracking-wider flex items-center justify-center gap-1">
          <Sparkles className="w-3 h-3 text-amber-400" />
          <span>Reaja ao vivo na lateral da TV:</span>
        </div>
        <div className="flex items-center justify-between gap-1">
          {reactions.map((r) => (
            <button
              key={r.type}
              onClick={() => handleSendReaction(r.type, r.emoji)}
              className="flex-1 py-1.5 bg-neutral-900 hover:bg-neutral-800 active:scale-90 border border-neutral-800 rounded-lg text-lg flex items-center justify-center transition-transform cursor-pointer"
              title={r.label}
            >
              {r.emoji}
            </button>
          ))}
        </div>
      </div>

      {/* Add To Queue Modal */}
      {modalSong && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm bg-neutral-900 border border-neutral-800 rounded-2xl p-6 shadow-2xl relative">
            <h3 className="text-lg font-bold font-display text-white mb-1">
              Confirmar Escolha
            </h3>
            <p className="text-xs text-neutral-400 mb-4 line-clamp-1">
              {modalSong.title}
            </p>

            {modalError && (
              <div className="mb-3 p-2.5 bg-rose-950/80 border border-rose-800 text-rose-300 text-xs rounded-xl font-medium animate-fade-in">
                {modalError}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Seu Nome ou Apelido
                </label>
                <input
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Ex: João da Mesa 4"
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Ajuste de Tom Vocal
                </label>
                <div className="grid grid-cols-5 gap-1 text-xs">
                  {[-2, -1, 0, 1, 2].map((shift) => (
                    <button
                      key={shift}
                      type="button"
                      onClick={() => setPitchShift(shift)}
                      className={`py-1.5 rounded-lg border font-mono font-bold transition-colors ${
                        pitchShift === shift
                          ? 'bg-rose-500 text-white border-rose-500'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      {shift === 0 ? 'Original' : shift > 0 ? `+${shift}` : shift}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalSong(null)}
                  className="flex-1 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-medium text-xs transition-colors"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmAddToQueue}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/20 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{submitting ? 'Adicionando...' : 'Entrar na Fila'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
