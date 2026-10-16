import React from 'react';
import { Mic, Activity, Users, Star, Music, Volume2 } from 'lucide-react';
import { VocalMetrics } from '../types';

interface VocalScoreLiveMeterProps {
  metrics: VocalMetrics;
  isMicActive: boolean;
  crowdAverage: number;
  totalCrowdVotes: number;
  onOpenMicConfig?: () => void;
  compact?: boolean;
}

export const VocalScoreLiveMeter: React.FC<VocalScoreLiveMeterProps> = ({
  metrics,
  isMicActive,
  crowdAverage,
  totalCrowdVotes,
  onOpenMicConfig,
  compact = false
}) => {
  // Determine pitch accuracy color
  const absCents = Math.abs(metrics.cents);
  const pitchColor =
    absCents <= 18
      ? 'text-emerald-400 border-emerald-500/80 bg-emerald-950/60'
      : absCents <= 35
      ? 'text-amber-400 border-amber-500/80 bg-amber-950/60'
      : 'text-rose-400 border-rose-500/80 bg-rose-950/60';

  const pitchText =
    metrics.note === '--'
      ? 'Aguardando voz...'
      : absCents <= 18
      ? 'Afinado!'
      : metrics.cents > 0
      ? 'Ligeiramente agudo'
      : 'Ligeiramente grave';

  if (compact) {
    return (
      <div className="flex items-center gap-3 bg-neutral-950/90 border border-neutral-800 backdrop-blur-md px-3 py-1.5 rounded-xl shadow-lg">
        {/* Mic Signal */}
        <div className="flex items-center gap-1.5">
          <div className={`p-1 rounded-lg ${isMicActive ? 'bg-cyan-500/20 text-cyan-400' : 'bg-neutral-800 text-neutral-500'}`}>
            <Mic className="w-3.5 h-3.5" />
          </div>
          <div className="w-12 bg-neutral-800 h-2 rounded-full overflow-hidden">
            <div
              className="bg-emerald-400 h-full transition-all duration-75"
              style={{ width: `${metrics.volume}%` }}
            />
          </div>
        </div>

        {/* Note */}
        {metrics.note !== '--' && (
          <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold border ${pitchColor}`}>
            {metrics.note}
          </span>
        )}

        {/* Vocal Score */}
        <div className="flex items-center gap-1 text-xs font-bold text-white">
          <Activity className="w-3.5 h-3.5 text-cyan-400" />
          <span>Voz: <strong className="text-cyan-300 font-mono">{metrics.vocalScore}</strong></span>
        </div>

        {/* Crowd Help */}
        <div className="flex items-center gap-1 text-xs font-bold text-white border-l border-neutral-800 pl-3">
          <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
          <span>Plateia: <strong className="text-amber-300 font-mono">{crowdAverage}</strong></span>
          <span className="text-[10px] text-neutral-400">({totalCrowdVotes})</span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-neutral-950/90 border border-neutral-800/90 backdrop-blur-md p-3 rounded-2xl shadow-xl flex flex-wrap items-center justify-between gap-3 text-white">
      {/* 1. Microfone da Mesa Bluetooth */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMicConfig}
          className={`p-2.5 rounded-xl border flex items-center justify-center transition-all ${
            isMicActive
              ? 'bg-cyan-950/60 border-cyan-500/60 text-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.3)]'
              : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
          }`}
          title="Configurar entrada do microfone da mesa"
        >
          <Mic className="w-5 h-5 animate-pulse" />
        </button>

        <div>
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-400">
            <span className={`w-2 h-2 rounded-full ${isMicActive ? 'bg-cyan-400 animate-ping' : 'bg-neutral-600'}`} />
            <span>Mesa Bluetooth & Microfone</span>
          </div>

          <div className="flex items-center gap-2 mt-1">
            {/* VU Meter */}
            <div className="w-20 bg-neutral-900 border border-neutral-800 h-2.5 rounded-full overflow-hidden flex">
              <div
                className="bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 h-full transition-all duration-75"
                style={{ width: `${metrics.volume}%` }}
              />
            </div>
            <span className="text-[10px] font-mono text-neutral-400">{metrics.volume}% VU</span>
          </div>
        </div>
      </div>

      {/* 2. Afinador Vocal em Tempo Real (Nota e Afinação) */}
      <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-neutral-900/80 border border-neutral-800">
        <Music className="w-4 h-4 text-cyan-400" />
        <div>
          <div className="text-[9px] uppercase font-bold text-neutral-400 tracking-wider">AFINAÇÃO VOCAL</div>
          <div className="flex items-center gap-2">
            <span className={`text-base font-black font-mono px-2 py-0.5 rounded-lg border ${pitchColor}`}>
              {metrics.note}
            </span>
            <span className="text-xs font-semibold text-neutral-300">
              {pitchText}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Pontuação Vocal do Microfone */}
      <div className="flex items-center gap-3">
        <div className="text-right">
          <div className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider">Pontuação da Voz</div>
          <div className="text-2xl font-black font-display text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-emerald-400">
            {metrics.vocalScore} <span className="text-xs font-sans text-neutral-400 font-normal">pts</span>
          </div>
        </div>

        {/* 4. Votação da Plateia pelo Celular */}
        <div className="border-l border-neutral-800 pl-3 text-right">
          <div className="text-[10px] text-neutral-400 uppercase font-bold tracking-wider flex items-center justify-end gap-1">
            <Users className="w-3 h-3 text-amber-400" />
            <span>Ajuda da Plateia</span>
          </div>
          <div className="text-2xl font-black font-display text-amber-300 flex items-center justify-end gap-1">
            <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
            <span>{crowdAverage}</span>
          </div>
          <div className="text-[10px] text-neutral-400">{totalCrowdVotes} votos no celular</div>
        </div>
      </div>
    </div>
  );
};
