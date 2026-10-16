import React, { useState, useEffect } from 'react';
import {
  X,
  Mic,
  Bluetooth,
  Sliders,
  CheckCircle2,
  Volume2,
  Music,
  Radio,
  RefreshCw,
  Info
} from 'lucide-react';
import { audioEngine } from '../services/audioEngine';
import { VocalMetrics } from '../types';

interface MicrophoneSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onMicStateChange?: (active: boolean) => void;
}

export const MicrophoneSetupModal: React.FC<MicrophoneSetupModalProps> = ({
  isOpen,
  onClose,
  onMicStateChange
}) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [testMetrics, setTestMetrics] = useState<VocalMetrics>({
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

  const loadDevices = async () => {
    setLoading(true);
    try {
      const list = await audioEngine.getAudioInputDevices();
      setDevices(list);
      if (list.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(list[0].deviceId);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadDevices();
      setIsCapturing(audioEngine.isMicrophoneActive());
    }
  }, [isOpen]);

  const handleStartCapture = async () => {
    setLoading(true);
    try {
      const success = await audioEngine.startMicrophone(selectedDeviceId || undefined, (metrics) => {
        setTestMetrics(metrics);
      });
      setIsCapturing(success);
      onMicStateChange?.(success);
    } finally {
      setLoading(false);
    }
  };

  const handleStopCapture = () => {
    audioEngine.stopMicrophone();
    setIsCapturing(false);
    onMicStateChange?.(false);
    setTestMetrics({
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
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-neutral-400 hover:text-white p-1 rounded-xl bg-neutral-800/80 hover:bg-neutral-700 transition-colors"
          aria-label="Fechar"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/80 border border-cyan-700 text-cyan-400 text-xs font-bold mb-3 shadow-sm">
          <Bluetooth className="w-4 h-4 text-cyan-400" />
          <span>MESA DE SOM BLUETOOTH & MICROFONE</span>
        </div>

        <h2 className="text-2xl font-bold font-display text-white">
          Configuração do Microfone
        </h2>
        <p className="text-xs text-neutral-400 mt-1 mb-5">
          Conecte a mesa de som via Bluetooth ou cabo de áudio para o aplicativo escutar, avaliar a afinação e pontuar o cantor em tempo real.
        </p>

        {/* Setup Flow Diagram */}
        <div className="p-3.5 bg-neutral-950 rounded-2xl border border-neutral-800/80 text-xs space-y-2 mb-5">
          <div className="font-semibold text-neutral-300 flex items-center gap-1.5 text-[11px] uppercase tracking-wider">
            <Info className="w-3.5 h-3.5 text-cyan-400" />
            <span>Fluxo de Conexão:</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
            <div className="bg-neutral-900 p-2 rounded-xl border border-neutral-800">
              <Mic className="w-4 h-4 mx-auto mb-1 text-rose-400" />
              <div className="font-bold text-white">1. Microfone</div>
              <div className="text-neutral-500">Ligado na Mesa</div>
            </div>
            <div className="bg-neutral-900 p-2 rounded-xl border border-neutral-800">
              <Sliders className="w-4 h-4 mx-auto mb-1 text-cyan-400" />
              <div className="font-bold text-white">2. Mesa de Som</div>
              <div className="text-neutral-500">Bluetooth / Linha</div>
            </div>
            <div className="bg-neutral-900 p-2 rounded-xl border border-neutral-800">
              <Bluetooth className="w-4 h-4 mx-auto mb-1 text-emerald-400" />
              <div className="font-bold text-white">3. Aplicativo</div>
              <div className="text-neutral-500">Pontua ao Vivo</div>
            </div>
          </div>
        </div>

        {/* Audio Input Device Select */}
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-neutral-300">
                Dispositivo de Entrada de Áudio:
              </label>
              <button
                onClick={loadDevices}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
                disabled={loading}
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>Atualizar Lista</span>
              </button>
            </div>

            <select
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              disabled={isCapturing}
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500"
            >
              {devices.length === 0 ? (
                <option value="">Dispositivo Padrão (Entrada P2/Bluetooth/Sistema)</option>
              ) : (
                devices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Entrada de Áudio #${idx + 1}`}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Test Signal Monitor */}
          <div className="p-4 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-cyan-400" />
                <span>Teste de Sinal ao Vivo:</span>
              </span>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
                isCapturing ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-neutral-800 text-neutral-400'
              }`}>
                {isCapturing ? 'ESCUTANDO VOZ' : 'DESCONECTADO'}
              </span>
            </div>

            {/* VU Meter Bar */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono text-neutral-400">
                <span>Nível de Entrada (VU):</span>
                <span>{testMetrics.volume}%</span>
              </div>
              <div className="w-full bg-neutral-900 h-3 rounded-full overflow-hidden border border-neutral-800 flex">
                <div
                  className="bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500 h-full transition-all duration-75"
                  style={{ width: `${testMetrics.volume}%` }}
                />
              </div>
            </div>

            {/* Note & Pitch Feedback */}
            <div className="flex items-center justify-between pt-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-neutral-400 text-[11px]">Nota Detectada:</span>
                <span className="text-sm font-black font-mono px-2 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-cyan-300">
                  {testMetrics.note}
                </span>
                {testMetrics.pitchHz > 0 && (
                  <span className="text-[10px] font-mono text-neutral-500">
                    {testMetrics.pitchHz} Hz
                  </span>
                )}
              </div>

              <div className="text-right">
                <span className="text-neutral-400 text-[11px]">Pontuação Vocal: </span>
                <strong className="text-emerald-400 font-mono text-sm">{testMetrics.vocalScore} pts</strong>
              </div>
            </div>
          </div>

          {/* Action Button */}
          <div className="pt-2 flex gap-3">
            {!isCapturing ? (
              <button
                onClick={handleStartCapture}
                disabled={loading}
                className="flex-1 py-3 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-400/20 transition-all cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>Ativar Captura do Microfone da Mesa</span>
              </button>
            ) : (
              <button
                onClick={handleStopCapture}
                className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Pausar Captura do Microfone</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="py-3 px-5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-semibold text-xs transition-colors"
            >
              Concluído
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
