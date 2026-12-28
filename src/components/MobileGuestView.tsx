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
  RefreshCw,
  X
} from 'lucide-react';
import { Song, QueueItem, KaraokeEvent } from '../types';
import { api, RealtimeSystemState } from '../services/api';
import { cloudSync } from '../services/cloudSync';
import { safeStorage } from '../utils/storage';

interface MobileGuestViewProps {
  songs: Song[];
  queue: QueueItem[];
  event: KaraokeEvent | null;
  onSongAdded: () => void;
  onClose?: () => void;
  onBackToOperator?: () => void;
  onOpenTvScreen?: () => void;
  onBackToLanding?: () => void;
}

export const MobileGuestView: React.FC<MobileGuestViewProps> = ({
  queue,
  event,
  onSongAdded,
  onClose
}) => {
  const [activeTab, setActiveTab] = useState<'acervo' | 'fila' | 'pontuacao' | 'reacoes'>('acervo');
  const [search, setSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('Todos');
  const [youtubeVideos, setYoutubeVideos] = useState<any[]>([]);
  const [loadingYouTube, setLoadingYouTube] = useState(false);

  const [deviceId, setDeviceId] = useState<string>(() => {
    let id = safeStorage.getItem('karaoke50_phone_voter_id');
    if (!id) {
      id = `celular_${Math.random().toString(36).substring(2, 7)}_${Date.now().toString(36)}`;
      safeStorage.setItem('karaoke50_phone_voter_id', id);
    }
    return id;
  });

  const [guestName, setGuestName] = useState(() => {
    const saved = safeStorage.getItem('karaoke50_guest_name');
    if (saved && saved.trim()) return saved.trim();
    const phoneId = safeStorage.getItem('karaoke50_phone_voter_id') || 'mesa';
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
  const [isClosed, setIsClosed] = useState<boolean>(false);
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

  // Live search on YouTube (immediate on initial load, debounced while typing)
  useEffect(() => {
    let active = true;
    const q = selectedGenre !== 'Todos' && !search
      ? `${selectedGenre} karaoke`
      : search;

    const runSearch = async () => {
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
    };

    if (!search.trim()) {
      runSearch();
      return () => {
        active = false;
      };
    }

    const timer = setTimeout(runSearch, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, selectedGenre]);

  const [liveQueue, setLiveQueue] = useState<QueueItem[]>(queue);

  // Check if guest already has a song in queue using latest liveQueue
  const myQueueItem = guestName
    ? liveQueue.find((q) => (q.singerName || '').toLowerCase() === guestName.toLowerCase() && q.status !== 'finished')
    : null;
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
          setCrowdLiveScore((prev) => ({
            totalVotes: Math.max(prev.totalVotes, state.crowdVotes.totalVotes || 0),
            averageScore: Math.min(200, Math.max(prev.averageScore, state.crowdVotes.averageScore || 0))
          }));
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
              setCrowdLiveScore((prev) => ({
                totalVotes: Math.max(prev.totalVotes, state.crowdVotes.totalVotes || 0),
                averageScore: Math.min(200, Math.max(prev.averageScore, state.crowdVotes.averageScore || 0))
              }));
            }
            setLastSyncTime(Date.now());

            // Processar eventos em tempo real transmitidos pelo long-poll
            if (state.lastEvent) {
              const { type, data } = state.lastEvent;
              if (type === 'SONG_STARTED' && data?.songId) {
                setLiveQueue((prev) => prev.map((q) => q.id === data.songId ? { ...q, status: 'playing' } : q));
                setCrowdLiveScore({ totalVotes: 0, averageScore: 0 });
                setMobileIntermission({ active: false, countdown: 0 });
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
            }
            await new Promise((r) => setTimeout(r, 150));
          } else {
            // Prevent tight infinite fetch loop when offline/blocked/non-200 on mobile
            await new Promise((r) => setTimeout(r, 1500));
          }
        } catch (err: any) {
          if (err.name === 'AbortError') break;
          // Em caso de instabilidade na rede móvel, aguarda 1200ms e retoma
          await new Promise((r) => setTimeout(r, 1200));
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
          const hasActive = prev.some((q) => q.status !== 'finished');
          const safeItem = hasActive ? { ...data.item, status: 'waiting' as const } : data.item;
          return [...prev, safeItem];
        });
      } else if (type === 'SONG_STARTED' && data) {
        setLiveQueue((prev) =>
          prev.map((q) =>
            q.id === data.songId
              ? { ...q, status: 'playing' }
              : q.status === 'playing'
              ? { ...q, status: 'waiting' }
              : q
          )
        );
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

  const reactionFeedbackTimerRef = useRef<any>(null);
  const voteFeedbackTimerRef = useRef<any>(null);

  const handleSendReaction = async (type: string, emoji: string) => {
    setLastReactionSent(emoji);
    clearTimeout(reactionFeedbackTimerRef.current);
    reactionFeedbackTimerRef.current = setTimeout(() => setLastReactionSent(null), 1200);

    const sender = guestName.trim() || `Pessoa #${deviceId.slice(-4).toUpperCase()}`;
    const reactionPayload = {
      id: `react-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      type,
      emoji,
      senderName: sender,
      timestamp: Date.now()
    };

    // 1. Publish immediately via cloud relay + BroadcastChannel + localStorage + server
    cloudSync.publish('REACTION_ADDED', { reaction: reactionPayload });

    try {
      await api.sendReaction(type, sender, reactionPayload.id);
    } catch (err) {
      console.warn('API reaction sync notice:', err);
    }
  };

  const handleSendCrowdVote = async (score: number) => {
    const voter = guestName.trim() || `Pessoa #${deviceId.slice(-4).toUpperCase()}`;

    const newVote = {
      id: `vote-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      voterId: deviceId,
      singerName: activeSinger,
      voterName: voter,
      score,
      timestamp: Date.now()
    };

    // Vai somando sem diminuir, máximo 200 pontos!
    let computedTotal = 1;
    let computedScore = Math.min(200, score);
    setCrowdLiveScore((prev) => {
      computedTotal = (prev.totalVotes || 0) + 1;
      computedScore = Math.min(200, (prev.averageScore || 0) + score);
      return { totalVotes: computedTotal, averageScore: computedScore };
    });

    setLastVoteFeedback(`⭐ +${score} pts somados! Pontuação na TV: ${computedScore}/200 pts`);
    clearTimeout(voteFeedbackTimerRef.current);
    voteFeedbackTimerRef.current = setTimeout(() => setLastVoteFeedback(null), 4000);

    // 1. Publish immediately to cloud relay + BroadcastChannel + localStorage + server
    cloudSync.publish('CROWD_VOTE_ADDED', {
      vote: newVote,
      totalVotes: computedTotal,
      averageScore: computedScore
    });

    try {
      await api.sendCrowdVote(activeSinger, voter, score, deviceId, newVote.id);
    } catch (err) {
      console.warn('API vote sync notice:', err);
    }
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
      safeStorage.setItem('karaoke50_guest_name', singer);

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
        status: 'waiting',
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

      // Guarantee a mobile submission never carries status='playing' if anything is already queued
      const hasActiveLocal = liveQueue.some((q) => q.status !== 'finished');
      const safeAuthoritativeItem: QueueItem = hasActiveLocal
        ? { ...authoritativeItem, status: 'waiting' }
        : authoritativeItem;

      // 3. Publish once to cloud relay (already notifies local, BroadcastChannel, server DB, MQTT)
      cloudSync.publish('SONG_QUEUED', { item: safeAuthoritativeItem });

      // 4. Update mobile local queue state (deduplicated)
      setLiveQueue((prev) => {
        if (prev.some((q) => q.id === safeAuthoritativeItem.id || (q.songId === safeAuthoritativeItem.songId && (q.singerName || '').toLowerCase() === (safeAuthoritativeItem.singerName || '').toLowerCase() && q.status !== 'finished'))) {
          return prev;
        }
        const safeItem = prev.some((q) => q.status !== 'finished')
          ? { ...safeAuthoritativeItem, status: 'waiting' as const }
          : safeAuthoritativeItem;
        return [...prev, safeItem];
      });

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

  const handleCloseApp = () => {
    if (onClose) {
      onClose();
      return;
    }
    try {
      window.close();
    } catch {}
    setIsClosed(true);
  };

  if (isClosed) {
    return (
      <div className="min-h-[100dvh] w-full max-w-md mx-auto bg-neutral-950 text-neutral-100 flex flex-col items-center justify-center p-6 text-center border-x border-neutral-800/80">
        <div className="w-14 h-14 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center mb-4">
          <Mic2 className="w-6 h-6 text-rose-400" />
        </div>
        <h2 className="text-lg font-extrabold text-white mb-2">App fechado</h2>
        <p className="text-sm text-neutral-400 mb-6">
          Você já pode fechar esta aba no navegador.
        </p>
        <button
          onClick={() => setIsClosed(false)}
          className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold transition-colors cursor-pointer"
        >
          Voltar ao Karaokê
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full max-w-md mx-auto bg-neutral-950 text-neutral-100 flex flex-col relative border-x border-neutral-800/80 shadow-2xl selection:bg-rose-500 selection:text-white pb-28 pt-[env(safe-area-inset-top,0px)] overflow-x-hidden">
      {/* Mobile Top Header - Only brand and X close button for QR code guests */}
      <header className="sticky top-0 z-30 bg-neutral-950 px-3.5 py-2.5 border-b border-neutral-800 flex items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-rose-500 via-fuchsia-500 to-amber-500 flex items-center justify-center text-white font-black text-xs shadow-md shrink-0">
            <Youtube className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold font-display text-white leading-none flex items-center gap-1.5 whitespace-nowrap">
              <span>KARAOKÊ</span>
              <span className="text-rose-400">5.0</span>
            </h1>
            <p className="text-[10px] text-neutral-400 truncate mt-0.5 font-mono">
              Código: <strong className="text-cyan-400">{event?.sessionCode || 'KARAOKE50'}</strong>
            </p>
          </div>
        </div>

        <button
          onClick={handleCloseApp}
          className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          aria-label="Fechar app"
          title="Fechar app"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Reconhecimento Individual de Quem Vai Cantar Neste Celular */}
      <div className="mx-3 mt-2.5 mb-2 px-3 py-2 bg-gradient-to-r from-neutral-900 via-neutral-900 to-rose-950/30 rounded-2xl border border-neutral-800 flex items-center justify-between gap-2.5 shadow-sm">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-7 h-7 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
            <Mic2 className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[9px] uppercase font-bold text-neutral-400 tracking-wider">
              Cantor neste celular:
            </div>
            <input
              type="text"
              value={guestName}
              onChange={(e) => {
                const val = e.target.value;
                setGuestName(val);
                safeStorage.setItem('karaoke50_guest_name', val);
              }}
              placeholder={`Convidado #${deviceId.slice(-4).toUpperCase()} (digite seu nome)`}
              className="w-full bg-neutral-950/80 border border-neutral-700/60 rounded-lg px-2 py-0.5 text-xs font-bold text-white placeholder-neutral-500 focus:outline-none focus:border-cyan-400 focus:text-cyan-300 truncate transition-colors"
            />
          </div>
        </div>
        <div className="text-[9px] font-mono text-cyan-300 bg-cyan-950/90 px-2 py-1 rounded-lg border border-cyan-800 shrink-0 font-bold whitespace-nowrap">
          ID: #{deviceId.slice(-4).toUpperCase()}
        </div>
      </div>

      {/* 4 Main Tabs Switcher (Top Pills) */}
      <div className="mx-3 mb-2 p-1 bg-neutral-900/90 rounded-2xl border border-neutral-800 grid grid-cols-4 gap-1 text-center shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab('acervo')}
          className={`py-1.5 px-1 rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer touch-manipulation select-none ${
            activeTab === 'acervo'
              ? 'bg-rose-600 text-white font-bold shadow-sm'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[11px] truncate">Músicas</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('fila')}
          className={`py-1.5 px-1 rounded-xl flex items-center justify-center gap-1 transition-all relative cursor-pointer touch-manipulation select-none ${
            activeTab === 'fila'
              ? 'bg-cyan-600 text-white font-bold shadow-sm'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          <Users className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[11px] truncate">Fila</span>
          {upcomingQueue.length > 0 && (
            <span className="w-3.5 h-3.5 rounded-full bg-white text-neutral-950 text-[8px] font-black flex items-center justify-center shrink-0">
              {upcomingQueue.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pontuacao')}
          className={`py-1.5 px-1 rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer touch-manipulation select-none ${
            activeTab === 'pontuacao'
              ? 'bg-amber-500 text-neutral-950 font-black shadow-sm'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          <Star className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[11px] truncate">Votar</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reacoes')}
          className={`py-1.5 px-1 rounded-xl flex items-center justify-center gap-1 transition-all cursor-pointer touch-manipulation select-none ${
            activeTab === 'reacoes'
              ? 'bg-rose-500 text-white font-bold shadow-sm'
              : 'text-neutral-400 hover:text-white'
          }`}
        >
          <Flame className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[11px] truncate">Reagir</span>
        </button>
      </div>

      {/* Floating feedback for reaction */}
      {lastReactionSent && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-bounce bg-neutral-900 border border-neutral-700 px-4 py-2 rounded-full shadow-2xl flex items-center gap-2 max-w-[90vw]">
          <span className="text-2xl shrink-0">{lastReactionSent}</span>
          <span className="text-xs font-bold text-white truncate">Reação enviada para o telão da TV!</span>
        </div>
      )}

      {/* Floating feedback for crowd vote */}
      {lastVoteFeedback && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none animate-bounce bg-amber-950 border border-amber-600 px-4 py-2 rounded-full shadow-2xl flex items-center gap-2 max-w-[90vw] text-center">
          <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
          <span className="text-xs font-bold text-amber-200 truncate">{lastVoteFeedback}</span>
        </div>
      )}

      {/* Success banner */}
      {successMessage && (
        <div className="mx-3 mb-2 p-2.5 bg-emerald-950/90 border border-emerald-800 rounded-xl text-xs text-emerald-300 flex items-center gap-2 shadow-lg">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span className="truncate">{successMessage}</span>
        </div>
      )}

      {/* Intermission Countdown Banner on Mobile */}
      {mobileIntermission.active && (
        <div className="mx-3 mb-2 p-3 bg-gradient-to-r from-cyan-950 via-neutral-900 to-amber-950/80 border-2 border-cyan-400 rounded-2xl flex items-center justify-between gap-2.5 shadow-xl animate-fade-in">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-cyan-400 text-neutral-950 flex flex-col items-center justify-center font-black shrink-0 shadow-md">
              <span className="text-lg font-mono leading-none">{mobileIntermission.countdown}</span>
              <span className="text-[7px] uppercase tracking-tighter">SEG</span>
            </div>
            <div className="min-w-0">
              <div className="text-[9px] uppercase font-black text-cyan-400 tracking-wider flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-400 animate-spin" />
                <span>PRÓXIMO SHOW EM {mobileIntermission.countdown}s</span>
              </div>
              <div className="text-xs font-black text-white truncate">
                {mobileIntermission.nextSinger || 'Próximo Cantor'}
              </div>
              <div className="text-[10px] text-neutral-400 truncate">
                {mobileIntermission.nextSong ? `Música: ${mobileIntermission.nextSong}` : 'Prepare-se para o palco!'}
              </div>
            </div>
          </div>
          <span className="text-[9px] font-bold text-amber-300 bg-amber-950/80 border border-amber-500/50 px-2 py-0.5 rounded-lg shrink-0">
            Ao Vivo
          </span>
        </div>
      )}

      {/* Active singer card (Always visible & proportioned) + Quick Reactions */}
      {currentPlaying && (
        <div className="mx-3 mb-2.5 p-3 rounded-2xl bg-neutral-900/95 border border-rose-900/40 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {currentPlaying.thumbnail ? (
                <img
                  src={currentPlaying.thumbnail}
                  alt={currentPlaying.songTitle}
                  className="w-11 h-11 rounded-xl object-cover shrink-0 border border-neutral-800"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-rose-950/70 border border-rose-800 flex items-center justify-center text-rose-400 shrink-0">
                  <Music2 className="w-5 h-5 animate-pulse" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[9px] uppercase font-black text-rose-400 tracking-wider flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                  <span className="truncate">NO PALCO AGORA NA TV</span>
                </div>
                <div className="text-xs sm:text-sm font-bold text-white truncate leading-tight mt-0.5">
                  {currentPlaying.songTitle}
                </div>
                <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                  {currentPlaying.singerName}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('pontuacao')}
                className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-neutral-950 text-[10px] font-black flex items-center gap-1 transition-all active:scale-95 shadow-sm shadow-amber-500/20 cursor-pointer touch-manipulation select-none"
              >
                <Star className="w-3.5 h-3.5 fill-neutral-950" />
                <span>Dar Pontos</span>
              </button>
            </div>
          </div>

          {/* Quick Reaction Bar integrated directly on stage card */}
          <div className="pt-2 border-t border-neutral-800/80 flex items-center justify-between gap-1">
            {reactions.map((r) => (
              <button
                key={r.type}
                type="button"
                onClick={() => handleSendReaction(r.type, r.emoji)}
                className="flex-1 py-1.5 bg-neutral-950 hover:bg-neutral-800 active:scale-90 border border-neutral-800 rounded-lg text-base flex items-center justify-center transition-transform cursor-pointer touch-manipulation select-none"
                title={r.label}
              >
                <span>{r.emoji}</span>
              </button>
            ))}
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

          {/* Highlighted Search & Genre Filter Card */}
          <div className="mx-3 mt-1 mb-3 p-3.5 rounded-2xl bg-gradient-to-b from-neutral-900 via-neutral-900 to-neutral-950 border-2 border-rose-500/60 shadow-lg shadow-rose-950/30 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-rose-500/40">
                <Search className="w-4 h-4 stroke-[2.5]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-white leading-tight">
                  Buscar música para cantar
                </h2>
                <p className="text-[11px] text-neutral-300 leading-snug">
                  Digite a música ou cantor, ou escolha um estilo abaixo
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 h-12 px-3.5 bg-neutral-950 border-2 border-neutral-600 focus-within:border-rose-400 rounded-xl transition-colors">
              <Search className="w-5 h-5 text-rose-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ex: Evidências, Marília Mendonça..."
                aria-label="Buscar música ou cantor no YouTube"
                className="flex-1 min-w-0 bg-transparent border-0 p-0 text-sm font-medium text-white leading-normal placeholder-neutral-400 focus:outline-none"
              />
              {search && !loadingYouTube && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="w-6 h-6 rounded-full bg-neutral-800 text-neutral-200 hover:text-white text-xs font-bold flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="Limpar pesquisa"
                  title="Limpar pesquisa"
                >
                  ✕
                </button>
              )}
              {loadingYouTube && (
                <Loader2 className="w-5 h-5 text-rose-400 animate-spin shrink-0" />
              )}
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 px-0.5">
                Ou filtre por estilo:
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {genres.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setSelectedGenre(g)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      selectedGenre === g
                        ? 'bg-rose-500 text-white shadow-sm shadow-rose-500/40 border border-rose-400'
                        : 'bg-neutral-800 text-neutral-100 hover:bg-neutral-700 border border-neutral-600'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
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
                className="p-2.5 sm:p-3 rounded-2xl bg-neutral-900/70 border border-neutral-800 hover:border-neutral-700 flex items-center justify-between gap-2.5 sm:gap-3 transition-colors"
              >
                <div className="relative w-14 sm:w-16 h-11 sm:h-12 rounded-lg overflow-hidden shrink-0 bg-neutral-950 border border-neutral-800">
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
                  <div className="text-[10px] sm:text-[11px] text-neutral-400 truncate">{video.channel}</div>
                </div>

                <button
                  onClick={() => setModalSong(video)}
                  className="py-1.5 px-2.5 sm:px-3 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-bold text-xs flex items-center gap-1 shadow-sm shrink-0 cursor-pointer transition-transform"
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
                    safeStorage.setItem('karaoke50_guest_name', e.target.value);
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
                  safeStorage.setItem('karaoke50_phone_voter_id', newId);
                  setGuestName('');
                  safeStorage.removeItem('karaoke50_guest_name');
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
                    type="button"
                    onClick={() => handleSendCrowdVote(item.pts)}
                    className="py-2.5 rounded-xl bg-neutral-900 hover:bg-amber-500 hover:text-neutral-950 active:scale-95 border border-amber-500/40 font-black text-xs text-amber-300 transition-all flex flex-col items-center justify-center gap-0.5 shadow-sm cursor-pointer touch-manipulation select-none"
                  >
                    <span className="text-sm">⭐</span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              {/* Botão Especial Pontuação Máxima 200 Pts */}
              <button
                type="button"
                onClick={() => handleSendCrowdVote(200)}
                className="w-full py-2.5 px-2 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-300 hover:from-amber-400 hover:to-yellow-300 active:scale-95 text-neutral-950 font-black text-[11px] sm:text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/30 cursor-pointer text-center touch-manipulation select-none"
              >
                <Award className="w-4 h-4 shrink-0" />
                <span className="truncate">+200 Pts (Pontuação Máxima / Show!)</span>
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
                type="button"
                onClick={() => handleSendReaction(r.type, r.emoji)}
                className="p-3.5 rounded-2xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 active:scale-[0.98] transition-all flex items-center justify-between text-left group shadow-sm cursor-pointer touch-manipulation select-none"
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

      {/* Fixed Bottom Navigation Bar - Ergonomic, 1-tap thumb navigation */}
      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-40 bg-neutral-950 border-t border-neutral-800 px-2 py-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-2xl">
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <button
            type="button"
            onClick={() => setActiveTab('acervo')}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
              activeTab === 'acervo'
                ? 'bg-rose-600/20 text-rose-400 font-bold border border-rose-500/40 shadow-sm'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent'
            }`}
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className="text-[10px] tracking-tight">Músicas</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('fila')}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all relative cursor-pointer ${
              activeTab === 'fila'
                ? 'bg-cyan-600/20 text-cyan-400 font-bold border border-cyan-500/40 shadow-sm'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent'
            }`}
          >
            <div className="relative">
              <Users className="w-4 h-4 shrink-0" />
              {upcomingQueue.length > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-3.5 px-1 rounded-full bg-rose-500 text-white text-[8px] font-black flex items-center justify-center shadow">
                  {upcomingQueue.length}
                </span>
              )}
            </div>
            <span className="text-[10px] tracking-tight">Fila</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pontuacao')}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
              activeTab === 'pontuacao'
                ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40 shadow-sm'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent'
            }`}
          >
            <Star className="w-4 h-4 shrink-0" />
            <span className="text-[10px] tracking-tight">Votar</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reacoes')}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
              activeTab === 'reacoes'
                ? 'bg-rose-500/20 text-rose-300 font-bold border border-rose-500/40 shadow-sm'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent'
            }`}
          >
            <Flame className="w-4 h-4 shrink-0" />
            <span className="text-[10px] tracking-tight">Reagir</span>
          </button>
        </div>
      </nav>

      {/* Add To Queue Modal */}
      {modalSong && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90">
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
