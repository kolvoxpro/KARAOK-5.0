import React, { useEffect, useState, useRef } from 'react';
import { LiveReaction } from '../types';
import { api } from '../services/api';
import { cloudSync } from '../services/cloudSync';

interface FloatingRailItem {
  key: string;
  emoji: string;
  senderName: string;
  type: string;
}

interface VideoReactionsRightRailProps {
  reactions?: LiveReaction[];
}

export const VideoReactionsRightRail: React.FC<VideoReactionsRightRailProps> = ({ reactions = [] }) => {
  const [activeItems, setActiveItems] = useState<FloatingRailItem[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const isFirstMountRef = useRef<boolean>(true);

  // Helper to push a floating reaction item to screen
  const pushFloatingReaction = (r: LiveReaction) => {
    if (!r || !r.id || seenIdsRef.current.has(r.id)) return;
    seenIdsRef.current.add(r.id);

    const itemKey = `${r.id}-${Date.now()}-${Math.random()}`;
    const newItem: FloatingRailItem = {
      key: itemKey,
      emoji: r.emoji || '👏',
      senderName: r.senderName || 'Convidado',
      type: r.type || 'applause'
    };

    setActiveItems((prev) => [...prev.slice(-7), newItem]);

    // Disappear after 3.2s
    setTimeout(() => {
      setActiveItems((prev) => prev.filter((i) => i.key !== itemKey));
    }, 3200);
  };

  // 1. Process reactions passed via props
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      // Mark initial loaded reactions as seen so old history is not spammed on mount
      if (reactions && reactions.length > 0) {
        reactions.forEach((r) => seenIdsRef.current.add(r.id));
      }
      return;
    }

    if (!reactions || reactions.length === 0) return;
    const brandNew = reactions.filter((r) => !seenIdsRef.current.has(r.id));
    brandNew.forEach(pushFloatingReaction);
  }, [reactions]);

  // 2. Direct real-time sync: BroadcastChannel + SSE + 600ms polling fallback
  useEffect(() => {
    // A. Cross-tab BroadcastChannel
    let ch: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      ch = new BroadcastChannel('karaoke50_channel');
      ch.onmessage = (e) => {
        if (e.data?.type === 'REACTION_ADDED' && e.data?.data?.reaction) {
          pushFloatingReaction(e.data.data.reaction);
        }
      };
    }

    // B. LocalStorage storage event
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'karaoke50_live_reaction' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed.reaction) pushFloatingReaction(parsed.reaction);
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);

    // C. Reactions handled via cloudSync subscription below

    // D. 600ms Polling fallback for guaranteed multi-device delivery
    const pollTimer = setInterval(async () => {
      try {
        const res = await api.getReactions(0);
        if (res?.recent && res.recent.length > 0) {
          const unseen = res.recent.filter((r) => !seenIdsRef.current.has(r.id));
          unseen.forEach(pushFloatingReaction);
        }
      } catch {}
    }, 600);

    // E. Cloud relay subscription for separate cellphones across any network
    const unsubscribeCloud = cloudSync.subscribe((msg) => {
      if (msg.type === 'REACTION_ADDED' && msg.data?.reaction) {
        pushFloatingReaction(msg.data.reaction);
      }
    });

    return () => {
      if (ch) ch.close();
      window.removeEventListener('storage', handleStorage);
      clearInterval(pollTimer);
      unsubscribeCloud();
    };
  }, []);

  if (activeItems.length === 0) return null;

  const getBadgeStyle = (type: string) => {
    switch (type) {
      case 'fire':
        return 'border-rose-500/90 shadow-[0_0_20px_rgba(244,63,94,0.45)] text-rose-300';
      case 'heart':
        return 'border-pink-500/90 shadow-[0_0_20px_rgba(236,72,153,0.45)] text-pink-300';
      case 'star':
        return 'border-amber-400/90 shadow-[0_0_20px_rgba(251,191,36,0.45)] text-amber-200';
      case 'mic':
        return 'border-cyan-400/90 shadow-[0_0_20px_rgba(6,182,212,0.45)] text-cyan-200';
      case 'rocket':
        return 'border-purple-500/90 shadow-[0_0_20px_rgba(168,85,247,0.45)] text-purple-200';
      default:
        return 'border-emerald-400/90 shadow-[0_0_20px_rgba(52,211,153,0.45)] text-emerald-200';
    }
  };

  return (
    <div className="fixed right-6 bottom-20 z-50 pointer-events-none flex flex-col items-end space-y-3 max-w-[280px] select-none">
      {activeItems.map((item) => (
        <div
          key={item.key}
          className={`animate-float-right-rail flex items-center gap-3 bg-neutral-950/95 border-2 backdrop-blur-md px-4 py-2.5 rounded-2xl ${getBadgeStyle(item.type)}`}
        >
          <span className="text-4xl animate-bounce leading-none drop-shadow-lg shrink-0">
            {item.emoji}
          </span>
          <div className="text-right leading-tight max-w-[170px] min-w-0">
            <span className="block text-sm font-black text-white truncate drop-shadow">
              {item.senderName}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
              Plateia ao Vivo
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};
