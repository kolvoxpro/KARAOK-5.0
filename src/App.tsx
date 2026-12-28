import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { api } from './services/api';
import { audioEngine } from './services/audioEngine';
import { cloudSync } from './services/cloudSync';
import { safeStorage } from './utils/storage';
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
  SupportTicket
} from './types';
import { INITIAL_SONGS } from './data/initialCatalog';
import { PublicScreen } from './components/PublicScreen';
import { MobileGuestView } from './components/MobileGuestView';

const LandingPage = lazy(() => import('./components/LandingPage').then((m) => ({ default: m.LandingPage })));
const OperatorDashboard = lazy(() => import('./components/OperatorDashboard').then((m) => ({ default: m.OperatorDashboard })));
const AuthModal = lazy(() => import('./components/AuthModal').then((m) => ({ default: m.AuthModal })));
const CheckoutModal = lazy(() => import('./components/CheckoutModal').then((m) => ({ default: m.CheckoutModal })));
const QrCodeModal = lazy(() => import('./components/QrCodeModal').then((m) => ({ default: m.QrCodeModal })));
const DualMonitorGuide = lazy(() => import('./components/DualMonitorGuide').then((m) => ({ default: m.DualMonitorGuide })));
const PhotoCaptureModal = lazy(() => import('./components/PhotoCaptureModal').then((m) => ({ default: m.PhotoCaptureModal })));
const ScoreModal = lazy(() => import('./components/ScoreModal').then((m) => ({ default: m.ScoreModal })));

// Cross-tab broadcast channel for instantaneous real-time sync across monitors & devices
let syncChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    syncChannel = new BroadcastChannel('karaoke50_channel');
  }
} catch {}

export default function App() {
  // Navigation / View state
  const [currentView, setCurrentView] = useState<'landing' | 'operator' | 'public' | 'mobile'>(() => {
    if (typeof window === 'undefined') return 'landing';
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    if (mode === 'mobile' || mode === 'convidado' || mode === 'guest') return 'mobile';
    if (mode === 'public' || mode === 'publico' || mode === 'plateia') {
      const wantsTv = params.get('tv') === '1' || params.get('screen') === '1';
      return wantsTv ? 'public' : 'mobile';
    }
    if (mode === 'operator' || mode === 'admin') return 'operator';
    if (mode === 'landing') return 'landing';
    if (isMobileDevice) return 'mobile';
    return 'landing';
  });

  // Modals state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<CommercialPlan | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [dualMonitorGuideOpen, setDualMonitorGuideOpen] = useState(false);
  const [photoCaptureOpen, setPhotoCaptureOpen] = useState(false);
  const [scoreModalOpen, setScoreModalOpen] = useState(false);

  // Core Data
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [event, setEvent] = useState<KaraokeEvent | null>(null);
  const [songs, setSongs] = useState<Song[]>(INITIAL_SONGS);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [reactions, setReactions] = useState<LiveReaction[]>([]);
  const [reactionCounts, setReactionCounts] = useState<ReactionCounts>({
    fire: 0,
    applause: 0,
    heart: 0,
    laugh: 0,
    mic: 0,
    star: 0,
    rocket: 0,
    total: 0
  });
  const [scores, setScores] = useState<ScoreRecord[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [settings, setSettings] = useState<SystemSettings>({
    establishmentName: 'KARAOKÊ SHOW BAR',
    neonTheme: 'cyan',
    backgroundStyle: 'abstract',
    scoringMode: 'auto',
    photoCaptureEnabled: true,
    photoCountdownSeconds: 5,
    autoDjEnabled: false, // Explicitly disabled: only songs placed by audience/operator are queued
    intermissionSeconds: 20,
    countdownSeconds: 20,
    publicScreenWatermark: true,
    shortcuts: {
      playPause: 'Space',
      next: 'Enter',
      stop: 'Escape',
      volumeUp: 'ArrowUp',
      volumeDown: 'ArrowDown',
      pitchUp: 'PageUp',
      pitchDown: 'PageDown'
    }
  });
  const [plans, setPlans] = useState<CommercialPlan[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [crowdAverageScore, setCrowdAverageScore] = useState<number>(0);

  // Player & Performance State
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [duration, setDuration] = useState(210);
  const [pitchShift, setPitchShift] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isIntermission, setIsIntermission] = useState(false);
  const [intermissionCountdown, setIntermissionCountdown] = useState(20);
  const [showingScore, setShowingScore] = useState(false);
  const [lastScoreData, setLastScoreData] = useState<{
    singerName: string;
    songTitle: string;
    finalScore: number;
    vocalScore: number;
    energyScore: number;
    crowdScore: number;
    reactions: number;
  } | null>(null);

  const playbackTimerRef = useRef<any>(null);
  const countdownTimerRef = useRef<any>(null);
  const seenReactionIdsRef = useRef<Set<string>>(new Set());
  const seenVoteIdsRef = useRef<Set<string>>(new Set());
  const recentlyRemovedIdsRef = useRef<Set<string>>(new Set());
  const isTransitioningRef = useRef<boolean>(false);
  const lastActiveQueueItemIdRef = useRef<string | null>(null);
  const hasEverStartedRef = useRef<string | null>(null);
  const broadcastPlaybackStateRef = useRef<() => void>(() => {});
  const publicWindowRef = useRef<Window | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const isIntermissionRef = useRef<boolean>(false);
  const currentQueueItemIdRef = useRef<string | null>(null);
  const currentViewRef = useRef<typeof currentView>(currentView);

  isPlayingRef.current = isPlaying;
  isIntermissionRef.current = isIntermission;
  currentViewRef.current = currentView;

  const mergeQueuePreservingActive = (prev: QueueItem[], incoming: QueueItem[], explicitActiveId?: string | null): QueueItem[] => {
    if (!Array.isArray(incoming)) return prev;
    const deduped = incoming.filter(
      (item, idx, arr) =>
        item &&
        item.id &&
        !recentlyRemovedIdsRef.current.has(item.id) &&
        arr.findIndex((x) => x.id === item.id) === idx
    );

    const candidateActiveId =
      explicitActiveId !== undefined
        ? explicitActiveId
        : currentQueueItemIdRef.current;
    const hasLockedActive =
      Boolean(candidateActiveId) &&
      !recentlyRemovedIdsRef.current.has(candidateActiveId!) &&
      (explicitActiveId !== undefined ||
        prev.some((q) => q.id === candidateActiveId) ||
        isPlayingRef.current ||
        isIntermissionRef.current ||
        countdownTimerRef.current !== null);

    let normalized = deduped;

    if (hasLockedActive && candidateActiveId) {
      const existsInIncoming = normalized.some((q) => q.id === candidateActiveId);
      if (!existsInIncoming) {
        const prevActive = prev.find((q) => q.id === candidateActiveId);
        if (prevActive) {
          normalized = [{ ...prevActive, status: prevActive.status === 'finished' ? 'finished' : 'playing' as const }, ...normalized];
        }
      }
      normalized = normalized.map((q) =>
        q.id === candidateActiveId
          ? { ...q, status: 'playing' as const }
          : q.status === 'playing'
          ? { ...q, status: 'waiting' as const }
          : q
      );
    } else {
      // Ensure at most one song carries status === 'playing'
      let sawPlaying = false;
      normalized = normalized.map((q) => {
        if (q.status === 'playing') {
          if (!sawPlaying) {
            sawPlaying = true;
            return q;
          }
          return { ...q, status: 'waiting' as const };
        }
        return q;
      });
    }

    if (
      prev.length === normalized.length &&
      normalized.every((item, idx) => prev[idx]?.id === item.id && prev[idx]?.status === item.status)
    ) {
      return prev;
    }
    return normalized;
  };

  // Command handlers refs for cross-window / monitor guide synchronization
  const skipIntermissionRef = useRef<() => void>(() => {});
  const startCountdownRef = useRef<(item?: QueueItem | null) => void>(() => {});
  const playRef = useRef<() => void>(() => {});
  const pauseRef = useRef<() => void>(() => {});
  const stopRef = useRef<() => void>(() => {});
  const nextRef = useRef<() => void>(() => {});
  const previousRef = useRef<() => void>(() => {});
  const pitchChangeRef = useRef<(p: number) => void>(() => {});
  const seekRef = useRef<(t: number) => void>(() => {});
  const volumeChangeRef = useRef<(v: number) => void>(() => {});
  const playItemRef = useRef<(item: QueueItem) => void>(() => {});
  const reactionRef = useRef<(type: string, senderName?: string) => void>(() => {});
  const handleSongEndedRef = useRef<() => void>(() => {});

  const [isSecondMonitorOpen, setIsSecondMonitorOpen] = useState<boolean>(() => {
    try {
      const raw = safeStorage.getItem('karaoke50_public_screen_active');
      return !!(raw && Date.now() - Number(raw) < 4000);
    } catch {
      return false;
    }
  });

  // 1. Detect query params on mount (e.g. ?mode=public or ?mode=mobile)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const isMobileDevice = typeof window !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    if (mode === 'mobile' || mode === 'convidado' || mode === 'guest') {
      setCurrentView('mobile');
    } else if (mode === 'public' || mode === 'publico' || mode === 'plateia') {
      const wantsTv = params.get('tv') === '1' || params.get('screen') === '1';
      if (!wantsTv) {
        setCurrentView('mobile');
      } else {
        setCurrentView('public');
        setIsIntermission(false);
        setIntermissionCountdown(0);
        setIsPlaying(false);
        setPlaybackTime(0);

        try {
          const cached = safeStorage.getItem('karaoke50_playback_sync');
          if (cached) {
            const parsed = JSON.parse(cached);
            const hasActiveQueue = Array.isArray(parsed.queue) && parsed.queue.length > 0;
            if (hasActiveQueue && Date.now() - (parsed.timestamp || 0) < 60000) {
              setQueue((prev) => mergeQueuePreservingActive(prev, parsed.queue));
              if (parsed.isPlaying && parsed.currentTime > 5 && !parsed.isIntermission) {
                setIsPlaying(true);
                setPlaybackTime(parsed.currentTime);
                setIsIntermission(false);
              }
            }
          }
        } catch {}

        if (syncChannel) {
          try {
            syncChannel.postMessage({ type: 'REQUEST_PLAYBACK_STATE' });
          } catch {}
        }
        cloudSync.publish('REQUEST_PLAYBACK_STATE', {});
      }
    } else if (mode === 'guide' || mode === 'guia' || window.location.pathname === '/guia') {
      setCurrentView('operator');
      setDualMonitorGuideOpen(true);
    } else if (mode === 'operator' || mode === 'admin') {
      setCurrentView('operator');
    } else if (mode === 'landing') {
      setCurrentView('landing');
    } else if (isMobileDevice) {
      setCurrentView('mobile');
    }

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    setIsOnline(navigator.onLine);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // 2. Fetch initial data from server or local offline fallback
  useEffect(() => {
    const loadData = async () => {
      try {
        // Fast path for mobile QR-code guests: only load the 3 tiny payloads needed to participate
        if (currentView === 'mobile') {
          const [eventRes, queueRes, settingsRes] = await Promise.all([
            api.getActiveEvent(),
            api.getQueue(),
            api.getSettings()
          ]);
          if (eventRes) {
            setEvent(eventRes);
            if (eventRes.sessionCode) {
              cloudSync.setSession(eventRes.sessionCode);
            }
          }
          if (queueRes) setQueue((prev) => mergeQueuePreservingActive(prev, queueRes));
          if (settingsRes) setSettings({ ...settingsRes, autoDjEnabled: false });
          return;
        }

        const [
          userRes,
          eventRes,
          songsRes,
          queueRes,
          reactionsRes,
          scoresRes,
          playlistsRes,
          settingsRes,
          plansRes,
          ticketsRes,
          logsRes,
          statsRes
        ] = await Promise.all([
          api.getCurrentUser(),
          api.getActiveEvent(),
          api.getSongs(),
          api.getQueue(),
          api.getReactions(),
          api.getScores(),
          api.getPlaylists(),
          api.getSettings(),
          api.getPlans(),
          api.getTickets(),
          api.getLogs(),
          api.getStats()
        ]);

        if (userRes) setCurrentUser(userRes);
        if (eventRes) {
          setEvent(eventRes);
          if (eventRes.sessionCode) {
            cloudSync.setSession(eventRes.sessionCode);
          }
        }
        if (songsRes && songsRes.length > 0) setSongs(songsRes);
        if (queueRes) {
          setQueue((prev) => mergeQueuePreservingActive(prev, queueRes));
          // Do not hijack an active/playing song with a boot countdown
          const isPublicMode = new URLSearchParams(window.location.search).get('mode') === 'public';
          if (isPublicMode && queueRes.length > 0 && !isPlayingRef.current && !hasEverStartedRef.current && !isIntermissionRef.current) {
            const alreadyPlaying = queueRes.some((q: QueueItem) => q.status === 'playing');
            const active = queueRes.find((q: QueueItem) => q.status === 'waiting') || queueRes[0];
            if (!alreadyPlaying && active && countdownTimerRef.current === null && playbackTime <= 2) {
              startSongWithCountdown(active, queueRes);
            }
          }
        }
        if (reactionsRes) {
          setReactions(reactionsRes.recent);
          setReactionCounts(reactionsRes.counts);
          reactionsRes.recent.forEach((r) => seenReactionIdsRef.current.add(r.id));
        }
        if (scoresRes) setScores(scoresRes);
        if (playlistsRes) setPlaylists(playlistsRes);
        if (settingsRes) setSettings({ ...settingsRes, autoDjEnabled: false });
        if (plansRes) setPlans(plansRes);
        if (ticketsRes) setTickets(ticketsRes);
        if (logsRes) setLogs(logsRes);
        if (statsRes) setStats(statsRes);
      } catch (err) {
        console.warn('Initial data loaded with local fallback:', err);
      }
    };

    loadData();
  }, [currentView === 'mobile']);

  // 3. Robust Real-time sync: SSE + BroadcastChannel + window Storage event + 600ms polling fallback
  useEffect(() => {
    // A. BroadcastChannel cross-tab message handler
    if (syncChannel) {
      syncChannel.onmessage = (e) => {
        const { type, data } = e.data || {};
        if (type === 'REACTION_ADDED') {
          handleIncomingReaction(data.reaction, data.counts);
        } else if (type === 'CROWD_VOTE_ADDED') {
          if (data) {
            handleIncomingCrowdVote(data.vote, data.averageScore);
          }
        } else if (type === 'CROWD_VOTES_CLEARED') {
          seenVoteIdsRef.current.clear();
          setCrowdAverageScore(0);
        } else if (type === 'SONG_STARTED') {
          // Automatic playback started for next song! Simultaneous execution on Monitor 2
          seenVoteIdsRef.current.clear();
          setCrowdAverageScore(0);
          setIsIntermission(false);
          setShowingScore(false);
          setIsPlaying(true);
          setPlaybackTime(0);
          if (data?.songId) {
            currentQueueItemIdRef.current = data.songId;
          }
          if (data?.queue && Array.isArray(data.queue)) {
            setQueue((prev) => mergeQueuePreservingActive(prev, data.queue, data.songId || undefined));
          } else if (data?.songId) {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === data.songId
                  ? { ...q, status: 'playing' }
                  : q.status === 'playing'
                  ? { ...q, status: 'waiting' }
                  : q
              )
            );
          }
        } else if (type === 'PLAYBACK_STATE_SYNC' && data) {
          if (data.source === 'mobile') return;
          const incomingId = data.currentQueueItem?.id || data.currentSongId;
          const activeId = currentQueueItemIdRef.current;
          const isConflictingIdleSync =
            Boolean(activeId) &&
            Boolean(incomingId) &&
            incomingId !== activeId &&
            isPlayingRef.current &&
            !data.isPlaying;
          if (!isConflictingIdleSync) {
            if (typeof data.isPlaying === 'boolean') setIsPlaying(data.isPlaying);
            if (typeof data.currentTime === 'number') setPlaybackTime(data.currentTime);
            if (typeof data.duration === 'number') setDuration(data.duration);
            if (typeof data.pitchShift === 'number') {
              setPitchShift(data.pitchShift);
              audioEngine.setPitchShift(data.pitchShift);
            }
            if (typeof data.volume === 'number') {
              setVolume(data.volume);
              audioEngine.setVolume(data.volume);
            }
            if (typeof data.isMuted === 'boolean') setIsMuted(data.isMuted);
            if (!countdownTimerRef.current) {
              if (typeof data.isIntermission === 'boolean') setIsIntermission(data.isIntermission);
              if (typeof data.intermissionCountdown === 'number') setIntermissionCountdown(data.intermissionCountdown);
            }
            if (typeof data.showingScore === 'boolean') setShowingScore(data.showingScore);
            if (data.lastScoreData) setLastScoreData(data.lastScoreData);
          }
          if (Array.isArray(data.queue)) {
            setQueue((prev) => mergeQueuePreservingActive(prev, data.queue));
          } else if (data.currentSongId && !activeId && !isPlayingRef.current) {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === data.currentSongId
                  ? { ...q, status: 'playing' }
                  : q.status === 'playing'
                  ? { ...q, status: 'waiting' }
                  : q
              )
            );
          }
          if (typeof data.crowdAverageScore === 'number') setCrowdAverageScore(data.crowdAverageScore);
          if (data.reactionCounts) setReactionCounts(data.reactionCounts);
        } else if (type === 'REQUEST_PLAYBACK_STATE') {
          if (currentViewRef.current !== 'mobile') {
            broadcastPlaybackStateRef.current?.();
          }
        } else if (type === 'INTERMISSION_STARTED') {
          if (
            currentViewRef.current !== 'mobile' &&
            isPlayingRef.current &&
            currentQueueItemIdRef.current &&
            data?.currentSongId &&
            data.currentSongId !== currentQueueItemIdRef.current
          ) {
            return;
          }
          setIsIntermission(true);
          setIsPlaying(false);
          if (typeof data?.countdown === 'number') setIntermissionCountdown(data.countdown);
          if (data?.lastScoreData) {
            setLastScoreData(data.lastScoreData);
            setShowingScore(true);
          }
          if (data?.currentSongId && !isPlayingRef.current) {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === data.currentSongId
                  ? { ...q, status: 'playing' }
                  : q.status === 'playing'
                  ? { ...q, status: 'waiting' }
                  : q
              )
            );
          }
        } else if (type === 'INTERMISSION_TICK') {
          if (
            currentViewRef.current !== 'mobile' &&
            isPlayingRef.current &&
            currentQueueItemIdRef.current &&
            data?.currentSongId &&
            data.currentSongId !== currentQueueItemIdRef.current
          ) {
            return;
          }
          setIsIntermission(true);
          if (typeof data?.countdown === 'number') setIntermissionCountdown(data.countdown);
          if (data?.currentSongId && !isPlayingRef.current) {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === data.currentSongId
                  ? { ...q, status: 'playing' }
                  : q.status === 'playing'
                  ? { ...q, status: 'waiting' }
                  : q
              )
            );
          }
        } else if (type === 'INTERMISSION_ENDED') {
          setIsIntermission(false);
        } else if (type === 'PITCH_CHANGED' && typeof data?.pitchShift === 'number') {
          setPitchShift(data.pitchShift);
          audioEngine.setPitchShift(data.pitchShift);
        } else if (type === 'REACTIONS_RESET') {
          setReactionCounts(data.counts || { fire: 0, applause: 0, heart: 0, laugh: 0, mic: 0, star: 0, rocket: 0, total: 0 });
          setReactions([]);
        } else if (type === 'QUEUE_UPDATED' && Array.isArray(data)) {
          setQueue((prev) => mergeQueuePreservingActive(prev, data));
        } else if (type === 'SONG_QUEUED' && data?.item) {
          const item = data.item;
          if (recentlyRemovedIdsRef.current.has(item.id)) return;
          setQueue((prev) => {
            if (prev.some((q) => q.id === item.id || (q.songId === item.songId && (q.singerName || '').toLowerCase() === (item.singerName || '').toLowerCase() && q.status !== 'finished'))) {
              return prev;
            }
            const stageBusy =
              prev.length > 0 ||
              isPlayingRef.current ||
              isIntermissionRef.current ||
              Boolean(currentQueueItemIdRef.current) ||
              countdownTimerRef.current !== null;
            const safeItem: QueueItem = {
              ...item,
              status: stageBusy ? 'waiting' : (item.status || 'waiting')
            };
            return [...prev, safeItem];
          });
        } else if (type === 'SCORE_RECORDED') {
          setScores((prev) => [data, ...prev]);
        } else if (type === 'SONG_ENDED') {
          handleSongEndedRef.current();
        } else if (type === 'PUBLIC_SCREEN_HEARTBEAT' || type === 'PUBLIC_SCREEN_OPEN') {
          setIsSecondMonitorOpen(true);
        } else if (type === 'PUBLIC_SCREEN_CLOSED') {
          setIsSecondMonitorOpen(false);
        } else if (type === 'SKIP_INTERMISSION') {
          skipIntermissionRef.current();
        } else if (type === 'START_COUNTDOWN') {
          startCountdownRef.current(data?.item);
        } else if (type === 'PLAY_REQUESTED') {
          playRef.current();
        } else if (type === 'PAUSE_REQUESTED') {
          pauseRef.current();
        } else if (type === 'STOP_REQUESTED') {
          stopRef.current();
        } else if (type === 'NEXT_REQUESTED') {
          nextRef.current();
        } else if (type === 'PREVIOUS_REQUESTED') {
          previousRef.current();
        } else if (type === 'PITCH_CHANGE_REQUESTED') {
          if (typeof data?.pitchShift === 'number') pitchChangeRef.current(data.pitchShift);
        } else if (type === 'SEEK_REQUESTED') {
          if (typeof data?.time === 'number') seekRef.current(data.time);
        } else if (type === 'VOLUME_CHANGE_REQUESTED') {
          if (typeof data?.volume === 'number') volumeChangeRef.current(data.volume);
        } else if (type === 'PLAY_ITEM_REQUESTED') {
          if (data?.item) playItemRef.current(data.item);
        } else if (type === 'REACTION_REQUESTED') {
          if (data?.type) reactionRef.current(data.type, data.senderName || 'Monitor Guia');
        }
      };
    }

    // B. LocalStorage storage event handler
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'karaoke50_live_reaction' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          handleIncomingReaction(parsed.reaction, parsed.counts);
        } catch {}
      } else if (e.key === 'karaoke50_live_crowd_vote' && e.newValue) {
        try {
          const parsedV = JSON.parse(e.newValue);
          handleIncomingCrowdVote(parsedV.vote, parsedV.averageScore);
        } catch {}
      } else if (e.key === 'karaoke50_offline_queue' && e.newValue) {
        try {
          const parsedQ = JSON.parse(e.newValue);
          if (Array.isArray(parsedQ)) {
            setQueue((prev) => mergeQueuePreservingActive(prev, parsedQ));
          }
        } catch {}
      } else if (e.key === 'karaoke50_playback_sync' && e.newValue) {
        try {
          const p = JSON.parse(e.newValue);
          if (!countdownTimerRef.current) {
            if (typeof p.isPlaying === 'boolean') setIsPlaying(p.isPlaying);
            if (typeof p.isIntermission === 'boolean') setIsIntermission(p.isIntermission);
            if (typeof p.intermissionCountdown === 'number') setIntermissionCountdown(p.intermissionCountdown);
            if (typeof p.showingScore === 'boolean') setShowingScore(p.showingScore);
            if (typeof p.currentTime === 'number') setPlaybackTime(p.currentTime);
            if (Array.isArray(p.queue)) setQueue((prev) => mergeQueuePreservingActive(prev, p.queue));
          }
        } catch {}
      } else if (e.key === 'karaoke50_public_screen_active') {
        setIsSecondMonitorOpen(!!e.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);

    // C. Server-Sent Events (SSE)
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource('/api/realtime/stream');
      eventSource.onmessage = (e) => {
        try {
          const payload = JSON.parse(e.data);
          if (payload.type === 'REACTION_ADDED') {
            handleIncomingReaction(payload.data.reaction, payload.data.counts);
          } else if (payload.type === 'CROWD_VOTE_ADDED') {
            if (payload.data) {
              handleIncomingCrowdVote(payload.data.vote, payload.data.averageScore);
            }
          } else if (payload.type === 'CROWD_VOTES_CLEARED') {
            seenVoteIdsRef.current.clear();
            setCrowdAverageScore(0);
          } else if (payload.type === 'REACTIONS_RESET') {
            setReactionCounts(payload.data.counts || { fire: 0, applause: 0, heart: 0, laugh: 0, mic: 0, star: 0, rocket: 0, total: 0 });
            setReactions([]);
          } else if (payload.type === 'QUEUE_UPDATED' && Array.isArray(payload.data)) {
            setQueue((prev) => mergeQueuePreservingActive(prev, payload.data));
          } else if (payload.type === 'SONG_QUEUED' && payload.data?.item) {
            const item = payload.data.item;
            if (recentlyRemovedIdsRef.current.has(item.id)) return;
            setQueue((prev) => {
              if (prev.some((q) => q.id === item.id || (q.songId === item.songId && (q.singerName || '').toLowerCase() === (item.singerName || '').toLowerCase() && q.status !== 'finished'))) {
                return prev;
              }
              const stageBusy =
                prev.length > 0 ||
                isPlayingRef.current ||
                isIntermissionRef.current ||
                Boolean(currentQueueItemIdRef.current) ||
                countdownTimerRef.current !== null;
              return [...prev, { ...item, status: stageBusy ? 'waiting' : (item.status || 'waiting') }];
            });
          } else if (payload.type === 'SCORE_RECORDED') {
            setScores((prev) => [payload.data, ...prev]);
          } else if (payload.type === 'SETTINGS_UPDATED') {
            setSettings(payload.data);
          }
        } catch {}
      };
      eventSource.onerror = () => {};
    } catch {}

    // D. 5s polling fallback for reaction & queue reliability (SSE/MQTT handle instant updates)
    const pollInterval = setInterval(async () => {
      try {
        const [res, crowdRes, qRes] = await Promise.all([
          api.getReactions(0),
          api.getCrowdVotes(),
          api.getQueue()
        ]);
        if (qRes && Array.isArray(qRes)) {
          setQueue((prevQueue) => mergeQueuePreservingActive(prevQueue, qRes));
        }
        // Pontuação acumula de forma contínua sem diminuir e sem sumir (máximo 200 pts)
        if (crowdRes) {
          if (Array.isArray(crowdRes.votes) && crowdRes.votes.length > 0) {
            crowdRes.votes.forEach((v: any) => {
              if (v?.id && !seenVoteIdsRef.current.has(v.id)) {
                handleIncomingCrowdVote(v, crowdRes.averageScore);
              }
            });
          } else if (typeof crowdRes.averageScore === 'number' && crowdRes.averageScore > 0) {
            setCrowdAverageScore((prev) => Math.min(200, Math.max(prev, crowdRes.averageScore)));
          }
        }
        // Reações somam sem limites de forma contínua sem diminuir e sem sumir
        if (res.counts && typeof res.counts.total === 'number' && res.counts.total > 0) {
          setReactionCounts((prev) => {
            const nextTotal = Math.max(prev.total || 0, res.counts.total);
            return {
              ...res.counts,
              total: nextTotal
            };
          });
        }
        if (res.recent && res.recent.length > 0) {
          const brandNew = res.recent.filter((r) => !seenReactionIdsRef.current.has(r.id));
          if (brandNew.length > 0) {
            brandNew.forEach((r) => {
              seenReactionIdsRef.current.add(r.id);
            });
            setReactions((prev) => [...prev.slice(-30), ...brandNew]);
          }
        }
      } catch {}
    }, 5000);

    // Global Cloud Relay handler for real-time mobile sync across separate networks & domains
    const unsubscribeCloud = cloudSync.subscribe((msg) => {
      const { type, data } = msg;
      const isRemote = !msg.senderId || msg.senderId !== cloudSync.getClientId();
      if (type === 'REACTION_ADDED' && data?.reaction) {
        handleIncomingReaction(data.reaction, data.counts);
        // Persist remote mobile reactions into local server DB so TV/rail/polling stay in sync
        if (isRemote && data.reaction.id) {
          api.sendReaction(data.reaction.type, data.reaction.senderName || 'Convidado', data.reaction.id).catch(() => {});
        }
      } else if (type === 'CROWD_VOTE_ADDED' && data) {
        handleIncomingCrowdVote(data.vote, data.averageScore);
        // Persist remote mobile votes into local server DB so TV and final scoring see them
        if (isRemote && data.vote?.id) {
          api.sendCrowdVote(
            data.vote.singerName || 'Cantor Atual',
            data.vote.voterName || 'Convidado',
            Number(data.vote.score) || 10,
            data.vote.voterId || 'mobile',
            data.vote.id
          ).catch(() => {});
        }
      } else if (type === 'CROWD_VOTES_CLEARED') {
        seenVoteIdsRef.current.clear();
        setCrowdAverageScore(0);
      } else if (type === 'SONG_STARTED') {
        seenVoteIdsRef.current.clear();
        setCrowdAverageScore(0);
        setIsIntermission(false);
        setShowingScore(false);
        setIsPlaying(true);
        setPlaybackTime(0);
        if (data?.songId) {
          currentQueueItemIdRef.current = data.songId;
        }
        if (data?.queue && Array.isArray(data.queue)) {
          setQueue((prev) => mergeQueuePreservingActive(prev, data.queue, data.songId || undefined));
        } else if (data?.songId) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === data.songId
                ? { ...q, status: 'playing' }
                : q.status === 'playing'
                ? { ...q, status: 'waiting' }
                : q
            )
          );
        }
      } else if (type === 'PLAYBACK_STATE_SYNC' && data) {
        if (!isRemote || data.source === 'mobile') return;
        const incomingId = data.currentQueueItem?.id || data.currentSongId;
        const activeId = currentQueueItemIdRef.current;
        const isConflictingIdleSync =
          Boolean(activeId) &&
          Boolean(incomingId) &&
          incomingId !== activeId &&
          isPlayingRef.current &&
          !data.isPlaying;
        if (!isConflictingIdleSync) {
          if (typeof data.isPlaying === 'boolean') setIsPlaying(data.isPlaying);
          if (typeof data.currentTime === 'number') setPlaybackTime(data.currentTime);
          if (typeof data.duration === 'number') setDuration(data.duration);
          if (typeof data.pitchShift === 'number') {
            setPitchShift(data.pitchShift);
            audioEngine.setPitchShift(data.pitchShift);
          }
          if (typeof data.volume === 'number') {
            setVolume(data.volume);
            audioEngine.setVolume(data.volume);
          }
          if (typeof data.isMuted === 'boolean') setIsMuted(data.isMuted);
          if (!countdownTimerRef.current) {
            if (typeof data.isIntermission === 'boolean') setIsIntermission(data.isIntermission);
            if (typeof data.intermissionCountdown === 'number') setIntermissionCountdown(data.intermissionCountdown);
          }
          if (typeof data.showingScore === 'boolean') setShowingScore(data.showingScore);
          if (data.lastScoreData) setLastScoreData(data.lastScoreData);
        }
        if (Array.isArray(data.queue)) {
          setQueue((prev) => mergeQueuePreservingActive(prev, data.queue));
        } else if (data.currentSongId && !activeId && !isPlayingRef.current) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === data.currentSongId
                ? { ...q, status: 'playing' }
                : q.status === 'playing'
                ? { ...q, status: 'waiting' }
                : q
            )
          );
        }
        if (typeof data.crowdAverageScore === 'number') setCrowdAverageScore(data.crowdAverageScore);
        if (data.reactionCounts) setReactionCounts(data.reactionCounts);
      } else if (type === 'REQUEST_PLAYBACK_STATE') {
        if (currentViewRef.current !== 'mobile') {
          broadcastPlaybackStateRef.current?.();
        }
      } else if (type === 'PITCH_CHANGED' && typeof data?.pitchShift === 'number') {
        setPitchShift(data.pitchShift);
        audioEngine.setPitchShift(data.pitchShift);
      } else if (type === 'REACTIONS_RESET') {
        setReactionCounts({ fire: 0, applause: 0, heart: 0, laugh: 0, mic: 0, star: 0, rocket: 0, total: 0 });
        setReactions([]);
        seenReactionIdsRef.current.clear();
      } else if (type === 'PUBLIC_SCREEN_HEARTBEAT' || type === 'PUBLIC_SCREEN_OPEN') {
        setIsSecondMonitorOpen(true);
      } else if (type === 'PUBLIC_SCREEN_CLOSED') {
        setIsSecondMonitorOpen(false);
      } else if (type === 'SONG_QUEUED' && data?.item) {
        const item = data.item;
        if (recentlyRemovedIdsRef.current.has(item.id)) return;
        setQueue((prev) => {
          if (prev.some((q) => q.id === item.id || (q.songId === item.songId && (q.singerName || '').toLowerCase() === (item.singerName || '').toLowerCase() && q.status !== 'finished'))) {
            return prev;
          }
          const stageBusy =
            prev.length > 0 ||
            isPlayingRef.current ||
            isIntermissionRef.current ||
            Boolean(currentQueueItemIdRef.current) ||
            countdownTimerRef.current !== null;
          const safeItem: QueueItem = {
            ...item,
            status: stageBusy ? 'waiting' : (item.status || 'waiting')
          };
          return [...prev, safeItem];
        });
        // Only the operator tab mirrors remote cloud additions into its local server DB (deduplicated)
        if (isRemote && currentViewRef.current === 'operator') {
          api.addToQueue(item.songId, item.singerName, item.pitchShift || 0, 'mobile', {
            id: item.id,
            youtubeId: item.youtubeId,
            songTitle: item.songTitle,
            artist: item.artist,
            genre: item.genre,
            duration: item.duration,
            thumbnail: item.thumbnail
          }).catch(() => {});
        }
      } else if (type === 'QUEUE_UPDATED' && Array.isArray(data)) {
        setQueue((prev) => mergeQueuePreservingActive(prev, data));
      } else if (type === 'INTERMISSION_STARTED' || type === 'INTERMISSION_TICK') {
        if (
          currentViewRef.current !== 'mobile' &&
          isPlayingRef.current &&
          currentQueueItemIdRef.current &&
          data?.currentSongId &&
          data.currentSongId !== currentQueueItemIdRef.current
        ) {
          return;
        }
        if (!countdownTimerRef.current) {
          setIsIntermission(true);
          if (typeof data?.countdown === 'number') {
            setIntermissionCountdown(data.countdown);
          }
          if (data?.currentSongId && !isPlayingRef.current) {
            setQueue((prev) => {
              if (prev.some((q) => q.id === data.currentSongId && q.status === 'playing')) return prev;
              return prev.map((q) =>
                q.id === data.currentSongId
                  ? { ...q, status: 'playing' }
                  : q.status === 'playing'
                  ? { ...q, status: 'waiting' }
                  : q
              );
            });
          }
        }
      } else if (type === 'INTERMISSION_ENDED') {
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setIsIntermission(false);
        setIntermissionCountdown(0);
      } else if (type === 'SONG_ENDED') {
        handleSongEndedRef.current();
      } else if (type === 'SKIP_INTERMISSION') {
        skipIntermissionRef.current();
      } else if (type === 'START_COUNTDOWN') {
        startCountdownRef.current(data?.item);
      } else if (type === 'PLAY_REQUESTED') {
        playRef.current();
      } else if (type === 'PAUSE_REQUESTED') {
        pauseRef.current();
      } else if (type === 'STOP_REQUESTED') {
        stopRef.current();
      } else if (type === 'NEXT_REQUESTED') {
        nextRef.current();
      } else if (type === 'PREVIOUS_REQUESTED') {
        previousRef.current();
      } else if (type === 'PITCH_CHANGE_REQUESTED') {
        if (typeof data?.pitchShift === 'number') pitchChangeRef.current(data.pitchShift);
      } else if (type === 'SEEK_REQUESTED') {
        if (typeof data?.time === 'number') seekRef.current(data.time);
      } else if (type === 'VOLUME_CHANGE_REQUESTED') {
        if (typeof data?.volume === 'number') volumeChangeRef.current(data.volume);
      } else if (type === 'PLAY_ITEM_REQUESTED') {
        if (data?.item) playItemRef.current(data.item);
      } else if (type === 'REACTION_REQUESTED') {
        if (data?.type) reactionRef.current(data.type, data.senderName || 'Monitor Guia');
      }
    });

    // Do not auto-replay old cloud messages into the queue on startup;
    // songs only enter the queue when someone explicitly adds them live.

    return () => {
      if (eventSource) eventSource.close();
      window.removeEventListener('storage', handleStorage);
      clearInterval(pollInterval);
      unsubscribeCloud();
    };
  }, []);

  const handleIncomingCrowdVote = (vote?: any, averageScore?: number) => {
    const voteId = vote?.id;
    if (voteId && seenVoteIdsRef.current.has(voteId)) {
      if (typeof averageScore === 'number') {
        setCrowdAverageScore((prev) => Math.min(200, Math.max(prev, averageScore)));
      }
      return;
    }
    if (voteId) {
      seenVoteIdsRef.current.add(voteId);
    }
    setCrowdAverageScore((prev) =>
      Math.min(200, Math.max(prev, averageScore || 0, prev + (vote?.score || 0)))
    );
  };

  const handleIncomingReaction = (reaction: LiveReaction, counts?: ReactionCounts) => {
    if (!reaction) return;
    const isNew = !reaction.id || !seenReactionIdsRef.current.has(reaction.id);
    if (reaction.id && isNew) {
      seenReactionIdsRef.current.add(reaction.id);
      setReactions((prev) => [...prev.slice(-30), reaction]);
    }

    // Reações somam sem limites de forma contínua exclusivamente quando enviado emoji
    if (counts && typeof counts.fire === 'number') {
      setReactionCounts((prev) => {
        const nextTotal = isNew
          ? Math.max((prev.total || 0) + 1, counts.total)
          : Math.max(prev.total || 0, counts.total);
        return { ...counts, total: nextTotal };
      });
    } else if (isNew) {
      setReactionCounts((prev) => {
        const next = { ...prev };
        const k = reaction.type as keyof ReactionCounts;
        if (typeof next[k] === 'number') {
          (next[k] as number) += 1;
        }
        next.total = (next.total || 0) + 1;
        return next;
      });
    }
  };

  // Current playing item in queue
  const currentQueueItem = queue.find((q) => q.status === 'playing') || (queue.length > 0 ? queue[0] : null);
  currentQueueItemIdRef.current = currentQueueItem?.id || null;
  const nextQueueItems = queue.filter((q) => q.id !== currentQueueItem?.id && q.status !== 'finished');

  // Update duration whenever active queue item changes
  useEffect(() => {
    if (currentQueueItem) {
      setDuration(currentQueueItem.duration || 210);
      setPitchShift(currentQueueItem.pitchShift || 0);
    } else {
      setPlaybackTime(0);
      setIsPlaying(false);
    }
  }, [currentQueueItem?.id]);

  // Audio Engine & Playback Timer Loop (NO SYNTHESIZER SOUNDS - Real YouTube playback)
  useEffect(() => {
    if (isPlaying && currentQueueItem) {
      audioEngine.setPitchShift(pitchShift);
      audioEngine.setVolume(isMuted ? 0 : volume);

      clearInterval(playbackTimerRef.current);
      playbackTimerRef.current = setInterval(() => {
        setPlaybackTime((prev) => {
          const next = prev + 1;
          if (next >= duration) {
            clearInterval(playbackTimerRef.current);
            setTimeout(() => handleSongEndedRef.current(), 0);
            return duration;
          }
          return next;
        });
      }, 1000);
    } else {
      clearInterval(playbackTimerRef.current);
    }

    return () => {
      clearInterval(playbackTimerRef.current);
    };
  }, [isPlaying, duration, pitchShift, volume, isMuted, currentQueueItem?.id]);

  // Cross-Tab Playback Synchronization for Monitor 2 (Telão / Guia Público)
  const broadcastPlaybackState = (customState?: Partial<{
    isPlaying: boolean;
    currentTime: number;
    currentSongId: string;
    isIntermission: boolean;
    intermissionCountdown: number;
    showingScore: boolean;
    queue: QueueItem[];
    currentQueueItem?: QueueItem | null;
  }>) => {
    if (currentViewRef.current === 'mobile') return;
    const activeQueueItem = customState?.currentQueueItem !== undefined ? customState.currentQueueItem : currentQueueItem;
    const stateData = {
      source: currentViewRef.current,
      isPlaying: customState?.isPlaying !== undefined ? customState.isPlaying : isPlaying,
      currentTime: customState?.currentTime !== undefined ? customState.currentTime : playbackTime,
      currentSongId: customState?.currentSongId || activeQueueItem?.id,
      currentQueueItem: activeQueueItem,
      duration: duration,
      pitchShift: pitchShift,
      volume: volume,
      isMuted: isMuted,
      isIntermission: customState?.isIntermission !== undefined ? customState.isIntermission : isIntermission,
      intermissionCountdown: customState?.intermissionCountdown !== undefined ? customState.intermissionCountdown : intermissionCountdown,
      showingScore: customState?.showingScore !== undefined ? customState.showingScore : showingScore,
      queue: customState?.queue || queue,
      reactionCounts: reactionCounts,
      crowdAverageScore: crowdAverageScore,
      lastScoreData: lastScoreData,
      timestamp: Date.now()
    };

    if (syncChannel) {
      try {
        syncChannel.postMessage({ type: 'PLAYBACK_STATE_SYNC', data: stateData });
      } catch {}
    }

    cloudSync.publish('PLAYBACK_STATE_SYNC', stateData);

    try {
      safeStorage.setItem('karaoke50_playback_sync', JSON.stringify(stateData));
    } catch {}
  };

  useEffect(() => {
    broadcastPlaybackStateRef.current = () => broadcastPlaybackState();
  });

  // Start any song with the synchronized countdown across all monitors (Monitor 1 & Monitor 2 / Telão)
  const startSongWithCountdown = (targetItem: QueueItem, currentQueueState?: QueueItem[], keepScoreShowing: boolean = false) => {
    if (!targetItem) return;

    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }

    const baseQueue = currentQueueState || queue;
    currentQueueItemIdRef.current = targetItem.id;
    const updatedQueue = baseQueue.map((item) =>
      item.id === targetItem.id
        ? { ...item, status: 'playing' as const }
        : item.status === 'playing'
        ? { ...item, status: 'waiting' as const }
        : item
    );
    setQueue(updatedQueue);
    api.updateQueueItem(targetItem.id, { status: 'playing' }).catch(() => {});
    if (syncChannel) {
      syncChannel.postMessage({ type: 'QUEUE_UPDATED', data: updatedQueue });
    }
    cloudSync.publish('QUEUE_UPDATED', updatedQueue);

    const initialCountdown = Math.max(3, Number(settings.countdownSeconds ?? settings.intermissionSeconds ?? 20) || 20);

    setPlaybackTime(0);
    setDuration(targetItem.duration || 210);
    setPitchShift(targetItem.pitchShift || 0);
    setIsPlaying(false);
    setIsIntermission(true);
    setIntermissionCountdown(initialCountdown);
    setShowingScore(keepScoreShowing);
    isTransitioningRef.current = false;

    const intermissionData = {
      countdown: initialCountdown,
      nextSinger: targetItem.singerName,
      nextSong: targetItem.songTitle,
      currentSongId: targetItem.id
    };

    if (syncChannel) {
      syncChannel.postMessage({ type: 'INTERMISSION_STARTED', data: intermissionData });
    }
    cloudSync.publish('INTERMISSION_STARTED', intermissionData);

    broadcastPlaybackState({
      isPlaying: false,
      currentTime: 0,
      currentSongId: targetItem.id,
      isIntermission: true,
      intermissionCountdown: initialCountdown,
      showingScore: keepScoreShowing,
      queue: updatedQueue
    });

    let counter = initialCountdown;
    countdownTimerRef.current = setInterval(() => {
      counter -= 1;
      const currentCount = Math.max(0, counter);
      setIntermissionCountdown(currentCount);

      const tickData = {
        countdown: currentCount,
        nextSinger: targetItem.singerName,
        nextSong: targetItem.songTitle,
        currentSongId: targetItem.id
      };

      if (syncChannel) {
        syncChannel.postMessage({ type: 'INTERMISSION_TICK', data: tickData });
      }
      cloudSync.publish('INTERMISSION_TICK', tickData);

      broadcastPlaybackState({
        isPlaying: false,
        currentTime: 0,
        currentSongId: targetItem.id,
        isIntermission: counter > 0,
        intermissionCountdown: currentCount,
        showingScore: keepScoreShowing,
        queue: updatedQueue
      });

      if (counter <= 0) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setIsIntermission(false);
        setIntermissionCountdown(0);
        setShowingScore(false);

        if (syncChannel) {
          syncChannel.postMessage({ type: 'INTERMISSION_ENDED' });
        }
        cloudSync.publish('INTERMISSION_ENDED', {});

        setPlaybackTime(0);
        setDuration(targetItem.duration || 210);
        setIsPlaying(true);
        isTransitioningRef.current = false;
        hasEverStartedRef.current = targetItem.id;

        const zeroCounts = { fire: 0, applause: 0, heart: 0, laugh: 0, mic: 0, star: 0, rocket: 0, total: 0 };
        setReactionCounts(zeroCounts);
        setReactions([]);
        setCrowdAverageScore(0);
        seenReactionIdsRef.current.clear();
        seenVoteIdsRef.current.clear();
        api.resetReactions().catch(() => {});
        api.resetCrowdVotes().catch(() => {});

        const songStartedPayload = {
          songId: targetItem.id,
          singerName: targetItem.singerName,
          songTitle: targetItem.songTitle,
          youtubeId: targetItem.youtubeId,
          isPlaying: true,
          queue: updatedQueue
        };

        if (syncChannel) {
          syncChannel.postMessage({ type: 'SONG_STARTED', data: songStartedPayload });
          syncChannel.postMessage({ type: 'REACTIONS_RESET', data: { counts: zeroCounts } });
          syncChannel.postMessage({ type: 'CROWD_VOTES_CLEARED' });
        }

        cloudSync.publish('SONG_STARTED', songStartedPayload);
        cloudSync.publish('REACTIONS_RESET', { counts: zeroCounts });
        cloudSync.publish('CROWD_VOTES_CLEARED', {});

        broadcastPlaybackState({
          isPlaying: true,
          currentTime: 0,
          currentSongId: targetItem.id,
          isIntermission: false,
          intermissionCountdown: 0,
          showingScore: false,
          queue: updatedQueue
        });
      }
    }, 1000);
  };

  // ADVANCE DIRECTLY TO THE NEXT SINGER IN THE KARAOKE LIST (NO LOOPING, NO RANDOM SONGS)
  const handleSongEnded = () => {
    if (isTransitioningRef.current) return;
    isTransitioningRef.current = true;
    hasEverStartedRef.current = null;

    setIsPlaying(false);

    if (currentQueueItem) {
      // 1. Calculate Real Score: Microphone Vocal (50%) + Soundboard Energy (25%) + Crowd Votes (25%)
      const vocalMetrics = audioEngine.getVocalMetrics();
      const micIsOn = audioEngine.isMicrophoneActive();
      const vocalScore =
        micIsOn || vocalMetrics.totalSingingSeconds > 0
          ? vocalMetrics.vocalScore
          : Math.floor(86 + Math.random() * 8);

      const energyScore =
        micIsOn || vocalMetrics.totalSingingSeconds > 0
          ? vocalMetrics.energyScore
          : Math.floor(88 + Math.random() * 8);

      // Async fetch crowd votes and compute final score
      (async () => {
        let crowdScore = micIsOn ? 0 : 90;
        try {
          const crowdData = await api.getCrowdVotes();
          if (crowdData?.totalVotes > 0) {
            crowdScore = crowdData.averageScore;
          } else if (!micIsOn) {
            const reactionBonus = Math.min(10, Math.floor(reactionCounts.total / 4));
            crowdScore = 88 + reactionBonus;
          } else if (reactionCounts.total > 0) {
            crowdScore = Math.min(100, reactionCounts.total * 4);
          }
        } catch {}

        // Combined score formula: 50% Vocal (Microphone) + 25% Energy + 25% Crowd Help
        const rawCombined = Math.round(vocalScore * 0.5 + energyScore * 0.25 + crowdScore * 0.25);
        const finalScore = micIsOn
          ? Math.min(100, Math.max(0, rawCombined))
          : Math.min(100, Math.max(50, rawCombined));

        const scorePayload = {
          singerName: currentQueueItem.singerName,
          songTitle: currentQueueItem.songTitle,
          finalScore,
          vocalScore,
          energyScore,
          crowdScore,
          reactions: reactionCounts.total
        };

        setLastScoreData(scorePayload);
        setShowingScore(true);

        // Save score to database
        api.saveScore({
          songTitle: currentQueueItem.songTitle,
          artist: currentQueueItem.artist,
          singerName: currentQueueItem.singerName,
          finalScore,
          vocalScore,
          energyScore,
          crowdScore,
          totalReactions: reactionCounts.total,
          mode: 'microphone'
        }).then((savedScore) => {
          setScores((prev) => [savedScore, ...prev]);
          if (syncChannel) {
            syncChannel.postMessage({ type: 'SCORE_RECORDED', data: savedScore });
          }
        }).catch(() => {});

        // Reset vocal performance metrics for next singer
        audioEngine.resetVocalPerformance();
      })();

      // Identify next song in the queue
      recentlyRemovedIdsRef.current.add(currentQueueItem.id);
      const remainingQueue = queue.filter((q) => q.id !== currentQueueItem.id);
      currentQueueItemIdRef.current = remainingQueue[0]?.id || null;

      // Remove the finished song immediately from queue
      api.removeFromQueue(currentQueueItem.id);
      setQueue(remainingQueue);

      if (syncChannel) {
        syncChannel.postMessage({ type: 'QUEUE_UPDATED', data: remainingQueue });
      }
      cloudSync.publish('QUEUE_UPDATED', remainingQueue);

      if (remainingQueue.length > 0) {
        // Display the Configured Countdown on TV & Screen immediately as requested!
        startSongWithCountdown(remainingQueue[0], remainingQueue, false);
      } else {
        // Queue is now empty! Standby mode waiting for audience to queue songs.
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setIsIntermission(false);
        setIsPlaying(false);
        setPlaybackTime(0);
        isTransitioningRef.current = false;

        // Reset reactions and crowd score when song ends
        const zeroCounts = { fire: 0, applause: 0, heart: 0, laugh: 0, mic: 0, star: 0, rocket: 0, total: 0 };
        setReactionCounts(zeroCounts);
        setReactions([]);
        setCrowdAverageScore(0);
        seenReactionIdsRef.current.clear();
        seenVoteIdsRef.current.clear();
        api.resetReactions().catch(() => {});
        api.resetCrowdVotes().catch(() => {});
        if (syncChannel) {
          syncChannel.postMessage({ type: 'REACTIONS_RESET', data: { counts: zeroCounts } });
          syncChannel.postMessage({ type: 'CROWD_VOTES_CLEARED' });
        }
        cloudSync.publish('REACTIONS_RESET', { counts: zeroCounts });
        cloudSync.publish('CROWD_VOTES_CLEARED', {});
        broadcastPlaybackState({
          isPlaying: false,
          currentTime: 0,
          isIntermission: false,
          intermissionCountdown: 0,
          showingScore: false,
          queue: []
        });
      }
    } else {
      isTransitioningRef.current = false;
    }
  };

  const handleSkipIntermission = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setIsIntermission(false);
    setIntermissionCountdown(0);
    setShowingScore(false);
    if (syncChannel) {
      syncChannel.postMessage({ type: 'INTERMISSION_ENDED' });
    }
    cloudSync.publish('INTERMISSION_ENDED', {});

    if (queue.length > 0) {
      const nextSingerItem = queue.find((q) => q.status === 'playing') || queue.find((q) => q.status !== 'finished') || queue[0];
      currentQueueItemIdRef.current = nextSingerItem.id;
      api.updateQueueItem(nextSingerItem.id, { status: 'playing' });
      const updatedQueue = queue.map((item) =>
        item.id === nextSingerItem.id ? { ...item, status: 'playing' as const } : item
      );
      setQueue(updatedQueue);
      if (syncChannel) {
        syncChannel.postMessage({ type: 'QUEUE_UPDATED', data: updatedQueue });
      }
      cloudSync.publish('QUEUE_UPDATED', updatedQueue);

      setPlaybackTime(0);
      setDuration(nextSingerItem.duration || 210);
      setIsPlaying(true);
      isTransitioningRef.current = false;
      hasEverStartedRef.current = nextSingerItem.id;

      const zeroCounts = { fire: 0, applause: 0, heart: 0, laugh: 0, mic: 0, star: 0, rocket: 0, total: 0 };
      setReactionCounts(zeroCounts);
      setReactions([]);
      setCrowdAverageScore(0);
      seenReactionIdsRef.current.clear();
      seenVoteIdsRef.current.clear();
      api.resetReactions().catch(() => {});
      api.resetCrowdVotes().catch(() => {});

      const songStartedPayload = {
        songId: nextSingerItem.id,
        singerName: nextSingerItem.singerName,
        songTitle: nextSingerItem.songTitle,
        youtubeId: nextSingerItem.youtubeId,
        isPlaying: true,
        queue: updatedQueue
      };

      if (syncChannel) {
        syncChannel.postMessage({ type: 'SONG_STARTED', data: songStartedPayload });
        syncChannel.postMessage({ type: 'REACTIONS_RESET', data: { counts: zeroCounts } });
        syncChannel.postMessage({ type: 'CROWD_VOTES_CLEARED' });
      }

      cloudSync.publish('SONG_STARTED', songStartedPayload);
      cloudSync.publish('REACTIONS_RESET', { counts: zeroCounts });
      cloudSync.publish('CROWD_VOTES_CLEARED', {});

      broadcastPlaybackState({
        isPlaying: true,
        currentTime: 0,
        currentSongId: nextSingerItem.id,
        isIntermission: false,
        intermissionCountdown: 0,
        showingScore: false,
        queue: updatedQueue
      });
    }
  };

  const handleNextSinger = () => {
    handleSongEnded();
  };

  // Player controls
  const handlePlay = () => {
    if (isPlaying) return;
    if (isIntermission) return;

    const targetItem = currentQueueItem || queue.find((q) => q.status !== 'finished') || (queue.length > 0 ? queue[0] : null);
    if (!targetItem) return;

    // Only resume without countdown if THIS song was already actively playing and was paused in the middle
    if (targetItem.status === 'playing' && playbackTime > 0 && hasEverStartedRef.current === targetItem.id) {
      setIsPlaying(true);
      broadcastPlaybackState({ isPlaying: true });
      return;
    }

    // Starting any song / playback (including the first one!): start with the synchronized countdown across monitors!
    startSongWithCountdown(targetItem);
  };

  const handlePlayItem = (item: QueueItem) => {
    startSongWithCountdown(item);
  };

  const handlePause = () => {
    setIsPlaying(false);
    broadcastPlaybackState({ isPlaying: false });
  };

  const handleStop = () => {
    setIsPlaying(false);
    setPlaybackTime(0);
    hasEverStartedRef.current = null;
    broadcastPlaybackState({ isPlaying: false, currentTime: 0 });
  };

  const handleNext = () => {
    handleSongEnded();
  };

  const handlePrevious = () => {
    setPlaybackTime(0);
    broadcastPlaybackState({ currentTime: 0 });
  };

  const handlePitchChange = (p: number) => {
    setPitchShift(p);
    audioEngine.setPitchShift(p);
    if (currentQueueItem) {
      api.updateQueueItem(currentQueueItem.id, { pitchShift: p });
    }
    if (syncChannel) {
      syncChannel.postMessage({ type: 'PITCH_CHANGED', data: { pitchShift: p } });
    }
    cloudSync.publish('PITCH_CHANGED', { pitchShift: p });
  };

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    setIsMuted(false);
    audioEngine.setVolume(v);
  };

  const handleToggleMute = () => {
    setIsMuted(!isMuted);
    audioEngine.setVolume(!isMuted ? 0 : volume);
  };

  const handleSeek = (time: number) => {
    setPlaybackTime(time);
    broadcastPlaybackState({ currentTime: time });
  };

  // Send a reaction directly from operator or guest
  const handleSendReaction = async (type: string, sender = 'Operador') => {
    try {
      const res = await api.sendReaction(type, sender);
      if (res && res.reaction) {
        handleIncomingReaction(res.reaction, res.counts);
        if (syncChannel) {
          syncChannel.postMessage({ type: 'REACTION_ADDED', data: res });
        }
        cloudSync.publish('REACTION_ADDED', res);
        try {
          localStorage.setItem('karaoke50_live_reaction', JSON.stringify(res));
        } catch {}
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Queue actions
  const handleAddToQueue = async (song: Song, singerName: string, pitch = 0) => {
    const item = await api.addToQueue(song.id, singerName, pitch, 'operator', {
      youtubeId: song.youtubeId,
      songTitle: song.title,
      artist: song.artist,
      genre: song.genre,
      duration: song.duration,
      thumbnail: song.thumbnail
    });
    const stageBusy =
      queue.length > 0 ||
      isPlayingRef.current ||
      isIntermissionRef.current ||
      Boolean(currentQueueItemIdRef.current) ||
      countdownTimerRef.current !== null;
    const safeItem: QueueItem = {
      ...item,
      status: stageBusy ? 'waiting' : (item.status || 'waiting')
    };
    setQueue((prev) => {
      if (prev.some((q) => q.id === safeItem.id)) return prev;
      const busyNow =
        prev.length > 0 ||
        isPlayingRef.current ||
        isIntermissionRef.current ||
        Boolean(currentQueueItemIdRef.current) ||
        countdownTimerRef.current !== null;
      return [...prev, { ...safeItem, status: busyNow ? 'waiting' : (safeItem.status || 'waiting') }];
    });
    cloudSync.publish('SONG_QUEUED', { item: safeItem });
  };

  const handleRemoveFromQueue = async (id: string) => {
    recentlyRemovedIdsRef.current.add(id);
    if (currentQueueItemIdRef.current === id) {
      currentQueueItemIdRef.current = null;
    }
    const updated = await api.removeFromQueue(id);
    setQueue(updated);
    if (syncChannel) {
      syncChannel.postMessage({ type: 'QUEUE_UPDATED', data: updated });
    }
    cloudSync.publish('QUEUE_UPDATED', updated);
  };

  const handleUpdateQueueItem = async (id: string, updates: Partial<QueueItem>) => {
    await api.updateQueueItem(id, updates);
    setQueue((prev) => {
      const nextQ = prev.map((q) => {
        if (q.id === id) {
          return { ...q, ...updates };
        }
        if (updates.status === 'playing' && q.status === 'playing') {
          return { ...q, status: 'waiting' as const };
        }
        return q;
      });
      if (syncChannel) {
        syncChannel.postMessage({ type: 'QUEUE_UPDATED', data: nextQ });
      }
      cloudSync.publish('QUEUE_UPDATED', nextQ);
      return nextQ;
    });
  };

  const handleSaveSettings = async (newSettings: Partial<SystemSettings>) => {
    const updated = await api.updateSettings(newSettings);
    setSettings(updated);
  };

  const handleUpdatePlan = async (id: string, updates: Partial<CommercialPlan>) => {
    const res = await fetch(`/api/plans/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    if (res.ok) {
      const data = await res.json();
      setPlans((prev) => prev.map((p) => (p.id === id ? data.plan : p)));
    }
  };

  const handleSubmitTicket = async (ticketData: Partial<SupportTicket>) => {
    const tkt = await api.submitTicket(ticketData);
    setTickets((prev) => [tkt, ...prev]);
  };

  const handleOpenPlanCheckout = (planId: string) => {
    const p = plans.find((plan) => plan.id === planId) || plans[1] || null;
    setSelectedPlan(p);
    setCheckoutModalOpen(true);
  };

  const handlePaymentApproved = (planId: string) => {
    if (currentUser) {
      setCurrentUser({ ...currentUser, planId });
    }
  };

  // Open Public TV Screen in a dedicated clean window for Monitor 2
  const handleOpenPublicWindow = () => {
    const baseUrl = window.location.origin;

    // As requested: before the music starts on TV / Monitor 2, initiate the 20-second countdown!
    const targetItem = currentQueueItem || queue.find((q) => q.status === 'playing') || queue.find((q) => q.status === 'waiting') || (queue.length > 0 ? queue[0] : null);
    if (targetItem) {
      startSongWithCountdown(targetItem);
    }

    const win = window.open(`${baseUrl}?mode=public&tv=1`, 'KaraokePublicWindow', 'width=1920,height=1080');
    if (win) {
      publicWindowRef.current = win;
      setIsSecondMonitorOpen(true);
      try {
        safeStorage.setItem('karaoke50_public_screen_active', Date.now().toString());
      } catch {}
    } else {
      setCurrentView('public');
    }
  };

  // Keep command refs constantly in sync with latest handler functions
  useEffect(() => {
    skipIntermissionRef.current = handleSkipIntermission;
    startCountdownRef.current = (item) => {
      const targetItem = item || currentQueueItem || queue.find((q) => q.status !== 'finished') || (queue.length > 0 ? queue[0] : null);
      if (targetItem) startSongWithCountdown(targetItem);
    };
    playRef.current = handlePlay;
    pauseRef.current = handlePause;
    stopRef.current = handleStop;
    nextRef.current = handleNext;
    previousRef.current = handlePrevious;
    pitchChangeRef.current = handlePitchChange;
    seekRef.current = handleSeek;
    volumeChangeRef.current = handleVolumeChange;
    playItemRef.current = handlePlayItem;
    reactionRef.current = handleSendReaction;
    handleSongEndedRef.current = handleSongEnded;
  });

  // Periodic heartbeat check for Second Monitor (Tela Pública) active status
  useEffect(() => {
    const checkSecondMonitor = () => {
      const isWinOpen = !!(publicWindowRef.current && !publicWindowRef.current.closed);
      let isStorageActive = false;
      try {
        const raw = safeStorage.getItem('karaoke50_public_screen_active');
        isStorageActive = !!(raw && Date.now() - Number(raw) < 4000);
      } catch {}
      const isOpen = isWinOpen || isStorageActive;
      setIsSecondMonitorOpen((prev) => (prev !== isOpen ? isOpen : prev));
    };

    const interval = setInterval(checkSecondMonitor, 1000);
    return () => clearInterval(interval);
  }, []);

  // Render view
  if (currentView === 'public') {
    return (
      <PublicScreen
        currentQueueItem={currentQueueItem}
        currentSong={null}
        nextQueueItems={nextQueueItems}
        currentTime={playbackTime}
        duration={duration}
        pitchShift={pitchShift}
        isPlaying={isPlaying}
        isIntermission={isIntermission}
        intermissionCountdown={intermissionCountdown}
        nextSingerItem={currentQueueItem || nextQueueItems[0] || null}
        showingScore={showingScore}
        lastScoreData={lastScoreData}
        reactions={reactions}
        settings={settings}
        event={event}
        onSongEnded={handleSongEnded}
        onIntermissionEnded={() => {
          setIsIntermission(false);
          setIntermissionCountdown(0);
          setIsPlaying(true);
          if (currentQueueItem && currentQueueItem.status !== 'playing') {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === currentQueueItem.id
                  ? { ...q, status: 'playing' }
                  : q.status === 'playing'
                  ? { ...q, status: 'finished' }
                  : q
              )
            );
          }
        }}
        onOpenGuestMode={() => setCurrentView('mobile')}
        onBack={() => {
          if (window.location.search.includes('mode=public')) {
            window.history.pushState({}, '', window.location.pathname);
          }
          setCurrentView('operator');
        }}
      />
    );
  }

  if (currentView === 'mobile') {
    return (
      <MobileGuestView
        songs={songs}
        queue={queue}
        event={event}
        onBackToOperator={() => setCurrentView('operator')}
        onOpenTvScreen={() => setCurrentView('public')}
        onBackToLanding={() => setCurrentView('landing')}
        onSongAdded={async () => {
          const q = await api.getQueue();
          setQueue((prev) => mergeQueuePreservingActive(prev, q));
        }}
      />
    );
  }

  return (
    <Suspense fallback={<div className="min-h-screen bg-neutral-950" />}>
      {currentView === 'landing' ? (
        <LandingPage
          plans={plans}
          onEnterSystem={() => setCurrentView('operator')}
          onOpenLogin={() => setAuthModalOpen(true)}
          onOpenMobile={() => setCurrentView('mobile')}
          onSelectPlan={handleOpenPlanCheckout}
        />
      ) : (
        <OperatorDashboard
          currentUser={currentUser}
          event={event}
          songs={songs}
          queue={queue}
          reactions={reactions}
          reactionCounts={reactionCounts}
          crowdAverageScore={crowdAverageScore}
          isIntermission={isIntermission}
          intermissionCountdown={intermissionCountdown}
          nextSingerItem={currentQueueItem || nextQueueItems[0] || null}
          onSkipIntermission={handleSkipIntermission}
          scores={scores}
          playlists={playlists}
          settings={settings}
          plans={plans}
          tickets={tickets}
          logs={logs}
          stats={stats}
          isOnline={isOnline}
          onLogout={() => {
            setCurrentUser(null);
            setCurrentView('landing');
          }}
          onOpenPublicScreen={handleOpenPublicWindow}
          onOpenQrCode={() => setQrModalOpen(true)}
          onOpenDualMonitorGuide={() => setDualMonitorGuideOpen(true)}
          onOpenPhotoCapture={() => setPhotoCaptureOpen(true)}
          onOpenScoreModal={() => setScoreModalOpen(true)}
          onUpdateQueue={setQueue}
          onAddToQueue={handleAddToQueue}
          onRemoveFromQueue={handleRemoveFromQueue}
          onUpdateQueueItem={handleUpdateQueueItem}
          onAddNewSong={async (song) => {
            const added = await api.addSong(song);
            setSongs((prev) => [added, ...prev]);
          }}
          onSavePlaylist={async (pl) => {
            const saved = await api.savePlaylist(pl);
            setPlaylists((prev) => {
              const idx = prev.findIndex((p) => p.id === saved.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = saved;
                return next;
              }
              return [...prev, saved];
            });
          }}
          onDeletePlaylist={async (id) => {
            const updated = await fetch(`/api/playlists/${id}`, { method: 'DELETE' }).then((r) => r.json());
            setPlaylists(updated.playlists || []);
          }}
          onSaveSettings={handleSaveSettings}
          onUpdatePlan={handleUpdatePlan}
          onSubmitTicket={handleSubmitTicket}
          onSendReaction={handleSendReaction}
          isSecondMonitorOpen={isSecondMonitorOpen}
          // Player state
          currentQueueItem={currentQueueItem}
          isPlaying={isPlaying}
          playbackTime={playbackTime}
          duration={duration}
          pitchShift={pitchShift}
          volume={volume}
          isMuted={isMuted}
          onPlay={handlePlay}
          onPlayItem={handlePlayItem}
          onPause={handlePause}
          onStop={handleStop}
          onNext={handleNext}
          onPrevious={handlePrevious}
          onPitchChange={handlePitchChange}
          onVolumeChange={handleVolumeChange}
          onToggleMute={handleToggleMute}
          onSeek={handleSeek}
        />
      )}

      {/* Global Modals */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(user) => {
          setCurrentUser(user);
          setCurrentView('operator');
        }}
      />

      <CheckoutModal
        isOpen={checkoutModalOpen}
        onClose={() => setCheckoutModalOpen(false)}
        plan={selectedPlan}
        onPaymentApproved={handlePaymentApproved}
      />

      <QrCodeModal
        isOpen={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        event={event}
        onOpenMobileView={() => setCurrentView('mobile')}
      />

      <DualMonitorGuide
        isOpen={dualMonitorGuideOpen}
        isStandalonePage={window.location.search.includes('mode=guide') || window.location.search.includes('mode=guia') || window.location.pathname === '/guia'}
        onClose={() => setDualMonitorGuideOpen(false)}
        onOpenPublicWindow={handleOpenPublicWindow}
        isIntermission={isIntermission}
        intermissionCountdown={intermissionCountdown}
        currentQueueItem={currentQueueItem}
        isPlaying={isPlaying}
        playbackTime={playbackTime}
        duration={duration}
        pitchShift={pitchShift}
        volume={volume}
        isMuted={isMuted}
        queue={queue}
        scores={scores}
        crowdAverageScore={crowdAverageScore}
        reactionCounts={reactionCounts}
        reactions={reactions}
        lastScoreData={lastScoreData}
        showingScore={showingScore}
        settings={settings}
        event={event}
        onPlay={handlePlay}
        onPlayItem={handlePlayItem}
        onPause={handlePause}
        onStop={handleStop}
        onNext={handleNext}
        onPrevious={handlePrevious}
        onPitchChange={handlePitchChange}
        onVolumeChange={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onSeek={handleSeek}
        onSendReaction={handleSendReaction}
        onOpenPhotoCapture={() => setPhotoCaptureOpen(true)}
        onOpenQrCode={() => setQrModalOpen(true)}
        onSkipIntermission={handleSkipIntermission}
        onStartCountdown={() => {
          const targetItem = currentQueueItem || queue.find((q) => q.status !== 'finished') || (queue.length > 0 ? queue[0] : null);
          if (targetItem) {
            startSongWithCountdown(targetItem);
          }
        }}
      />

      <PhotoCaptureModal
        isOpen={photoCaptureOpen}
        onClose={() => setPhotoCaptureOpen(false)}
        singerName={currentQueueItem?.singerName || 'Cantor Convidado'}
        songTitle={currentQueueItem?.songTitle || 'Show Musical'}
        score={lastScoreData?.finalScore || 94}
        eventName={event?.title || 'KARAOKÊ SÁBADO'}
      />

      <ScoreModal
        isOpen={scoreModalOpen}
        onClose={() => setScoreModalOpen(false)}
        singerName={currentQueueItem?.singerName || 'Cantor da Vez'}
        songTitle={currentQueueItem?.songTitle || 'Música da Noite'}
        artist={currentQueueItem?.artist || 'Artista'}
        initialScore={lastScoreData?.finalScore || 92}
        vocalScore={lastScoreData?.vocalScore || 88}
        energyScore={lastScoreData?.energyScore || 94}
        crowdScore={lastScoreData?.crowdScore || 91}
        reactionsCount={reactionCounts.total}
        scoringMode={settings.scoringMode}
        onNextSinger={handleNextSinger}
        onOpenPhotoCapture={() => setPhotoCaptureOpen(true)}
        onSaveScore={(s) => {
          if (lastScoreData) {
            setLastScoreData({ ...lastScoreData, finalScore: s });
          }
        }}
      />
    </Suspense>
  );
}
