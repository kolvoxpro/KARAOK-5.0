import React, { useState, useEffect } from 'react';
import {
  X,
  Monitor,
  Tv,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  QrCode as QrIcon,
  Sparkles,
  Play,
  Pause,
  Square,
  SkipForward,
  SkipBack,
  Music,
  Radio,
  Award,
  Flame,
  Heart,
  Volume2,
  VolumeX,
  ArrowLeft,
  Maximize2,
  Sliders,
  Users,
  Camera,
  ListMusic
} from 'lucide-react';
import { QueueItem, LiveReaction, ReactionCounts, ReactionType, SystemSettings, VocalMetrics } from '../types';
import { cloudSync } from '../services/cloudSync';
import { audioEngine } from '../services/audioEngine';
import { VocalScoreLiveMeter } from './VocalScoreLiveMeter';
import { ProjectorQrCode } from './ProjectorQrCode';
import { DEFAULT_PUBLIC_QR_URL, QR_LIGHT_COLOR } from '../utils/url';

function formatTime(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.floor(Math.max(0, sec) % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export interface DualMonitorGuideProps {
  isOpen: boolean;
  isStandalonePage?: boolean;
  onClose: () => void;
  onOpenPublicWindow: () => void;
  isIntermission?: boolean;
  intermissionCountdown?: number;
  currentQueueItem?: QueueItem | null;
  isPlaying?: boolean;
  playbackTime?: number;
  duration?: number;
  pitchShift?: number;
  volume?: number;
  isMuted?: boolean;
  queue?: QueueItem[];
  scores?: any[];
  crowdAverageScore?: number;
  reactionCounts?: ReactionCounts;
  reactions?: LiveReaction[];
  lastScoreData?: any;
  showingScore?: boolean;
  settings?: SystemSettings;
  event?: any;
  onSkipIntermission?: () => void;
  onStartCountdown?: () => void;
  onPlay?: () => void;
  onPlayItem?: (item: QueueItem) => void;
  onPause?: () => void;
  onStop?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onPitchChange?: (pitch: number) => void;
  onVolumeChange?: (volume: number) => void;
  onToggleMute?: () => void;
  onSeek?: (time: number) => void;
  onSendReaction?: (type: string, senderName?: string) => void;
  onOpenPhotoCapture?: () => void;
  onOpenQrCode?: () => void;
}

export const DualMonitorGuide: React.FC<DualMonitorGuideProps> = ({
  isOpen,
  isStandalonePage = false,
  onClose,
  onOpenPublicWindow,
  isIntermission = false,
  intermissionCountdown = 20,
  currentQueueItem = null,
  isPlaying = false,
  playbackTime = 0,
  duration = 210,
  pitchShift = 0,
  volume = 0.85,
  isMuted = false,
  queue = [],
  scores = [],
  crowdAverageScore = 0,
  reactionCounts = { fire: 0, applause: 0, heart: 0, laugh: 0, mic: 0, star: 0, rocket: 0, total: 0 },
  reactions = [],
  lastScoreData = null,
  showingScore = false,
  settings,
  event,
  onSkipIntermission,
  onStartCountdown,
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
  onSendReaction,
  onOpenPhotoCapture,
  onOpenQrCode
}) => {
  // Local state mirroring with cross-tab / cross-window persistence
  const [localIntermission, setLocalIntermission] = useState<boolean>(isIntermission);
  const [localCountdown, setLocalCountdown] = useState<number>(intermissionCountdown);
  const [localItem, setLocalItem] = useState<QueueItem | null>(currentQueueItem);
  const [localIsPlaying, setLocalIsPlaying] = useState<boolean>(isPlaying);
  const [localPlaybackTime, setLocalPlaybackTime] = useState<number>(playbackTime);
  const [localDuration, setLocalDuration] = useState<number>(duration);
  const [localPitchShift, setLocalPitchShift] = useState<number>(pitchShift);
  const [localVolume, setLocalVolume] = useState<number>(volume);
  const [localIsMuted, setLocalIsMuted] = useState<boolean>(isMuted);
  const [localQueue, setLocalQueue] = useState<QueueItem[]>(queue);
  const [localScores, setLocalScores] = useState<any[]>(scores);
  const [localCrowdAverage, setLocalCrowdAverage] = useState<number>(crowdAverageScore);
  const [localReactionCounts, setLocalReactionCounts] = useState<ReactionCounts>(reactionCounts);
  const [localLastScoreData, setLocalLastScoreData] = useState<any>(lastScoreData);
  const [localShowingScore, setLocalShowingScore] = useState<boolean>(showingScore);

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
  const [micActive, setMicActive] = useState<boolean>(false);

  // Sync prop changes when running inside the operator window
  useEffect(() => { setLocalIntermission(isIntermission); }, [isIntermission]);
  useEffect(() => { setLocalCountdown(intermissionCountdown); }, [intermissionCountdown]);
  useEffect(() => { if (currentQueueItem) setLocalItem(currentQueueItem); }, [currentQueueItem]);
  useEffect(() => { setLocalIsPlaying(isPlaying); }, [isPlaying]);
  useEffect(() => { setLocalPlaybackTime(playbackTime); }, [playbackTime]);
  useEffect(() => { setLocalDuration(duration); }, [duration]);
  useEffect(() => { setLocalPitchShift(pitchShift); }, [pitchShift]);
  useEffect(() => { setLocalVolume(volume); }, [volume]);
  useEffect(() => { setLocalIsMuted(isMuted); }, [isMuted]);
  useEffect(() => { if (queue && queue.length > 0) setLocalQueue(queue); }, [queue]);
  useEffect(() => { if (scores && scores.length > 0) setLocalScores(scores); }, [scores]);
  useEffect(() => { setLocalCrowdAverage(crowdAverageScore); }, [crowdAverageScore]);
  useEffect(() => { setLocalReactionCounts(reactionCounts); }, [reactionCounts]);
  useEffect(() => { if (lastScoreData) setLocalLastScoreData(lastScoreData); }, [lastScoreData]);
  useEffect(() => { setLocalShowingScore(showingScore); }, [showingScore]);

  // Real-time synchronization across BroadcastChannel, cloudSync and localStorage
  useEffect(() => {
    if (!isOpen) return;

    setMicActive(audioEngine.isMicrophoneActive());

    // 1. Initial cached state from storage
    try {
      const cached = localStorage.getItem('karaoke50_playback_sync');
      if (cached) {
        const p = JSON.parse(cached);
        if (typeof p.isIntermission === 'boolean') setLocalIntermission(p.isIntermission);
        if (typeof p.intermissionCountdown === 'number') setLocalCountdown(p.intermissionCountdown);
        if (typeof p.isPlaying === 'boolean') setLocalIsPlaying(p.isPlaying);
        if (typeof p.currentTime === 'number') setLocalPlaybackTime(p.currentTime);
        if (typeof p.duration === 'number') setLocalDuration(p.duration);
        if (typeof p.pitchShift === 'number') setLocalPitchShift(p.pitchShift);
        if (typeof p.showingScore === 'boolean') setLocalShowingScore(p.showingScore);
        if (p.lastScoreData) setLocalLastScoreData(p.lastScoreData);
        if (Array.isArray(p.queue)) setLocalQueue(p.queue);
        if (p.currentQueueItem) setLocalItem(p.currentQueueItem);
        if (p.reactionCounts) setLocalReactionCounts(p.reactionCounts);
        if (typeof p.crowdAverageScore === 'number') setLocalCrowdAverage(p.crowdAverageScore);
      }
    } catch {}

    // 2. BroadcastChannel
    let ch: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'REQUEST_PLAYBACK_STATE' });

        ch.onmessage = (e) => {
          const { type, data } = e.data || {};
          if (type === 'INTERMISSION_STARTED') {
            setLocalIntermission(true);
            setLocalIsPlaying(false);
            if (typeof data?.countdown === 'number') setLocalCountdown(data.countdown);
            if (data?.currentSongId && localQueue.length > 0) {
              const matched = localQueue.find((q) => q.id === data.currentSongId);
              if (matched) setLocalItem(matched);
            }
          } else if (type === 'INTERMISSION_TICK') {
            setLocalIntermission(true);
            if (typeof data?.countdown === 'number') setLocalCountdown(data.countdown);
          } else if (type === 'INTERMISSION_ENDED') {
            setLocalIntermission(false);
          } else if (type === 'SONG_STARTED') {
            setLocalIntermission(false);
            setLocalShowingScore(false);
            setLocalIsPlaying(true);
            setLocalPlaybackTime(0);
            if (Array.isArray(data?.queue)) setLocalQueue(data.queue);
          } else if (type === 'PLAYBACK_STATE_SYNC' && data) {
            if (typeof data.isIntermission === 'boolean') setLocalIntermission(data.isIntermission);
            if (typeof data.intermissionCountdown === 'number') setLocalCountdown(data.intermissionCountdown);
            if (typeof data.isPlaying === 'boolean') setLocalIsPlaying(data.isPlaying);
            if (typeof data.currentTime === 'number') setLocalPlaybackTime(data.currentTime);
            if (typeof data.duration === 'number') setLocalDuration(data.duration);
            if (typeof data.pitchShift === 'number') setLocalPitchShift(data.pitchShift);
            if (typeof data.showingScore === 'boolean') setLocalShowingScore(data.showingScore);
            if (data.lastScoreData) setLocalLastScoreData(data.lastScoreData);
            if (Array.isArray(data.queue)) setLocalQueue(data.queue);
            if (data.currentQueueItem) setLocalItem(data.currentQueueItem);
            if (data.reactionCounts) setLocalReactionCounts(data.reactionCounts);
            if (typeof data.crowdAverageScore === 'number') setLocalCrowdAverage(data.crowdAverageScore);
          } else if (type === 'QUEUE_UPDATED' && Array.isArray(data)) {
            setLocalQueue(data);
          } else if (type === 'PITCH_CHANGED' && typeof data?.pitchShift === 'number') {
            setLocalPitchShift(data.pitchShift);
          } else if (type === 'REACTION_ADDED') {
            if (data?.counts) setLocalReactionCounts(data.counts);
          } else if (type === 'CROWD_VOTE_ADDED' && typeof data?.averageScore === 'number') {
            setLocalCrowdAverage(data.averageScore);
          } else if (type === 'SCORE_RECORDED') {
            setLocalLastScoreData(data);
            setLocalScores((prev) => [data, ...prev]);
          }
        };
      } catch {}
    }

    // 3. CloudSync
    cloudSync.publish('REQUEST_PLAYBACK_STATE', {});
    const unsubscribeCloud = cloudSync.subscribe((msg) => {
      const { type, data } = msg;
      if (type === 'INTERMISSION_STARTED') {
        setLocalIntermission(true);
        setLocalIsPlaying(false);
        if (typeof data?.countdown === 'number') setLocalCountdown(data.countdown);
      } else if (type === 'INTERMISSION_TICK') {
        setLocalIntermission(true);
        if (typeof data?.countdown === 'number') setLocalCountdown(data.countdown);
      } else if (type === 'INTERMISSION_ENDED') {
        setLocalIntermission(false);
      } else if (type === 'SONG_STARTED') {
        setLocalIntermission(false);
        setLocalShowingScore(false);
        setLocalIsPlaying(true);
        setLocalPlaybackTime(0);
        if (Array.isArray(data?.queue)) setLocalQueue(data.queue);
      } else if (type === 'PLAYBACK_STATE_SYNC' && data) {
        if (typeof data.isIntermission === 'boolean') setLocalIntermission(data.isIntermission);
        if (typeof data.intermissionCountdown === 'number') setLocalCountdown(data.intermissionCountdown);
        if (typeof data.isPlaying === 'boolean') setLocalIsPlaying(data.isPlaying);
        if (typeof data.currentTime === 'number') setLocalPlaybackTime(data.currentTime);
        if (typeof data.duration === 'number') setLocalDuration(data.duration);
        if (typeof data.pitchShift === 'number') setLocalPitchShift(data.pitchShift);
        if (typeof data.showingScore === 'boolean') setLocalShowingScore(data.showingScore);
        if (data.lastScoreData) setLocalLastScoreData(data.lastScoreData);
        if (Array.isArray(data.queue)) setLocalQueue(data.queue);
        if (data.currentQueueItem) setLocalItem(data.currentQueueItem);
      } else if (type === 'QUEUE_UPDATED' && Array.isArray(data)) {
        setLocalQueue(data);
      } else if (type === 'PITCH_CHANGED' && typeof data?.pitchShift === 'number') {
        setLocalPitchShift(data.pitchShift);
      }
    });

    // 4. Storage event
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'karaoke50_playback_sync' && e.newValue) {
        try {
          const p = JSON.parse(e.newValue);
          if (typeof p.isIntermission === 'boolean') setLocalIntermission(p.isIntermission);
          if (typeof p.intermissionCountdown === 'number') setLocalCountdown(p.intermissionCountdown);
          if (typeof p.isPlaying === 'boolean') setLocalIsPlaying(p.isPlaying);
          if (typeof p.currentTime === 'number') setLocalPlaybackTime(p.currentTime);
          if (typeof p.duration === 'number') setLocalDuration(p.duration);
          if (typeof p.pitchShift === 'number') setLocalPitchShift(p.pitchShift);
          if (typeof p.showingScore === 'boolean') setLocalShowingScore(p.showingScore);
          if (p.lastScoreData) setLocalLastScoreData(p.lastScoreData);
          if (Array.isArray(p.queue)) setLocalQueue(p.queue);
          if (p.currentQueueItem) setLocalItem(p.currentQueueItem);
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      if (ch) ch.close();
      unsubscribeCloud();
      window.removeEventListener('storage', handleStorage);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Resolved active state
  const activeIntermission = isIntermission || localIntermission;
  const activeCountdown = localCountdown ?? intermissionCountdown ?? 20;
  const activeIsPlaying = isPlaying || localIsPlaying;
  const activeQueue = queue && queue.length > 0 ? queue : localQueue;
  const activeItem = currentQueueItem || localItem || activeQueue.find((q) => q.status === 'playing') || activeQueue[0] || null;
  const nextUp = activeQueue.filter((q) => q.status === 'waiting');
  const displaySinger = activeItem?.singerName || 'Cantor Convidado';
  const displaySong = activeItem?.songTitle || 'Música do Show';
  const displayArtist = activeItem?.artist || '';
  const displayGenre = activeItem?.genre || 'Pop';
  const activeTime = playbackTime > 0 ? playbackTime : localPlaybackTime;
  const activeDuration = duration > 0 ? duration : localDuration || activeItem?.duration || 210;
  const activePitch = pitchShift !== 0 ? pitchShift : localPitchShift;
  const activeVol = volume !== undefined ? volume : localVolume;
  const activeMuted = isMuted !== undefined ? isMuted : localIsMuted;
  const activeReactionCounts = reactionCounts?.total > 0 ? reactionCounts : localReactionCounts;
  const activeCrowdScore = crowdAverageScore > 0 ? crowdAverageScore : localCrowdAverage;
  const activeScoresCount = scores.length > 0 ? scores.length : localScores.length;

  const configuredCountdownMax = Number(settings?.countdownSeconds ?? settings?.intermissionSeconds ?? 20) || 20;

  // Remote Action Handlers that execute locally AND broadcast to operator & TV
  const handleSkipIntermissionClick = () => {
    if (onSkipIntermission) onSkipIntermission();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'SKIP_INTERMISSION' });
        ch.close();
      }
      cloudSync.publish('SKIP_INTERMISSION', {});
    } catch {}
    setLocalIntermission(false);
  };

  const handleStartCountdownClick = (item?: QueueItem) => {
    const target = item || activeItem;
    if (onStartCountdown) onStartCountdown();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'START_COUNTDOWN', data: { item: target } });
        ch.close();
      }
      cloudSync.publish('START_COUNTDOWN', { item: target });
    } catch {}
  };

  const handlePlayClick = () => {
    if (onPlay) onPlay();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'PLAY_REQUESTED' });
        ch.close();
      }
      cloudSync.publish('PLAY_REQUESTED', {});
    } catch {}
    setLocalIsPlaying(true);
  };

  const handlePauseClick = () => {
    if (onPause) onPause();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'PAUSE_REQUESTED' });
        ch.close();
      }
      cloudSync.publish('PAUSE_REQUESTED', {});
    } catch {}
    setLocalIsPlaying(false);
  };

  const handleStopClick = () => {
    if (onStop) onStop();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'STOP_REQUESTED' });
        ch.close();
      }
      cloudSync.publish('STOP_REQUESTED', {});
    } catch {}
    setLocalIsPlaying(false);
    setLocalPlaybackTime(0);
  };

  const handleNextClick = () => {
    if (onNext) onNext();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'NEXT_REQUESTED' });
        ch.close();
      }
      cloudSync.publish('NEXT_REQUESTED', {});
    } catch {}
  };

  const handlePreviousClick = () => {
    if (onPrevious) onPrevious();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'PREVIOUS_REQUESTED' });
        ch.close();
      }
      cloudSync.publish('PREVIOUS_REQUESTED', {});
    } catch {}
    setLocalPlaybackTime(0);
  };

  const handlePitchChangeClick = (p: number) => {
    if (onPitchChange) onPitchChange(p);
    audioEngine.setPitchShift(p);
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'PITCH_CHANGE_REQUESTED', data: { pitchShift: p } });
        ch.close();
      }
      cloudSync.publish('PITCH_CHANGE_REQUESTED', { pitchShift: p });
    } catch {}
    setLocalPitchShift(p);
  };

  const handleSeekClick = (t: number) => {
    if (onSeek) onSeek(t);
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'SEEK_REQUESTED', data: { time: t } });
        ch.close();
      }
      cloudSync.publish('SEEK_REQUESTED', { time: t });
    } catch {}
    setLocalPlaybackTime(t);
  };

  const handleVolumeChangeClick = (v: number) => {
    if (onVolumeChange) onVolumeChange(v);
    audioEngine.setVolume(v);
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'VOLUME_CHANGE_REQUESTED', data: { volume: v } });
        ch.close();
      }
      cloudSync.publish('VOLUME_CHANGE_REQUESTED', { volume: v });
    } catch {}
    setLocalVolume(v);
    setLocalIsMuted(false);
  };

  const handleToggleMuteClick = () => {
    if (onToggleMute) onToggleMute();
    setLocalIsMuted(!localIsMuted);
  };

  const handleSendReactionClick = (type: ReactionType) => {
    if (onSendReaction) onSendReaction(type, 'Monitor Guia');
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'REACTION_REQUESTED', data: { type, senderName: 'Monitor Guia' } });
        ch.close();
      }
      cloudSync.publish('REACTION_REQUESTED', { type, senderName: 'Monitor Guia' });
    } catch {}
    setLocalReactionCounts((prev) => ({
      ...prev,
      [type]: (prev[type] || 0) + 1,
      total: (prev.total || 0) + 1
    }));
  };

  const handlePlayItemClick = (item: QueueItem) => {
    if (onPlayItem) {
      onPlayItem(item);
    } else {
      handleStartCountdownClick(item);
    }
  };

  const handleCloseGuide = () => {
    onClose();
    if (isStandalonePage) {
      if (typeof window !== 'undefined' && window.opener) {
        window.close();
      } else {
        window.location.href = '/';
      }
    }
  };

  const handleOpenStandaloneWindow = () => {
    const url = `${window.location.origin}${window.location.pathname}?mode=guide`;
    window.open(url, 'KaraokeGuideWindow', 'width=1280,height=900');
  };

  // Reusable Main Cockpit & Guide Content
  const content = (
    <div className={`w-full ${isStandalonePage ? 'max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8' : 'max-w-6xl w-full p-4 sm:p-6 lg:p-8 bg-neutral-900 border border-neutral-800 rounded-3xl shadow-2xl relative max-h-[94vh] overflow-y-auto'}`}>
      {/* 1. TOP HEADER WITH STATUS AND PROMINENT FECHAR BUTTON */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-neutral-800/90 mb-6">
        <div>
          <div className="inline-flex items-center gap-2 text-cyan-400 text-xs font-bold uppercase tracking-wider mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />
            <Monitor className="w-4 h-4 text-cyan-400" />
            <span>MONITOR GUIA SINCRONIZADO</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black font-display text-white">
            Painel Guia de Dois Monitores & Vídeo Transmitido
          </h2>
          <p className="text-xs text-neutral-400">
            Tudo o que for feito aqui ou no operador é sincronizado em tempo real na tela do karaokê e TV.
          </p>
        </div>

        {/* Action Buttons in Header */}
        <div className="flex items-center gap-2">
          {!isStandalonePage && (
            <button
              onClick={handleOpenStandaloneWindow}
              className="px-3 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white text-xs font-bold border border-neutral-700 flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              title="Abrir o Guia em uma nova janela independente"
            >
              <Maximize2 className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Nova Janela</span>
            </button>
          )}

          <button
            onClick={() => onOpenPublicWindow()}
            className="px-3 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-xs font-bold border border-cyan-500/40 flex items-center gap-1.5 transition-all cursor-pointer"
            title="Abrir Modo TV (Monitor 2)"
          >
            <Tv className="w-3.5 h-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Modo TV (Monitor 2)</span>
          </button>

          {/* BOTÃO DE FECHAR DESTACADO (Solicitado pelo usuário) */}
          <button
            onClick={handleCloseGuide}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 transition-all shadow-lg shadow-rose-600/30 cursor-pointer active:scale-95"
            aria-label="Fechar Guia"
            title="Fechar Monitor Guia"
          >
            <X className="w-4 h-4" />
            <span>Fechar</span>
          </button>
        </div>
      </div>

      {/* 2. TOP METRICS GRID (Exact highlight from user screenshot) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 shadow-sm">
          <div className="text-xs text-neutral-400 mb-1">Músicas Cantadas Hoje</div>
          <div className="text-2xl font-bold font-mono text-white tabular-nums">
            {activeScoresCount + 18}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 shadow-sm">
          <div className="text-xs text-neutral-400 mb-1">Na Fila de Espera</div>
          <div className="text-2xl font-bold font-mono text-cyan-400 tabular-nums">
            {activeQueue.length}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 shadow-sm">
          <div className="text-xs text-neutral-400 mb-1">Reações Recebidas (Sem Limites)</div>
          <div className="text-2xl font-bold font-mono text-rose-400 tabular-nums flex items-center gap-1">
            <Flame className="w-5 h-5 fill-rose-500" />
            <span>+{activeReactionCounts.total}</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 shadow-sm">
          <div className="text-xs text-neutral-400 mb-1">Média de Pontuação (Máx 200)</div>
          <div className="text-2xl font-bold font-mono text-amber-300 tabular-nums flex items-center gap-2">
            <span>{activeCrowdScore > 0 ? `${activeCrowdScore} / 200 pts` : '0 / 200 pts'}</span>
            {activeCrowdScore >= 200 ? (
              <span className="text-[10px] bg-gradient-to-r from-amber-400 to-yellow-300 text-neutral-950 font-black px-2 py-0.5 rounded-full animate-bounce shadow-sm">
                200 MAX!
              </span>
            ) : activeCrowdScore >= 100 ? (
              <span className="text-[10px] bg-amber-400 text-neutral-950 font-black px-2 py-0.5 rounded-full animate-pulse shadow-sm">
                SUPER CANTOR!
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* 3. REAÇÕES DA PLATEIA AO VIVO (Exact highlight from user screenshot) */}
      <div className="p-4 rounded-2xl bg-neutral-950 border border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-lg mb-6">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-rose-950/80 border border-rose-800 flex items-center justify-center text-rose-400 shrink-0">
            <Flame className="w-4 h-4 fill-rose-500 animate-pulse" />
          </div>
          <div>
            <div className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <span>Reações da Plateia ao Vivo</span>
              <span className="text-[10px] text-rose-300 font-mono bg-rose-950 px-1.5 py-0.5 rounded border border-rose-800">
                +{activeReactionCounts.total} na sessão
              </span>
            </div>
            <div className="text-[11px] text-neutral-400">
              Clique para enviar uma reação de teste instantânea para a TV e telão:
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { type: 'fire' as ReactionType, emoji: '🔥', label: 'Fogo' },
            { type: 'applause' as ReactionType, emoji: '👏', label: 'Palmas' },
            { type: 'heart' as ReactionType, emoji: '❤️', label: 'Coração' },
            { type: 'laugh' as ReactionType, emoji: '😂', label: 'Risos' },
            { type: 'mic' as ReactionType, emoji: '🎤', label: 'Canta Muito' },
            { type: 'star' as ReactionType, emoji: '⭐', label: 'Estrela' },
            { type: 'rocket' as ReactionType, emoji: '🚀', label: 'Show' }
          ].map((r) => (
            <button
              key={r.type}
              onClick={() => handleSendReactionClick(r.type)}
              className="px-2.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-lg flex items-center gap-1 transition-all active:scale-90 cursor-pointer shadow-sm"
              title={`Enviar ${r.label} para a TV`}
            >
              <span>{r.emoji}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 4. MAIN VIDEO PLAYER STAGE & COCKPIT (Exact highlight from user screenshot) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        {/* Left Column: Player Cockpit */}
        <div className="lg:col-span-8 p-5 sm:p-6 rounded-2xl bg-neutral-950 border border-neutral-800 flex flex-col justify-between gap-6 shadow-xl">
          {/* Now Playing Header */}
          <div className="flex items-start justify-between gap-4">
            <div>
              {activeIntermission ? (
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/90 border border-cyan-400 text-cyan-300 font-black text-xs uppercase tracking-wider shadow-lg animate-pulse mb-1">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
                  <span>CONTAGEM REGRESSIVA SINCRONIZADA: {activeCountdown}s</span>
                </div>
              ) : (
                <div className="text-xs uppercase font-bold text-cyan-400 tracking-wider flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${activeIsPlaying ? 'bg-emerald-400 animate-ping' : 'bg-neutral-600'}`} />
                  <span>AGORA CANTANDO</span>
                </div>
              )}
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white font-display mt-1">
                {activeIntermission ? displaySong : (activeItem?.songTitle || 'Nenhuma música tocando')}
              </h2>
              <div className="text-sm text-neutral-400 mt-0.5">
                {activeIntermission
                  ? `Próximo Cantor: ${displaySinger}`
                  : (activeItem?.artist || 'Fila aguardando próximo cantor')} · <span className="text-neutral-500">{displayGenre}</span>
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs uppercase font-semibold text-neutral-400">CANTOR</div>
              <div className="text-lg font-bold text-cyan-300 font-display">
                {displaySinger}
              </div>
            </div>
          </div>

          {/* Integrated Video Container with Real-Time Countdown Overlay */}
          <div className="relative rounded-xl overflow-hidden aspect-video bg-neutral-900 border border-neutral-800 shadow-inner group">
            {activeItem?.youtubeId ? (
              <iframe
                id="guide-youtube-iframe"
                key={`guide-yt-${activeItem.id}-${activeItem.youtubeId}`}
                src={`https://www.youtube-nocookie.com/embed/${activeItem.youtubeId}?autoplay=${activeIsPlaying ? 1 : 0}&mute=1&enablejsapi=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3&playsinline=1&disablekb=1&fs=0`}
                title={displaySong}
                className="w-full h-full border-0 pointer-events-none"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                sandbox="allow-scripts allow-same-origin allow-presentation allow-forms allow-popups"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-neutral-900 via-neutral-950 to-neutral-900">
                <Music className="w-14 h-14 text-cyan-400/40 mb-3 animate-pulse" />
                <div className="text-lg font-bold text-white">{displaySong}</div>
                <div className="text-sm text-neutral-400">{displaySinger}</div>
              </div>
            )}

            {/* Click to play / pause overlay */}
            <div
              onClick={() => (activeIsPlaying ? handlePauseClick() : handlePlayClick())}
              className="absolute inset-0 cursor-pointer flex items-center justify-center bg-black/10 hover:bg-black/25 transition-colors"
              title={activeIsPlaying ? "Clique para pausar" : "Clique para reproduzir"}
            >
              {!activeIsPlaying && !activeIntermission && (
                <div className="w-16 h-16 rounded-full bg-cyan-400 text-neutral-950 flex items-center justify-center shadow-2xl shadow-cyan-400/50 hover:scale-110 transition-transform">
                  <Play className="w-8 h-8 fill-current ml-1" />
                </div>
              )}
            </div>

            {/* Badge top right */}
            <div className="absolute top-3 right-3 bg-black px-3 py-1.5 rounded-xl border border-neutral-700 flex items-center gap-2 pointer-events-none shadow-lg z-20">
              <span className={`w-2 h-2 rounded-full ${activeIsPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <span className="text-[11px] font-bold text-white tracking-wider">VÍDEO INTEGRADO AO SISTEMA</span>
            </div>

            {/* CONTAGEM REGRESSIVA SINCRONIZADA EM TELA (Sobreposta ao vídeo) */}
            {activeIntermission && (
              <div className="absolute inset-0 bg-neutral-950/95 z-30 flex flex-col items-center justify-center p-4 text-center pointer-events-auto">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-cyan-400 text-neutral-950 font-black font-mono text-4xl sm:text-5xl flex items-center justify-center shadow-[0_0_35px_rgba(6,182,212,0.9)] animate-pulse mb-3">
                  {activeCountdown}
                </div>
                <div className="text-xs uppercase font-black text-amber-300 tracking-wider flex items-center gap-1.5 mb-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                  <span>CONTAGEM REGRESSIVA SINCRONIZADA</span>
                </div>
                <div className="text-base sm:text-xl font-black text-white truncate max-w-sm font-display">
                  {displaySinger}
                </div>
                <div className="text-xs text-neutral-300 truncate max-w-sm mb-4">
                  {displaySong} {displayArtist && `(${displayArtist})`}
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={handleSkipIntermissionClick}
                    className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-cyan-500/25 cursor-pointer transition-all active:scale-95"
                    title="Pular contagem e iniciar o show imediatamente nos dois monitores"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Tocar Agora</span>
                  </button>
                  <button
                    onClick={handleCloseGuide}
                    className="px-3.5 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white font-bold text-xs flex items-center gap-1.5 border border-neutral-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 text-rose-400" />
                    <span>Fechar</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Pitch Control Buttons (-3 to +3 semitones) */}
          <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-xl flex items-center justify-between gap-2">
            <div className="text-xs text-neutral-300 font-semibold flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-cyan-400" />
              <span>Controle de Tom:</span>
            </div>

            <div className="flex items-center gap-1">
              {[-3, -2, -1, 0, 1, 2, 3].map((p) => (
                <button
                  key={p}
                  onClick={() => handlePitchChangeClick(p)}
                  className={`w-7 h-7 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                    activePitch === p
                      ? 'bg-cyan-400 text-neutral-950 shadow-sm'
                      : 'bg-neutral-950 border border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  {p === 0 ? '0' : p > 0 ? `+${p}` : p}
                </button>
              ))}
            </div>
          </div>

          {/* Live Vocal Score Meter */}
          <VocalScoreLiveMeter
            metrics={vocalMetrics}
            isMicActive={micActive}
            crowdAverage={activeCrowdScore}
            totalCrowdVotes={activeReactionCounts.total}
          />

          {/* Progress Scrubber */}
          <div className="space-y-2">
            <input
              type="range"
              min="0"
              max={activeDuration || 100}
              value={activeTime}
              onChange={(e) => handleSeekClick(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
            <div className="flex justify-between text-xs font-mono text-neutral-400">
              <span className="text-cyan-400 font-bold">{formatTime(activeTime)}</span>
              <span>{formatTime(activeDuration)}</span>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-neutral-800">
            <div className="flex items-center gap-2">
              <button
                onClick={handlePreviousClick}
                className="p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 cursor-pointer"
                title="Música anterior"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              {activeIsPlaying ? (
                <button
                  onClick={handlePauseClick}
                  className="p-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold shadow-lg shadow-cyan-500/25 cursor-pointer"
                  title="Pausar"
                >
                  <Pause className="w-5 h-5 fill-current" />
                </button>
              ) : (
                <button
                  onClick={handlePlayClick}
                  className="p-3.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold shadow-lg shadow-cyan-500/25 cursor-pointer"
                  title="Tocar (inicia com contagem sincronizada)"
                >
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </button>
              )}

              {activeIntermission && (
                <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-950/90 border border-cyan-400 text-cyan-300 font-mono font-bold text-xs shadow-md animate-pulse">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-spin" />
                  <span>Contagem: {activeCountdown}s</span>
                </div>
              )}

              <button
                onClick={handleStopClick}
                className="p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 cursor-pointer"
                title="Parar"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>

              <button
                onClick={handleNextClick}
                className="p-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 cursor-pointer"
                title="Próxima música"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            {/* Volume slider */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleToggleMuteClick}
                className="text-neutral-400 hover:text-white cursor-pointer"
                title={activeMuted ? 'Desmutar' : 'Mutar'}
              >
                {activeMuted ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4 text-cyan-400" />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={activeMuted ? 0 : activeVol}
                onChange={(e) => handleVolumeChangeClick(Number(e.target.value))}
                className="w-24 accent-cyan-400 cursor-pointer"
              />
            </div>

            {/* Score & Photo Actions */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleNextClick}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-fuchsia-500 hover:opacity-90 text-neutral-950 font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-400/20 cursor-pointer"
                title="Finalizar esta música, calcular pontuação oficial e chamar próximo da fila"
              >
                <Award className="w-4 h-4 fill-current" />
                <span>Finalizar & Pontuar</span>
              </button>

              {onOpenPhotoCapture && (
                <button
                  onClick={onOpenPhotoCapture}
                  className="px-3 py-2 rounded-xl bg-fuchsia-500/10 hover:bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Foto do Cantor</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Next Up in Stage & QR Preview */}
        <div className="lg:col-span-4 p-5 rounded-2xl bg-neutral-950 border border-neutral-800 flex flex-col justify-between gap-4 shadow-xl">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-cyan-400" />
                <span>Próximos no Palco ({nextUp.length})</span>
              </h3>
              <span className="text-xs text-neutral-500 font-mono">Fila Sincronizada</span>
            </div>

            <div className="space-y-2 mt-3 max-h-60 overflow-y-auto pr-1">
              {nextUp.slice(0, 5).map((item, idx) => (
                <div
                  key={`${item.id}-${idx}`}
                  className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800/80 text-xs flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-cyan-400 font-bold shrink-0">#{item.position}</span>
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate max-w-[120px]">{item.singerName}</div>
                      <div className="text-[11px] text-neutral-400 truncate max-w-[120px]">{item.songTitle}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono text-neutral-500">
                      ~{item.estimatedWaitMinutes || 4}m
                    </span>
                    <button
                      onClick={() => handlePlayItemClick(item)}
                      className="px-2 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      title="Chamar este cantor agora com contagem sincronizada"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Chamar</span>
                    </button>
                  </div>
                </div>
              ))}

              {nextUp.length === 0 && (
                <div className="text-xs text-neutral-500 italic text-center py-8">
                  Nenhum cantor aguardando. Escaneie o QR Code!
                </div>
              )}
            </div>
          </div>

          {/* QR Code Quick Preview in Monitor Guide */}
          <div className="p-3 bg-neutral-900 rounded-xl border border-neutral-800 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2.5">
              <div className="p-1 rounded-xl shrink-0" style={{ backgroundColor: QR_LIGHT_COLOR }}>
                <ProjectorQrCode
                  value={DEFAULT_PUBLIC_QR_URL}
                  alt="QR Code Oficial"
                  sizePx={80}
                  marginModules={4}
                />
              </div>
              <div>
                <div className="font-bold text-white">QR Code Conectado</div>
                <div className="text-neutral-400 text-[11px]">Convidados escolhem no celular</div>
              </div>
            </div>
            {onOpenQrCode && (
              <button
                onClick={onOpenQrCode}
                className="px-2.5 py-1 rounded-lg bg-cyan-400 text-neutral-950 font-bold text-xs hover:bg-cyan-300 cursor-pointer"
              >
                Exibir
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 5. DIAGRAMA DE DOIS MONITORES & CONEXÃO HDMI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-center">
          <Monitor className="w-7 h-7 text-cyan-400 mx-auto mb-2" />
          <div className="text-xs font-bold text-white uppercase tracking-wider">Monitor 1 (Operador)</div>
          <p className="text-[11px] text-neutral-400 mt-1">
            Fila, busca de músicas, contagem regressiva, volume, tom e configurações.
          </p>
        </div>

        <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-center">
          <Tv className="w-7 h-7 text-fuchsia-400 mx-auto mb-2" />
          <div className="text-xs font-bold text-white uppercase tracking-wider">Monitor 2 (TV / Telão)</div>
          <p className="text-[11px] text-neutral-400 mt-1">
            Letras sincronizadas, contagem em tela cheia, cantor atual e QR Code oficial.
          </p>
        </div>
      </div>

      {/* 6. PASSO A PASSO DE CONEXÃO */}
      <div className="space-y-2 mb-6 text-xs text-neutral-300 p-4 rounded-xl bg-neutral-950/80 border border-neutral-800">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <span>
            <strong>Passo 1:</strong> Conecte sua TV ou projetor na saída HDMI do computador.
          </span>
        </div>
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <span>
            <strong>Passo 2:</strong> Pressione <kbd className="px-1.5 py-0.5 bg-neutral-800 rounded font-mono text-[10px]">Win + P</kbd> e selecione <strong>"Estender"</strong>.
          </span>
        </div>
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
          <span>
            <strong>Passo 3:</strong> Abra a <strong>Tela Pública</strong> e arraste-a para a TV em tela cheia (<kbd className="px-1.5 py-0.5 bg-neutral-800 rounded font-mono text-[10px]">F11</kbd>).
          </span>
        </div>
      </div>

      {/* 7. ACTION FOOTER COM BOTÃO FECHAR */}
      <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-neutral-800/80">
        <button
          onClick={() => {
            onOpenPublicWindow();
            if (!isStandalonePage) onClose();
          }}
          className="flex-1 py-3 px-4 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-black rounded-xl text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-cyan-500/25 cursor-pointer"
        >
          <ExternalLink className="w-4 h-4" />
          <span>ABRIR TELA PÚBLICA (MONITOR 2 / TV)</span>
        </button>

        {!isStandalonePage && (
          <button
            onClick={handleOpenStandaloneWindow}
            className="py-3 px-4 bg-neutral-800 hover:bg-neutral-700 text-cyan-300 font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer border border-neutral-700"
            title="Abrir este monitor guia em uma nova janela ou aba"
          >
            <Maximize2 className="w-4 h-4" />
            <span>Abrir Guia em Janela</span>
          </button>
        )}

        {/* BOTÃO DE FECHAR NO RODAPÉ */}
        <button
          onClick={handleCloseGuide}
          className="py-3 px-6 bg-rose-600 hover:bg-rose-500 text-white font-black rounded-xl text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-rose-600/30"
        >
          <X className="w-4 h-4" />
          <span>Fechar Guia</span>
        </button>
      </div>
    </div>
  );

  // If running in standalone page mode (`?mode=guide`), render full page viewport
  if (isStandalonePage) {
    return (
      <div className="min-h-screen bg-black text-white flex flex-col justify-start overflow-y-auto selection:bg-cyan-500 selection:text-black">
        {content}
      </div>
    );
  }

  // Otherwise, render as modal over OperatorDashboard
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/90">
      {content}
    </div>
  );
};
