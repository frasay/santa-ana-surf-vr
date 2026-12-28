import * as THREE from 'three';

export const NUM_SET_WAVES = 4;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) return x < edge0 ? 0.0 : 1.0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

function posMod(a, m) {
  return ((a % m) + m) % m;
}

/**
 * Santa Ana Hollow-Scoop Preview WaveField — Two Unified-Mesh Scoop Modes:
 *  - Mode 0 ('reef-scoop'): Moving Rincon 3-section reef point with an "ice-cream scoop"
 *    semi-barrel pocket (deep trough draw + concave mid-face + pitching unified lip).
 *  - Mode 1 ('river-scoop'): Permanent Standing River-Mouth / Tidal Bore hollow scoop
 *    where outgoing river flow meets incoming tide over a submerged ledge at z = 0,
 *    creating an endless 44m-wide glassy concave bowl you can carve back & forth forever.
 * Mirrored bit-for-bit in oceanMesh.js GLSL vertex shader for exact CPU/GPU parity.
 */
export class WaveField {
  constructor(settings) {
    this.settings = settings;
    this.baseWaveHeight = 2.80;
    this.waveSpeed = 6.15;
    this.setPeriod = 64.0;
    this.waveSpacing = 13.2;
    this.zSpawn = -88.0;
    this.zFadeOut = 238.0;

    this.reefOriginX = 24.0;
    this.reefOriginZ = -14.0;
    this.reefSlope = 0.65;

    this.swellAmp1 = 0.22;
    this.swellAmp2 = 0.13;
    this.swellAmp3 = 0.07;

    this.simTime = 8.6;
    this._uniforms = null;

    if (this.settings) {
      this.settings.onChange(() => this.pushUniforms());
    }
  }

  get breakDirection() {
    return this.settings ? this.settings.breakDirection : 1.0;
  }

  get heightScale() {
    return this.settings ? this.settings.getWaveHeightScale() : 1.00;
  }

  get steepness() {
    return this.settings && this.settings.getWaveSteepness ? this.settings.getWaveSteepness() : 1.12;
  }

  get waveModeId() {
    return this.settings && this.settings.getWaveModeId ? this.settings.getWaveModeId() : 0.0;
  }

  bindUniforms(uniforms) {
    this._uniforms = uniforms;
    this.pushUniforms();
  }

  pushUniforms() {
    if (!this._uniforms) return;
    this._uniforms.u_time.value = this.simTime;
    this._uniforms.u_break_dir.value = this.breakDirection;
    this._uniforms.u_base_height.value = this.baseWaveHeight * this.heightScale;
    this._uniforms.u_steepness.value = this.steepness;
    this._uniforms.u_wave_speed.value = this.waveSpeed;
    this._uniforms.u_set_period.value = this.setPeriod;
    this._uniforms.u_wave_spacing.value = this.waveSpacing;
    this._uniforms.u_z_spawn.value = this.zSpawn;
    this._uniforms.u_z_fade_out.value = this.zFadeOut;
    this._uniforms.u_reef_origin.value.set(this.reefOriginX, this.reefOriginZ);
    this._uniforms.u_reef_slope.value = this.reefSlope;
    this._uniforms.u_swell_amps.value.set(this.swellAmp1, this.swellAmp2, this.swellAmp3);
    if (this._uniforms.u_wave_mode) {
      this._uniforms.u_wave_mode.value = this.waveModeId;
    }
  }

  step(delta) {
    this.simTime += delta;
    if (this._uniforms) {
      this._uniforms.u_time.value = this.simTime;
    }
    if (this.settings) {
      this.settings.nextWaveEta = this.getNextWaveEtaAtLineup();
    }
  }

  _rinconSectionState(z) {
    const dz = z - this.reefOriginZ;
    const rivermouthBowl = Math.exp(-Math.pow((dz - 96.0) / 34.0, 2.0));
    const coveWedge = smoothstep(118.0, 162.0, dz);
    const bxPeel = (this.reefOriginX - 5.0) - dz / this.reefSlope + 7.5 * rivermouthBowl - 11.0 * coveWedge;
    return { dz, rivermouthBowl, coveWedge, bxPeel };
  }

  sampleReefDepth(worldX, worldZ) {
    if (this.waveModeId > 0.5) {
      // Standing River-Mouth submerged sandstone ledge at z = 0
      const ledge = Math.exp(-Math.pow(worldZ / 10.5, 2.0)) * Math.exp(-Math.pow(worldX / 30.0, 2.0));
      const riverChannel = smoothstep(14.0, 32.0, Math.abs(worldX));
      return clamp(lerp(5.2, 1.05, ledge) + riverChannel * 4.5, 0.95, 11.0);
    }
    const bx = worldX * this.breakDirection;
    const { dz, rivermouthBowl, coveWedge, bxPeel } = this._rinconSectionState(worldZ);
    const across = bx - bxPeel;
    const shelfMask = smoothstep(-28.0, 11.0, across) * smoothstep(-30.0, 18.0, dz);
    const baseDepth = lerp(13.5, 1.35, shelfMask);
    return clamp(baseDepth + rivermouthBowl * 2.4 * shelfMask - coveWedge * 0.25 * shelfMask, 1.10, 14.0);
  }

  /**
   * Standing River-Mouth / Tidal Bore Hollow Scoop (Mode 1):
   * Outgoing river flow collides with incoming ocean tide over a submerged sandstone bar at z = 0,
   * forming a permanent, 44m-wide glassy concave ice-cream-scoop semi-barrel you can carve endlessly.
   */
  _evaluateStandingRiverScoop(worldX, worldZ, t) {
    const effHeight = this.baseWaveHeight * this.heightScale;
    const steep = clamp(this.steepness, 0.92, 1.38);
    const sizeStretch = clamp(effHeight / 2.6, 0.80, 1.65);

    // Subtle organic river-meets-tide pulsation & horseshoe bow curve
    const breathe = 1.0 + 0.08 * Math.sin(t * 0.72) + 0.04 * Math.sin(worldX * 0.14 - t * 1.15);
    const horseshoeZ = -0.0085 * worldX * worldX + Math.sin(worldX * 0.08 + t * 0.45) * 0.55;
    const u = worldZ - horseshoeZ;

    // 44m-wide river mouth envelope: deepest hollow scoop in center, softer glassy shoulders on wings
    const lateralEnv = Math.exp(-Math.pow(worldX / 26.0, 2.0));
    const coreScoop = Math.exp(-Math.pow(worldX / 15.0, 2.0));
    const waveAmp = effHeight * 1.12 * lateralEnv * breathe;

    const wFront = (5.2 * sizeStretch) / steep;
    const wBack = 11.5 * sizeStretch;
    const width = lerp(wBack, wFront, smoothstep(-3.0, 3.0, u));

    const crestBell = Math.exp(-Math.pow(u / width, 2.0));
    // Deep water-draw trough in front of the ledge ("sucking water up off the bar")
    const trough = -0.34 * Math.exp(-Math.pow((u - 1.32 * wFront) / (0.88 * wFront), 2.0));
    // Upper crest lift that feeds the curling ice-cream-scoop semi-barrel lip
    const peakLift = (0.20 * steep) * coreScoop * Math.exp(-Math.pow((u - 0.14 * sizeStretch) / (1.85 * sizeStretch / steep), 2.0));

    // Fast-flowing glassy river surface ribs streaming over the stationary wave
    const riverFlowRibs =
      Math.sin(worldZ * 0.42 + t * 4.4 + Math.sin(worldX * 0.16) * 1.2) * 0.055 * (0.35 + 0.65 * crestBell) +
      Math.sin(worldX * 0.24 - worldZ * 0.28 + t * 3.1) * 0.038 * lateralEnv;

    // Secondary standing tail-wave ripple downstream (z > 14m)
    const tailWave = 0.24 * effHeight * lateralEnv * Math.exp(-Math.pow((u - 16.5 * sizeStretch) / (5.2 * sizeStretch), 2.0));

    const h = waveAmp * (crestBell + trough + peakLift) + tailWave + riverFlowRibs;

    // Lacy whitewater foam strictly on the pitching lip & downstream boil (keeps the entire scoop glassy!)
    const lipFoam = coreScoop * Math.exp(-Math.pow((u - 0.22 * sizeStretch) / (0.95 * sizeStretch), 2.0)) * 0.72;
    const tailBoil = lateralEnv * Math.exp(-Math.pow((u - 11.5 * sizeStretch) / (3.2 * sizeStretch), 2.0)) * 0.34;
    const foam = clamp(Math.max(lipFoam, tailBoil), 0.0, 1.0);

    const onFrontFace = smoothstep(-0.8, 1.6, u) * (1.0 - smoothstep(wFront * 1.15, wFront * 2.1, u));
    const faceEnergy = clamp(onFrontFace * lateralEnv * 1.15, 0.0, 1.0);
    const scoop = clamp(coreScoop * smoothstep(-1.4, 1.2, u) * (1.0 - smoothstep(wFront * 0.9, wFront * 1.65, u)), 0.0, 1.0);

    return { height: h, foam, faceEnergy, scoop };
  }

  /**
   * Returns { height, foam, faceEnergy, scoop } matching evaluate_ocean_3d() in GLSL bit-for-bit.
   */
  evaluateRaw(worldX, worldZ, t = this.simTime) {
    if (this.waveModeId > 0.5) {
      return this._evaluateStandingRiverScoop(worldX, worldZ, t);
    }

    const bdir = this.breakDirection;
    const bx = worldX * bdir;
    const effHeight = this.baseWaveHeight * this.heightScale;
    const steep = this.steepness;
    const sizeStretch = clamp(effHeight / 2.6, 0.78, 1.75);

    const ph1 = worldZ * 0.090 + bx * 0.022 - t * 0.80;
    const ph2 = worldZ * 0.162 - bx * 0.078 - t * 1.18;
    const ph3 = worldZ * 0.260 + bx * 0.125 + t * 1.46;
    let h =
      Math.sin(ph1) * this.swellAmp1 +
      Math.sin(ph2) * this.swellAmp2 +
      Math.sin(ph3) * this.swellAmp3;

    let foam = 0.0;
    let faceEnergy = 0.0;
    let scoop = 0.0;

    for (let i = 0; i < NUM_SET_WAVES; i++) {
      const age = posMod(t - i * this.waveSpacing, this.setPeriod);
      const zCrest = this.zSpawn + age * this.waveSpeed;

      const { dz, rivermouthBowl, coveWedge, bxPeel } = this._rinconSectionState(zCrest);

      const crestWobble = Math.sin(bx * 0.050 - t * 0.38 + i * 1.8) * 0.68;
      const wrapOffset = clamp((bx - (bxPeel - 5.0)) * 0.044, -4.8, 4.8) + crestWobble;
      const localZCrest = zCrest - wrapOffset;
      const u = worldZ - localZCrest;

      if (u < -68.0 || u > 58.0) continue;

      const entryEnv = smoothstep(this.zSpawn + 6.0, this.zSpawn + 24.0, zCrest);
      const exitEnv = 1.0 - smoothstep(this.zFadeOut - 34.0, this.zFadeOut, zCrest);
      const lifeEnv = entryEnv * exitEnv;
      if (lifeEnv <= 0.001) continue;

      const shoal = smoothstep(-34.0, 12.0, dz);

      const p = bx - bxPeel;
      const crestSpill = smoothstep(-2.6, 7.8, p) * shoal;
      const pocket = Math.exp(-Math.pow((p + 4.4) / (14.6 * sizeStretch), 2.0)) * shoal;
      const shoulderEnv = smoothstep(-134.0, -16.0, p);

      const sectionMorph = 1.0 - 0.13 * rivermouthBowl + 0.15 * coveWedge;
      const sectionPulse = (1.0 + 0.08 * Math.sin(bx * 0.092 - t * 0.58 + i * 2.1) * shoal) * sectionMorph;
      let lineAmp = lerp(0.54, 1.0, shoulderEnv) * sectionPulse;
      lineAmp += 0.24 * pocket;
      lineAmp = lerp(lineAmp, 0.80, crestSpill * 0.62);
      const waveAmp = effHeight * lerp(0.50, 1.0, shoal) * lineAmp * lifeEnv;

      // Tighter, more hollowed concave face in the reef-scoop pocket!
      const sectionWidthScale = 1.0 + 0.18 * rivermouthBowl - 0.14 * coveWedge;
      let wFront = (lerp(9.2, 5.6, shoal) * sizeStretch * sectionWidthScale) / steep;
      wFront = lerp(wFront, (4.8 * sizeStretch * sectionWidthScale) / steep, pocket * 0.65);
      const wBack = 14.5 * sizeStretch;
      const width = lerp(wBack, wFront, smoothstep(-3.0, 3.0, u));

      const crestBell = Math.exp(-Math.pow(u / width, 2.0));
      // Deeper water-draw trough sucking off the reef into the ice-cream scoop!
      const troughDepth = (0.28 + 0.10 * pocket) * clamp(steep, 0.96, 1.38) * (1.0 - 0.12 * rivermouthBowl + 0.14 * coveWedge);
      const trough = -troughDepth * shoal * Math.exp(-Math.pow((u - 1.36 * wFront) / (0.86 * wFront), 2.0));
      const peakLift = (0.18 * steep) * pocket * Math.exp(-Math.pow((u - 0.18 * sizeStretch) / (1.85 * sizeStretch / steep), 2.0));
      const faceRib = Math.sin(bx * 0.22 - u * 0.34 + t * 1.30) * 0.045 * crestBell * shoal;

      h += waveAmp * (crestBell + trough + peakLift) + faceRib;

      const foamWidth = (1.32 * sizeStretch) / Math.sqrt(steep);
      const topBand = Math.exp(-Math.pow((u - 0.32 * sizeStretch / steep) / foamWidth, 2.0));
      const spillFoam = smoothstep(-5.0, 2.0, p) * (1.0 - smoothstep(14.0, 36.0, p)) * topBand * shoal * 0.86;
      const trailLace = crestSpill * Math.exp(-Math.pow((u - 1.05 * sizeStretch / steep) / (foamWidth * 1.24), 2.0)) * 0.44;
      foam = Math.max(foam, Math.max(spillFoam, trailLace) * lifeEnv);

      const onFrontFace = smoothstep(-1.0, 1.6, u) * (1.0 - smoothstep(wFront * 1.12, wFront * 1.90, u));
      const cleanFace = (1.0 - crestSpill * 0.14) * onFrontFace * shoal * lifeEnv * lineAmp;
      faceEnergy = Math.max(faceEnergy, cleanFace);

      const localScoop = pocket * lifeEnv * smoothstep(-1.2, 1.2, u) * (1.0 - smoothstep(wFront * 0.85, wFront * 1.55, u));
      scoop = Math.max(scoop, localScoop);
    }

    return { height: h, foam: clamp(foam, 0.0, 1.0), faceEnergy: clamp(faceEnergy, 0.0, 1.0), scoop: clamp(scoop, 0.0, 1.0) };
  }

  sampleHeight(worldX, worldZ, t = this.simTime) {
    return this.evaluateRaw(worldX, worldZ, t).height;
  }

  sampleFull(worldX, worldZ, t = this.simTime) {
    const center = this.evaluateRaw(worldX, worldZ, t);
    const eps = 0.28;
    const hxp = this.evaluateRaw(worldX + eps, worldZ, t).height;
    const hxm = this.evaluateRaw(worldX - eps, worldZ, t).height;
    const hzp = this.evaluateRaw(worldX, worldZ + eps, t).height;
    const hzm = this.evaluateRaw(worldX, worldZ - eps, t).height;

    const dhDx = (hxp - hxm) / (2.0 * eps);
    const dhDz = (hzp - hzm) / (2.0 * eps);
    const normal = new THREE.Vector3(-dhDx, 1.0, -dhDz).normalize();

    if (this.waveModeId > 0.5) {
      // Standing River-Mouth hydrodynamics: outgoing river current (-z) balances gravity down the concave face (+z),
      // while gentle lateral centering keeps you carving endlessly inside the 44m river-mouth bowl!
      const riverBackFlow = -4.2 * (0.4 + 0.6 * center.faceEnergy);
      const bankCentering = -clamp(worldX / 24.0, -1.0, 1.0) * 1.85;
      const waterVelocity = new THREE.Vector3(bankCentering, 0.0, riverBackFlow);
      return {
        height: center.height,
        normal,
        waterVelocity,
        foam: center.foam,
        faceEnergy: center.faceEnergy,
        scoop: center.scoop,
      };
    }

    const shorePush = center.foam * 2.9 + center.faceEnergy * 2.25 + Math.max(center.height, 0.0) * 0.46;
    const lateralPeelFlow = -this.breakDirection * center.faceEnergy * 1.25;
    const waterVelocity = new THREE.Vector3(lateralPeelFlow, 0.0, shorePush);

    return {
      height: center.height,
      normal,
      waterVelocity,
      foam: center.foam,
      faceEnergy: center.faceEnergy,
      scoop: center.scoop,
    };
  }

  getActivePeelPoints(t = this.simTime) {
    if (this.waveModeId > 0.5) {
      return [new THREE.Vector3(0, this.sampleHeight(0, 0, t), 0)];
    }
    const pts = [];
    for (let i = 0; i < NUM_SET_WAVES; i++) {
      const age = posMod(t - i * this.waveSpacing, this.setPeriod);
      const zCrest = this.zSpawn + age * this.waveSpeed;
      if (zCrest < this.reefOriginZ - 8.0 || zCrest > this.zFadeOut - 16.0) continue;
      const { bxPeel } = this._rinconSectionState(zCrest);
      const wx = bxPeel * this.breakDirection;
      const wy = this.sampleHeight(wx, zCrest, t);
      pts.push(new THREE.Vector3(wx, wy, zCrest));
    }
    return pts;
  }

  getActiveBarrels() {
    return [];
  }

  sampleBarrelState() {
    return { inBarrel: false, barrelDepth: 0.0, zCrest: 0.0, inCurtain: false };
  }

  getNextWaveEtaAtLineup() {
    if (this.waveModeId > 0.5) return 0.0;
    let bestEta = this.setPeriod;
    const targetAge = (this.reefOriginZ - this.zSpawn) / this.waveSpeed;
    for (let i = 0; i < NUM_SET_WAVES; i++) {
      const age = posMod(this.simTime - i * this.waveSpacing, this.setPeriod);
      const deltaAge = posMod(targetAge - age, this.setPeriod);
      if (deltaAge < bestEta) bestEta = deltaAge;
    }
    return bestEta;
  }

  getLineupSpawnPosition() {
    if (this.waveModeId > 0.5) {
      // Spawn right on the glassy shoulder of the permanent standing river-mouth scoop!
      const wx = 5.5 * this.breakDirection;
      const wz = 3.6;
      const wy = this.sampleHeight(wx, wz, this.simTime);
      return new THREE.Vector3(wx, wy, wz);
    }
    const wx = (this.reefOriginX - 11.0) * this.breakDirection;
    const wz = this.reefOriginZ - 4.0;
    const wy = this.sampleHeight(wx, wz, this.simTime);
    return new THREE.Vector3(wx, wy, wz);
  }
}
