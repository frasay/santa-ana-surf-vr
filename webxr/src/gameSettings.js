import { BOARD_QUIVER, getBoardSpec } from './boardQuiver.js';

/**
 * Santa Ana — SURF VR Settings:
 * - 4 Rincon Point right-hander swell presets (1.8m -> 5.2m)
 * - Right-Hander default (Indicator -> Rivermouth -> The Cove) with Left-Hander toggle
 * - Independent Sound & Laurel Canyon Soundtrack toggles
 */
export const WAVE_PRESETS = [
  { name: 'The Cove (1.8m)', scale: 0.65, steepness: 1.00 },
  { name: 'Rincon Classic (2.8m)', scale: 1.00, steepness: 1.12 },
  { name: 'Santa Ana Swell (3.8m)', scale: 1.36, steepness: 1.22 },
  { name: 'Queen of the Coast (5.2m)', scale: 1.85, steepness: 1.28 },
];

export class GameSettings {
  constructor() {
    this.wavePresetIndex = 1; // Rincon Classic (2.8m) default
    this.waveMode = 'reef-scoop'; // 'reef-scoop' (Moving Semi-Barrel) | 'river-scoop' (Standing River-Mouth Scoop)
    this.breakDirection = 1.0; // +1 = Right-Hander (Rincon Point)
    this.carveSensitivity = 1.0;
    this.horizonTiltFactor = 0.0; // Locked horizon default for VR comfort
    this.soundEnabled = true;
    this.songEnabled = true;
    this.songTitle = 'Santa Ana';

    // Live telemetry
    this.rideState = 'OUT BACK';
    this.boardSpeedMps = 0.0;
    this.topSpeedMps = 0.0;
    this.currentRideTime = 0.0;
    this.bestRideTime = 0.0;
    this.currentRideDistance = 0.0;
    this.bestRideDistance = 0.0;
    this.wavesCaught = 0;
    this.nextWaveEta = 0.0;
    this.isVrActive = false;

    this.defaultBoardId = 'egg-610';
    this.selectedBoardId = this.defaultBoardId;
    this._listeners = [];
  }

  onChange(fn) {
    this._listeners.push(fn);
  }

  _emit() {
    for (const fn of this._listeners) fn(this);
  }

  getWavePreset() {
    return WAVE_PRESETS[this.wavePresetIndex] || WAVE_PRESETS[1];
  }

  getWavePresetName() {
    return this.getWavePreset().name;
  }

  getWaveHeightScale() {
    return this.getWavePreset().scale;
  }

  getWaveSteepness() {
    return this.getWavePreset().steepness;
  }

  cycleWavePreset() {
    this.wavePresetIndex = (this.wavePresetIndex + 1) % WAVE_PRESETS.length;
    this._emit();
  }

  getWaveModeId() {
    return this.waveMode === 'river-scoop' ? 1.0 : 0.0;
  }

  getWaveModeName() {
    return this.waveMode === 'river-scoop' ? 'Standing River Scoop' : 'Moving Reef Scoop';
  }

  toggleWaveMode() {
    this.waveMode = this.waveMode === 'reef-scoop' ? 'river-scoop' : 'reef-scoop';
    this._emit();
  }

  toggleBreakDirection() {
    this.breakDirection = -this.breakDirection;
    this._emit();
  }

  cycleCarveSensitivity() {
    const levels = [0.75, 1.0, 1.25, 1.5];
    const idx = levels.findIndex((v) => Math.abs(v - this.carveSensitivity) < 0.05);
    this.carveSensitivity = levels[(idx + 1) % levels.length];
    this._emit();
  }

  cycleHorizonTilt() {
    const levels = [0.0, 0.25, 0.5];
    const idx = levels.findIndex((v) => Math.abs(v - this.horizonTiltFactor) < 0.05);
    this.horizonTiltFactor = levels[(idx + 1) % levels.length];
    this._emit();
  }

  toggleSound() {
    this.soundEnabled = !this.soundEnabled;
    this._emit();
  }

  toggleSong() {
    this.songEnabled = !this.songEnabled;
    this._emit();
  }

  recordRideFinished() {
    if (this.currentRideTime > this.bestRideTime) {
      this.bestRideTime = this.currentRideTime;
    }
    if (this.currentRideDistance > this.bestRideDistance) {
      this.bestRideDistance = this.currentRideDistance;
    }
    this.currentRideTime = 0.0;
    this.currentRideDistance = 0.0;
  }

  getBoardSpec() {
    return getBoardSpec(this.selectedBoardId || this.defaultBoardId);
  }

  setBoardById(boardId) {
    if (!boardId || boardId === this.selectedBoardId) return;
    this.selectedBoardId = boardId;
    this._emit();
  }

  cycleBoard(dir = 1) {
    const idx = BOARD_QUIVER.findIndex((b) => b.id === this.selectedBoardId);
    const next = ((idx + dir) % BOARD_QUIVER.length + BOARD_QUIVER.length) % BOARD_QUIVER.length;
    this.selectedBoardId = BOARD_QUIVER[next].id;
    this._emit();
  }
}
