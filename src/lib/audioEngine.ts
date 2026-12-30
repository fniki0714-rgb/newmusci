import type {EqSettings} from '../types/music';

export const EQ_FREQUENCIES = [60, 170, 350, 1000, 3000, 6000, 14000] as const;

export const EQ_LABELS = ['60 Hz', '170 Hz', '350 Hz', '1 kHz', '3 kHz', '6 kHz', '14 kHz'] as const;

export interface EqPreset {
  id: string;
  label: string;
  description: string;
  preampDb: number;
  gains: number[];
}

export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    label: 'Neutral',
    description: 'Tingull origjinal i balancuar',
    preampDb: 0,
    gains: [0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'bass',
    label: 'Bas i thellë',
    description: 'Theksim i ngrohtë i frekuencave të ulëta',
    preampDb: -1,
    gains: [7, 5, 2, 0, 0, 1, 1],
  },
  {
    id: 'vocal',
    label: 'Vokale',
    description: 'Qartësi e lartë për zërin dhe tekstin',
    preampDb: 0,
    gains: [-2, -1, 1, 4, 4, 2, 0],
  },
  {
    id: 'night',
    label: 'Natë e butë',
    description: 'Komoditet për dëgjim në errësirë',
    preampDb: -2,
    gains: [2, 1, 0, -1, -2, -3, -4],
  },
  {
    id: 'electronic',
    label: 'Elektronike',
    description: 'Bas i fortë dhe detaje të kristalta',
    preampDb: -1,
    gains: [6, 4, 0, -1, 2, 4, 5],
  },
  {
    id: 'rock',
    label: 'Rok',
    description: 'Energji për kitarë dhe bateri',
    preampDb: -1,
    gains: [5, 3, -1, -1, 2, 4, 5],
  },
  {
    id: 'acoustic',
    label: 'Akustike',
    description: 'Hapësirë natyrale për instrumente',
    preampDb: 0,
    gains: [3, 2, 1, 2, 2, 3, 2],
  },
];

export const DEFAULT_EQ_SETTINGS: EqSettings = {
  enabled: false,
  presetId: 'flat',
  preampDb: 0,
  gains: [0, 0, 0, 0, 0, 0, 0],
};

class AudioEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private preamp: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private analyser: AnalyserNode | null = null;
  private connectedEl: HTMLAudioElement | null = null;
  private currentSettings: EqSettings = DEFAULT_EQ_SETTINGS;
  private wantPlaying = false;

  isConnectedTo(audioEl: HTMLAudioElement | null): boolean {
    return Boolean(audioEl && this.connectedEl === audioEl);
  }

  hasLiveAnalyser(): boolean {
    return Boolean(this.analyser && this.ctx && this.ctx.state === 'running');
  }

  setWantPlaying(playing: boolean) {
    this.wantPlaying = playing;
    if (playing && this.ctx && this.ctx.state !== 'running') {
      void this.resume();
    }
  }

  connect(audioEl: HTMLAudioElement) {
    if (this.connectedEl === audioEl) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      if (!AudioCtx) return;

      if (this.ctx) {
        try {
          void this.ctx.close();
        } catch {
          // Ignore close error
        }
      }

      this.ctx = new AudioCtx();
      this.ctx.onstatechange = () => {
        if (!this.ctx) return;
        const state = this.ctx.state as string;
        if (this.wantPlaying && (state === 'suspended' || state === 'interrupted')) {
          void this.ctx.resume().catch(() => {});
        }
      };

      this.source = this.ctx.createMediaElementSource(audioEl);
      this.preamp = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.82;

      this.filters = EQ_FREQUENCIES.map((freq, index) => {
        const filter = this.ctx!.createBiquadFilter();
        filter.frequency.value = freq;
        if (index === 0) {
          filter.type = 'lowshelf';
        } else if (index === EQ_FREQUENCIES.length - 1) {
          filter.type = 'highshelf';
        } else {
          filter.type = 'peaking';
          filter.Q.value = 1.25;
        }
        filter.gain.value = 0;
        return filter;
      });

      let node: AudioNode = this.source;
      node.connect(this.preamp);
      node = this.preamp;
      for (const filter of this.filters) {
        node.connect(filter);
        node = filter;
      }
      node.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.connectedEl = audioEl;
      this.applySettings(this.currentSettings);
    } catch {
      // Fail gracefully so native <audio> continues playing uninterrupted
    }
  }

  disconnect() {
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // Ignore
      }
    }
    this.ctx = null;
    this.source = null;
    this.preamp = null;
    this.filters = [];
    this.analyser = null;
    this.connectedEl = null;
  }

  resume() {
    if (this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
      return this.ctx.resume().catch(() => {});
    }
    return Promise.resolve();
  }

  applySettings(settings: EqSettings) {
    this.currentSettings = settings;
    if (!this.ctx || !this.preamp) return;
    const now = this.ctx.currentTime;
    const preampLinear = settings.enabled ? Math.pow(10, settings.preampDb / 20) : 1;
    this.preamp.gain.setTargetAtTime(preampLinear, now, 0.025);
    this.filters.forEach((filter, idx) => {
      const targetGain = settings.enabled ? settings.gains[idx] ?? 0 : 0;
      filter.gain.setTargetAtTime(targetGain, now, 0.025);
    });
  }

  getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser || !this.ctx || this.ctx.state !== 'running') return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }
}

export const audioEngine = new AudioEngine();
