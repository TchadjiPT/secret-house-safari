import type { SurfaceType } from './types';

export type SfxKey =
  | 'step_wood'
  | 'step_rug'
  | 'step_grass'
  | 'step_heavy'
  | 'grandma_hum'
  | 'toy_rattle'
  | 'pickup'
  | 'ui_click'
  | 'door_unlock'
  | 'alert_notice'
  | 'caught'
  | 'excuse_pass'
  | 'mission_win'
  | 'thunder_crack'
  | 'lock_tick'
  | 'reflex_trigger'
  | 'reflex_success'
  | 'hide_in'
  | 'star_earn';

const SFX_FILES: Record<SfxKey, string> = {
  step_wood: 'assets/audio/sfx_step_wood.wav',
  step_rug: 'assets/audio/sfx_step_rug.wav',
  step_grass: 'assets/audio/sfx_step_grass.wav',
  step_heavy: 'assets/audio/sfx_step_heavy.wav',
  grandma_hum: 'assets/audio/sfx_grandma_hum.wav',
  toy_rattle: 'assets/audio/sfx_toy_rattle.wav',
  pickup: 'assets/audio/sfx_pickup.wav',
  ui_click: 'assets/audio/sfx_ui_click.wav',
  door_unlock: 'assets/audio/sfx_door_unlock.wav',
  alert_notice: 'assets/audio/sfx_alert_notice.wav',
  caught: 'assets/audio/sfx_caught.wav',
  excuse_pass: 'assets/audio/sfx_excuse_pass.wav',
  mission_win: 'assets/audio/sfx_mission_win.wav',
  thunder_crack: 'assets/audio/sfx_thunder_crack.wav',
  lock_tick: 'assets/audio/sfx_lock_tick.wav',
  reflex_trigger: 'assets/audio/sfx_reflex_trigger.wav',
  reflex_success: 'assets/audio/sfx_reflex_success.wav',
  hide_in: 'assets/audio/sfx_hide_in.wav',
  star_earn: 'assets/audio/sfx_star_earn.wav',
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadingStarted = false;
  private muted = false;
  private stormMode = false;

  private sneakSource: AudioBufferSourceNode | null = null;
  private sneakGain: GainNode | null = null;
  private stormSource: AudioBufferSourceNode | null = null;
  private stormGain: GainNode | null = null;
  private ambSource: AudioBufferSourceNode | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.9;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.28;
      this.musicGain.connect(this.masterGain);

      this.ambGain = this.ctx.createGain();
      this.ambGain.gain.value = 0.0;
      this.ambGain.connect(this.masterGain);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadAll();
    }
  }

  private async preloadAll(): Promise<void> {
    const entries: [string, string][] = [
      ...Object.entries(SFX_FILES),
      ['bgm_sneak', 'assets/audio/bgm_sneak.mp3'],
      ['bgm_heist_storm', 'assets/audio/bgm_heist_storm.mp3'],
      ['amb_thunder_rain', 'assets/audio/amb_thunder_rain.mp3'],
    ];

    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok || !this.ctx) return;
          const arr = await resp.arrayBuffer();
          const buf = await this.ctx.decodeAudioData(arr);
          this.buffers.set(key, buf);
        } catch {
          // Safe ignore in offline/headless if audio decode is skipped
        }
      })
    );

    this.startMusicLoops();
  }

  private startMusicLoops(): void {
    if (!this.ctx || !this.musicGain || !this.ambGain) return;

    const sneakBuf = this.buffers.get('bgm_sneak');
    if (sneakBuf && !this.sneakSource) {
      this.sneakGain = this.ctx.createGain();
      this.sneakGain.gain.value = this.stormMode ? 0 : 1;
      this.sneakGain.connect(this.musicGain);
      const src = this.ctx.createBufferSource();
      src.buffer = sneakBuf;
      src.loop = true;
      src.connect(this.sneakGain);
      src.start();
      this.sneakSource = src;
    }

    const stormBuf = this.buffers.get('bgm_heist_storm');
    if (stormBuf && !this.stormSource) {
      this.stormGain = this.ctx.createGain();
      this.stormGain.gain.value = this.stormMode ? 1 : 0;
      this.stormGain.connect(this.musicGain);
      const src = this.ctx.createBufferSource();
      src.buffer = stormBuf;
      src.loop = true;
      src.connect(this.stormGain);
      src.start();
      this.stormSource = src;
    }

    const ambBuf = this.buffers.get('amb_thunder_rain');
    if (ambBuf && !this.ambSource) {
      const src = this.ctx.createBufferSource();
      src.buffer = ambBuf;
      src.loop = true;
      src.connect(this.ambGain);
      src.start();
      this.ambSource = src;
      this.ambGain.gain.setTargetAtTime(this.stormMode ? 0.36 : 0.0, this.ctx.currentTime, 0.3);
    }
  }

  public setStormMode(active: boolean): void {
    if (this.stormMode === active) return;
    this.stormMode = active;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.sneakGain) this.sneakGain.gain.setTargetAtTime(active ? 0 : 1, t, 0.6);
    if (this.stormGain) this.stormGain.gain.setTargetAtTime(active ? 1 : 0, t, 0.6);
    if (this.ambGain) this.ambGain.gain.setTargetAtTime(active ? 0.38 : 0.0, t, 0.6);
  }

  public setAlertIntensity(maxAwareness: number): void {
    if (!this.ctx || !this.musicGain) return;
    const targetVol = 0.26 + Math.min(1, Math.max(0, maxAwareness)) * 0.14;
    this.musicGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.15);
  }

  public updateListener(x: number, y: number, z: number, forwardX: number, forwardZ: number): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if ('positionX' in l) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = forwardX;
      l.forwardY.value = 0;
      l.forwardZ.value = forwardZ;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    }
  }

  public playSfx(key: SfxKey, volume = 0.7, rate = 1.0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const buf = this.buffers.get(key);
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
  }

  public playSpatialSfx(key: SfxKey, x: number, y: number, z: number, volume = 0.85, rate = 1.0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const buf = this.buffers.get(key);
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;

    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2.4;
    panner.maxDistance = 26;
    panner.rolloffFactor = 1.3;
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;

    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(panner);
    panner.connect(g);
    g.connect(this.masterGain);
    src.start();
  }

  public playPlayerFootstep(surface: SurfaceType, crouching: boolean): void {
    const key: SfxKey =
      surface === 'rug' ? 'step_rug' : surface === 'grass' ? 'step_grass' : 'step_wood';
    const vol = crouching ? 0.22 : 0.56;
    const pitch = 0.92 + Math.random() * 0.16;
    this.playSfx(key, vol, pitch);
  }
}
