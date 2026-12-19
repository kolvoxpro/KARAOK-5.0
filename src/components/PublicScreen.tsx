import React, { useEffect, useState, useRef } from 'react';
import QRCode from 'qrcode';
import confetti from 'canvas-confetti';
import officialQrCodeImage from '../assets/images/QRCode_Facil.png';
import {
  Mic2,
  Flame,
  Award,
  Music2,
  Users,
  Maximize2,
  Sparkles,
  ArrowRight,
  Tv,
  Youtube,
  Smartphone,
  QrCode as QrIcon,
  Star,
  Play
} from 'lucide-react';
import { QueueItem, Song, LiveReaction, SystemSettings, KaraokeEvent, VocalMetrics } from '../types';
import { VideoReactionsRightRail } from './VideoReactionsRightRail';
import { VocalScoreLiveMeter } from './VocalScoreLiveMeter';
import { audioEngine } from '../services/audioEngine';
import { api } from '../services/api';
import { cloudSync } from '../services/cloudSync';
import { safeStorage } from '../utils/storage';
import { normalizeShareableUrl, buildMobileUrl } from '../utils/url';

interface PublicScreenProps {
  currentQueueItem: QueueItem | null;
  currentSong: Song | null;
  nextQueueItems: QueueItem[];
  currentTime: number;
  duration: number;
  pitchShift: number;
  isPlaying: boolean;
  isIntermission: boolean;
  intermissionCountdown: number;
  nextSingerItem?: QueueItem | null;
  showingScore: boolean;
  lastScoreData: {
    singerName: string;
    songTitle: string;
    finalScore: number;
    vocalScore?: number;
    energyScore?: number;
    crowdScore?: number;
    reactions: number;
  } | null;
  reactions: LiveReaction[];
  settings: SystemSettings;
  event: KaraokeEvent | null;
  onExitFullscreen?: () => void;
  onBack?: () => void;
  onSongEnded?: () => void;
  onIntermissionEnded?: () => void;
  onOpenGuestMode?: () => void;
}

export const PublicScreen: React.FC<PublicScreenProps> = ({
  currentQueueItem,
  currentSong,
  nextQueueItems,
  currentTime,
  duration,
  pitchShift,
  isPlaying,
  isIntermission,
  intermissionCountdown,
  nextSingerItem,
  showingScore,
  lastScoreData,
  reactions,
  settings,
  event,
  onSongEnded,
  onIntermissionEnded,
  onOpenGuestMode
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [customQrImage, setCustomQrImage] = useState<string>(() => {
    return safeStorage.getItem('karaoke50_custom_qr_image') || '';
  });
  const [showQrDuringSongs, setShowQrDuringSongs] = useState<boolean>(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [localIntermission, setLocalIntermission] = useState<boolean>(() => {
    if (typeof isIntermission === 'boolean') return isIntermission;
    try {
      const cached = safeStorage.getItem('karaoke50_playback_sync');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (typeof parsed.isIntermission === 'boolean') return parsed.isIntermission;
        if (parsed.isPlaying && parsed.currentTime > 5) return false;
      }
    } catch {}
    return false;
  });
  const [localCountdown, setLocalCountdown] = useState<number>(() => {
    if (typeof intermissionCountdown === 'number') return intermissionCountdown;
    try {
      const cached = safeStorage.getItem('karaoke50_playback_sync');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (typeof parsed.intermissionCountdown === 'number') return parsed.intermissionCountdown;
      }
    } catch {}
    return 20;
  });
  const [localItem, setLocalItem] = useState<QueueItem | null>(currentQueueItem);
  const [localIsPlaying, setLocalIsPlaying] = useState<boolean>(isPlaying);
  const [localPlaybackTime, setLocalPlaybackTime] = useState<number>(currentTime);
  const [localDuration, setLocalDuration] = useState<number>(duration);
  const [localPitchShift, setLocalPitchShift] = useState<number>(pitchShift);
  const [localUpcomingSinger, setLocalUpcomingSinger] = useState<{
    singerName: string;
    songTitle: string;
    artist?: string;
    pitchShift?: number;
  } | null>(null);

  const [localQueueItems, setLocalQueueItems] = useState<QueueItem[]>(nextQueueItems);
  const [mobileSongAlert, setMobileSongAlert] = useState<{ singer: string; title: string } | null>(null);
  const [liveReactionsTotal, setLiveReactionsTotal] = useState<number>(reactions.length);
  const seenReactionIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => { setLocalQueueItems(nextQueueItems); }, [nextQueueItems]);
  useEffect(() => {
    if (reactions.length === 0) {
      seenReactionIdsRef.current.clear();
      setLiveReactionsTotal(0);
    } else {
      reactions.forEach((r) => {
        if (r?.id) seenReactionIdsRef.current.add(r.id);
      });
      setLiveReactionsTotal((prev) => Math.max(prev, reactions.length));
    }
  }, [reactions]);

  const effectiveNextQueue = localQueueItems.length > 0 ? localQueueItems : nextQueueItems;

  const countdownFinishedSongIdRef = useRef<string | null>(null);
  const lastActiveSongIdRef = useRef<string | null>(null);
  const endingSongIdRef = useRef<string | null>(null);
  const triggerSongEndedRef = useRef<() => void>(() => {});

  useEffect(() => { if (currentQueueItem) setLocalItem(currentQueueItem); }, [currentQueueItem]);
  useEffect(() => { setLocalIsPlaying(isPlaying); }, [isPlaying]);
  useEffect(() => { setLocalPlaybackTime(currentTime); }, [currentTime]);
  useEffect(() => { setLocalDuration(duration); }, [duration]);
  useEffect(() => { setLocalPitchShift(pitchShift); }, [pitchShift]);

  const activeItem = currentQueueItem || localItem;

  // Track song transitions so countdown is cleared only when the active song actually changes
  useEffect(() => {
    if (activeItem?.id) {
      if (lastActiveSongIdRef.current && lastActiveSongIdRef.current !== activeItem.id) {
        countdownFinishedSongIdRef.current = null;
        endingSongIdRef.current = null;
      }
      lastActiveSongIdRef.current = activeItem.id;
    } else {
      endingSongIdRef.current = null;
    }
  }, [activeItem?.id]);

  const isSongAlreadyPlaying = !!activeItem?.id && countdownFinishedSongIdRef.current === activeItem.id;

  useEffect(() => {
    if (typeof isIntermission === 'boolean') {
      if (isSongAlreadyPlaying && isIntermission) {
        return;
      }
      setLocalIntermission(isIntermission);
    }
  }, [isIntermission, isSongAlreadyPlaying]);

  const lastExternalTickRef = useRef<number>(0);
  const prevIntermissionCountdownRef = useRef<number>(intermissionCountdown);

  useEffect(() => {
    if (typeof intermissionCountdown === 'number') {
      if (isSongAlreadyPlaying) {
        setLocalCountdown(0);
        return;
      }
      if (prevIntermissionCountdownRef.current !== intermissionCountdown) {
        prevIntermissionCountdownRef.current = intermissionCountdown;
        lastExternalTickRef.current = Date.now();
        setLocalCountdown(intermissionCountdown);
      }
    }
  }, [intermissionCountdown, isSongAlreadyPlaying]);

  const effectiveIsIntermission = !isSongAlreadyPlaying && (isIntermission || localIntermission);
  const effectiveCountdown = isSongAlreadyPlaying ? 0 : (typeof localCountdown === 'number' ? localCountdown : (intermissionCountdown ?? 0));
  const activeIsPlaying = isSongAlreadyPlaying || isPlaying || localIsPlaying;
  const activeTime = typeof localPlaybackTime === 'number' && localPlaybackTime > 0 ? localPlaybackTime : currentTime;
  const activeDuration = localDuration || duration || activeItem?.duration || 210;
  const activePitchShift = localPitchShift !== undefined ? localPitchShift : pitchShift;

  const activeItemRef = useRef<QueueItem | null>(activeItem);
  const localIsPlayingRef = useRef<boolean>(localIsPlaying);
  const effectiveIsIntermissionRef = useRef<boolean>(effectiveIsIntermission);
  activeItemRef.current = activeItem;
  localIsPlayingRef.current = localIsPlaying;
  effectiveIsIntermissionRef.current = effectiveIsIntermission;

  // Autonomous countdown ticker: ensures countdown smoothly runs down to 0 and immediately proceeds with song
  useEffect(() => {
    if (isSongAlreadyPlaying || !effectiveIsIntermission) return;
    if (effectiveCountdown <= 0) {
      if (activeItem?.id) {
        countdownFinishedSongIdRef.current = activeItem.id;
      }
      setLocalIntermission(false);
      setLocalCountdown(0);
      setLocalIsPlaying(true);
      onIntermissionEnded?.();
      return;
    }

    const timer = setInterval(() => {
      // If external master recently sent a tick (< 1600ms), let external master drive the countdown
      if (Date.now() - lastExternalTickRef.current < 1600) {
        return;
      }

      setLocalCountdown((prev) => {
        const currentVal = typeof prev === 'number' ? prev : 20;
        const next = Math.max(0, currentVal - 1);
        if (next <= 0) {
          clearInterval(timer);
          if (activeItem?.id) {
            countdownFinishedSongIdRef.current = activeItem.id;
          }
          setLocalIntermission(false);
          setLocalCountdown(0);
          setLocalIsPlaying(true);
          onIntermissionEnded?.();
          try {
            if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
              const ch = new BroadcastChannel('karaoke50_channel');
              ch.postMessage({ type: 'INTERMISSION_ENDED' });
              if (activeItem) {
                ch.postMessage({
                  type: 'SONG_STARTED',
                  data: {
                    songId: activeItem.id,
                    singerName: activeItem.singerName,
                    songTitle: activeItem.songTitle,
                    youtubeId: activeItem.youtubeId,
                    isPlaying: true
                  }
                });
              }
              ch.close();
            }
            cloudSync.publish('INTERMISSION_ENDED', {});
            if (activeItem) {
              cloudSync.publish('SONG_STARTED', {
                songId: activeItem.id,
                singerName: activeItem.singerName,
                songTitle: activeItem.songTitle,
                youtubeId: activeItem.youtubeId,
                isPlaying: true
              });
            }
          } catch {}
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [effectiveIsIntermission, effectiveCountdown <= 0, activeItem?.id, isSongAlreadyPlaying]);

  // Skip countdown and start singing immediately
  const handleSkipCountdown = () => {
    if (activeItem?.id) {
      countdownFinishedSongIdRef.current = activeItem.id;
    }
    setLocalIntermission(false);
    setLocalCountdown(0);
    setLocalIsPlaying(true);
    onIntermissionEnded?.();
    try {
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        const ch = new BroadcastChannel('karaoke50_channel');
        ch.postMessage({ type: 'INTERMISSION_ENDED' });
        ch.postMessage({ type: 'SKIP_INTERMISSION' });
        if (activeItem) {
          ch.postMessage({
            type: 'SONG_STARTED',
            data: {
              songId: activeItem.id,
              singerName: activeItem.singerName,
              songTitle: activeItem.songTitle,
              youtubeId: activeItem.youtubeId,
              isPlaying: true
            }
          });
        }
        ch.close();
      }
      cloudSync.publish('INTERMISSION_ENDED', {});
      cloudSync.publish('SKIP_INTERMISSION', {});
      if (activeItem) {
        cloudSync.publish('SONG_STARTED', {
          songId: activeItem.id,
          singerName: activeItem.singerName,
          songTitle: activeItem.songTitle,
          youtubeId: activeItem.youtubeId,
          isPlaying: true
        });
      }
    } catch {}
  };

  // Keep latest end-of-song transition handler in a ref (fires once per song)
  useEffect(() => {
    triggerSongEndedRef.current = () => {
      const finishedId = activeItem?.id || null;
      if (finishedId && endingSongIdRef.current === finishedId) return;
      if (finishedId) endingSongIdRef.current = finishedId;

      countdownFinishedSongIdRef.current = null;
      const configuredCountdown = Math.max(
        3,
        Number(settings?.countdownSeconds ?? settings?.intermissionSeconds ?? 20) || 20
      );
      const nextSong = effectiveNextQueue.find((q) => q.id !== finishedId && q.status !== 'finished');

      if (nextSong) {
        setLocalItem(nextSong);
        setLocalUpcomingSinger({
          singerName: nextSong.singerName,
          songTitle: nextSong.songTitle,
          artist: nextSong.artist,
          pitchShift: nextSong.pitchShift
        });
        setLocalIntermission(true);
        setLocalCountdown(configuredCountdown);
        setLocalIsPlaying(false);
        setLocalPlaybackTime(0);
        setLocalDuration(nextSong.duration || 210);
      } else {
        setLocalIntermission(false);
        setLocalCountdown(0);
        setLocalIsPlaying(false);
        setLocalPlaybackTime(0);
      }

      if (onSongEnded) {
        onSongEnded();
      } else {
        try {
          if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
            const ch = new BroadcastChannel('karaoke50_channel');
            ch.postMessage({ type: 'SONG_ENDED' });
            ch.close();
          }
          cloudSync.publish('SONG_ENDED', {});
        } catch {}
      }
    };
  });

  // Autonomous playback timer: advances progress bar and auto-advances when song finishes
  useEffect(() => {
    if (!activeIsPlaying || effectiveIsIntermission || !activeItem) return;
    const progressTimer = setInterval(() => {
      setLocalPlaybackTime((prev) => {
        const next = (prev || 0) + 1;
        if (activeDuration > 0 && next >= activeDuration) {
          clearInterval(progressTimer);
          setTimeout(() => triggerSongEndedRef.current(), 0);
          return activeDuration;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(progressTimer);
  }, [activeIsPlaying, effectiveIsIntermission, activeDuration, activeItem?.id]);

  const getSharedCloudUrl = () => {
    if (typeof window !== 'undefined' && window.location.origin) {
      return normalizeShareableUrl(window.location.origin);
    }
    return '';
  };

  const publicSharedCloudUrl = getSharedCloudUrl();

  const [publicBaseUrl, setPublicBaseUrl] = useState(() => {
    return publicSharedCloudUrl;
  });

  useEffect(() => {
    // 1. Initial realtime state fetch for instant sync on TV screen mount
    const fetchInitialSystemState = async () => {
      try {
        const state = await api.getRealtimeState();
        if (state) {
          if (Array.isArray(state.queue) && state.queue.length > 0) {
            const waiting = state.queue.filter((q) => q.status !== 'finished');
            setLocalQueueItems((prev) => {
              if (
                prev.length === waiting.length &&
                prev.every((p, i) => p.id === waiting[i]?.id && p.status === waiting[i]?.status)
              ) {
                return prev;
              }
              return waiting;
            });
            const first = state.queue.find((q) => q.status === 'playing') || state.queue[0];
            if (first && !activeItemRef.current) {
              setLocalItem(first);
            }
          }
          if (state.crowdVotes && typeof state.crowdVotes.averageScore === 'number') {
            setCrowdVotes((prev) => {
              const nextTotal = state.crowdVotes.totalVotes || 0;
              const nextAvg = state.crowdVotes.averageScore;
              if (prev.totalVotes === nextTotal && prev.averageScore === nextAvg) return prev;
              return { totalVotes: nextTotal, averageScore: nextAvg };
            });
          }
        }
      } catch {}
    };
    fetchInitialSystemState();

    // 2. Background polling fallback for continuous TV sync (relaxed to avoid rate limits)
    const syncInterval = setInterval(fetchInitialSystemState, 8000);

    // 3. Check local storage first
    const stored = safeStorage.getItem('karaoke50_preferred_qr_url');
    const storedImg = safeStorage.getItem('karaoke50_custom_qr_image');
    if (storedImg && !storedImg.includes('qrcode_facil.png')) {
      setCustomQrImage(storedImg);
    }
    if (stored && !stored.includes('192.168.') && !stored.includes('localhost')) {
      setPublicBaseUrl(normalizeShareableUrl(stored));
    }

    api.getNetworkInfo().then((info) => {
      if (info?.customQrImage && !info.customQrImage.includes('qrcode_facil.png')) {
        setCustomQrImage(info.customQrImage);
      } else {
        setCustomQrImage('');
      }
      if (info?.showQrDuringSongs !== undefined) {
        setShowQrDuringSongs(info.showQrDuringSongs);
      }
      const rawUrl = info?.customUrl || stored || info?.recommendedUrl || publicSharedCloudUrl;
      setPublicBaseUrl(normalizeShareableUrl(rawUrl));
    });

    let ch: BroadcastChannel | null = null;
    // Listen to real-time QR code URL updates from Operator
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      ch = new BroadcastChannel('karaoke50_channel');
      ch.onmessage = (e) => {
        if (e.data?.type === 'QR_URL_UPDATED' && e.data?.data?.url) {
          setPublicBaseUrl(normalizeShareableUrl(e.data.data.url));
        } else if (e.data?.type === 'QR_CONFIG_UPDATED') {
          if (e.data.data.url) setPublicBaseUrl(normalizeShareableUrl(e.data.data.url));
          if (e.data.data.image !== undefined) setCustomQrImage(e.data.data.image);
          if (e.data.data.showQrDuringSongs !== undefined) setShowQrDuringSongs(e.data.data.showQrDuringSongs);
        } else if (e.data?.type === 'SETTINGS_UPDATED') {
          if (e.data.data?.customQrUrl) setPublicBaseUrl(normalizeShareableUrl(e.data.data.customQrUrl));
          if (e.data.data?.customQrImage !== undefined) setCustomQrImage(e.data.data.customQrImage);
          if (e.data.data?.showQrDuringSongs !== undefined) setShowQrDuringSongs(e.data.data.showQrDuringSongs);
        } else if (e.data?.type === 'PING_PUBLIC_SCREEN') {
          try {
            const now = Date.now();
            safeStorage.setItem('karaoke50_public_screen_active', now.toString());
            ch?.postMessage({ type: 'PUBLIC_SCREEN_HEARTBEAT', data: { timestamp: now } });
          } catch {}
        }
      };
    }

    return () => {
      clearInterval(syncInterval);
      if (ch) ch.close();
    };
  }, []);

  // Announce active presence of Monitor 2 (Tela Pública) so Operator Dashboard silences duplicate audio
  useEffect(() => {
    const notifyPresence = () => {
      const now = Date.now();
      try {
        safeStorage.setItem('karaoke50_public_screen_active', now.toString());
        if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
          const ch = new BroadcastChannel('karaoke50_channel');
          ch.postMessage({ type: 'PUBLIC_SCREEN_HEARTBEAT', data: { timestamp: now } });
          ch.close();
        }
        cloudSync.publish('PUBLIC_SCREEN_HEARTBEAT', { timestamp: now });
      } catch {}
    };

    notifyPresence();
    const heartbeatInterval = setInterval(notifyPresence, 2500);

    const handleClosed = () => {
      try {
        safeStorage.removeItem('karaoke50_public_screen_active');
        if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
          const ch = new BroadcastChannel('karaoke50_channel');
          ch.postMessage({ type: 'PUBLIC_SCREEN_CLOSED' });
          ch.close();
        }
        cloudSync.publish('PUBLIC_SCREEN_CLOSED', {});
      } catch {}
    };

    window.addEventListener('beforeunload', handleClosed);
    return () => {
      clearInterval(heartbeatInterval);
      window.removeEventListener('beforeunload', handleClosed);
      handleClosed();
    };
  }, []);

  const [vocalMetrics, setVocalMetrics] = useState<VocalMetrics>({
    volume: 0,
    isSinging: false,
    pitchHz: 0,
    note: '--',
    cents: 0,
    clarity: 0,
    vocalScore: 85,
    energyScore: 85,
    totalSingingSeconds: 0
  });
  const [isMicActive, setIsMicActive] = useState<boolean>(false);
  const [crowdVotes, setCrowdVotes] = useState<{ totalVotes: number; averageScore: number }>({
    totalVotes: 0,
    averageScore: 0
  });
  const [recentVotePopup, setRecentVotePopup] = useState<{ voterName: string; singerName: string; score: number } | null>(null);
  const [showSuperSinger, setShowSuperSinger] = useState<boolean>(false);
  const celebratedRef = useRef<boolean>(false);
  const seenVoteIdsRef = useRef<Set<string>>(new Set());
  const latestCrowdScoreRef = useRef<number>(0);

  // Trigger vote received feedback and check for Super Cantor >= 100
  const handleVoteReceived = (vote: any, totalVotes: number, averageScore: number) => {
    const voteId = vote?.id;
    const alreadySeen = !!(voteId && seenVoteIdsRef.current.has(voteId));
    if (voteId) {
      seenVoteIdsRef.current.add(voteId);
    }

    const baseScore = latestCrowdScoreRef.current;
    const increment = alreadySeen ? 0 : (vote?.score || 0);
    const nextScore = Math.min(200, Math.max(baseScore, averageScore || 0, baseScore + increment));
    latestCrowdScoreRef.current = nextScore;

    setCrowdVotes((prev) => ({
      totalVotes: Math.max(alreadySeen ? prev.totalVotes : prev.totalVotes + 1, totalVotes || 0),
      averageScore: Math.max(prev.averageScore, nextScore)
    }));

    if (vote && !alreadySeen) {
      setRecentVotePopup({
        voterName: vote.voterName || 'Convidado na Mesa',
        singerName: vote.singerName || (activeItemRef.current?.singerName || 'Cantor no Palco'),
        score: vote.score || 90
      });
      setTimeout(() => setRecentVotePopup(null), 4000);
    }

    // Celebration: when score reaches 100 or more!
    if (nextScore >= 100 && !celebratedRef.current) {
      celebratedRef.current = true;
      setShowSuperSinger(true);

      // Fireworks / Celebration Confetti explosion
      confetti({
        particleCount: 160,
        spread: 120,
        origin: { y: 0.5 },
        colors: ['#fbbf24', '#f59e0b', '#ec4899', '#06b6d4', '#10b981']
      });
      setTimeout(() => {
        confetti({
          particleCount: 110,
          spread: 140,
          origin: { y: 0.4 }
        });
      }, 350);

      setTimeout(() => setShowSuperSinger(false), 6500);
    }
  };

  // Reset voting and celebration at each new song
  useEffect(() => {
    celebratedRef.current = false;
    setShowSuperSinger(false);
    setRecentVotePopup(null);
    setCrowdVotes({ totalVotes: 0, averageScore: 0 });
    seenVoteIdsRef.current.clear();
    latestCrowdScoreRef.current = 0;
  }, [currentQueueItem?.id]);

  // Start / Connect Bluetooth mixer microphone and crowd votes
  useEffect(() => {
    setIsMicActive(audioEngine.isMicrophoneActive());
    audioEngine.startMicrophone(undefined, (m) => {
      setVocalMetrics((prev) => (prev.note === m.note ? prev : m));
      setIsMicActive((prev) => (prev ? prev : true));
    }).catch(() => {});

    api.getCrowdVotes().then((res) => {
      if (res) setCrowdVotes({ totalVotes: res.totalVotes, averageScore: res.averageScore });
    });

    let ch: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      ch = new BroadcastChannel('karaoke50_channel');
      ch.onmessage = (e) => {
        const { type, data } = e.data || {};
        if (type === 'CROWD_VOTE_ADDED' && data) {
          handleVoteReceived(data.vote, data.totalVotes, data.averageScore);
        } else if (type === 'CROWD_VOTES_CLEARED' || type === 'SONG_STARTED') {
          celebratedRef.current = false;
          setShowSuperSinger(false);
          setRecentVotePopup(null);
          setCrowdVotes({ totalVotes: 0, averageScore: 0 });
          seenVoteIdsRef.current.clear();
          latestCrowdScoreRef.current = 0;
          setLocalIntermission(false);
          setLocalIsPlaying(true);
          setLocalPlaybackTime(0);
          if (data?.songTitle && data?.singerName) {
            setLocalItem({
              id: data.songId || 'curr',
              songId: data.songId || 'curr',
              singerName: data.singerName,
              songTitle: data.songTitle,
              artist: data.artist || 'Karaokê',
              genre: 'Pop',
              youtubeId: data.youtubeId,
              duration: 210,
              pitchShift: 0,
              status: 'playing',
              position: 1,
              addedAt: new Date().toISOString(),
              addedBy: 'operator'
            });
          }
        } else if (type === 'INTERMISSION_STARTED' || type === 'INTERMISSION_TICK') {
          lastExternalTickRef.current = Date.now();
          setLocalIntermission(true);
          setLocalIsPlaying(false);
          if (typeof data?.countdown === 'number') {
            setLocalCountdown(data.countdown);
          }
          if (data?.nextSinger || data?.nextSong) {
            setLocalUpcomingSinger({
              singerName: data.nextSinger,
              songTitle: data.nextSong,
              artist: data.artist,
              pitchShift: data.pitchShift
            });
          }
        } else if (type === 'INTERMISSION_ENDED') {
          setLocalIntermission(false);
          setLocalCountdown(0);
        } else if (type === 'PLAYBACK_STATE_SYNC' && data) {
          const incomingSongId = data.currentQueueItem?.id || data.currentSongId || activeItemRef.current?.id;
          const alreadyStarted = !!incomingSongId && countdownFinishedSongIdRef.current === incomingSongId;
          if (typeof data.isIntermission === 'boolean' && !(alreadyStarted && data.isIntermission)) {
            setLocalIntermission((prev) => (prev === data.isIntermission ? prev : data.isIntermission));
          }
          if (typeof data.intermissionCountdown === 'number' && !alreadyStarted) {
            if (data.isIntermission) {
              lastExternalTickRef.current = Date.now();
            }
            setLocalCountdown((prev) => (prev === data.intermissionCountdown ? prev : data.intermissionCountdown));
          }
          if (typeof data.isPlaying === 'boolean') {
            setLocalIsPlaying((prev) => (prev === data.isPlaying ? prev : data.isPlaying));
          }
          if (typeof data.currentTime === 'number') {
            setLocalPlaybackTime((prev) => (prev === data.currentTime ? prev : data.currentTime));
          }
          if (typeof data.duration === 'number') {
            setLocalDuration((prev) => (prev === data.duration ? prev : data.duration));
          }
          if (typeof data.pitchShift === 'number') {
            setLocalPitchShift((prev) => (prev === data.pitchShift ? prev : data.pitchShift));
          }
          if (data.currentQueueItem) {
            setLocalItem((prev) => (prev?.id === data.currentQueueItem.id ? prev : data.currentQueueItem));
          } else if (Array.isArray(data.queue) && data.queue.length > 0) {
            const p = data.queue.find((q: any) => q.status === 'playing') || data.queue[0];
            if (p) setLocalItem((prev) => (prev?.id === p.id ? prev : p));
          }
        } else if (type === 'PLAY_REQUESTED') {
          setLocalIsPlaying(true);
        } else if (type === 'PAUSE_REQUESTED') {
          setLocalIsPlaying(false);
        } else if (type === 'STOP_REQUESTED') {
          setLocalIsPlaying(false);
          setLocalPlaybackTime(0);
        } else if (type === 'SEEK_REQUESTED') {
          if (typeof data?.time === 'number') {
            setLocalPlaybackTime(data.time);
            const iframe = document.getElementById('karaoke-youtube-player') as HTMLIFrameElement | null;
            if (iframe?.contentWindow) {
              iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [data.time, true] }), '*');
            }
          }
        } else if (type === 'PITCH_CHANGED' || type === 'PITCH_CHANGE_REQUESTED') {
          if (typeof data?.pitchShift === 'number') {
            setLocalPitchShift(data.pitchShift);
            audioEngine.setPitchShift(data.pitchShift);
          }
        } else if (type === 'REACTION_ADDED') {
          const rxId = data?.reaction?.id;
          if (!rxId || !seenReactionIdsRef.current.has(rxId)) {
            if (rxId) seenReactionIdsRef.current.add(rxId);
            setLiveReactionsTotal((prev) => prev + 1);
          }
        } else if (type === 'REACTIONS_RESET') {
          seenReactionIdsRef.current.clear();
          setLiveReactionsTotal(0);
        } else if (type === 'SONG_QUEUED' && data?.item) {
          const item = data.item;
          setLocalQueueItems((prev) => {
            if (prev.some((q) => q.id === item.id)) return prev;
            return [...prev, item];
          });
          setMobileSongAlert({
            singer: item.singerName,
            title: item.songTitle
          });
          setTimeout(() => setMobileSongAlert(null), 5500);

          if (!activeItemRef.current || (!localIsPlayingRef.current && !effectiveIsIntermissionRef.current)) {
            setLocalItem(item);
            setLocalUpcomingSinger({
              singerName: item.singerName,
              songTitle: item.songTitle,
              artist: item.artist,
              pitchShift: item.pitchShift
            });
            setLocalIntermission(true);
            setLocalCountdown(20);
            setLocalIsPlaying(false);
            setLocalPlaybackTime(0);
          }
        } else if (type === 'QUEUE_UPDATED' && Array.isArray(data)) {
          const currentId = activeItemRef.current?.id;
          const waitingItems = data.filter((q: any) => q.id !== currentId && q.status !== 'finished');
          setLocalQueueItems(waitingItems);
          if (!activeItemRef.current && data.length > 0) {
            const first = data.find((q: any) => q.status === 'playing') || data[0];
            if (first) {
              setLocalItem(first);
              setLocalUpcomingSinger({
                singerName: first.singerName,
                songTitle: first.songTitle,
                artist: first.artist,
                pitchShift: first.pitchShift
              });
              setLocalIntermission(true);
              setLocalCountdown(20);
            }
          }
        }
      };
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'karaoke50_live_crowd_vote' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed.vote) {
            handleVoteReceived(parsed.vote, parsed.totalVotes, parsed.averageScore);
          }
        } catch {}
      } else if (e.key === 'karaoke50_playback_sync' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          const incomingSongId = parsed.currentQueueItem?.id || parsed.currentSongId || activeItemRef.current?.id;
          const alreadyStarted = !!incomingSongId && countdownFinishedSongIdRef.current === incomingSongId;
          if (typeof parsed.isIntermission === 'boolean' && !(alreadyStarted && parsed.isIntermission)) {
            setLocalIntermission((prev) => (prev === parsed.isIntermission ? prev : parsed.isIntermission));
          }
          if (typeof parsed.intermissionCountdown === 'number' && !alreadyStarted) {
            setLocalCountdown((prev) => (prev === parsed.intermissionCountdown ? prev : parsed.intermissionCountdown));
          }
          if (typeof parsed.isPlaying === 'boolean') {
            setLocalIsPlaying((prev) => (prev === parsed.isPlaying ? prev : parsed.isPlaying));
          }
          if (typeof parsed.currentTime === 'number') {
            setLocalPlaybackTime((prev) => (prev === parsed.currentTime ? prev : parsed.currentTime));
          }
          if (typeof parsed.duration === 'number') {
            setLocalDuration((prev) => (prev === parsed.duration ? prev : parsed.duration));
          }
          if (typeof parsed.pitchShift === 'number') {
            setLocalPitchShift((prev) => (prev === parsed.pitchShift ? prev : parsed.pitchShift));
          }
          if (parsed.currentQueueItem) {
            setLocalItem((prev) => (prev?.id === parsed.currentQueueItem.id ? prev : parsed.currentQueueItem));
          } else if (Array.isArray(parsed.queue) && parsed.queue.length > 0) {
            const p = parsed.queue.find((q: any) => q.status === 'playing') || parsed.queue[0];
            if (p) setLocalItem((prev) => (prev?.id === p.id ? prev : p));
          }
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);

    // Realtime crowd votes and events are handled via cloudSync subscription below

    // Polling fallback (5s) for cross-device safety without triggering rate limits
    const pollTimer = setInterval(async () => {
      try {
        const res = await api.getCrowdVotes();
        if (res) {
          const votesList = res.votes || [];
          const unseen = votesList.filter((v: any) => v && v.id && !seenVoteIdsRef.current.has(v.id));
          if (unseen.length > 0) {
            unseen.forEach((v: any) => {
              handleVoteReceived(v, res.totalVotes, res.averageScore);
            });
          } else {
            setCrowdVotes((prev) => {
              const nextTotal = Math.max(prev.totalVotes, res.totalVotes || 0);
              const nextScore = Math.min(200, Math.max(prev.averageScore, res.averageScore || 0));
              latestCrowdScoreRef.current = Math.max(latestCrowdScoreRef.current, nextScore);
              if (nextTotal !== prev.totalVotes || nextScore !== prev.averageScore) {
                if (nextScore >= 100 && !celebratedRef.current) {
                  celebratedRef.current = true;
                  setShowSuperSinger(true);
                  confetti({
                    particleCount: 160,
                    spread: 120,
                    origin: { y: 0.5 },
                    colors: ['#fbbf24', '#f59e0b', '#ec4899', '#06b6d4', '#10b981']
                  });
                  setTimeout(() => setShowSuperSinger(false), 6500);
                }
                return { totalVotes: nextTotal, averageScore: nextScore };
              }
              return prev;
            });
          }
        }
      } catch {}
    }, 5000);

    // Real-time Cloud Sync for votes from separate mobile devices across any network
    const unsubCloud = cloudSync.subscribe((msg) => {
      const { type, data } = msg;
      if (type === 'CROWD_VOTE_ADDED' && data) {
        handleVoteReceived(data.vote, data.totalVotes, data.averageScore);
      } else if (type === 'CROWD_VOTES_CLEARED' || type === 'SONG_STARTED') {
        celebratedRef.current = false;
        setShowSuperSinger(false);
        setRecentVotePopup(null);
        setCrowdVotes({ totalVotes: 0, averageScore: 0 });
        seenVoteIdsRef.current.clear();
        latestCrowdScoreRef.current = 0;
        setLocalIntermission(false);
        setLocalIsPlaying(true);
        setLocalPlaybackTime(0);
        if (data?.songTitle && data?.singerName) {
          setLocalItem({
            id: data.songId || 'curr',
            songId: data.songId || 'curr',
            singerName: data.singerName,
            songTitle: data.songTitle,
            artist: data.artist || 'Karaokê',
            genre: 'Pop',
            youtubeId: data.youtubeId,
            duration: 210,
            pitchShift: 0,
            status: 'playing',
            position: 1,
            addedAt: new Date().toISOString(),
            addedBy: 'operator'
          });
        }
      } else if (type === 'INTERMISSION_STARTED' || type === 'INTERMISSION_TICK') {
        lastExternalTickRef.current = Date.now();
        setLocalIntermission(true);
        setLocalIsPlaying(false);
        if (typeof data?.countdown === 'number') {
          setLocalCountdown(data.countdown);
        }
        if (data?.nextSinger || data?.nextSong) {
          setLocalUpcomingSinger({
            singerName: data.nextSinger,
            songTitle: data.nextSong,
            artist: data.artist,
            pitchShift: data.pitchShift
          });
        }
      } else if (type === 'INTERMISSION_ENDED') {
        setLocalIntermission(false);
        setLocalCountdown(0);
      } else if (type === 'PLAYBACK_STATE_SYNC' && data) {
        const incomingSongId = data.currentQueueItem?.id || data.currentSongId || activeItemRef.current?.id;
        const alreadyStarted = !!incomingSongId && countdownFinishedSongIdRef.current === incomingSongId;
        if (typeof data.isIntermission === 'boolean' && !(alreadyStarted && data.isIntermission)) {
          setLocalIntermission((prev) => (prev === data.isIntermission ? prev : data.isIntermission));
        }
        if (typeof data.intermissionCountdown === 'number' && !alreadyStarted) {
          if (data.isIntermission) {
            lastExternalTickRef.current = Date.now();
          }
          setLocalCountdown((prev) => (prev === data.intermissionCountdown ? prev : data.intermissionCountdown));
        }
        if (typeof data.isPlaying === 'boolean') {
          setLocalIsPlaying((prev) => (prev === data.isPlaying ? prev : data.isPlaying));
        }
        if (typeof data.currentTime === 'number') {
          setLocalPlaybackTime((prev) => (prev === data.currentTime ? prev : data.currentTime));
        }
        if (typeof data.duration === 'number') {
          setLocalDuration((prev) => (prev === data.duration ? prev : data.duration));
        }
        if (typeof data.pitchShift === 'number') {
          setLocalPitchShift((prev) => (prev === data.pitchShift ? prev : data.pitchShift));
        }
        if (data.currentQueueItem) {
          setLocalItem((prev) => (prev?.id === data.currentQueueItem.id ? prev : data.currentQueueItem));
        } else if (Array.isArray(data.queue) && data.queue.length > 0) {
          const p = data.queue.find((q: any) => q.status === 'playing') || data.queue[0];
          if (p) setLocalItem((prev) => (prev?.id === p.id ? prev : p));
        }
      } else if (type === 'PLAY_REQUESTED') {
        setLocalIsPlaying(true);
      } else if (type === 'PAUSE_REQUESTED') {
        setLocalIsPlaying(false);
      } else if (type === 'STOP_REQUESTED') {
        setLocalIsPlaying(false);
        setLocalPlaybackTime(0);
      } else if (type === 'SEEK_REQUESTED') {
        if (typeof data?.time === 'number') {
          setLocalPlaybackTime(data.time);
          const iframe = document.getElementById('karaoke-youtube-player') as HTMLIFrameElement | null;
          if (iframe?.contentWindow) {
            iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [data.time, true] }), '*');
          }
        }
      } else if (type === 'PITCH_CHANGED' || type === 'PITCH_CHANGE_REQUESTED') {
        if (typeof data?.pitchShift === 'number') {
          setLocalPitchShift(data.pitchShift);
          audioEngine.setPitchShift(data.pitchShift);
        }
      } else if (type === 'REACTION_ADDED') {
        const rxId = data?.reaction?.id;
        if (!rxId || !seenReactionIdsRef.current.has(rxId)) {
          if (rxId) seenReactionIdsRef.current.add(rxId);
          setLiveReactionsTotal((prev) => prev + 1);
        }
      } else if (type === 'REACTIONS_RESET') {
        seenReactionIdsRef.current.clear();
        setLiveReactionsTotal(0);
      } else if (type === 'SONG_QUEUED' && data?.item) {
        const item = data.item;
        setLocalQueueItems((prev) => {
          if (prev.some((q) => q.id === item.id)) return prev;
          return [...prev, item];
        });
        setMobileSongAlert({
          singer: item.singerName,
          title: item.songTitle
        });
        setTimeout(() => setMobileSongAlert(null), 5500);

        if (!activeItemRef.current || (!localIsPlayingRef.current && !effectiveIsIntermissionRef.current)) {
          setLocalItem(item);
          setLocalUpcomingSinger({
            singerName: item.singerName,
            songTitle: item.songTitle,
            artist: item.artist,
            pitchShift: item.pitchShift
          });
          setLocalIntermission(true);
          setLocalCountdown(20);
          setLocalIsPlaying(false);
          setLocalPlaybackTime(0);
        }
      } else if (type === 'QUEUE_UPDATED' && Array.isArray(data)) {
        const currentId = activeItemRef.current?.id;
        const waitingItems = data.filter((q: any) => q.id !== currentId && q.status !== 'finished');
        setLocalQueueItems(waitingItems);
        if (!activeItemRef.current && data.length > 0) {
          const first = data.find((q: any) => q.status === 'playing') || data[0];
          if (first) {
            setLocalItem(first);
            setLocalUpcomingSinger({
              singerName: first.singerName,
              songTitle: first.songTitle,
              artist: first.artist,
              pitchShift: first.pitchShift
            });
            setLocalIntermission(true);
            setLocalCountdown(20);
          }
        }
      }
    });

    return () => {
      if (ch) ch.close();
      window.removeEventListener('storage', handleStorage);
      clearInterval(pollTimer);
      unsubCloud();
    };
  }, []);

  const sessionCode = event?.sessionCode || 'KARAOKE50';
  const mobileUrl = buildMobileUrl(publicBaseUrl, sessionCode);
  const effectiveQrImage = (customQrImage && !customQrImage.includes('qrcode_facil.png')) ? customQrImage : (qrDataUrl || '/qrcode_facil.png');

  useEffect(() => {
    QRCode.toDataURL(mobileUrl, {
      width: 440,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#020617',
        light: '#ffffff'
      }
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error(err));
  }, [mobileUrl]);

  // Trigger celebration confetti when score screen shows
  useEffect(() => {
    if (showingScore) {
      confetti({
        particleCount: 100,
        spread: 120,
        origin: { y: 0.6 }
      });
    }
  }, [showingScore]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setFullscreen(false)).catch(() => {});
    }
  };

  // Listen for YouTube video ending & real duration/time updates to advance queue automatically
  useEffect(() => {
    const handleYouTubeMessage = (e: MessageEvent) => {
      if (e.origin && !e.origin.includes('youtube')) return;
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        // YT Player State: 0 means video has ended
        if (data?.event === 'onStateChange' && data?.info === 0) {
          triggerSongEndedRef.current();
          return;
        }
        if (data?.event === 'infoDelivery' && data?.info) {
          if (typeof data.info.duration === 'number' && data.info.duration > 5) {
            setLocalDuration(Math.floor(data.info.duration));
          }
          if (typeof data.info.currentTime === 'number' && data.info.currentTime >= 0) {
            setLocalPlaybackTime(Math.floor(data.info.currentTime));
          }
          if (data.info.playerState === 0) {
            triggerSongEndedRef.current();
          }
        }
      } catch {}
    };

    window.addEventListener('message', handleYouTubeMessage);
    return () => window.removeEventListener('message', handleYouTubeMessage);
  }, []);

  // Programmatic YouTube playback command synchronization + listening handshake across tabs/monitors
  useEffect(() => {
    const sendListeningHandshake = () => {
      const iframe = document.getElementById('karaoke-youtube-player') as HTMLIFrameElement | null;
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: 'listening', id: 'karaoke-youtube-player', channel: 'widget' }),
          '*'
        );
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
          '*'
        );
      }
    };

    const sendPlayerCommand = (command: 'playVideo' | 'pauseVideo') => {
      const iframe = document.getElementById('karaoke-youtube-player') as HTMLIFrameElement | null;
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: command, args: '' }), '*');
        if (command === 'playVideo') {
          iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unMute', args: '' }), '*');
        }
      }
    };

    sendListeningHandshake();

    if (activeIsPlaying && !effectiveIsIntermission) {
      sendPlayerCommand('playVideo');
      const timer = setTimeout(() => {
        sendListeningHandshake();
        sendPlayerCommand('playVideo');
      }, 350);
      const timer2 = setTimeout(() => {
        sendListeningHandshake();
        sendPlayerCommand('playVideo');
      }, 900);
      return () => {
        clearTimeout(timer);
        clearTimeout(timer2);
      };
    } else {
      sendPlayerCommand('pauseVideo');
    }
  }, [activeIsPlaying, effectiveIsIntermission, activeItem?.id, activeItem?.youtubeId]);

  // Unlock browser audio context / autoplay policy on initial click or keypress
  useEffect(() => {
    const handleUserInteraction = () => {
      const iframe = document.getElementById('karaoke-youtube-player') as HTMLIFrameElement | null;
      if (iframe && iframe.contentWindow && activeIsPlaying) {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: '' }), '*');
      }
    };
    window.addEventListener('click', handleUserInteraction, { passive: true });
    window.addEventListener('keydown', handleUserInteraction, { passive: true });
    return () => {
      window.removeEventListener('click', handleUserInteraction);
      window.removeEventListener('keydown', handleUserInteraction);
    };
  }, [activeIsPlaying]);

  // Find active synchronized lyric if local song exists
  const lyrics = currentSong?.lyrics || [];
  let activeLyricIndex = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (currentTime >= lyrics[i].time) {
      activeLyricIndex = i;
    }
  }

  const currentLine = lyrics[activeLyricIndex]?.text || (currentQueueItem ? '♪ Acompanhe o vídeo e cante com o palco ♪' : 'Aguardando próxima música');
  const nextLine = lyrics[activeLyricIndex + 1]?.text || '';

  // Progress percentage
  const effectiveDuration = duration > 0 ? duration : (currentQueueItem?.duration || 210);
  const progressPercent = effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  const formatSecs = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="relative w-screen h-screen bg-neutral-950 text-white overflow-hidden flex flex-col justify-between select-none">
      {/* Emojis da plateia flutuando ao vivo na lateral direita da tela */}
      <VideoReactionsRightRail reactions={reactions} />

      {/* POPUP AO VIVO: Quando alguém der pontos no celular, aparece na tela com destaque! */}
      {recentVotePopup && (
        <div className="fixed top-20 right-8 z-50 pointer-events-none">
          <div className="bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-neutral-950 p-4 rounded-3xl shadow-[0_0_40px_rgba(245,158,11,0.6)] border-2 border-white flex items-center gap-3.5 max-w-md">
            <div className="w-12 h-12 rounded-2xl bg-neutral-950 text-amber-300 flex items-center justify-center text-2xl font-black shrink-0 shadow-md">
              ⭐
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1">
                <span>VOTO DA PLATEIA AO VIVO</span>
                <span className="w-2 h-2 rounded-full bg-rose-600" />
              </div>
              <div className="text-base font-black text-black leading-tight">
                <span className="underline decoration-amber-700">{recentVotePopup.voterName}</span> deu <span className="bg-neutral-950 text-yellow-300 px-2 py-0.5 rounded-lg font-mono">+{recentVotePopup.score} pts</span>
              </div>
              <div className="text-[11px] font-bold text-neutral-800 mt-0.5">
                Para {recentVotePopup.singerName} · Média subindo no telão!
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMEMORAÇÃO UAUUU VOCÊ É UM SUPER CANTOR (quando a pontuação chegar a 100 ou mais) */}
      {showSuperSinger && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80 backdrop-blur-md pointer-events-none">
          <div className="relative text-center p-8 sm:p-12 rounded-3xl bg-gradient-to-b from-amber-950/95 via-neutral-950 to-neutral-950 border-4 border-amber-400 shadow-[0_0_90px_rgba(251,191,36,0.8)] max-w-2xl w-full">
            <div className="w-24 h-24 mx-auto mb-4 rounded-3xl bg-gradient-to-tr from-amber-400 to-yellow-300 text-neutral-950 flex items-center justify-center text-5xl shadow-[0_0_50px_rgba(251,191,36,0.9)]">
              🏆
            </div>

            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400 text-neutral-950 text-xs sm:text-sm font-black tracking-widest uppercase mb-4 shadow-lg">
              <Sparkles className="w-4 h-4" />
              <span>SHOW HISTÓRICO · NOTA 100+</span>
              <Sparkles className="w-4 h-4" />
            </div>

            <h1 className="text-4xl sm:text-6xl font-black font-display text-transparent bg-clip-text bg-gradient-to-r from-yellow-200 via-amber-300 to-yellow-100 tracking-tight leading-tight drop-shadow-[0_0_35px_rgba(251,191,36,0.6)]">
              UAUUU! VOCÊ É UM SUPER CANTOR!
            </h1>

            <p className="text-xl sm:text-2xl font-extrabold text-white mt-3">
              A plateia foi ao delírio no palco do Karaokê!
            </p>

            <div className="mt-6 inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-amber-950/80 border border-amber-400/80 text-amber-300 text-sm font-extrabold shadow-lg">
              <span>🌟 Ovacionado pelo Público · Parabéns pelo Show! 🌟</span>
            </div>
          </div>
        </div>
      )}

      {/* Ambient Concert Backdrop (static to prevent screen flicker) */}
      <div className="absolute inset-0 z-0 pointer-events-none opacity-25">
        <div className="absolute -top-40 -left-40 w-96 h-96 rounded-full bg-cyan-600/30 blur-3xl" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 rounded-full bg-fuchsia-600/30 blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full bg-indigo-950/20 blur-3xl" />
      </div>

      {/* Top Bar for TV/Projector */}
      <header className="relative z-10 px-4 sm:px-6 py-2 flex items-center justify-between border-b border-neutral-800/80 bg-neutral-950/80 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-400 to-fuchsia-500 flex items-center justify-center text-neutral-950 font-black shadow-md shadow-cyan-500/20">
            <Mic2 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-base font-extrabold tracking-tight font-display text-white">
              {settings.establishmentName || 'KARAOKÊ 5.0'}
            </div>
            <div className="text-[10px] text-neutral-400 font-medium">
              {event?.title || 'Sessão Oficial ao Vivo'} · {event?.location || 'Palco Principal'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {effectiveIsIntermission && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-950/90 border border-amber-500/80 text-amber-300 font-mono text-xs font-black shadow-lg">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>CONTAGEM: {effectiveCountdown}s</span>
            </div>
          )}

          {pitchShift !== 0 && (
            <div className="px-2.5 py-0.5 rounded-lg bg-indigo-950/80 border border-indigo-700/80 text-xs font-mono font-bold text-indigo-300">
              TOM {pitchShift > 0 ? `+${pitchShift}` : pitchShift}
            </div>
          )}

          <div className="flex items-center gap-1.5 bg-neutral-900/80 border border-neutral-800 px-2.5 py-1 rounded-xl text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="font-semibold text-neutral-300 text-[11px]">TELÃO TV AO VIVO</span>
          </div>

          <button
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white transition-colors cursor-pointer"
            title="Tela Cheia (F11)"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className={`relative z-10 flex-1 flex flex-col items-center justify-between mx-auto w-full text-center ${currentQueueItem ? 'px-2 sm:px-4 py-1.5 max-w-[98vw]' : 'p-6 max-w-6xl'}`}>
        {/* State A: Intermission Countdown / Announcing Next Singer */}
        {effectiveIsIntermission ? (
          <div className="space-y-6 max-w-3xl w-full my-auto">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-950/90 border border-amber-500/80 text-amber-300 text-xs sm:text-sm font-black uppercase tracking-wider shadow-xl">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>PREPARE-SE PARA ENTRAR NO PALCO!</span>
              <Sparkles className="w-4 h-4 text-amber-400" />
            </div>

            <h1 className="text-3xl sm:text-5xl font-black font-display text-white tracking-tight">
              PRÓXIMO SHOW COMEÇA EM:
            </h1>

            {/* Giant Circular Countdown Timer */}
            <div
              onClick={handleSkipCountdown}
              className="relative inline-flex items-center justify-center my-6 cursor-pointer group"
              title="Clique para tocar agora (pular contagem)"
            >
              <div className={`w-64 h-64 sm:w-80 sm:h-80 md:w-96 md:h-96 rounded-full border-4 ${effectiveCountdown <= 5 ? 'border-amber-400/40' : 'border-cyan-400/30'} absolute pointer-events-none`} />
              <div className={`w-64 h-64 sm:w-80 sm:h-80 md:w-96 md:h-96 rounded-full bg-neutral-950/95 border-4 ${effectiveCountdown <= 5 ? 'border-amber-400 shadow-[0_0_100px_rgba(251,191,36,0.8)]' : 'border-cyan-400 shadow-[0_0_100px_rgba(6,182,212,0.8)]'} flex flex-col items-center justify-center relative group-hover:scale-105 transition-transform`}>
                {/* SVG Progress Ring */}
                <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none p-2" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="44" className="stroke-neutral-800/80" strokeWidth="5" fill="transparent" />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    className={`${effectiveCountdown <= 5 ? 'stroke-amber-400' : 'stroke-cyan-400'} transition-all duration-1000 ease-linear`}
                    strokeWidth="5"
                    strokeDasharray={276.46}
                    strokeDashoffset={276.46 * (1 - Math.max(0, effectiveCountdown) / (Number(settings?.countdownSeconds ?? settings?.intermissionSeconds ?? 20) || 20))}
                    strokeLinecap="round"
                    fill="transparent"
                  />
                </svg>
                <span className={`text-8xl sm:text-9xl md:text-[10rem] font-black font-mono ${effectiveCountdown <= 5 ? 'text-amber-300' : 'text-cyan-300'} tracking-tighter tabular-nums drop-shadow-[0_0_40px_rgba(6,182,212,0.8)] leading-none`}>
                  {effectiveCountdown}
                </span>
                <span className="text-xs sm:text-sm font-black text-amber-400 uppercase tracking-widest mt-2 font-mono">
                  SEGUNDOS
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                onClick={handleSkipCountdown}
                className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-neutral-950 font-black text-xs sm:text-sm uppercase tracking-wider flex items-center gap-2 shadow-xl shadow-cyan-500/25 cursor-pointer active:scale-95 transition-all"
                title="Começar música agora sem esperar a contagem"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Começar Agora (Pular {effectiveCountdown}s)</span>
              </button>
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-neutral-900/90 border border-neutral-700/80 text-cyan-300 text-xs font-bold shadow-lg">
                <span>Passando automaticamente para a próxima música da fila</span>
              </div>
            </div>

            {(() => {
              const upcoming = activeItem || nextSingerItem || nextQueueItems[0] || (localUpcomingSinger ? {
                id: 'temp-upcoming',
                songId: 'temp',
                singerName: localUpcomingSinger.singerName,
                songTitle: localUpcomingSinger.songTitle,
                artist: localUpcomingSinger.artist || 'Karaokê',
                genre: 'Pop',
                duration: 210,
                pitchShift: localUpcomingSinger.pitchShift || 0,
                status: 'playing' as const,
                addedBy: 'operator',
                timestamp: Date.now()
              } : null);
              return upcoming ? (
                <div className="p-6 sm:p-8 bg-neutral-900/95 border-2 border-cyan-500/80 rounded-3xl shadow-2xl max-w-xl mx-auto space-y-2.5">
                  <div className="text-xs uppercase text-cyan-400 font-extrabold tracking-widest flex items-center justify-center gap-1.5">
                    <Mic2 className="w-4 h-4 text-rose-400" />
                    <span>PRÓXIMO CANTOR A SUBIR NO PALCO</span>
                  </div>
                  <div className="text-4xl sm:text-5xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-rose-300 to-cyan-300 font-display">
                    {upcoming.singerName}
                  </div>
                  <div className="text-base sm:text-xl text-neutral-200 pt-1 font-bold">
                    Música: <span className="text-fuchsia-400">{upcoming.songTitle}</span>{' '}
                    <span className="text-neutral-400 text-sm font-normal">({upcoming.artist})</span>
                  </div>
                  {upcoming.pitchShift !== 0 && (
                    <div className="inline-block text-xs font-mono font-bold text-cyan-300 bg-cyan-950/80 px-2.5 py-0.5 rounded-full border border-cyan-800">
                      Tom: {upcoming.pitchShift > 0 ? `+${upcoming.pitchShift}` : upcoming.pitchShift} semitons
                    </div>
                  )}
                  <p className="text-xs text-amber-300/90 pt-1 font-semibold italic">
                    Aproxime-se do microfone! O playback iniciará automaticamente em {effectiveCountdown}s.
                  </p>
                </div>
              ) : (
                <div className="p-6 bg-neutral-900/80 border border-neutral-800 rounded-3xl max-w-md mx-auto text-sm text-neutral-400">
                  A fila está livre! Aponte a câmera do celular para pedir sua música!
                </div>
              );
            })()}
          </div>
        ) : showingScore && lastScoreData && !isPlaying ? (
          /* State B: Celebration Score Screen */
          <div className="space-y-6 animate-fade-in max-w-2xl my-auto">
            <div className="inline-flex items-center gap-2 text-amber-400 text-sm font-bold uppercase tracking-wider">
              <Award className="w-5 h-5" />
              <span>Show Finalizado!</span>
            </div>

            <h1 className="text-4xl sm:text-6xl font-black font-display text-white">
              PARABÉNS, {lastScoreData.singerName.toUpperCase()}!
            </h1>

            <div className="text-xl text-neutral-300 font-medium">
              {lastScoreData.songTitle}
            </div>

            <div className="py-6 px-12 bg-neutral-900/95 border border-neutral-800 rounded-3xl inline-block shadow-2xl shadow-cyan-950/50">
              <div className="text-xs font-bold text-neutral-400 uppercase tracking-widest mb-1">
                Pontuação Oficial
              </div>
              <div className="text-7xl sm:text-8xl font-black font-mono text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-400 tabular-nums">
                {lastScoreData.finalScore}
              </div>

              {/* Detalhamento: Microfone da Mesa + Presença + Ajuda da Plateia */}
              <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-neutral-800/80 text-xs">
                <div className="bg-neutral-950 p-2.5 rounded-xl border border-neutral-800">
                  <div className="text-[10px] text-cyan-400 font-bold uppercase">Afinação (Mic)</div>
                  <div className="text-lg font-black font-mono text-white">{lastScoreData.vocalScore || 90}%</div>
                </div>
                <div className="bg-neutral-950 p-2.5 rounded-xl border border-neutral-800">
                  <div className="text-[10px] text-fuchsia-400 font-bold uppercase">Energia</div>
                  <div className="text-lg font-black font-mono text-white">{lastScoreData.energyScore || 88}%</div>
                </div>
                <div className="bg-neutral-950 p-2.5 rounded-xl border border-neutral-800">
                  <div className="text-[10px] text-amber-400 font-bold uppercase">Plateia (Celular)</div>
                  <div className="text-lg font-black font-mono text-white">⭐ {lastScoreData.crowdScore || 92}</div>
                </div>
              </div>

              <div className="mt-3 text-xs font-bold text-rose-400 flex items-center justify-center gap-1.5">
                <Flame className="w-4 h-4 fill-rose-500" />
                <span>+{lastScoreData.reactions} REAÇÕES DA PLATEIA</span>
              </div>
            </div>

            {effectiveNextQueue[0] && (
              <div className="text-sm font-semibold text-neutral-400">
                A seguir: <strong className="text-white">{effectiveNextQueue[0].singerName}</strong> ({effectiveNextQueue[0].songTitle})
              </div>
            )}
          </div>
        ) : activeItem ? (
          /* State C: Active Karaoke Performance */
          <div className="w-full flex flex-col justify-between h-full py-1 space-y-2">
            {/* Informações da Música Compactas (Menores para dar espaço total ao vídeo) */}
            <div className="w-full flex items-center justify-between gap-3 px-3.5 py-1.5 rounded-xl bg-neutral-900/90 border border-neutral-800/90 backdrop-blur-md shadow-md text-left shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shrink-0" />
                <div className="truncate">
                  <span className="text-xs sm:text-sm font-extrabold text-white mr-1.5">
                    {activeItem.songTitle}
                  </span>
                  <span className="text-[11px] text-neutral-400 font-medium hidden sm:inline">
                    · {activeItem.artist}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-cyan-950/90 border border-cyan-500/60 text-cyan-300 font-bold text-[11px] shrink-0 flex items-center gap-1">
                  <Mic2 className="w-3 h-3 text-cyan-400" />
                  <span>{activeItem.singerName}</span>
                </span>
                {activePitchShift !== 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-950 text-indigo-300 font-mono font-bold text-[10px] shrink-0 border border-indigo-700/60">
                    TOM {activePitchShift > 0 ? `+${activePitchShift}` : activePitchShift}
                  </span>
                )}
              </div>

              {/* Medidor Compacto de Afinação e Pontuação da Plateia */}
              <div className="flex items-center gap-2 shrink-0">
                {vocalMetrics.note !== '--' && (
                  <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-neutral-950 border border-neutral-700 text-emerald-400">
                    {vocalMetrics.note}
                  </span>
                )}
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-gradient-to-r from-amber-950/90 to-yellow-950/90 border border-amber-500/60 text-amber-300 font-mono text-xs font-black shadow-lg">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span>{crowdVotes.averageScore > 0 ? `${crowdVotes.averageScore} / 200 pts` : '0 / 200 pts'}</span>
                  {crowdVotes.averageScore >= 200 ? (
                    <span className="ml-1 text-[9px] bg-gradient-to-r from-amber-400 to-yellow-300 text-neutral-950 font-black px-1.5 py-0.5 rounded-full">
                      200 MAX!
                    </span>
                  ) : crowdVotes.averageScore >= 100 ? (
                    <span className="ml-1 text-[9px] bg-amber-400 text-neutral-950 font-black px-1.5 py-0.5 rounded-full">
                      SUPER!
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-950/80 border border-rose-500/40 text-rose-300 font-mono text-xs font-bold shadow-md">
                  <Flame className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                  <span>+{liveReactionsTotal}</span>
                </div>
              </div>
            </div>

            {/* TELA DO VÍDEO EXPANDIDA (CINEMA 16:9 TELA CHEIA) */}
            {activeItem.youtubeId ? (
              <div className="flex-1 w-full my-auto relative rounded-2xl overflow-hidden bg-black border border-neutral-800/90 shadow-2xl flex items-center justify-center min-h-[73vh] max-h-[83vh] aspect-video">
                <iframe
                  id="karaoke-youtube-player"
                  key={`karaoke-yt-${activeItem.id}-${activeItem.youtubeId}`}
                  src={`https://www.youtube-nocookie.com/embed/${activeItem.youtubeId}?autoplay=1&enablejsapi=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3&playsinline=1&disablekb=1&fs=0${typeof window !== 'undefined' && window.location.origin ? `&origin=${encodeURIComponent(window.location.origin)}` : ''}`}
                  title={activeItem.songTitle}
                  className="w-full h-full border-0 pointer-events-none"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  sandbox="allow-scripts allow-same-origin allow-presentation allow-forms allow-popups"
                  onLoad={() => {
                    const iframe = document.getElementById('karaoke-youtube-player') as HTMLIFrameElement | null;
                    if (iframe?.contentWindow) {
                      iframe.contentWindow.postMessage(
                        JSON.stringify({ event: 'listening', id: 'karaoke-youtube-player', channel: 'widget' }),
                        '*'
                      );
                      iframe.contentWindow.postMessage(
                        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
                        '*'
                      );
                      if (!effectiveIsIntermission && activeIsPlaying) {
                        setTimeout(() => {
                          iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: '' }), '*');
                        }, 250);
                      }
                    }
                  }}
                />
                <div className="absolute top-2.5 right-2.5 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-lg border border-neutral-700/80 flex items-center gap-1.5 pointer-events-none text-[10px] font-bold text-neutral-300">
                  <Youtube className="w-3.5 h-3.5 text-rose-500" />
                  <span>YOUTUBE KARAOKÊ OFICIAL</span>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center space-y-5 px-4 my-auto relative w-full min-h-[70vh]">
                <div className="text-3xl sm:text-5xl lg:text-6xl font-black font-display text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-300 to-amber-100 tracking-tight leading-snug drop-shadow-md">
                  "{currentLine}"
                </div>

                {nextLine && (
                  <div className="text-xl sm:text-2xl font-medium text-neutral-400/80 tracking-normal transition-all duration-300">
                    {nextLine}
                  </div>
                )}
              </div>
            )}

            {/* Song Progress Bar */}
            <div className="w-full space-y-1 shrink-0">
              <div className="w-full bg-neutral-900 h-2 rounded-full overflow-hidden border border-neutral-800">
                <div
                  className="bg-gradient-to-r from-cyan-500 via-fuchsia-500 to-amber-400 h-full transition-all duration-500 rounded-full"
                  style={{ width: `${Math.min(100, Math.max(0, (activeTime / Math.max(1, activeDuration)) * 100))}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-neutral-400 px-1">
                <span>{formatSecs(activeTime)}</span>
                <span className="text-cyan-400 font-bold">{Math.round(Math.min(100, Math.max(0, (activeTime / Math.max(1, activeDuration)) * 100)))}%</span>
                <span>{formatSecs(activeDuration)}</span>
              </div>
            </div>

            {/* QR Code maior no canto inferior direito sem reduzir o karaokê em tela cheia */}
            {showQrDuringSongs && effectiveQrImage && (
              <div className="fixed bottom-16 right-4 z-40 bg-neutral-950/90 backdrop-blur-md p-2 rounded-2xl border border-cyan-500/60 shadow-2xl flex flex-col items-center gap-1.5 pointer-events-auto">
                <div className="bg-white p-1.5 rounded-xl shrink-0 shadow-sm">
                  <img
                    src={effectiveQrImage}
                    alt="QR Code para pedir música"
                    className="w-28 h-28 sm:w-32 sm:h-32 xl:w-36 xl:h-36 object-contain rounded-lg"
                  />
                </div>
                <div className="text-center leading-tight px-1">
                  <div className="text-[10px] font-bold text-cyan-400 uppercase tracking-wider flex items-center justify-center gap-1">
                    <Smartphone className="w-3 h-3 text-cyan-400" />
                    <span>Peça sua música</span>
                  </div>
                  <div className="text-[10px] text-neutral-300 font-semibold">Aponte o celular</div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* State D: Empty Queue (Standby Mode - ONLY songs queued by guests/operator will play) */
          <div className="space-y-6 max-w-xl">
            <div className="w-16 h-16 rounded-2xl bg-cyan-950/60 border border-cyan-800 text-cyan-400 flex items-center justify-center mx-auto shadow-xl shadow-cyan-950/40">
              <Music2 className="w-8 h-8" />
            </div>

            <h1 className="text-4xl sm:text-5xl font-black font-display text-white tracking-tight">
              PEÇA SUA MÚSICA E CANTE!
            </h1>
            <p className="text-base text-neutral-300 leading-relaxed max-w-lg mx-auto">
              Aponte a câmera do seu celular para o QR Code para buscar qualquer música no YouTube e entrar na fila. Sem login, sem senha e sem instalar nada!
            </p>

            <div className="p-4 bg-white rounded-3xl inline-block shadow-2xl shadow-cyan-950/60 mx-auto transition-transform hover:scale-105">
              {effectiveQrImage ? (
                <img
                  src={effectiveQrImage}
                  alt="QR Code para o público cantar"
                  className="w-56 h-56 sm:w-64 sm:h-64 object-contain rounded-xl"
                />
              ) : (
                <div className="w-56 h-56 flex flex-col items-center justify-center text-neutral-500 gap-2">
                  <QrIcon className="w-10 h-10 text-cyan-500" />
                  <span className="text-xs">Gerando QR Code...</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-xs font-mono text-cyan-300 font-bold bg-neutral-900/90 py-2 px-5 rounded-2xl border border-neutral-800 inline-block shadow-lg">
                Link direto: <strong className="text-white select-all">{mobileUrl}</strong>
              </div>
              <div className="text-xs text-neutral-400 font-medium">
                Conecte no mesmo Wi-Fi para abrir direto no navegador do celular!
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer ticker with next singers and mobile QR hint */}
      <footer className="relative z-10 px-8 py-3.5 bg-neutral-950/80 backdrop-blur-md border-t border-neutral-800/80 flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Next singers */}
        <div className="flex items-center gap-3 text-xs text-neutral-300">
          <span className="font-bold uppercase tracking-wider text-fuchsia-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Na Fila:</span>
          </span>
          {effectiveNextQueue.length > 0 ? (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
              {effectiveNextQueue.slice(0, 3).map((item, i) => (
                <div
                  key={`${item.id}-${i}`}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-neutral-900 border border-neutral-800"
                >
                  <span className="font-mono text-neutral-500 font-bold">#{i + 1}</span>
                  <span className="font-bold text-white">{item.singerName}</span>
                  <span className="text-neutral-400 truncate max-w-[120px]">({item.songTitle})</span>
                </div>
              ))}
              {effectiveNextQueue.length > 3 && (
                <span className="text-neutral-400 font-bold">+{effectiveNextQueue.length - 3} mais</span>
              )}
            </div>
          ) : (
            <span className="text-neutral-500 italic">Nenhum cantor aguardando no momento</span>
          )}
        </div>

        {/* Call to action for smartphone scan */}
        <div className="flex items-center gap-2 text-xs font-bold text-neutral-400">
          <span>Escaneie pelo celular para pedir sua música e reagir</span>
          <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
        </div>
      </footer>

      {/* Floating notification when audience adds song via mobile */}
      {mobileSongAlert && (
        <div className="fixed bottom-16 left-8 z-50 bg-neutral-950/95 border-2 border-cyan-400 text-white px-5 py-3 rounded-2xl shadow-2xl shadow-cyan-500/40 flex items-center gap-3 max-w-md backdrop-blur-md">
          <div className="w-10 h-10 rounded-xl bg-cyan-950 border border-cyan-700 flex items-center justify-center text-cyan-400 shrink-0">
            <Smartphone className="w-5 h-5 text-cyan-400" />
          </div>
          <div className="min-w-0 text-left">
            <div className="text-xs font-black text-cyan-300 uppercase tracking-wide truncate">
              📱 Pedido pelo Celular!
            </div>
            <div className="text-sm font-bold text-white truncate">
              {mobileSongAlert.singer}: <span className="text-cyan-400">{mobileSongAlert.title}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
