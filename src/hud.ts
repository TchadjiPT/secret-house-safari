import { MISSIONS } from './levelData';
import type { SavedProgress } from './platform';
import type { CharacterChoice, GameState, MissionId, MissionSummary, ReflexState } from './types';

export interface ExcuseOption {
  text: string;
  validRooms: string[];
  good: boolean;
}

export interface HudCallbacks {
  onSelectCharacter: (choice: CharacterChoice) => void;
  onStart: () => void;
  onContinue: () => void;
  onStartMission: (mission: MissionId) => void;
  onResetSave: () => void;
  onToggleMute: () => boolean;
  onTogglePause: () => void;
  onSelectSlot: (index: number) => void;
  onUseGadget: () => void;
  onInteract: () => void;
  onReflexTap: () => void;
  onExcusePick: (good: boolean) => void;
  onLockAttempt: (digits: [number, number, number]) => void;
  onLockCancel: () => void;
  onMissionNext: () => void;
  onMissionReplay: () => void;
  onEndPrimary: () => void;
  onEndSecondary: () => void;
}

const REFLEX_CIRCUMFERENCE = 351.86;

export class HudManager {
  private svgArcs = document.getElementById('danger-arcs-svg') as unknown as SVGSVGElement;
  private npcMarkersLayer = document.getElementById('npc-markers-layer')!;
  private hideVignette = document.getElementById('hide-vignette')!;
  private hudLayer = document.getElementById('hud-layer')!;
  private titleOverlay = document.getElementById('title-overlay')!;
  private missionSelectOverlay = document.getElementById('mission-select-overlay')!;
  private missionGrid = document.getElementById('mission-grid')!;
  private missionCompleteOverlay = document.getElementById('mission-complete-overlay')!;
  private reflexOverlay = document.getElementById('reflex-overlay')!;
  private excuseOverlay = document.getElementById('excuse-overlay')!;
  private lockOverlay = document.getElementById('lock-overlay')!;
  private endOverlay = document.getElementById('end-overlay')!;

  private missionTag = document.getElementById('hud-mission-tag')!;
  private missionTitle = document.getElementById('hud-mission-title')!;
  private missionStep = document.getElementById('hud-mission-step')!;
  private stealthPill = document.getElementById('hud-stealth-pill')!;
  private roomPill = document.getElementById('hud-room-pill')!;
  private timerPill = document.getElementById('hud-timer-pill')!;
  private scorePill = document.getElementById('hud-score-pill')!;
  private reflexPill = document.getElementById('hud-reflex-pill')!;
  private inventoryEl = document.getElementById('hud-inventory')!;
  private interactBtn = document.getElementById('hud-interact')!;
  private toastEl = document.getElementById('hud-toast')!;
  private muteBtn = document.getElementById('btn-mute')!;
  private swapBtn = document.getElementById('btn-swap-char')!;
  private pauseBtn = document.getElementById('btn-pause')!;

  private pickBoyBtn = document.getElementById('pick-boy')!;
  private pickGirlBtn = document.getElementById('pick-girl')!;
  private saveStrip = document.getElementById('save-strip')!;
  private saveSummaryText = document.getElementById('save-summary-text')!;
  private resetSaveBtn = document.getElementById('btn-reset-save')!;
  private continueBtn = document.getElementById('btn-continue')!;
  private startBtn = document.getElementById('btn-start')!;
  private missionSelectBtn = document.getElementById('btn-mission-select')!;
  private msCloseBtn = document.getElementById('btn-ms-close')!;

  private reflexTitle = document.getElementById('reflex-title')!;
  private reflexSub = document.getElementById('reflex-sub')!;
  private reflexRingProgress = document.getElementById('reflex-ring-progress')!;
  private reflexKeyLabel = document.getElementById('reflex-key-label')!;
  private reflexTapBtn = document.getElementById('btn-reflex-tap')!;

  private mcTag = document.getElementById('mc-tag')!;
  private mcTitle = document.getElementById('mc-title')!;
  private mcStars = document.getElementById('mc-stars')!;
  private mcTime = document.getElementById('mc-time')!;
  private mcScore = document.getElementById('mc-score')!;
  private mcReflex = document.getElementById('mc-reflex')!;
  private mcExcuse = document.getElementById('mc-excuse')!;
  private mcNextBtn = document.getElementById('btn-mc-next')!;
  private mcReplayBtn = document.getElementById('btn-mc-replay')!;
  private mcMenuBtn = document.getElementById('btn-mc-menu')!;

  private excuseTimerText = document.getElementById('excuse-timer-text')!;
  private excuseOptionsEl = document.getElementById('excuse-options')!;

  private lockDialsEl = document.getElementById('lock-dials')!;
  private lockTryBtn = document.getElementById('btn-lock-try')!;
  private lockCancelBtn = document.getElementById('btn-lock-cancel')!;

  private endTag = document.getElementById('end-tag')!;
  private endTitle = document.getElementById('end-title')!;
  private endDesc = document.getElementById('end-desc')!;
  private endPrimaryBtn = document.getElementById('btn-end-primary')!;
  private endSecondaryBtn = document.getElementById('btn-end-secondary')!;

  private lockDigits: [number, number, number] = [0, 0, 0];
  private toastTimeout: number | null = null;
  private resetConfirmArmed = false;
  private resetConfirmTimer: number | null = null;
  private latestProgress: SavedProgress | null = null;
  private cb: HudCallbacks;

  constructor(cb: HudCallbacks) {
    this.cb = cb;
    this.bindEvents();
    this.buildLockDials();
  }

  private bindEvents(): void {
    this.pickBoyBtn.addEventListener('click', () => {
      this.setCharacterSelection('boy');
      this.cb.onSelectCharacter('boy');
    });
    this.pickGirlBtn.addEventListener('click', () => {
      this.setCharacterSelection('girl');
      this.cb.onSelectCharacter('girl');
    });
    this.startBtn.addEventListener('click', () => this.cb.onStart());
    this.continueBtn.addEventListener('click', () => this.cb.onContinue());
    this.missionSelectBtn.addEventListener('click', () => this.openMissionSelect());
    this.msCloseBtn.addEventListener('click', () => this.closeMissionSelect());
    this.resetSaveBtn.addEventListener('click', () => {
      if (!this.resetConfirmArmed) {
        this.resetConfirmArmed = true;
        this.resetSaveBtn.textContent = 'Confirm Reset?';
        if (this.resetConfirmTimer) window.clearTimeout(this.resetConfirmTimer);
        this.resetConfirmTimer = window.setTimeout(() => {
          this.resetConfirmArmed = false;
          this.resetSaveBtn.textContent = 'Reset Save';
        }, 3200);
      } else {
        this.resetConfirmArmed = false;
        if (this.resetConfirmTimer) window.clearTimeout(this.resetConfirmTimer);
        this.resetSaveBtn.textContent = 'Reset Save';
        this.cb.onResetSave();
      }
    });

    this.muteBtn.addEventListener('click', () => {
      const m = this.cb.onToggleMute();
      this.muteBtn.textContent = m ? 'Audio: OFF' : 'Audio: ON';
    });
    this.swapBtn.addEventListener('click', () => {
      const next: CharacterChoice = this.pickBoyBtn.classList.contains('active') ? 'girl' : 'boy';
      this.setCharacterSelection(next);
      this.cb.onSelectCharacter(next);
    });
    this.pauseBtn.addEventListener('click', () => this.cb.onTogglePause());
    this.interactBtn.addEventListener('click', () => this.cb.onInteract());
    this.reflexTapBtn.addEventListener('click', () => this.cb.onReflexTap());

    this.mcNextBtn.addEventListener('click', () => this.cb.onMissionNext());
    this.mcReplayBtn.addEventListener('click', () => this.cb.onMissionReplay());
    this.mcMenuBtn.addEventListener('click', () => this.cb.onEndSecondary());

    this.lockTryBtn.addEventListener('click', () =>
      this.cb.onLockAttempt([...this.lockDigits] as [number, number, number])
    );
    this.lockCancelBtn.addEventListener('click', () => this.cb.onLockCancel());
    this.endPrimaryBtn.addEventListener('click', () => this.cb.onEndPrimary());
    this.endSecondaryBtn.addEventListener('click', () => this.cb.onEndSecondary());
  }

  public setCharacterSelection(choice: CharacterChoice): void {
    this.pickBoyBtn.classList.toggle('active', choice === 'boy');
    this.pickGirlBtn.classList.toggle('active', choice === 'girl');
  }

  public updateSaveUI(progress: SavedProgress): void {
    this.latestProgress = progress;
    if (progress.hasSave) {
      this.continueBtn.classList.remove('hidden');
      this.continueBtn.textContent = `Continue (M${progress.currentMission})`;
      this.startBtn.textContent = 'New Safari';
      const completedCount = Object.values(progress.missions).filter((m) => m.completed).length;
      const totalStars = Object.values(progress.missions).reduce((sum, m) => sum + (m.stars || 0), 0);
      this.saveStrip.classList.remove('hidden');
      this.saveSummaryText.textContent = `Saved: ${completedCount}/6 Missions • ${totalStars}/18 ★ • Best Score: ${progress.bestTotalScore}`;
    } else {
      this.continueBtn.classList.add('hidden');
      this.startBtn.textContent = 'Start Safari';
      this.saveStrip.classList.add('hidden');
    }
    if (!this.missionSelectOverlay.classList.contains('hidden')) {
      this.renderMissionGrid();
    }
  }

  public openMissionSelect(): void {
    this.renderMissionGrid();
    this.titleOverlay.classList.add('hidden');
    this.missionSelectOverlay.classList.remove('hidden');
  }

  public closeMissionSelect(): void {
    this.missionSelectOverlay.classList.add('hidden');
  }

  private renderMissionGrid(): void {
    this.missionGrid.innerHTML = '';
    const unlocked = this.latestProgress?.unlockedMission ?? 1;
    const records = this.latestProgress?.missions ?? {};

    for (const m of MISSIONS) {
      const rec = records[m.id];
      const isUnlocked = m.id <= unlocked;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mission-select-card';
      card.disabled = !isUnlocked;

      const starsStr = rec?.completed
        ? '★'.repeat(rec.stars) + '☆'.repeat(3 - rec.stars)
        : isUnlocked
          ? '☆☆☆'
          : '🔒 LOCKED';
      const timeStr = rec?.bestTimeSec ? `Best: ${this.formatTime(rec.bestTimeSec)}` : isUnlocked ? 'Ready' : `Clear M${m.id - 1}`;

      card.innerHTML = `
        <div class="ms-top">
          <span>Mission ${m.id}</span>
          <span>${m.atmosphereLabel}</span>
        </div>
        <div class="ms-title">${m.title}</div>
        <div class="ms-sub">${m.subtitle}</div>
        <div class="ms-foot">
          <span>${starsStr}</span>
          <span>${timeStr}</span>
        </div>
      `;
      if (isUnlocked) {
        card.addEventListener('click', () => {
          this.closeMissionSelect();
          this.cb.onStartMission(m.id);
        });
      }
      this.missionGrid.appendChild(card);
    }
  }

  public showMissionCompleteModal(summary: MissionSummary): void {
    this.mcTag.textContent = `Mission ${summary.missionId} Complete!`;
    this.mcTitle.textContent = summary.missionTitle;
    this.mcStars.textContent = '★'.repeat(summary.stars) + '☆'.repeat(3 - summary.stars);
    this.mcTime.textContent = this.formatTime(summary.elapsedSec);
    this.mcScore.textContent = `+${summary.scoreEarned}`;
    this.mcReflex.textContent = String(summary.reflexEscapes);
    this.mcExcuse.textContent = String(summary.excusesPassed);
    this.mcNextBtn.textContent = summary.missionId < 6 ? `Mission ${summary.missionId + 1} →` : 'Finish Safari';
    this.missionCompleteOverlay.classList.remove('hidden');
  }

  public closeMissionCompleteModal(): void {
    this.missionCompleteOverlay.classList.add('hidden');
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimeout) window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 3000);
  }

  public setInteractPrompt(label: string | null, isHideMode = false): void {
    if (!label) {
      this.interactBtn.classList.add('hidden');
      this.interactBtn.classList.remove('hide-mode');
    } else {
      this.interactBtn.textContent = `[Space] ${label}`;
      this.interactBtn.classList.toggle('hide-mode', isHideMode);
      this.interactBtn.classList.remove('hidden');
    }
  }

  public updateReflexOverlay(reflex: ReflexState | null): void {
    if (!reflex || !reflex.active) {
      this.reflexOverlay.classList.add('hidden');
      return;
    }
    this.reflexOverlay.classList.remove('hidden');
    this.reflexTitle.textContent =
      reflex.npcRole === 'dad'
        ? 'DAD LUNGE! HIGH STAKES!'
        : reflex.npcRole === 'sibling'
          ? 'ALEX CHASE! DODGE!'
          : `${reflex.npcName.toUpperCase()} SPOTTED YOU!`;
    this.reflexSub.textContent = reflex.promptText;
    this.reflexKeyLabel.textContent = reflex.targetKeyLabel;

    const pct = Math.max(0, Math.min(1, reflex.remaining / Math.max(0.1, reflex.duration)));
    const offset = REFLEX_CIRCUMFERENCE * (1 - pct);
    this.reflexRingProgress.setAttribute('stroke-dashoffset', offset.toFixed(1));
    this.reflexRingProgress.setAttribute('stroke', pct < 0.35 ? '#fb7185' : '#fbbf24');
  }

  public openExcuseModal(roomName: string, carryingLoot: boolean): void {
    const pool: ExcuseOption[] = carryingLoot
      ? [
          { text: '"I was putting my art supplies away for tomorrow!"', validRooms: ['all'], good: true },
          { text: '"Just double-checking that the window is shut from the weather!"', validRooms: ['all'], good: true },
          { text: '"Definitely NOT sneaking a secret item!"', validRooms: ['all'], good: false },
        ]
      : [
          { text: '"Just getting a glass of water from the kitchen!"', validRooms: ['Kitchen', 'Hallway & Living Room'], good: true },
          { text: '"I dropped my favorite sock and came looking for it!"', validRooms: ['all'], good: true },
          { text: '"Uh... inspecting the floorboards late at night?"', validRooms: ['all'], good: false },
        ];

    this.excuseOptionsEl.innerHTML = '';
    pool.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'excuse-btn';
      btn.textContent = `${idx + 1}. ${opt.text}`;
      const passes = opt.good && (opt.validRooms.includes('all') || opt.validRooms.includes(roomName));
      btn.addEventListener('click', () => this.cb.onExcusePick(passes));
      this.excuseOptionsEl.appendChild(btn);
    });

    this.excuseOverlay.classList.remove('hidden');
  }

  public updateExcuseTimer(remainingSec: number): void {
    this.excuseTimerText.textContent = `Pick a convincing excuse before Mom loses patience (${Math.ceil(remainingSec)}s)!`;
  }

  public closeExcuseModal(): void {
    this.excuseOverlay.classList.add('hidden');
  }

  private buildLockDials(): void {
    this.lockDialsEl.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const col = document.createElement('div');
      col.className = 'dial-col';
      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'dial-step';
      up.textContent = '▲';
      const num = document.createElement('div');
      num.className = 'dial-num';
      num.id = `dial-num-${i}`;
      num.textContent = '0';
      const dn = document.createElement('button');
      dn.type = 'button';
      dn.className = 'dial-step';
      dn.textContent = '▼';

      up.addEventListener('click', () => {
        this.lockDigits[i] = (this.lockDigits[i] + 1) % 10;
        num.textContent = String(this.lockDigits[i]);
      });
      dn.addEventListener('click', () => {
        this.lockDigits[i] = (this.lockDigits[i] + 9) % 10;
        num.textContent = String(this.lockDigits[i]);
      });

      col.append(up, num, dn);
      this.lockDialsEl.appendChild(col);
    }
  }

  public openLockModal(): void {
    this.lockDigits = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const el = document.getElementById(`dial-num-${i}`);
      if (el) el.textContent = '0';
    }
    this.lockOverlay.classList.remove('hidden');
  }

  public closeLockModal(): void {
    this.lockOverlay.classList.add('hidden');
  }

  public showEndModal(mode: 'paused' | 'caught' | 'victory', title: string, desc: string): void {
    this.endOverlay.classList.remove('hidden');
    if (mode === 'paused') {
      this.endTag.textContent = 'Safari Paused';
      this.endPrimaryBtn.textContent = 'Resume';
      this.endSecondaryBtn.textContent = 'Main Menu';
    } else if (mode === 'caught') {
      this.endTag.textContent = 'Busted!';
      this.endPrimaryBtn.textContent = 'Retry Mission';
      this.endSecondaryBtn.textContent = 'Main Menu';
    } else {
      this.endTag.textContent = 'Grand Safari Complete!';
      this.endPrimaryBtn.textContent = 'Play Again';
      this.endSecondaryBtn.textContent = 'Main Menu';
    }
    this.endTitle.textContent = title;
    this.endDesc.textContent = desc;
  }

  public hideEndModal(): void {
    this.endOverlay.classList.add('hidden');
  }

  private formatTime(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    const min = Math.floor(s / 60);
    const rem = s % 60;
    return `${min}:${rem.toString().padStart(2, '0')}`;
  }

  public update(state: GameState, cameraYaw: number): void {
    const isTitle = state.screen === 'title';
    const msOpen = !this.missionSelectOverlay.classList.contains('hidden');
    this.titleOverlay.classList.toggle('hidden', !isTitle || msOpen);
    this.hudLayer.classList.toggle('hidden', isTitle);

    if (isTitle) {
      this.svgArcs.innerHTML = '';
      this.npcMarkersLayer.innerHTML = '';
      this.hideVignette.classList.remove('active');
      this.reflexOverlay.classList.add('hidden');
      return;
    }

    this.hideVignette.classList.toggle('active', Boolean(state.player.hidingInSpotId));
    this.updateReflexOverlay(state.screen === 'reflex' ? state.reflex : null);

    const missionDef = MISSIONS.find((m) => m.id === state.mission);
    this.missionTag.textContent = `Mission ${state.mission} of ${state.totalMissions} • ${missionDef?.atmosphereLabel ?? ''}`;
    this.missionTitle.textContent = state.missionTitle;
    this.missionStep.textContent = state.missionObjective;
    this.roomPill.textContent = state.roomName;
    this.timerPill.textContent = `Time: ${this.formatTime(state.missionElapsedSeconds)}`;
    this.scorePill.textContent = `Score: ${state.score}`;
    this.reflexPill.textContent = `Dad Reflex: ${state.dadReflexLeft}`;

    // Stealth pill
    const maxAw = state.npcs.reduce((m, n) => Math.max(m, n.awareness), 0);
    this.stealthPill.className = 'pill';
    if (state.player.speedBurstTimer > 0) {
      this.stealthPill.classList.add('burst');
      this.stealthPill.textContent = 'DODGE BURST!';
    } else if (state.player.hidingInSpotId) {
      this.stealthPill.classList.add('hidden-cover');
      this.stealthPill.textContent = `HIDING: ${state.player.hidingLabel ?? 'Cover'}`;
    } else if (maxAw >= 0.65) {
      this.stealthPill.classList.add('alerted');
      this.stealthPill.textContent = 'SPOTTED!';
    } else if (state.player.hidden) {
      this.stealthPill.classList.add('hidden-cover');
      this.stealthPill.textContent = 'HIDDEN IN COVER';
    } else if (state.player.crouching) {
      this.stealthPill.classList.add('sneaking');
      this.stealthPill.textContent = 'SNEAKING';
    } else {
      this.stealthPill.textContent = state.player.moving ? 'RUNNING (LOUD)' : 'STANDING';
    }

    // Inventory 4 slots
    this.inventoryEl.innerHTML = '';
    state.inventory.forEach((item, idx) => {
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = `inv-slot ${idx === state.selectedSlot ? 'selected' : ''} ${!item ? 'empty' : ''}`;
      slot.innerHTML = `
        <span class="inv-key">${idx + 1}</span>
        ${item && item.count > 1 ? `<span class="inv-count">x${item.count}</span>` : ''}
        <span class="inv-icon">${item ? item.icon : '·'}</span>
        <span class="inv-name">${item ? item.name : 'Empty'}</span>
      `;
      slot.addEventListener('click', () => {
        this.cb.onSelectSlot(idx);
        if (item?.kind === 'distraction') {
          this.cb.onUseGadget();
        }
      });
      this.inventoryEl.appendChild(slot);
    });

    this.renderDangerArcs(state, cameraYaw);
    this.renderNpcMarkers(state);
  }

  private renderNpcMarkers(state: GameState): void {
    if (state.screen !== 'playing' && state.screen !== 'reflex') {
      this.npcMarkersLayer.innerHTML = '';
      return;
    }
    let html = '';
    for (const npc of state.npcs) {
      if (!npc.screenVisible) continue;
      if (npc.state === 'stunned') {
        html += `<div class="npc-badge stunned" style="left:${npc.screenX.toFixed(0)}px;top:${npc.screenY.toFixed(0)}px;">★ STUNNED (${npc.stunTimer.toFixed(1)}s)</div>`;
      } else if (npc.state === 'chase' || npc.awareness >= 0.6) {
        html += `<div class="npc-badge chase" style="left:${npc.screenX.toFixed(0)}px;top:${npc.screenY.toFixed(0)}px;">! ${npc.name.split(' ')[0]}</div>`;
      } else if (npc.state === 'investigate' || npc.awareness >= 0.18) {
        html += `<div class="npc-badge investigate" style="left:${npc.screenX.toFixed(0)}px;top:${npc.screenY.toFixed(0)}px;">? ${Math.round(npc.awareness * 100)}%</div>`;
      }
    }
    this.npcMarkersLayer.innerHTML = html;
  }

  private renderDangerArcs(state: GameState, cameraYaw: number): void {
    const active = state.npcs.filter((n) => n.awareness > 0.04 && n.state !== 'stunned');
    if (active.length === 0) {
      this.svgArcs.innerHTML = '';
      return;
    }

    const cx = 500;
    const cy = 310;
    const rx = 310;
    const ry = 185;

    let markup = '';
    for (const npc of active) {
      const dx = npc.x - state.player.x;
      const dz = npc.z - state.player.z;
      const cos = Math.cos(cameraYaw);
      const sin = Math.sin(cameraYaw);
      const camRight = dx * cos - dz * sin;
      const camForward = -(dx * sin + dz * cos);
      const angle = Math.atan2(-camForward, camRight);

      const span = 0.34;
      const a0 = angle - span;
      const a1 = angle + span;
      const x0 = cx + Math.cos(a0) * rx;
      const y0 = cy + Math.sin(a0) * ry;
      const x1 = cx + Math.cos(a1) * rx;
      const y1 = cy + Math.sin(a1) * ry;

      const fillPct = Math.min(1, npc.awareness);
      const color = fillPct > 0.7 ? '#ef4444' : fillPct > 0.35 ? '#f97316' : '#fbbf24';
      const lx = cx + Math.cos(angle) * (rx - 32);
      const ly = cy + Math.sin(angle) * (ry - 24);
      const shortRole =
        npc.role === 'dad' ? 'DAD' : npc.role === 'mom' ? 'MOM' : npc.role === 'grandma' ? 'GRANDMA' : 'SIBLING';

      markup += `
        <path d="M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${rx} ${ry} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}"
              fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="14" stroke-linecap="round" />
        <path d="M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${rx} ${ry} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}"
              fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round"
              stroke-dasharray="${(fillPct * 290).toFixed(1)} 300" />
        <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="central"
              fill="${color}" font-family="LilitaOne, sans-serif" font-size="16" stroke="#1b120b" stroke-width="4" paint-order="stroke">
          ${shortRole} ${fillPct > 0.7 ? '!' : '?'}
        </text>
      `;
    }
    this.svgArcs.innerHTML = markup;
  }
}
