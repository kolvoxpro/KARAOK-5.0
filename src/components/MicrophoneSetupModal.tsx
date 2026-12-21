import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Mic,
  Bluetooth,
  Sliders,
  CheckCircle2,
  Volume2,
  RefreshCw,
  Info,
  Search,
  AlertCircle,
  RotateCcw
} from 'lucide-react';
import { audioEngine, isBluetoothLikeDevice, BluetoothScanResult } from '../services/audioEngine';
import { VocalMetrics } from '../types';

interface MicrophoneSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onMicStateChange?: (active: boolean) => void;
}

const INITIAL_METRICS: VocalMetrics = {
  volume: 0,
  isSinging: false,
  pitchHz: 0,
  note: '--',
  cents: 0,
  clarity: 0,
  vocalScore: 0,
  energyScore: 0,
  totalSingingSeconds: 0
};

export const MicrophoneSetupModal: React.FC<MicrophoneSetupModalProps> = ({
  isOpen,
  onClose,
  onMicStateChange
}) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [loading, setLoading] = useState(false);
  const [scanningBt, setScanningBt] = useState(false);
  const [btResult, setBtResult] = useState<BluetoothScanResult | null>(null);
  const [btAvailability, setBtAvailability] = useState<'checking' | 'available' | 'unavailable' | 'unsupported'>('checking');
  const [authorizedBleDevices, setAuthorizedBleDevices] = useState<Array<{ id: string; name: string }>>([]);
  const [pairedBtName, setPairedBtName] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [notesHit, setNotesHit] = useState<number>(0);
  const [testMetrics, setTestMetrics] = useState<VocalMetrics>(INITIAL_METRICS);

  const applyDeviceList = useCallback((list: MediaDeviceInfo[]) => {
    setDevices(list);
    if (list.length === 0) return;

    const savedId = audioEngine.getSelectedDeviceId();
    setSelectedDeviceId((prev) => {
      if (prev && list.some((d) => d.deviceId === prev)) return prev;
      if (savedId && list.some((d) => d.deviceId === savedId)) return savedId;
      const btMatch = list.find((d) => isBluetoothLikeDevice(d.label));
      if (btMatch) return btMatch.deviceId;
      return list[0].deviceId;
    });
  }, []);

  const loadDevices = useCallback(
    async (requestPermission = false) => {
      setLoading(true);
      setMicError(null);
      try {
        if (requestPermission) {
          const result = await audioEngine.requestPermissionAndGetDevices();
          applyDeviceList(result.devices);
          const outs = await audioEngine.getAudioOutputDevices();
          setOutputDevices(outs);
          if (!result.permissionGranted && result.errorMessage) {
            setMicError(result.errorMessage);
          }
          return result.devices;
        } else {
          const list = await audioEngine.getAudioInputDevices();
          applyDeviceList(list);
          const outs = await audioEngine.getAudioOutputDevices();
          setOutputDevices(outs);
          return list;
        }
      } finally {
        setLoading(false);
      }
    },
    [applyDeviceList]
  );

  useEffect(() => {
    if (!isOpen) return;

    setPairedBtName(audioEngine.getPairedBluetoothName());
    setIsCapturing(audioEngine.isMicrophoneActive());
    setTestMetrics(audioEngine.getVocalMetrics());
    setNotesHit(audioEngine.getDistinctNotesCount());
    setMicError(audioEngine.getLastError());

    loadDevices(false);
    audioEngine.checkBluetoothAvailability().then(setBtAvailability);
    audioEngine.getAuthorizedBluetoothDevices().then(setAuthorizedBleDevices);

    const unsubscribe = audioEngine.subscribeMetrics((metrics) => {
      setTestMetrics(metrics);
      setNotesHit(audioEngine.getDistinctNotesCount());
    });

    const handleDeviceChange = () => {
      loadDevices(false);
    };

    if (navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    }

    return () => {
      unsubscribe();
      if (navigator.mediaDevices?.removeEventListener) {
        navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      }
    };
  }, [isOpen, loadDevices]);

  const handleScanBluetooth = async () => {
    setScanningBt(true);
    setHasSearched(true);
    setBtResult(null);
    setMicError(null);
    try {
      // 1. Trigger in-page Web Bluetooth picker (when allowed by browser/top-level HTTPS)
      const result = await audioEngine.scanBluetoothDevice();
      setBtResult(result);
      if (result.ok && result.deviceName) {
        setPairedBtName(result.deviceName);
      }
      audioEngine.checkBluetoothAvailability().then(setBtAvailability);
      audioEngine.getAuthorizedBluetoothDevices().then(setAuthorizedBleDevices);

      // 2. Always scan & unlock real OS-paired Bluetooth / USB / mic audio inputs right inside the modal
      const foundDevices = await loadDevices(true);
      const btInput = foundDevices.find((d) => isBluetoothLikeDevice(d.label));
      if (btInput) {
        setSelectedDeviceId(btInput.deviceId);
        audioEngine.setSelectedDeviceId(btInput.deviceId);
      }
    } finally {
      setScanningBt(false);
    }
  };

  const handleConnectDevice = async (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    audioEngine.setSelectedDeviceId(deviceId || null);
    setLoading(true);
    setMicError(null);
    try {
      const success = await audioEngine.startMicrophone(deviceId || undefined);
      setIsCapturing(success);
      onMicStateChange?.(success);
      if (success) {
        setTestMetrics(audioEngine.getVocalMetrics());
        setNotesHit(audioEngine.getDistinctNotesCount());
        const updatedList = await audioEngine.getAudioInputDevices();
        applyDeviceList(updatedList);
      } else {
        setMicError(audioEngine.getLastError() || 'Não foi possível conectar esta entrada de áudio.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStartCapture = async () => {
    await handleConnectDevice(selectedDeviceId);
  };

  const handleStopCapture = () => {
    audioEngine.stopMicrophone(true);
    setIsCapturing(false);
    onMicStateChange?.(false);
    setTestMetrics(INITIAL_METRICS);
    setNotesHit(0);
    setMicError(null);
  };

  const handleResetScore = () => {
    audioEngine.resetVocalPerformance();
    setNotesHit(0);
  };

  if (!isOpen) return null;

  const hasDeviceLabels = devices.some((d) => d.label && d.label.trim().length > 0);
  const selectedDevice = devices.find((d) => d.deviceId === selectedDeviceId);
  const absCents = Math.abs(testMetrics.cents);
  const tuningLabel =
    testMetrics.note === '--'
      ? 'Cante para pontuar'
      : absCents <= 18
      ? 'Afinado!'
      : absCents <= 35
      ? 'Próximo do tom'
      : testMetrics.cents > 0
      ? 'Agudo'
      : 'Grave';

  const tuningClass =
    testMetrics.note === '--'
      ? 'text-neutral-400'
      : absCents <= 18
      ? 'text-emerald-400'
      : absCents <= 35
      ? 'text-amber-400'
      : 'text-rose-400';

  const step1Done = Boolean(pairedBtName || hasDeviceLabels || isCapturing);
  const step2Done = Boolean(selectedDeviceId || isCapturing);
  const step3Done = isCapturing;

  // Put Bluetooth / mixer / USB inputs first for quick one-tap connection
  const sortedDevices = [...devices].sort((a, b) => {
    const aBt = isBluetoothLikeDevice(a.label) ? 1 : 0;
    const bBt = isBluetoothLikeDevice(b.label) ? 1 : 0;
    return bBt - aBt;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-2xl relative my-auto">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-neutral-400 hover:text-white p-1 rounded-xl bg-neutral-800/80 hover:bg-neutral-700 transition-colors cursor-pointer"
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
          Pesquise e toque na mesa de som ou microfone para conectar direto. A pontuação começa em 0 e sobe conforme você alcança os tons.
        </p>

        {/* Interactive Setup Flow + In-Modal Bluetooth & Audio Scanner */}
        <div className="p-3.5 bg-neutral-950 rounded-2xl border border-neutral-800/80 text-xs space-y-3 mb-5">
          <div className="font-semibold text-neutral-300 flex items-center justify-between text-[11px] uppercase tracking-wider">
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-cyan-400" />
              <span>Fluxo de Conexão:</span>
            </span>
            {pairedBtName && (
              <span className="text-[10px] font-mono text-emerald-400 normal-case tracking-normal truncate max-w-[190px]">
                BT: {pairedBtName}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
            <button
              type="button"
              onClick={() => loadDevices(true)}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                step1Done
                  ? 'bg-emerald-950/30 border-emerald-700/70'
                  : 'bg-neutral-900 border-neutral-800 hover:border-cyan-600'
              }`}
              title="Clique para liberar e detectar o microfone"
            >
              <div className="flex items-center justify-center gap-1 mb-1">
                <Mic className="w-4 h-4 text-rose-400" />
                {step1Done && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
              </div>
              <div className="font-bold text-white">1. Microfone</div>
              <div className="text-neutral-500">Ligado na Mesa</div>
            </button>

            <button
              type="button"
              onClick={handleScanBluetooth}
              disabled={scanningBt}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                step2Done
                  ? 'bg-cyan-950/30 border-cyan-700/70'
                  : 'bg-neutral-900 border-neutral-800 hover:border-cyan-500'
              }`}
              title="Clique para pesquisar Bluetooth e conectar a mesa de som"
            >
              <div className="flex items-center justify-center gap-1 mb-1">
                <Sliders className="w-4 h-4 text-cyan-400" />
                {step2Done && <CheckCircle2 className="w-3 h-3 text-cyan-400" />}
              </div>
              <div className="font-bold text-white">2. Mesa de Som</div>
              <div className="text-cyan-400 font-semibold">Buscar Bluetooth</div>
            </button>

            <button
              type="button"
              onClick={isCapturing ? handleStopCapture : handleStartCapture}
              disabled={loading}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                step3Done
                  ? 'bg-emerald-950/40 border-emerald-600/80'
                  : 'bg-neutral-900 border-neutral-800 hover:border-emerald-600'
              }`}
              title="Clique para iniciar ou pausar a pontuação ao vivo"
            >
              <div className="flex items-center justify-center gap-1 mb-1">
                <Bluetooth className="w-4 h-4 text-emerald-400" />
                {step3Done && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
              </div>
              <div className="font-bold text-white">3. Aplicativo</div>
              <div className="text-neutral-500">
                {step3Done ? 'Pontuando' : 'Pontua ao Vivo'}
              </div>
            </button>
          </div>

          <button
            type="button"
            onClick={handleScanBluetooth}
            disabled={scanningBt}
            className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {scanningBt ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Buscando sinais Bluetooth próximos...</span>
              </>
            ) : (
              <>
                <Search className="w-3.5 h-3.5" />
                <Bluetooth className="w-3.5 h-3.5" />
                <span>Pesquisar e Parear Bluetooth</span>
              </>
            )}
          </button>

          {btAvailability === 'unavailable' && !btResult && (
            <div className="p-2.5 rounded-xl border border-amber-700/70 bg-amber-950/35 text-[11px] text-amber-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Rádio Bluetooth desligado ou ausente neste aparelho. Ligue o Bluetooth (no Android ative também <strong>Localização</strong> e <strong>Dispositivos próximos</strong>) para buscar sinais.
              </span>
            </div>
          )}

          {btResult && (
            <div
              className={`p-2.5 rounded-xl border text-[11px] space-y-1.5 ${
                btResult.ok
                  ? 'bg-emerald-950/40 border-emerald-700/70 text-emerald-300'
                  : btResult.status === 'cancelled'
                  ? 'bg-neutral-900 border-neutral-700 text-neutral-300'
                  : 'bg-amber-950/40 border-amber-700/70 text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2">
                {btResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <span>{btResult.message}</span>
              </div>
              {btResult.status === 'error' && (
                <div className="pl-6 text-[10px] text-amber-100/80 space-y-0.5">
                  <div>1. Ative o Bluetooth no aparelho e deixe a mesa em modo pareamento.</div>
                  <div>2. No Android, ative também Localização (GPS) e Dispositivos próximos.</div>
                  <div>3. Se a mesa for de áudio clássico, pareie no Bluetooth do sistema e toque em &quot;Atualizar&quot;.</div>
                </div>
              )}
            </div>
          )}

          {authorizedBleDevices.length > 0 && (
            <div className="pt-1 space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                Sinais Bluetooth já autorizados:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {authorizedBleDevices.map((d) => (
                  <span
                    key={d.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-950/60 border border-blue-700/60 text-blue-200 text-[10px] font-medium"
                  >
                    <Bluetooth className="w-3 h-3 text-blue-400" />
                    {d.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Clickable List of Detected Audio / Bluetooth Inputs */}
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-neutral-300">
                Dispositivos Encontrados (toque para conectar):
              </label>
              <button
                type="button"
                onClick={() => loadDevices(true)}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                disabled={loading}
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>

            {sortedDevices.length === 0 ? (
              <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-400">
                Nenhum microfone ou mesa detectado ainda. Clique em &quot;Pesquisar Bluetooth&quot; ou &quot;Atualizar&quot; para buscar as entradas disponíveis.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {sortedDevices.map((d, idx) => {
                  const isBt = isBluetoothLikeDevice(d.label);
                  const isSelected = d.deviceId === selectedDeviceId;
                  const isActiveHere = isSelected && isCapturing;
                  const label = d.label || `Entrada de Áudio #${idx + 1}`;
                  return (
                    <button
                      key={d.deviceId || idx}
                      type="button"
                      onClick={() => handleConnectDevice(d.deviceId)}
                      disabled={loading}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isActiveHere
                          ? 'bg-emerald-950/40 border-emerald-600 text-emerald-200'
                          : isSelected
                          ? 'bg-cyan-950/40 border-cyan-600 text-white'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-cyan-600/70 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isBt ? (
                          <Bluetooth className="w-4 h-4 text-cyan-400 shrink-0" />
                        ) : (
                          <Mic className="w-4 h-4 text-neutral-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{label}</div>
                          <div className="text-[10px] text-neutral-500">
                            {isBt ? 'Bluetooth / Mesa de Som' : 'Entrada de Áudio / Microfone'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                          isActiveHere
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-neutral-800 text-neutral-300'
                        }`}
                      >
                        {isActiveHere ? 'Conectado' : 'Conectar'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {hasSearched && !hasDeviceLabels && (
              <p className="text-[10px] text-neutral-500">
                Se o nome da mesa não aparecer, pareie-a uma vez no Bluetooth do aparelho e toque em &quot;Atualizar&quot;.
              </p>
            )}
            {selectedDevice && isCapturing && selectedDevice.label && (
              <p className="text-[10px] text-emerald-400">
                Entrada ativa: {selectedDevice.label}
              </p>
            )}

            {outputDevices.length > 0 && (
              <div className="pt-1 space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                  Outras saídas Bluetooth / áudio detectadas no aparelho:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {outputDevices.map((d, idx) => (
                    <span
                      key={d.deviceId || idx}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-950 border border-neutral-800 text-neutral-300 text-[10px]"
                    >
                      <Volume2 className="w-3 h-3 text-cyan-400 shrink-0" />
                      <span className="truncate max-w-[200px]">{d.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {micError && (
            <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-700/70 text-rose-200 text-[11px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{micError}</span>
            </div>
          )}

          {/* Test Signal Monitor */}
          <div className="p-4 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-cyan-400" />
                <span>Teste de Sinal ao Vivo:</span>
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
                  isCapturing
                    ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                    : 'bg-neutral-800 text-neutral-400'
                }`}
              >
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
                <span className="text-neutral-400 text-[11px]">Nota:</span>
                <span className="text-sm font-black font-mono px-2 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-cyan-300">
                  {testMetrics.note}
                </span>
                {testMetrics.pitchHz > 0 && (
                  <span className="text-[10px] font-mono text-neutral-500">
                    {testMetrics.pitchHz} Hz
                  </span>
                )}
              </div>

              <span className={`text-[11px] font-bold ${tuningClass}`}>{tuningLabel}</span>
            </div>

            {/* Progressive Score Bar starting from 0 */}
            <div className="pt-2 border-t border-neutral-800/80 space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="text-[11px] text-neutral-400">
                  Pontuação Vocal: <strong className="text-emerald-400 font-mono text-sm">{testMetrics.vocalScore} pts</strong>
                  <span className="text-[10px] text-neutral-500 ml-2">
                    ({notesHit} {notesHit === 1 ? 'tom' : 'tons'})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleResetScore}
                  className="text-[10px] text-neutral-400 hover:text-white flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-900 border border-neutral-800 cursor-pointer"
                  title="Zerar pontuação para testar a partir de 0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Zerar</span>
                </button>
              </div>
              <div className="w-full bg-neutral-900 h-2 rounded-full overflow-hidden border border-neutral-800">
                <div
                  className="bg-emerald-400 h-full transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.max(0, testMetrics.vocalScore))}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-neutral-500">
                <span>Energia: {testMetrics.energyScore} pts</span>
                <span>0 → 100 pts conforme acerta os tons</span>
              </div>
            </div>
          </div>

          {/* Action Button */}
          <div className="pt-2 flex gap-3">
            {!isCapturing ? (
              <button
                type="button"
                onClick={handleStartCapture}
                disabled={loading}
                className="flex-1 py-3 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-neutral-950 font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-400/20 transition-all cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>Ativar Captura do Microfone da Mesa</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopCapture}
                className="flex-1 py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Pausar Captura do Microfone</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="py-3 px-5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white font-semibold text-xs transition-colors cursor-pointer"
            >
              Concluído
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
