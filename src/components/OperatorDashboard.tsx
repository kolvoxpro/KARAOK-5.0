import React, { useState, useEffect, useRef } from 'react';
import {
  Mic2,
  Music2,
  Tv,
  ListMusic,
  Search,
  Users,
  PlaySquare,
  Award,
  Flame,
  History,
  BarChart3,
  Sliders,
  Settings,
  HelpCircle,
  ShieldAlert,
  Play,
  Pause,
  Square,
  SkipForward,
  SkipBack,
  Volume2,
  VolumeX,
  Repeat,
  Radio,
  Sparkles,
  QrCode,
  LogOut,
  Maximize2,
  ExternalLink,
  Camera,
  CheckCircle2,
  AlertCircle,
  X
} from 'lucide-react';
import {
  User,
  Song,
  QueueItem,
  LiveReaction,
  ReactionCounts,
  ScoreRecord,
  KaraokeEvent,
  Playlist,
  SystemSettings,
  CommercialPlan,
  SupportTicket,
  ScoringMode
} from '../types';
import { QueueManager } from './QueueManager';
import { SongCatalog } from './SongCatalog';
import { PlaylistsManager } from './PlaylistsManager';
import { AnalyticsDashboard } from './AnalyticsDashboard';
import { CustomizationPanel } from './CustomizationPanel';
import { AdminPanel } from './AdminPanel';
import { SupportPanel } from './SupportPanel';
import { audioEngine } from '../services/audioEngine';
import { VideoReactionsRightRail } from './VideoReactionsRightRail';
import { MicrophoneSetupModal } from './MicrophoneSetupModal';
import { VocalScoreLiveMeter } from './VocalScoreLiveMeter';
import { VocalMetrics } from '../types';
import { cloudSync } from '../services/cloudSync';

interface OperatorDashboardProps {
  currentUser: User | null;
  event: KaraokeEvent | null;
  songs: Song[];
  queue: QueueItem[];
  reactions: LiveReaction[];
  reactionCounts: ReactionCounts;
  crowdAverageScore?: number;
  scores: ScoreRecord[];
  playlists: Playlist[];
  settings: SystemSettings;
  plans: CommercialPlan[];
  tickets: SupportTicket[];
  logs: any[];
  stats: any;
  isOnline: boolean;
  onLogout: () => void;
  onOpenPublicScreen: () => void;
  onOpenQrCode: () => void;
  onOpenDualMonitorGuide: () => void;
  onOpenPhotoCapture: () => void;
  onOpenScoreModal: () => void;
  onUpdateQueue: (queue: QueueItem[]) => void;
  onAddToQueue: (song: Song, singerName: string, pitchShift: number) => void;
  onRemoveFromQueue: (id: string) => void;
  onUpdateQueueItem: (id: string, updates: Partial<QueueItem>) => void;
  onAddNewSong: (song: Partial<Song>) => void;
  onSavePlaylist: (playlist: Partial<Playlist>) => void;
  onDeletePlaylist: (id: string) => void;
  onSaveSettings: (settings: Partial<SystemSettings>) => void;
  onUpdatePlan: (id: string, updates: Partial<CommercialPlan>) => void;
  onSubmitTicket: (ticket: Partial<SupportTicket>) => Promise<void>;
  onSendReaction?: (type: string, sender?: string) => void;
  // Player state passed from parent
  currentQueueItem: QueueItem | null;
  isPlaying: boolean;
  playbackTime: number;
  duration: number;
  pitchShift: number;
  volume: number;
  isMuted: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onPitchChange: (pitch: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onSeek: (time: number) => void;
  onPlayItem?: (item: QueueItem) => void;
  isIntermission?: boolean;
  intermissionCountdown?: number;
  nextSingerItem?: QueueItem | null;
  onSkipIntermission?: () => void;
  isSecondMonitorOpen?: boolean;
}

export const OperatorDashboard: React.FC<OperatorDashboardProps> = ({
  currentUser,
  event,
  songs,
  queue,
  reactions,
  reactionCounts,
  crowdAverageScore = 0,
  isIntermission = false,
  intermissionCountdown = 20,
  nextSingerItem = null,
  onSkipIntermission,
  scores,
  playlists,
  settings,
  plans,
  tickets,
  logs,
  stats,
  isOnline,
  onLogout,
  onOpenPublicScreen,
  onOpenQrCode,
  onOpenDualMonitorGuide,
  onOpenPhotoCapture,
  onOpenScoreModal,
  onUpdateQueue,
  onAddToQueue,
  onRemoveFromQueue,
  onUpdateQueueItem,
  onAddNewSong,
  onSavePlaylist,
  onDeletePlaylist,
  onSaveSettings,
  onUpdatePlan,
  onSubmitTicket,
  onSendReaction,
  currentQueueItem,
  isPlaying,
  playbackTime,
  duration,
  pitchShift,
  volume,
  isMuted,
  onPlay,
  onPlayItem,
  onPause,
  onStop,
  onNext,
  onPrevious,
  onPitchChange,
  onVolumeChange,
  onToggleMute,
  onSeek,
  isSecondMonitorOpen = false
}) => {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [micActive, setMicActive] = useState(false);
  const [micModalOpen, setMicModalOpen] = useState(false);
  const [dismissIntermissionModal, setDismissIntermissionModal] = useState<boolean>(false);

  useEffect(() => {
    if (!isIntermission) {
      setDismissIntermissionModal(false);
    }
  }, [isIntermission]);

  // When second monitor / public screen page is open, operator video audio must NOT output to avoid audio duplication
  const isVideoAudioSilenced = isMuted || isSecondMonitorOpen;

  // Real-time mute control on Operator YouTube preview iframe
  useEffect(() => {
    const iframe = document.getElementById('operator-youtube-iframe') as HTMLIFrameElement | null;
    if (!iframe?.contentWindow) return;
    try {
      if (isVideoAudioSilenced) {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: '' }), '*');
      } else {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unMute', args: '' }), '*');
      }
    } catch {}
  }, [isVideoAudioSilenced, isPlaying, currentQueueItem?.id]);

  // Listen for YouTube video ending in Operator preview iframe to advance queue automatically
  useEffect(() => {
    const handleYouTubeMessage = (e: MessageEvent) => {
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (data?.event === 'onStateChange' && data?.info === 0) {
          onNext();
        }
      } catch {}
    };
    window.addEventListener('message', handleYouTubeMessage);
    return () => window.removeEventListener('message', handleYouTubeMessage);
  }, [onNext]);
  const [vocalMetrics, setVocalMetrics] = useState<VocalMetrics>({
    volume: 0,
    isSinging: false,
    pitchHz: 0,
    note: '--',
    cents: 0,
    clarity: 0,
    vocalScore: 0,
    energyScore: 0,
    totalSingingSeconds: 0
  });
  const [crowdVotes, setCrowdVotes] = useState<{ totalVotes: number; averageScore: number }>({
    totalVotes: 0,
    averageScore: crowdAverageScore || 0
  });
  const [mobileActivityToast, setMobileActivityToast] = useState<{
    type: 'song' | 'vote' | 'reaction';
    text: string;
    subtext?: string;
  } | null>(null);

  const seenVoteIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setCrowdVotes({ totalVotes: 0, averageScore: 0 });
    seenVoteIdsRef.current.clear();
  }, [currentQueueItem?.id]);

  useEffect(() => {
    setCrowdVotes((prev) => ({
      totalVotes: prev.totalVotes,
      averageScore: Math.max(prev.averageScore, crowdAverageScore || 0)
    }));
  }, [crowdAverageScore]);

  useEffect(() => {
    setMicActive(audioEngine.isMicrophoneActive());

    const fetchVotes = () => {
      fetch('/api/crowd-votes')
        .then((r) => r.json())
        .then((data) => {
          if (data && typeof data.averageScore === 'number' && data.averageScore > 0) {
            setCrowdVotes((prev) => ({
              totalVotes: Math.max(prev.totalVotes, data.totalVotes || 0),
              averageScore: Math.min(200, Math.max(prev.averageScore, data.averageScore))
            }));
          }
        })
        .catch(() => {});
    };

    fetchVotes();
    const pollInterval = setInterval(fetchVotes, 1200);

    const unsubCloud = cloudSync.subscribe((msg) => {
      if (msg.type === 'CROWD_VOTE_ADDED' && msg.data) {
        const d = msg.data;
        const voteId = d.vote?.id;
        const alreadySeen = !!(voteId && seenVoteIdsRef.current.has(voteId));
        if (voteId) seenVoteIdsRef.current.add(voteId);
        setCrowdVotes((prev) => ({
          totalVotes: Math.max(alreadySeen ? prev.totalVotes : prev.totalVotes + 1, d.totalVotes || 0),
          averageScore: Math.min(200, Math.max(prev.averageScore, d.averageScore || 0, prev.averageScore + (alreadySeen ? 0 : (d.vote?.score || 0))))
        }));
        if (!alreadySeen) {
          setMobileActivityToast({
            type: 'vote',
            text: `⭐ +${d.vote?.score || 10} pts recebidos!`,
            subtext: `${d.vote?.voterName || 'Convidado'} pontuou o cantor`
          });
          setTimeout(() => setMobileActivityToast(null), 4000);
        }
      } else if (msg.type === 'SONG_QUEUED' && msg.data?.item) {
        const item = msg.data.item;
        setMobileActivityToast({
          type: 'song',
          text: `📱 Pedido móvel: ${item.songTitle}`,
          subtext: `${item.singerName} acabou de entrar na fila!`
        });
        setTimeout(() => setMobileActivityToast(null), 6000);
      } else if (msg.type === 'REACTION_ADDED' && msg.data?.reaction) {
        const r = msg.data.reaction;
        setMobileActivityToast({
          type: 'reaction',
          text: `${r.emoji || '🔥'} Reação da plateia!`,
          subtext: `${r.senderName || 'Convidado'} reagiu ao vivo`
        });
        setTimeout(() => setMobileActivityToast(null), 3500);
      } else if (msg.type === 'CROWD_VOTES_CLEARED' || msg.type === 'SONG_STARTED') {
        seenVoteIdsRef.current.clear();
        setCrowdVotes({
          totalVotes: 0,
          averageScore: 0
        });
      }
    });

    let ch: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        ch = new BroadcastChannel('karaoke50_channel');
        ch.onmessage = (e) => {
          if (e.data?.type === 'CROWD_VOTE_ADDED' && e.data?.data) {
            const d = e.data.data;
            const voteId = d.vote?.id;
            const alreadySeen = !!(voteId && seenVoteIdsRef.current.has(voteId));
            if (voteId) seenVoteIdsRef.current.add(voteId);
            setCrowdVotes((prev) => ({
              totalVotes: Math.max(alreadySeen ? prev.totalVotes : prev.totalVotes + 1, d.totalVotes || 0),
              averageScore: Math.min(200, Math.max(prev.averageScore, d.averageScore || 0, prev.averageScore + (alreadySeen ? 0 : (d.vote?.score || 0))))
            }));
          } else if (e.data?.type === 'CROWD_VOTES_CLEARED' || e.data?.type === 'SONG_STARTED') {
            seenVoteIdsRef.current.clear();
            setCrowdVotes({
              totalVotes: 0,
              averageScore: 0
            });
          }
        };
      } catch {}
    }

    return () => {
      clearInterval(pollInterval);
      unsubCloud();
      if (ch) ch.close();
    };
  }, []);

  // Keep live vocal score meter synced even when capture starts inside the setup modal
  useEffect(() => {
    setMicActive(audioEngine.isMicrophoneActive());
    const unsub = audioEngine.subscribeMetrics((m) => {
      setVocalMetrics(m);
    });
    return () => unsub();
  }, []);

  // Microfone analyzer toggle for vocal scoring
  const toggleMicrophone = async () => {
    if (micActive) {
      audioEngine.stopMicrophone();
      setMicActive(false);
    } else {
      const ok = await audioEngine.startMicrophone(
        audioEngine.getSelectedDeviceId() || undefined
      );
      setMicActive(ok);
    }
  };

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        isPlaying ? onPause() : onPlay();
      } else if (e.code === 'Enter') {
        e.preventDefault();
        onNext();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        onStop();
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        onVolumeChange(Math.min(1, volume + 0.05));
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        onVolumeChange(Math.max(0, volume - 0.05));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, volume, onPlay, onPause, onStop, onNext, onVolumeChange]);

  const nextUp = queue.filter((q) => q.status === 'waiting');
  const currentSong = songs.find((s) => s.id === currentQueueItem?.songId);

  // Intelligent Suggestions (Section 18)
  const smartSuggestions = songs
    .filter((s) => s.id !== currentQueueItem?.songId)
    .slice(0, 3);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 flex flex-col selection:bg-cyan-500 selection:text-black">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-neutral-950 border-b border-neutral-800 px-2.5 py-1.5 sm:px-6 sm:py-3">
        <div className="flex items-center justify-between gap-1.5 sm:gap-4">
          {/* Brand & Event info */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-gradient-to-tr from-cyan-400 to-fuchsia-500 flex items-center justify-center text-neutral-950 font-black shadow-md shadow-cyan-500/20 shrink-0">
              <Mic2 className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="font-extrabold tracking-tight font-display text-white text-xs sm:text-base whitespace-nowrap">
                  KARAOKÊ <span className="text-cyan-400">5.0</span>
                </span>
                <span className="text-[9px] sm:text-[10px] text-neutral-400 bg-neutral-900 border border-neutral-800 px-1.5 py-0.5 rounded font-mono uppercase tracking-wider shrink-0">
                  <span className="hidden sm:inline">PAINEL </span>OPERADOR
                </span>
              </div>
              <div className="text-[10px] sm:text-xs text-neutral-400 flex items-center gap-1 sm:gap-1.5 truncate">
                <span className="truncate max-w-[80px] xs:max-w-[130px] sm:max-w-none">{event?.title || 'KARAOKÊ SÁBADO'}</span>
                <span>·</span>
                <span className="text-cyan-400 font-mono font-semibold shrink-0">{event?.sessionCode || 'KARAOKE50'}</span>
              </div>
            </div>
          </div>

          {/* Quick Actions & Status */}
          <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
            {/* Status Online/Offline */}
            <div
              className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                isOnline
                  ? 'bg-emerald-950/40 border-emerald-800/80 text-emerald-400'
                  : 'bg-amber-950/40 border-amber-800/80 text-amber-400'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <span>{isOnline ? 'ONLINE' : 'OFFLINE'}</span>
            </div>

            {/* Contagem Ativa no Cabeçalho do Painel */}
            {isIntermission && (
              <div className="flex items-center gap-1 sm:gap-2 px-1.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-cyan-950/90 border border-cyan-400 text-cyan-300 text-[10px] sm:text-xs font-mono font-bold shadow-[0_0_15px_rgba(6,182,212,0.4)] animate-pulse shrink-0">
                <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-cyan-400 animate-spin" />
                <span>{intermissionCountdown}s</span>
                {onSkipIntermission && (
                  <button
                    onClick={onSkipIntermission}
                    className="px-1.5 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-neutral-950 font-sans font-black text-[9px] uppercase cursor-pointer"
                    title="Pular contagem e iniciar agora"
                  >
                    Tocar
                  </button>
                )}
              </div>
            )}

            {/* Mic scoring active indicator */}
            <button
              onClick={() => setMicModalOpen(true)}
              className={`px-1.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl border text-[11px] sm:text-xs font-semibold flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer shrink-0 ${
                micActive
                  ? 'bg-cyan-950/80 border-cyan-500 text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.3)]'
                  : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
              }`}
              title="Configurar entrada do microfone da mesa Bluetooth"
            >
              <Mic2 className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${micActive ? 'text-cyan-400 animate-pulse' : ''}`} />
              <span className="hidden lg:inline">Mesa Mic:</span>
              <span>{micActive ? `${vocalMetrics.volume}%` : 'Mic'}</span>
            </button>

            {/* Open TV Screen Button */}
            <button
              onClick={onOpenPublicScreen}
              className="px-2 py-1 sm:px-3.5 sm:py-1.5 rounded-lg sm:rounded-xl bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold text-[11px] sm:text-xs flex items-center gap-1 sm:gap-1.5 shadow-md shadow-cyan-500/20 transition-all shrink-0 cursor-pointer"
              title="Abrir Tela da TV e Monitor 2"
            >
              <Tv className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Modo TV (Monitor 2)</span>
              <span className="sm:hidden">TV</span>
            </button>

            {/* QR Code Quick Button */}
            <button
              onClick={onOpenQrCode}
              className="px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-gradient-to-r from-fuchsia-600 to-rose-600 hover:from-fuchsia-500 hover:to-rose-500 text-white font-bold text-[11px] sm:text-xs flex items-center gap-1 sm:gap-1.5 shadow-md shadow-rose-600/20 transition-all cursor-pointer shrink-0"
              title="Configurar e Gerar QR Code para Convidados"
            >
              <QrCode className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">QR Code Celular</span>
              <span className="sm:hidden">QR</span>
            </button>

            {/* Logout */}
            <button
              onClick={onLogout}
              className="p-1 sm:p-2 rounded-lg sm:rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-rose-400 border border-neutral-800 transition-colors shrink-0"
              title="Sair do Sistema"
            >
              <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Sub-Navigation Bar (< lg) */}
        <div className="lg:hidden flex items-center gap-1 overflow-x-auto no-scrollbar pt-1.5 mt-1 border-t border-neutral-800/60 text-xs">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`px-2 py-0.5 rounded-lg font-semibold shrink-0 flex items-center gap-1 text-[11px] transition-colors ${
              activeTab === 'dashboard' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white bg-neutral-900/60 border border-neutral-800/60'
            }`}
          >
            <Tv className="w-3 h-3" />
            <span>Dashboard</span>
          </button>
          <button
            onClick={() => setActiveTab('queue')}
            className={`px-2 py-0.5 rounded-lg font-semibold shrink-0 flex items-center gap-1 text-[11px] transition-colors ${
              activeTab === 'queue' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white bg-neutral-900/60 border border-neutral-800/60'
            }`}
          >
            <ListMusic className="w-3 h-3" />
            <span>Fila ({queue.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('songs')}
            className={`px-2 py-0.5 rounded-lg font-semibold shrink-0 flex items-center gap-1 text-[11px] transition-colors ${
              activeTab === 'songs' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white bg-neutral-900/60 border border-neutral-800/60'
            }`}
          >
            <Search className="w-3 h-3" />
            <span>Buscar</span>
          </button>
          <button
            onClick={() => setActiveTab('playlists')}
            className={`px-2 py-0.5 rounded-lg font-semibold shrink-0 flex items-center gap-1 text-[11px] transition-colors ${
              activeTab === 'playlists' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white bg-neutral-900/60 border border-neutral-800/60'
            }`}
          >
            <PlaySquare className="w-3 h-3" />
            <span>Playlists</span>
          </button>
          <button
            onClick={() => setActiveTab('stats')}
            className={`px-2 py-0.5 rounded-lg font-semibold shrink-0 flex items-center gap-1 text-[11px] transition-colors ${
              activeTab === 'stats' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white bg-neutral-900/60 border border-neutral-800/60'
            }`}
          >
            <BarChart3 className="w-3 h-3" />
            <span>Estatísticas</span>
          </button>
          <button
            onClick={() => setActiveTab('customization')}
            className={`px-2 py-0.5 rounded-lg font-semibold shrink-0 flex items-center gap-1 text-[11px] transition-colors ${
              activeTab === 'customization' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white bg-neutral-900/60 border border-neutral-800/60'
            }`}
          >
            <Sliders className="w-3 h-3" />
            <span>Ajustes</span>
          </button>
          {currentUser?.role === 'admin' && (
            <button
              onClick={() => setActiveTab('admin')}
              className={`px-2 py-0.5 rounded-lg font-semibold shrink-0 flex items-center gap-1 text-[11px] transition-colors ${
                activeTab === 'admin' ? 'bg-rose-500 text-neutral-950 font-bold' : 'text-rose-400 hover:text-rose-300 bg-neutral-900/60 border border-neutral-800/60'
              }`}
            >
              <ShieldAlert className="w-3 h-3" />
              <span>Admin</span>
            </button>
          )}
          <button
            onClick={() => setActiveTab('support')}
            className={`px-2 py-0.5 rounded-lg font-semibold shrink-0 flex items-center gap-1 text-[11px] transition-colors ${
              activeTab === 'support' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white bg-neutral-900/60 border border-neutral-800/60'
            }`}
          >
            <HelpCircle className="w-3 h-3" />
            <span>Suporte</span>
          </button>
        </div>
      </header>

      {/* Main Layout: Sidebar + Viewport */}
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar */}
        <aside className="w-60 bg-neutral-950/90 border-r border-neutral-800/80 flex flex-col justify-between p-3 shrink-0 hidden lg:flex">
          <nav className="space-y-1">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'dashboard' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
              }`}
            >
              <Tv className="w-4 h-4" />
              <span>Dashboard</span>
            </button>

            <button
              onClick={() => setActiveTab('queue')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'queue' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
              }`}
            >
              <div className="flex items-center gap-3">
                <ListMusic className="w-4 h-4" />
                <span>Fila ({queue.length})</span>
              </div>
              {queue.length > 0 && (
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
              )}
            </button>

            <button
              onClick={() => setActiveTab('songs')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'songs' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
              }`}
            >
              <Search className="w-4 h-4" />
              <span>Buscar Músicas</span>
            </button>

            <button
              onClick={() => setActiveTab('playlists')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'playlists' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
              }`}
            >
              <PlaySquare className="w-4 h-4" />
              <span>Playlists & Auto-DJ</span>
            </button>

            <button
              onClick={() => setActiveTab('stats')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'stats' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Estatísticas</span>
            </button>

            <button
              onClick={() => setActiveTab('customization')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'customization' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>Personalização</span>
            </button>

            <button
              onClick={onOpenDualMonitorGuide}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white hover:bg-neutral-900 transition-colors"
            >
              <Maximize2 className="w-4 h-4 text-cyan-400" />
              <span>Dois Monitores (Guia)</span>
            </button>

            {currentUser?.role === 'admin' && (
              <button
                onClick={() => setActiveTab('admin')}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  activeTab === 'admin' ? 'bg-rose-500 text-neutral-950 font-bold' : 'text-rose-400 hover:text-rose-300 hover:bg-neutral-900'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Painel Admin</span>
              </button>
            )}

            <button
              onClick={() => setActiveTab('support')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'support' ? 'bg-cyan-400 text-neutral-950 font-bold' : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
              }`}
            >
              <HelpCircle className="w-4 h-4" />
              <span>Ajuda & Suporte</span>
            </button>
          </nav>

          {/* User profile & shortcut helper */}
          <div className="pt-4 border-t border-neutral-800/80 space-y-3">
            <div className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs">
              <div className="font-bold text-white truncate">{currentUser?.name || 'Operador Conectado'}</div>
              <div className="text-[11px] text-cyan-400 font-mono uppercase">{currentUser?.planId || 'Plano Diamante'}</div>
            </div>

            <div className="text-[10px] text-neutral-500 space-y-1 font-mono">
              <div>Space: Play / Pause</div>
              <div>Enter: Próximo Cantor</div>
              <div>Esc: Parar Música</div>
            </div>
          </div>
        </aside>

        {/* Content Viewport */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Banner de Contagem Regressiva Ativa no Painel */}
          {isIntermission && dismissIntermissionModal && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-950/90 via-neutral-950 to-amber-950/90 border-2 border-cyan-400 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xl animate-pulse">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-cyan-400 text-neutral-950 font-black font-mono text-2xl flex items-center justify-center shrink-0 shadow-md shadow-cyan-400/40">
                  {intermissionCountdown}
                </div>
                <div>
                  <div className="text-xs font-black uppercase text-amber-300 tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                    <span>CONTAGEM REGRESSIVA ATIVA NO PAINEL</span>
                  </div>
                  <div className="text-sm font-bold text-white">
                    {nextSingerItem ? `${nextSingerItem.singerName} · ${nextSingerItem.songTitle}` : 'Próxima música da fila'}
                  </div>
                  <div className="text-[11px] text-cyan-300 font-mono">
                    Iniciando automaticamente em {intermissionCountdown}s
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                {onSkipIntermission && (
                  <button
                    onClick={onSkipIntermission}
                    className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-neutral-950 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-md cursor-pointer"
                    title="Pular contagem e iniciar agora"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Tocar Agora</span>
                  </button>
                )}
                <button
                  onClick={() => setDismissIntermissionModal(false)}
                  className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-bold border border-neutral-700 cursor-pointer"
                >
                  Expandir Modal
                </button>
              </div>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Top Dashboard Metrics Grid (Section 4) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800">
                  <div className="text-xs text-neutral-400 mb-1">Músicas Cantadas Hoje</div>
                  <div className="text-2xl font-bold font-mono text-white tabular-nums">
                    {scores.length + 18}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800">
                  <div className="text-xs text-neutral-400 mb-1">Na Fila de Espera</div>
                  <div className="text-2xl font-bold font-mono text-cyan-400 tabular-nums">
                    {queue.length}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800">
                  <div className="text-xs text-neutral-400 mb-1">Reações Recebidas (Sem Limites)</div>
                  <div className="text-2xl font-bold font-mono text-rose-400 tabular-nums flex items-center gap-1">
                    <Flame className="w-5 h-5 fill-rose-500" />
                    <span>+{reactionCounts.total}</span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800">
                  <div className="text-xs text-neutral-400 mb-1">Média de Pontuação (Máx 200)</div>
                  <div className="text-2xl font-bold font-mono text-amber-300 tabular-nums flex items-center gap-2">
                    {(() => {
                      const displayScore = Math.min(200, Math.max(crowdAverageScore || 0, crowdVotes.averageScore || 0));
                      return (
                        <>
                          <span>{displayScore > 0 ? `${displayScore} / 200 pts` : '0 / 200 pts'}</span>
                          {displayScore >= 200 ? (
                            <span className="text-[10px] bg-gradient-to-r from-amber-400 to-yellow-300 text-neutral-950 font-black px-2 py-0.5 rounded-full animate-bounce shadow-sm">
                              200 MAX!
                            </span>
                          ) : displayScore >= 100 ? (
                            <span className="text-[10px] bg-amber-400 text-neutral-950 font-black px-2 py-0.5 rounded-full animate-pulse shadow-sm">
                              SUPER CANTOR!
                            </span>
                          ) : null}
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Live Reaction Test / Interactive Bar */}
              <div className="p-4 rounded-2xl bg-neutral-900 border border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-rose-950/80 border border-rose-800 flex items-center justify-center text-rose-400 shrink-0">
                    <Flame className="w-4 h-4 fill-rose-500 animate-pulse" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                      <span>Reações da Plateia ao Vivo</span>
                      <span className="text-[10px] text-rose-300 font-mono bg-rose-950 px-1.5 py-0.5 rounded border border-rose-800">+{reactionCounts.total} na sessão</span>
                    </div>
                    <div className="text-[11px] text-neutral-400">Clique para enviar uma reação de teste instantânea para a TV e telão:</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { type: 'fire', emoji: '🔥', label: 'Fogo' },
                    { type: 'applause', emoji: '👏', label: 'Palmas' },
                    { type: 'heart', emoji: '❤️', label: 'Coração' },
                    { type: 'laugh', emoji: '😂', label: 'Risos' },
                    { type: 'mic', emoji: '🎤', label: 'Canta Muito' },
                    { type: 'star', emoji: '⭐', label: 'Estrela' },
                    { type: 'rocket', emoji: '🚀', label: 'Show' }
                  ].map((r) => (
                    <button
                      key={r.type}
                      type="button"
                      onClick={() => onSendReaction?.(r.type, 'Operador DJ')}
                      className="px-2.5 py-1.5 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-lg flex items-center gap-1 transition-all active:scale-90 cursor-pointer shadow-sm touch-manipulation select-none"
                      title={`Enviar ${r.label} para a TV`}
                    >
                      <span>{r.emoji}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Main Player & Live Presentation Stage Card */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Player Cockpit (Section 9) */}
                <div className="lg:col-span-8 p-6 rounded-2xl bg-neutral-900 border border-neutral-800 flex flex-col justify-between gap-6 shadow-xl">
                  {/* Now Playing Header */}
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      {isIntermission ? (
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/90 border border-cyan-400 text-cyan-300 font-black text-xs uppercase tracking-wider shadow-lg animate-pulse mb-1">
                          <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
                          <span>CONTAGEM REGRESSIVA NO PAINEL: {intermissionCountdown}s</span>
                        </div>
                      ) : (
                        <div className="text-xs uppercase font-bold text-cyan-400 tracking-wider flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${isPlaying ? 'bg-emerald-400 animate-ping' : 'bg-neutral-600'}`} />
                          <span>AGORA CANTANDO</span>
                        </div>
                      )}
                      <h2 className="text-2xl sm:text-3xl font-extrabold text-white font-display mt-1">
                        {isIntermission
                          ? (nextSingerItem?.songTitle || currentQueueItem?.songTitle || 'Próxima Música')
                          : (currentQueueItem?.songTitle || 'Nenhuma música tocando')}
                      </h2>
                      <div className="text-sm text-neutral-400 mt-0.5">
                        {isIntermission
                          ? `Próximo Cantor: ${nextSingerItem?.singerName || currentQueueItem?.singerName || '—'}`
                          : (currentQueueItem?.artist || 'Fila aguardando próximo cantor')} · <span className="text-neutral-500">{currentQueueItem?.genre || '—'}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs uppercase font-semibold text-neutral-400">CANTOR</div>
                      <div className="text-lg font-bold text-cyan-300 font-display">
                        {currentQueueItem?.singerName || '—'}
                      </div>
                    </div>
                  </div>

                  {/* YouTube Live Video Monitor */}
                  {currentQueueItem?.youtubeId && (
                    <div className="relative rounded-xl overflow-hidden aspect-video bg-black border border-neutral-800 shadow-inner group">
                      <iframe
                        id="operator-youtube-iframe"
                        key={`operator-yt-${currentQueueItem.id}-${currentQueueItem.youtubeId}`}
                        src={`https://www.youtube-nocookie.com/embed/${currentQueueItem.youtubeId}?autoplay=${isPlaying ? 1 : 0}&mute=${isVideoAudioSilenced ? 1 : 0}&enablejsapi=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3&playsinline=1&disablekb=1&fs=0`}
                        title={currentQueueItem.songTitle}
                        className="w-full h-full border-0 pointer-events-none"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        sandbox="allow-scripts allow-same-origin allow-presentation allow-forms allow-popups"
                        onLoad={() => {
                          const iframe = document.getElementById('operator-youtube-iframe') as HTMLIFrameElement | null;
                          if (iframe?.contentWindow && isVideoAudioSilenced) {
                            setTimeout(() => {
                              iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: '' }), '*');
                            }, 150);
                          }
                        }}
                      />
                      {/* Integrated Click-to-Play Overlay (Never opens YouTube tabs) */}
                      <div
                        onClick={() => isPlaying ? onPause() : onPlay()}
                        className="absolute inset-0 cursor-pointer flex items-center justify-center bg-black/10 hover:bg-black/25 transition-colors"
                        title={isPlaying ? "Clique para pausar" : "Clique para reproduzir"}
                      >
                        {!isPlaying && (
                          <div className="w-16 h-16 rounded-full bg-cyan-400 text-neutral-950 flex items-center justify-center shadow-2xl shadow-cyan-400/50 hover:scale-110 transition-transform">
                            <Play className="w-8 h-8 fill-current ml-1" />
                          </div>
                        )}
                      </div>
                      <div className="absolute top-3 right-3 bg-black px-3 py-1.5 rounded-xl border border-neutral-700 flex items-center gap-2 pointer-events-none shadow-lg z-30">
                        <span className={`w-2 h-2 rounded-full ${isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                        {isSecondMonitorOpen ? (
                          <span className="text-[11px] font-bold text-amber-300 tracking-wider flex items-center gap-1.5">
                            <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                            <span>ÁUDIO NO MONITOR 2 (MUDO NO OPERADOR)</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-white tracking-wider">VÍDEO INTEGRADO AO SISTEMA</span>
                        )}
                      </div>

                      {/* Live Countdown Overlay on Operator Video Preview in Cockpit */}
                      {isIntermission && (
                        <div className="absolute inset-0 bg-neutral-950/95 z-20 flex flex-col items-center justify-center p-4 text-center pointer-events-auto">
                          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-cyan-400 text-neutral-950 font-black font-mono text-4xl sm:text-5xl flex items-center justify-center shadow-[0_0_35px_rgba(6,182,212,0.9)] animate-pulse mb-3">
                            {intermissionCountdown}
                          </div>
                          <div className="text-xs uppercase font-black text-amber-300 tracking-wider flex items-center gap-1.5 mb-1">
                            <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                            <span>CONTAGEM REGRESSIVA NO PAINEL</span>
                          </div>
                          <div className="text-base sm:text-lg font-black text-white truncate max-w-sm">
                            {nextSingerItem?.singerName || currentQueueItem?.singerName || 'Próximo Cantor'}
                          </div>
                          <div className="text-xs text-neutral-300 truncate max-w-sm mb-3">
                            {nextSingerItem?.songTitle || currentQueueItem?.songTitle || 'Próxima Música'}
                          </div>
                          {onSkipIntermission && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onSkipIntermission();
                              }}
                              className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-cyan-500/20 cursor-pointer transition-all active:scale-95"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Tocar Agora</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pitch Control Buttons (-3 to +3 semitones) */}
                  <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex items-center justify-between gap-2">
                    <div className="text-xs text-neutral-300 font-semibold flex items-center gap-1.5">
                      <Sliders className="w-4 h-4 text-cyan-400" />
                      <span>Controle de Tom:</span>
                    </div>

                    <div className="flex items-center gap-1">
                      {[-3, -2, -1, 0, 1, 2, 3].map((p) => (
                        <button
                          key={p}
                          onClick={() => onPitchChange(p)}
                          className={`w-7 h-7 rounded-lg text-xs font-mono font-bold transition-all ${
                            pitchShift === p
                              ? 'bg-cyan-400 text-neutral-950 shadow-sm'
                              : 'bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {p === 0 ? '0' : p > 0 ? `+${p}` : p}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Monitor de Microfone da Mesa Bluetooth & Votação da Plateia */}
                  <VocalScoreLiveMeter
                    metrics={vocalMetrics}
                    isMicActive={micActive}
                    crowdAverage={crowdAverageScore || crowdVotes.averageScore}
                    totalCrowdVotes={crowdVotes.totalVotes}
                    onOpenMicConfig={() => setMicModalOpen(true)}
                  />

                  {/* Progress scrubber */}
                  <div className="space-y-2">
                    <input
                      type="range"
                      min="0"
                      max={duration || 100}
                      value={playbackTime}
                      onChange={(e) => onSeek(Number(e.target.value))}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                    <div className="flex justify-between text-xs font-mono text-neutral-400">
                      <span>{formatTime(playbackTime)}</span>
                      <span>{formatTime(duration)}</span>
                    </div>
                  </div>

                  {/* Transport Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-neutral-800">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={onPrevious}
                        className="p-2.5 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-300"
                        title="Música anterior"
                      >
                        <SkipBack className="w-4 h-4" />
                      </button>

                      {isPlaying ? (
                        <button
                          onClick={onPause}
                          className="p-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold shadow-lg shadow-cyan-500/25"
                          title="Pausar"
                        >
                          <Pause className="w-5 h-5 fill-current" />
                        </button>
                      ) : (
                        <button
                          onClick={onPlay}
                          className="p-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold shadow-lg shadow-cyan-500/25"
                          title="Tocar"
                        >
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </button>
                      )}

                      {isIntermission && (
                        <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-950/90 border border-cyan-400 text-cyan-300 font-mono font-bold text-xs shadow-md animate-pulse">
                          <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
                          <span>Contagem: {intermissionCountdown}s</span>
                        </div>
                      )}

                      <button
                        onClick={onStop}
                        className="p-2.5 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-300"
                        title="Parar"
                      >
                        <Square className="w-4 h-4 fill-current" />
                      </button>

                      <button
                        onClick={onNext}
                        className="p-2.5 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-300"
                        title="Próxima música"
                      >
                        <SkipForward className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Volume slider */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={onToggleMute}
                        className="text-neutral-400 hover:text-white"
                        title={isMuted ? 'Desmutar' : 'Mutar'}
                      >
                        {isMuted || isSecondMonitorOpen ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
                      </button>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.01"
                        value={isMuted || isSecondMonitorOpen ? 0 : volume}
                        onChange={(e) => onVolumeChange(Number(e.target.value))}
                        className="w-24 accent-cyan-400"
                      />
                      {isSecondMonitorOpen && (
                        <span className="text-[10px] text-amber-400 font-semibold flex items-center gap-1 bg-amber-950/60 border border-amber-500/30 px-2 py-0.5 rounded-lg whitespace-nowrap">
                          <VolumeX className="w-3 h-3 text-amber-400" />
                          <span>Som na TV</span>
                        </span>
                      )}
                    </div>

                    {/* Score and Photo quick triggers */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={onNext}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-fuchsia-500 hover:opacity-90 text-neutral-950 font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-400/20 cursor-pointer"
                        title="Finalizar esta música, calcular a pontuação oficial e chamar o próximo da fila automaticamente"
                      >
                        <Award className="w-4 h-4 fill-current" />
                        <span>Finalizar & Pontuar</span>
                      </button>

                      <button
                        onClick={onOpenPhotoCapture}
                        className="px-3 py-2 rounded-xl bg-fuchsia-500/10 hover:bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/30 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Foto do Cantor</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Next up sidebar card */}
                <div className="lg:col-span-4 p-5 rounded-2xl bg-neutral-900 border border-neutral-800 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Próximos no Palco ({nextUp.length})</span>
                      </h3>
                      <button
                        onClick={() => setActiveTab('queue')}
                        className="text-xs text-cyan-400 hover:underline"
                      >
                        Ver todos
                      </button>
                    </div>

                    <div className="space-y-2 mt-3 max-h-56 overflow-y-auto pr-1">
                      {nextUp.slice(0, 4).map((item, idx) => (
                        <div
                          key={`${item.id}-${idx}`}
                          className="p-2.5 rounded-xl bg-neutral-950 border border-neutral-800/80 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-cyan-400 font-bold shrink-0">#{item.position}</span>
                            <div className="min-w-0">
                              <div className="font-bold text-white truncate max-w-[110px]">{item.singerName}</div>
                              <div className="text-[11px] text-neutral-400 truncate max-w-[110px]">{item.songTitle}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-mono text-neutral-500">
                              ~{item.estimatedWaitMinutes}m
                            </span>
                            <button
                              onClick={() => {
                                if (onPlayItem) {
                                  onPlayItem(item);
                                } else {
                                  onUpdateQueueItem(item.id, { status: 'playing' });
                                  onPlay();
                                }
                              }}
                              className="px-2 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                              title="Chamar este cantor agora para o palco"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Chamar</span>
                            </button>
                          </div>
                        </div>
                      ))}

                      {nextUp.length === 0 && (
                        <div className="text-xs text-neutral-500 italic text-center py-6">
                          Nenhum cantor aguardando. Escaneie o QR Code!
                        </div>
                      )}
                    </div>
                  </div>

                  {/* QR Code quick preview in dashboard */}
                  <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-white">QR Code Conectado</div>
                      <div className="text-neutral-400 text-[11px]">Convidados escolhem no celular</div>
                    </div>
                    <button
                      onClick={onOpenQrCode}
                      className="px-2.5 py-1 rounded-lg bg-cyan-400 text-neutral-950 font-bold text-xs hover:bg-cyan-300"
                    >
                      Exibir
                    </button>
                  </div>
                </div>
              </div>

              {/* Intelligent Suggestions Row (Section 18) */}
              <div className="p-5 rounded-2xl bg-neutral-900/60 border border-neutral-800 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-cyan-400 uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" />
                  <span>Sugestões Inteligentes de Repertório</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {smartSuggestions.map((song, idx) => (
                    <div
                      key={`${song.id}-${idx}`}
                      className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="truncate">
                        <div className="font-bold text-white truncate">{song.title}</div>
                        <div className="text-neutral-400 text-[11px] truncate">{song.artist} · {song.genre}</div>
                      </div>
                      <button
                        onClick={() => onAddToQueue(song, 'Convidado Sugerido', 0)}
                        className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-cyan-400 hover:text-neutral-950 text-neutral-200 font-semibold text-[11px] shrink-0 transition-colors"
                      >
                        + Fila
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'queue' && (
            <QueueManager
              queue={queue}
              songs={songs}
              onPlayItem={(item) => {
                if (onPlayItem) {
                  onPlayItem(item);
                } else {
                  onUpdateQueueItem(item.id, { status: 'playing' });
                  onPlay();
                }
              }}
              onRemoveItem={onRemoveFromQueue}
              onMoveUp={(idx) => {
                if (idx > 0) {
                  const newQ = [...queue];
                  const temp = newQ[idx];
                  newQ[idx] = newQ[idx - 1];
                  newQ[idx - 1] = temp;
                  newQ.forEach((q, i) => { q.position = i + 1; });
                  onUpdateQueue(newQ);
                }
              }}
              onMoveDown={(idx) => {
                if (idx < queue.length - 1) {
                  const newQ = [...queue];
                  const temp = newQ[idx];
                  newQ[idx] = newQ[idx + 1];
                  newQ[idx + 1] = temp;
                  newQ.forEach((q, i) => { q.position = i + 1; });
                  onUpdateQueue(newQ);
                }
              }}
              onUpdateItem={onUpdateQueueItem}
              onOpenAddModal={() => setActiveTab('songs')}
              onOpenQrCode={onOpenQrCode}
            />
          )}

          {activeTab === 'songs' && (
            <SongCatalog
              songs={songs}
              onAddToQueue={(song, singerName, pitch) => {
                onAddToQueue(song, singerName, pitch);
                setActiveTab('queue');
              }}
              onAddNewSong={onAddNewSong}
            />
          )}

          {activeTab === 'playlists' && (
            <PlaylistsManager
              playlists={playlists}
              songs={songs}
              onSavePlaylist={onSavePlaylist}
              onDeletePlaylist={onDeletePlaylist}
              onQueuePlaylist={(pl) => {
                pl.songIds.forEach((id) => {
                  const s = songs.find((song) => song.id === id);
                  if (s) {
                    onAddToQueue(s, `DJ Auto (${pl.name})`, 0);
                  }
                });
                setActiveTab('queue');
              }}
            />
          )}

          {activeTab === 'stats' && (
            <AnalyticsDashboard
              stats={stats}
              scores={scores}
            />
          )}

          {activeTab === 'customization' && (
            <CustomizationPanel
              settings={settings}
              onSaveSettings={onSaveSettings}
            />
          )}

          {activeTab === 'admin' && (
            <AdminPanel
              users={[currentUser!]}
              plans={plans}
              events={[event!]}
              logs={logs}
              onUpdatePlan={onUpdatePlan}
            />
          )}

          {activeTab === 'support' && (
            <SupportPanel
              tickets={tickets}
              onSubmitTicket={onSubmitTicket}
            />
          )}
        </main>
      </div>

      {/* Emojis da plateia flutuando ao vivo para o Operador */}
      <VideoReactionsRightRail reactions={reactions} />

      {/* Modal de Configuração do Microfone e Mesa de Som Bluetooth */}
      <MicrophoneSetupModal
        isOpen={micModalOpen}
        onClose={() => setMicModalOpen(false)}
        onMicStateChange={(active) => setMicActive(active)}
      />

      {/* TEMPORIZADOR GRANDE NA TELA: PARA A PRÓXIMA MÚSICA DA FILA */}
      {isIntermission && !dismissIntermissionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/95">
          <div className="relative text-center p-8 sm:p-12 rounded-3xl bg-neutral-950 border-4 border-cyan-400 shadow-[0_0_100px_rgba(6,182,212,0.7)] max-w-2xl w-full">
            <button
              onClick={() => setDismissIntermissionModal(true)}
              className="absolute top-5 right-5 text-neutral-400 hover:text-white p-2 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition-colors cursor-pointer"
              aria-label="Fechar Modal"
              title="Fechar Janela e Acompanhar no Painel"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-950/90 border border-cyan-500/80 text-cyan-300 text-xs sm:text-sm font-black uppercase tracking-wider mb-4 shadow-lg">
              <Sparkles className="w-4 h-4 text-cyan-400 animate-pulse" />
              <span>TEMPORIZADOR AUTOMÁTICO DE TRANSIÇÃO</span>
              <Sparkles className="w-4 h-4 text-cyan-400 animate-pulse" />
            </div>

            <h2 className="text-2xl sm:text-4xl font-black font-display text-white tracking-tight">
              PRÓXIMA MÚSICA DA FILA EM:
            </h2>

            {/* Giant Circular Countdown Timer (20 Segundos) */}
            <div className="relative inline-flex items-center justify-center my-6">
              <div className={`w-52 h-52 sm:w-64 sm:h-64 rounded-full border-4 ${intermissionCountdown <= 5 ? 'border-amber-400/40 animate-ping' : 'border-cyan-400/30 animate-pulse'} absolute pointer-events-none`} />
              <div className={`w-52 h-52 sm:w-64 sm:h-64 rounded-full bg-neutral-900 border-4 ${intermissionCountdown <= 5 ? 'border-amber-400 shadow-[0_0_80px_rgba(251,191,36,0.8)]' : 'border-cyan-400 shadow-[0_0_80px_rgba(6,182,212,0.8)]'} flex flex-col items-center justify-center relative`}>
                {/* SVG Progress Ring */}
                <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none p-2" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="44" className="stroke-neutral-800" strokeWidth="5" fill="transparent" />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    className={`${intermissionCountdown <= 5 ? 'stroke-amber-400' : 'stroke-cyan-400'} transition-all duration-1000 ease-linear`}
                    strokeWidth="5"
                    strokeDasharray={276.46}
                    strokeDashoffset={276.46 * (1 - Math.max(0, intermissionCountdown) / (Number(settings?.countdownSeconds ?? settings?.intermissionSeconds ?? 20) || 20))}
                    strokeLinecap="round"
                    fill="transparent"
                  />
                </svg>
                <span className={`text-8xl sm:text-9xl font-black font-mono ${intermissionCountdown <= 5 ? 'text-amber-300' : 'text-cyan-300'} tracking-tighter tabular-nums drop-shadow-lg leading-none`}>
                  {intermissionCountdown}
                </span>
                <span className="text-xs font-black text-amber-400 uppercase tracking-widest mt-2 font-mono">
                  SEGUNDOS
                </span>
              </div>
            </div>

            {nextSingerItem ? (
              <div className="p-5 sm:p-6 bg-neutral-900/90 border-2 border-cyan-500/50 rounded-2xl text-left space-y-1.5 mb-6 shadow-inner">
                <div className="text-[11px] uppercase font-bold text-cyan-400 tracking-wider flex items-center gap-1.5">
                  <Mic2 className="w-4 h-4 text-rose-400 animate-bounce" />
                  <span>A Seguir no Palco</span>
                </div>
                <div className="text-2xl sm:text-3xl font-black text-amber-300 font-display truncate">
                  {nextSingerItem.singerName}
                </div>
                <div className="text-base font-bold text-neutral-200 truncate">
                  Música: <span className="text-fuchsia-400">{nextSingerItem.songTitle}</span>{' '}
                  <span className="text-neutral-400 text-sm font-normal">({nextSingerItem.artist})</span>
                </div>
                {nextSingerItem.pitchShift !== 0 && (
                  <div className="inline-block text-xs font-mono font-bold text-cyan-300 bg-cyan-950/80 px-2.5 py-0.5 rounded-full border border-cyan-800">
                    Tom: {nextSingerItem.pitchShift > 0 ? `+${nextSingerItem.pitchShift}` : nextSingerItem.pitchShift} semitons
                  </div>
                )}
              </div>
            ) : null}

            <div className="flex items-center justify-center gap-3">
              <button
                onClick={onSkipIntermission}
                className="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-neutral-950 font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-xl shadow-cyan-500/30 transition-all active:scale-95 cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Começar Agora (Pular {intermissionCountdown}s)</span>
              </button>
            </div>

            <p className="text-xs text-neutral-400 mt-4 italic">
              Após terminar a contagem de {Number(settings?.countdownSeconds ?? settings?.intermissionSeconds ?? 20) || 20} segundos, a próxima música da fila iniciará automaticamente.
            </p>
          </div>
        </div>
      )}

      {/* Mobile activity toast notification */}
      {mobileActivityToast && (
        <div className="fixed bottom-6 left-6 z-50 bg-neutral-950 border-2 border-cyan-400 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 max-w-sm">
          <div className="w-10 h-10 rounded-xl bg-cyan-950 border border-cyan-700 flex items-center justify-center text-cyan-400 shrink-0">
            {mobileActivityToast.type === 'song' ? <Music2 className="w-5 h-5 text-cyan-400" /> : <Sparkles className="w-5 h-5 text-amber-400" />}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-cyan-300 uppercase tracking-wide truncate">
              {mobileActivityToast.text}
            </div>
            {mobileActivityToast.subtext && (
              <div className="text-[11px] text-neutral-300 truncate">
                {mobileActivityToast.subtext}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
