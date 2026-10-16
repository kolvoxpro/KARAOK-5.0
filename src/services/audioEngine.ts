/**
 * Audio Engine for KARAOKÊ 5.0
 * Web Audio API implementation with real-time vocal pitch detection (autocorrelation),
 * Bluetooth soundboard / mixer microphone capture, dynamic volume VU meter,
 * and intelligent scoring based on live vocals and pitch stability.
 */
import { VocalMetrics } from '../types';

const NOTE_STRINGS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

class AudioEngine {
  private ctx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private isMicActive = false;
  private selectedDeviceId: string | null = null;

  private currentPitchShift = 0; // -3 to +3 semitones
  private currentVolume = 0.85;

  // Real-time vocal metrics state
  private onMetricsCallback: ((metrics: VocalMetrics) => void) | null = null;
  private rafId: number | null = null;

  private singingFrames = 0;
  private inTuneFrames = 0;
  private totalAnalyzedFrames = 0;
  private accumulatedVocalScore = 84;
  private accumulatedEnergyScore = 86;
  private lastAnalysisTime = Date.now();
  private singingSeconds = 0;

  private lastMetrics: VocalMetrics = {
    volume: 0,
    isSinging: false,
    pitchHz: 0,
    note: '--',
    cents: 0,
    clarity: 0,
    vocalScore: 85,
    energyScore: 85,
    totalSingingSeconds: 0
  };

  private initContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.currentVolume;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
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

  public getVocalMetrics(): VocalMetrics {
    return { ...this.lastMetrics };
  }

  public resetVocalPerformance() {
    this.singingFrames = 0;
    this.inTuneFrames = 0;
    this.totalAnalyzedFrames = 0;
    this.accumulatedVocalScore = 85;
    this.accumulatedEnergyScore = 86;
    this.singingSeconds = 0;
    this.lastAnalysisTime = Date.now();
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
   * Start microphone capture connected to the soundboard / Bluetooth mixer / line in
   */
  public async startMicrophone(
    deviceId?: string,
    onMetrics?: (metrics: VocalMetrics) => void
  ): Promise<boolean> {
    try {
      this.stopMicrophone();
      this.initContext();
      this.onMetricsCallback = onMetrics || null;
      this.selectedDeviceId = deviceId || null;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        console.warn('getUserMedia não suportado neste navegador.');
        return false;
      }

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: false, // Set false for soundboard/pro mics to keep natural harmonics
        noiseSuppression: false,
        autoGainControl: false
      };

      if (deviceId) {
        audioConstraints.deviceId = { exact: deviceId };
      }

      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false
      });

      if (!this.ctx) return false;

      this.micSource = this.ctx.createMediaStreamSource(this.micStream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048; // Higher FFT size for high pitch accuracy
      this.analyser.smoothingTimeConstant = 0.75;

      this.micSource.connect(this.analyser);
      // DO NOT connect to ctx.destination to avoid acoustic feedback through speakers!

      this.isMicActive = true;
      this.resetVocalPerformance();
      this.runVocalAnalyserLoop();
      return true;
    } catch (err) {
      console.warn('Falha ao conectar microfone da mesa de som:', err);
      this.isMicActive = false;
      return false;
    }
  }

  public stopMicrophone() {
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
  }

  /**
   * Real-time audio pitch autocorrelation and vocal dynamics analysis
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
    // Normalize to 0 - 100 with dynamic curve
    const volume = Math.min(100, Math.round(rms * 280));

    // Noise gate threshold: values above 8 mean vocal input detected from mixer
    const isSinging = volume > 8;

    let pitchHz = 0;
    let note = '--';
    let cents = 0;
    let clarity = 0;

    if (isSinging) {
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
        // If cents deviation is under 28, consider it well in-tune
        if (Math.abs(cents) <= 28) {
          this.inTuneFrames++;
        }
      }
    }

    this.totalAnalyzedFrames++;

    // Track active singing seconds
    const now = Date.now();
    if (isSinging) {
      const deltaSec = (now - this.lastAnalysisTime) / 1000;
      if (deltaSec > 0 && deltaSec < 0.5) {
        this.singingSeconds += deltaSec;
      }
    }
    this.lastAnalysisTime = now;

    // 3. Dynamic Score Calculation based on live vocal pitch and energy
    if (this.totalAnalyzedFrames % 10 === 0) {
      if (this.singingFrames > 5) {
        const tuneRatio = this.inTuneFrames / this.singingFrames;
        // Base score scales from 80 up to 99 depending on pitch stability
        const targetVocalScore = Math.min(99, Math.round(76 + tuneRatio * 22 + (clarity > 60 ? 2 : 0)));
        // Smoothly adjust score
        this.accumulatedVocalScore = Math.round(
          this.accumulatedVocalScore * 0.9 + targetVocalScore * 0.1
        );

        // Energy score evaluates vocal projection and rhythm
        const energyDynamic = Math.min(98, Math.round(78 + (volume / 100) * 18));
        this.accumulatedEnergyScore = Math.round(
          this.accumulatedEnergyScore * 0.92 + energyDynamic * 0.08
        );
      }
    }

    this.lastMetrics = {
      volume,
      isSinging,
      pitchHz,
      note,
      cents,
      clarity,
      vocalScore: this.accumulatedVocalScore,
      energyScore: this.accumulatedEnergyScore,
      totalSingingSeconds: Math.round(this.singingSeconds)
    };

    if (this.onMetricsCallback) {
      this.onMetricsCallback(this.lastMetrics);
    }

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
    if (rms < 0.015) {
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

    if (bestPeriod > 0 && clarity > 0.45) {
      // Parabolic interpolation for fine-grained frequency resolution
      const prev = bestPeriod > 1 ? this.getLagCorrelation(buffer, bestPeriod - 1) : maxCorr;
      const next = bestPeriod < maxPeriod ? this.getLagCorrelation(buffer, bestPeriod + 1) : maxCorr;
      const delta = (next - prev) / (2 * (2 * maxCorr - next - prev) || 1);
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
    const noteName = NOTE_STRINGS[roundedNote % 12];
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
