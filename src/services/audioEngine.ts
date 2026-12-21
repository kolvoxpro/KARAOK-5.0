/**
 * Audio Engine for KARAOKÊ 5.0
 * Web Audio API implementation with real-time vocal pitch detection (autocorrelation),
 * Bluetooth soundboard / mixer discovery & microphone capture, dynamic volume VU meter,
 * and live scoring that starts at 0 and climbs as the singer hits musical tones.
 */
import { VocalMetrics } from '../types';

const NOTE_STRINGS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SELECTED_DEVICE_STORAGE_KEY = 'karaoke50_selected_mic_id';
const BLUETOOTH_DEVICE_STORAGE_KEY = 'karaoke50_bluetooth_device_name';

export interface BluetoothScanResult {
  ok: boolean;
  status: 'connected' | 'cancelled' | 'unsupported' | 'blocked' | 'error';
  deviceName?: string;
  message: string;
}

const ZERO_METRICS: VocalMetrics = {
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

export function isBluetoothLikeDevice(label: string): boolean {
  if (!label) return false;
  return /bluetooth|\bbt\b|headset|hands-?free|airpods|jbl|bose|sony|mesa|mixer|soundboard|ktv|usb audio|audio interface|line in/i.test(
    label
  );
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private isMicActive = false;
  private selectedDeviceId: string | null = null;
  private pairedBluetoothName: string | null = null;
  private lastError: string | null = null;

  private currentPitchShift = 0; // -3 to +3 semitones
  private currentVolume = 0.85;

  // Multi-subscriber metrics listeners so Modal & Dashboard both stay updated live
  private listeners = new Set<(metrics: VocalMetrics) => void>();
  private rafId: number | null = null;
  private lastNotifyTime = 0;

  // Real-time scoring state (ALWAYS starts at 0)
  private singingFrames = 0;
  private inTuneFrames = 0;
  private totalAnalyzedFrames = 0;
  private accumulatedVocalScore = 0;
  private accumulatedEnergyScore = 0;
  private distinctNotesHit = new Set<string>();
  private lastAnalysisTime = Date.now();
  private singingSeconds = 0;

  private lastMetrics: VocalMetrics = { ...ZERO_METRICS };

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.selectedDeviceId = window.localStorage.getItem(SELECTED_DEVICE_STORAGE_KEY);
        this.pairedBluetoothName = window.localStorage.getItem(BLUETOOTH_DEVICE_STORAGE_KEY);
      } catch {
        // Ignore storage errors in restricted WebViews
      }
    }
  }

  private initContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.currentVolume;
      this.gainNode.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  public setVolume(volume: number) {
    this.currentVolume = Math.max(0, Math.min(1, volume));
    if (this.gainNode) {
      this.gainNode.gain.setValueAtTime(this.currentVolume, this.ctx?.currentTime || 0);
    }
  }

  public setPitchShift(semitones: number) {
    this.currentPitchShift = Math.max(-3, Math.min(3, semitones));
  }

  public getPitchShift(): number {
    return this.currentPitchShift;
  }

  public isMicrophoneActive(): boolean {
    return this.isMicActive;
  }

  public getSelectedDeviceId(): string | null {
    return this.selectedDeviceId;
  }

  public setSelectedDeviceId(deviceId: string | null) {
    this.selectedDeviceId = deviceId || null;
    if (typeof window !== 'undefined') {
      try {
        if (deviceId) {
          window.localStorage.setItem(SELECTED_DEVICE_STORAGE_KEY, deviceId);
        } else {
          window.localStorage.removeItem(SELECTED_DEVICE_STORAGE_KEY);
        }
      } catch {
        // Ignore storage errors
      }
    }
  }

  public getPairedBluetoothName(): string | null {
    return this.pairedBluetoothName;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  public getVocalMetrics(): VocalMetrics {
    return { ...this.lastMetrics };
  }

  public getDistinctNotesCount(): number {
    return this.distinctNotesHit.size;
  }

  public subscribeMetrics(callback: (metrics: VocalMetrics) => void): () => void {
    this.listeners.add(callback);
    // Send current state immediately
    callback({ ...this.lastMetrics });
    return () => {
      this.listeners.delete(callback);
    };
  }

  private notifyListeners(force = false) {
    const now = Date.now();
    if (!force && now - this.lastNotifyTime < 75) return;
    this.lastNotifyTime = now;
    const snapshot = { ...this.lastMetrics };
    this.listeners.forEach((cb) => {
      try {
        cb(snapshot);
      } catch {
        // Ignore subscriber errors
      }
    });
  }

  public resetVocalPerformance() {
    this.singingFrames = 0;
    this.inTuneFrames = 0;
    this.totalAnalyzedFrames = 0;
    this.accumulatedVocalScore = 0;
    this.accumulatedEnergyScore = 0;
    this.distinctNotesHit.clear();
    this.singingSeconds = 0;
    this.lastAnalysisTime = Date.now();
    this.lastMetrics = { ...ZERO_METRICS };
    this.notifyListeners(true);
  }

  /**
   * Enumerate all connected audio input devices (Bluetooth mixer, USB soundboard, Line In, Mic)
   */
  public async getAudioInputDevices(): Promise<MediaDeviceInfo[]> {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return [];
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'audioinput');
    } catch (err) {
      console.warn('Erro ao listar dispositivos de áudio:', err);
      return [];
    }
  }

  /**
   * Enumerate all connected audio output devices (Bluetooth speakers, mixers, HDMI, USB audio)
   */
  public async getAudioOutputDevices(): Promise<MediaDeviceInfo[]> {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return [];
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices.filter((d) => d.kind === 'audiooutput' && d.label && d.label.trim().length > 0);
    } catch {
      return [];
    }
  }

  /**
   * Request audio permission so browsers expose the real names of paired Bluetooth / USB mixers,
   * then return the updated list of audio input devices.
   */
  public async requestPermissionAndGetDevices(): Promise<{
    devices: MediaDeviceInfo[];
    permissionGranted: boolean;
    errorMessage?: string;
  }> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return {
        devices: [],
        permissionGranted: false,
        errorMessage: 'Este navegador/aparelho não suporta seleção de entrada de áudio.'
      };
    }

    let devices = await this.getAudioInputDevices();
    const hasLabels = devices.some((d) => d.label && d.label.trim().length > 0);

    if (!hasLabels && navigator.mediaDevices.getUserMedia) {
      try {
        const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        // Release temp stream right away if capture isn't already running
        tempStream.getTracks().forEach((t) => t.stop());
        devices = await this.getAudioInputDevices();
        return { devices, permissionGranted: true };
      } catch (err: any) {
        const msg = this.formatMediaError(err);
        this.lastError = msg;
        return { devices, permissionGranted: false, errorMessage: msg };
      }
    }

    return { devices, permissionGranted: hasLabels || this.isMicActive };
  }

  /**
   * Check real Bluetooth radio availability via Web Bluetooth API.
   */
  public async checkBluetoothAvailability(): Promise<'available' | 'unavailable' | 'unsupported'> {
    if (typeof navigator === 'undefined') return 'unsupported';
    const nav = navigator as any;
    if (!nav.bluetooth || typeof nav.bluetooth.requestDevice !== 'function') {
      return 'unsupported';
    }
    if (typeof nav.bluetooth.getAvailability !== 'function') {
      return 'available';
    }
    try {
      const ok = await nav.bluetooth.getAvailability();
      return ok ? 'available' : 'unavailable';
    } catch {
      return 'available';
    }
  }

  /**
   * List previously authorized BLE devices (if browser supports bluetooth.getDevices()).
   */
  public async getAuthorizedBluetoothDevices(): Promise<Array<{ id: string; name: string }>> {
    if (typeof navigator === 'undefined') return [];
    const nav = navigator as any;
    if (!nav.bluetooth || typeof nav.bluetooth.getDevices !== 'function') {
      return [];
    }
    try {
      const list = await nav.bluetooth.getDevices();
      if (!Array.isArray(list)) return [];
      return list.map((d: any) => ({
        id: String(d?.id || d?.name || Math.random()),
        name: d?.name || 'Dispositivo Bluetooth'
      }));
    } catch {
      return [];
    }
  }

  /**
   * Scan nearby Bluetooth devices using the Web Bluetooth API to pair/identify a soundboard/mixer.
   * Note: Classic Bluetooth audio routing (A2DP/HFP) still flows through the OS audio input once paired.
   */
  public async scanBluetoothDevice(): Promise<BluetoothScanResult> {
    if (typeof navigator === 'undefined') {
      return {
        ok: false,
        status: 'unsupported',
        message: 'Bluetooth indisponível neste ambiente.'
      };
    }

    const nav = navigator as any;
    if (!nav.bluetooth || typeof nav.bluetooth.requestDevice !== 'function') {
      return {
        ok: false,
        status: 'unsupported',
        message:
          'Este navegador ou projetor não permite buscar Bluetooth direto pela página. Pareie a mesa de som nas configurações Bluetooth do aparelho e clique em "Atualizar".'
      };
    }

    try {
      // Broadest possible Web Bluetooth discovery supported by browsers (all nearby BLE signals)
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true
      });

      if (device?.gatt && typeof device.gatt.connect === 'function') {
        try {
          await device.gatt.connect();
        } catch {
          // Many classic audio receivers/mixers don't expose a persistent GATT connection;
          // selecting the device still confirms discovery and guides OS audio routing.
        }
      }

      const name = device?.name || 'Dispositivo Bluetooth';
      this.pairedBluetoothName = name;
      try {
        window.localStorage.setItem(BLUETOOTH_DEVICE_STORAGE_KEY, name);
      } catch {
        // Ignore storage errors
      }

      return {
        ok: true,
        status: 'connected',
        deviceName: name,
        message: `Bluetooth "${name}" encontrado e pareado! Toque na entrada de áudio correspondente abaixo para iniciar a pontuação.`
      };
    } catch (err: any) {
      const name = err?.name || '';
      const msg = String(err?.message || '');

      if (name === 'NotFoundError' || /cancel/i.test(msg)) {
        if (/no bluetooth adapter|adapter not available/i.test(msg)) {
          return {
            ok: false,
            status: 'error',
            message:
              'Bluetooth desligado ou não detectado neste aparelho. Ligue o Bluetooth (e no Android ative Localização e permissão "Dispositivos próximos"). Em PC sem adaptador Bluetooth, conecte a mesa via USB/cabo P2.'
          };
        }

        let adapterAvailable = true;
        if (typeof nav.bluetooth.getAvailability === 'function') {
          try {
            adapterAvailable = await nav.bluetooth.getAvailability();
          } catch {
            adapterAvailable = true;
          }
        }

        if (!adapterAvailable) {
          return {
            ok: false,
            status: 'error',
            message:
              'Bluetooth desligado neste aparelho. Ligue o Bluetooth (e no Android ative também Localização) e toque em "Pesquisar e Parear Bluetooth" novamente.'
          };
        }

        return {
          ok: false,
          status: 'cancelled',
          message:
            'Nenhum dispositivo selecionado. Se a mesa de som não apareceu na busca (mesas e caixas de som comuns usam Bluetooth de áudio clássico), coloque-a em modo de pareamento, conecte uma vez no Bluetooth do aparelho e toque na entrada dela abaixo.'
        };
      }

      if (
        name === 'SecurityError' ||
        name === 'NotAllowedError' ||
        /permissions policy|disallowed|bluetooth.*disabled/i.test(msg)
      ) {
        return {
          ok: false,
          status: 'blocked',
          message:
            'Este navegador/janela bloqueia por segurança a busca Bluetooth de aparelhos ainda não pareados. Listamos abaixo todas as entradas de áudio Bluetooth, USB e microfone já disponíveis para conectar direto.'
        };
      }

      return {
        ok: false,
        status: 'error',
        message:
          'Não foi possível buscar Bluetooth agora. Verifique se o Bluetooth está ligado e tente novamente ou pareie nas configurações do aparelho.'
      };
    }
  }

  private formatMediaError(err: any): string {
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Permissão do microfone negada. Libere o acesso ao microfone nas configurações do navegador.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Nenhum microfone ou mesa de som detectado. Conecte o aparelho via Bluetooth, USB ou cabo P2.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'O microfone ou mesa de som está em uso por outro aplicativo. Feche outros apps de áudio e tente novamente.';
    }
    if (name === 'OverconstrainedError') {
      return 'O dispositivo selecionado não respondeu. Atualize a lista e selecione outro microfone.';
    }
    return 'Não foi possível ativar o microfone da mesa de som. Verifique a conexão e tente novamente.';
  }

  /**
   * Start microphone capture connected to the soundboard / Bluetooth mixer / line in
   */
  public async startMicrophone(
    deviceId?: string,
    onMetrics?: (metrics: VocalMetrics) => void
  ): Promise<boolean> {
    if (onMetrics) {
      this.listeners.add(onMetrics);
    }

    try {
      this.lastError = null;
      this.stopMicrophone(false);
      const ctx = this.initContext();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      const targetDeviceId = deviceId ?? this.selectedDeviceId ?? undefined;
      if (deviceId !== undefined) {
        this.setSelectedDeviceId(deviceId || null);
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.lastError = 'Captura de microfone não suportada neste navegador/projetor.';
        return false;
      }

      // Progressive fallback for Bluetooth HFP/SCO headsets, USB mixers, and older WebViews
      const constraintAttempts: MediaTrackConstraints[] = [];
      if (targetDeviceId) {
        constraintAttempts.push({
          deviceId: { exact: targetDeviceId },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        });
        constraintAttempts.push({
          deviceId: { ideal: targetDeviceId }
        });
      }
      constraintAttempts.push({
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      });

      let stream: MediaStream | null = null;
      let lastErr: any = null;

      for (const audioConstraints of constraintAttempts) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraints,
            video: false
          });
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!stream) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } catch (err) {
          lastErr = err;
        }
      }

      if (!stream) {
        this.lastError = this.formatMediaError(lastErr);
        console.warn('Falha ao conectar microfone da mesa de som:', lastErr);
        this.isMicActive = false;
        return false;
      }

      this.micStream = stream;

      // Keep track of the real device ID actually opened
      const activeTrack = stream.getAudioTracks()[0];
      const trackSettings = activeTrack?.getSettings?.();
      if (trackSettings?.deviceId) {
        this.setSelectedDeviceId(trackSettings.deviceId);
      }

      this.micSource = ctx.createMediaStreamSource(this.micStream);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048; // Higher FFT size for pitch accuracy
      this.analyser.smoothingTimeConstant = 0.72;

      this.micSource.connect(this.analyser);
      // DO NOT connect to ctx.destination to avoid acoustic feedback through speakers!

      this.isMicActive = true;
      this.resetVocalPerformance(); // Always starts scoring at 0
      this.runVocalAnalyserLoop();
      return true;
    } catch (err) {
      this.lastError = this.formatMediaError(err);
      console.warn('Falha ao conectar microfone da mesa de som:', err);
      this.isMicActive = false;
      return false;
    }
  }

  public stopMicrophone(resetMetrics = true) {
    this.isMicActive = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => track.stop());
      this.micStream = null;
    }
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    this.analyser = null;
    if (resetMetrics) {
      this.resetVocalPerformance();
    }
  }

  /**
   * Real-time audio pitch autocorrelation and progressive scoring starting from 0
   */
  private runVocalAnalyserLoop = () => {
    if (!this.isMicActive || !this.analyser || !this.ctx) return;

    const buffer = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buffer);

    // 1. Calculate RMS volume (energy)
    let sumSquares = 0;
    for (let i = 0; i < buffer.length; i++) {
      sumSquares += buffer[i] * buffer[i];
    }
    const rms = Math.sqrt(sumSquares / buffer.length);
    // Normalize to 0 - 100 (calibrated for Bluetooth mixers & dynamic mics)
    const volume = Math.min(100, Math.round(rms * 320));

    // Noise gate threshold: ignore room hum / silence
    const isSinging = volume > 6;

    const now = Date.now();
    const rawDelta = (now - this.lastAnalysisTime) / 1000;
    const dt = rawDelta > 0 && rawDelta < 0.25 ? rawDelta : 0;
    this.lastAnalysisTime = now;

    let pitchHz = 0;
    let note = '--';
    let cents = 0;
    let clarity = 0;

    if (isSinging) {
      if (dt > 0) {
        this.singingSeconds += dt;
      }

      // 2. Autocorrelation Pitch Detection algorithm
      const autoCorr = this.autoCorrelate(buffer, this.ctx.sampleRate);
      if (autoCorr.pitch > 65 && autoCorr.pitch < 1200) {
        pitchHz = Math.round(autoCorr.pitch);
        clarity = Math.min(100, Math.round(autoCorr.clarity * 100));

        // Note Calculation
        const noteData = this.getNoteFromFrequency(pitchHz);
        note = noteData.note;
        cents = noteData.cents;

        this.singingFrames++;
        const absCents = Math.abs(cents);
        if (absCents <= 28) {
          this.inTuneFrames++;
        }

        // 3. Progressive Score Calculation starting from 0 as the singer hits tones
        if (dt > 0) {
          // Pitch accuracy points per second
          let rate = 1.3; // Voice detected with pitch, slightly off-tone
          if (absCents <= 18) {
            rate = 4.5; // In-tune!
          } else if (absCents <= 35) {
            rate = 3.0; // Close to target tone
          }

          this.accumulatedVocalScore = Math.min(100, this.accumulatedVocalScore + rate * dt);

          // Small bonus for hitting new distinct musical notes (up to 16 notes)
          if (this.distinctNotesHit.size < 16 && !this.distinctNotesHit.has(note)) {
            this.distinctNotesHit.add(note);
            this.accumulatedVocalScore = Math.min(100, this.accumulatedVocalScore + 0.8);
          }
        }
      }

      // Energy score climbs from 0 based on vocal projection
      if (dt > 0 && volume >= 10) {
        const energyRate = 3.2 * Math.min(1.4, volume / 60);
        this.accumulatedEnergyScore = Math.min(100, this.accumulatedEnergyScore + energyRate * dt);
      }
    }

    this.totalAnalyzedFrames++;

    this.lastMetrics = {
      volume,
      isSinging,
      pitchHz,
      note,
      cents,
      clarity,
      vocalScore: Math.min(100, Math.round(this.accumulatedVocalScore)),
      energyScore: Math.min(100, Math.round(this.accumulatedEnergyScore)),
      totalSingingSeconds: Math.round(this.singingSeconds)
    };

    this.notifyListeners(false);

    this.rafId = requestAnimationFrame(this.runVocalAnalyserLoop);
  };

  /**
   * Fast Autocorrelation algorithm (YIN-inspired) to detect fundamental vocal frequency
   */
  private autoCorrelate(buffer: Float32Array, sampleRate: number): { pitch: number; clarity: number } {
    const SIZE = buffer.length;
    let rms = 0;
    for (let i = 0; i < SIZE; i++) {
      rms += buffer[i] * buffer[i];
    }
    rms = Math.sqrt(rms / SIZE);
    if (rms < 0.012) {
      return { pitch: -1, clarity: 0 };
    }

    // Min and max periods corresponding to ~65Hz (C2) to ~1200Hz (D6)
    const minPeriod = Math.floor(sampleRate / 1200);
    const maxPeriod = Math.floor(sampleRate / 65);

    let bestPeriod = -1;
    let maxCorr = 0;

    for (let period = minPeriod; period <= maxPeriod; period++) {
      let corr = 0;
      for (let i = 0; i < SIZE - period; i++) {
        corr += buffer[i] * buffer[i + period];
      }
      corr = corr / (SIZE - period);

      if (corr > maxCorr) {
        maxCorr = corr;
        bestPeriod = period;
      }
    }

    const clarity = maxCorr / (rms * rms);

    if (bestPeriod > 0 && clarity > 0.36) {
      // Parabolic interpolation for fine-grained frequency resolution
      const prev = bestPeriod > 1 ? this.getLagCorrelation(buffer, bestPeriod - 1) : maxCorr;
      const next = bestPeriod < maxPeriod ? this.getLagCorrelation(buffer, bestPeriod + 1) : maxCorr;
      const denom = 2 * (2 * maxCorr - next - prev);
      const delta = denom !== 0 ? (next - prev) / denom : 0;
      const refinedPeriod = bestPeriod + delta;

      const pitch = sampleRate / refinedPeriod;
      return { pitch, clarity };
    }

    return { pitch: -1, clarity: 0 };
  }

  private getLagCorrelation(buffer: Float32Array, period: number): number {
    let corr = 0;
    const len = buffer.length - period;
    for (let i = 0; i < len; i++) {
      corr += buffer[i] * buffer[i + period];
    }
    return corr / len;
  }

  private getNoteFromFrequency(freq: number): { note: string; cents: number } {
    const noteNum = 12 * (Math.log(freq / 440) / Math.log(2)) + 69;
    const roundedNote = Math.round(noteNum);
    const cents = Math.round((noteNum - roundedNote) * 100);
    const noteName = NOTE_STRINGS[((roundedNote % 12) + 12) % 12];
    const octave = Math.floor(roundedNote / 12) - 1;
    return {
      note: `${noteName}${octave}`,
      cents
    };
  }

  public isRunning(): boolean {
    return this.isMicActive;
  }
}

export const audioEngine = new AudioEngine();
