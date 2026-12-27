import assert from 'node:assert/strict';
import { GameSettings } from '../src/gameSettings.js';
import { WaveField } from '../src/waveField.js';
import { SupBoard } from '../src/supBoard.js';

function testRinconPointPeelAndCobbleShelf() {
  const settings = new GameSettings();
  assert.equal(settings.breakDirection, 1.0, 'Expected Right-Hander default (breakDirection = 1.0)');
  const wf = new WaveField(settings);
  assert.equal(wf.zFadeOut, 238.0, 'Expected three-section 238m Rincon point run (zFadeOut = 238.0)');

  const pts0 = wf.getActivePeelPoints(14.0);
  const pts1 = wf.getActivePeelPoints(16.0);
  assert.ok(pts0.length > 0 && pts1.length > 0, 'Expected active Rincon peel points');

  const dx = pts1[0].x - pts0[0].x;
  const dz = pts1[0].z - pts0[0].z;
  assert.ok(dz > 10.5, `Expected crisp Rincon swell advance (got dz=${dz.toFixed(2)})`);
  assert.ok(dx < -12.0, `Expected Right-Hander peel moving toward -X (got dx=${dx.toFixed(2)})`);

  // Verify Rincon cobblestone & kelp shelf (shallow point < 2.2m vs outer Santa Barbara Channel > 11m)
  const cobbleDepth = wf.sampleReefDepth(20.0, 18.0);
  const channelDepth = wf.sampleReefDepth(-48.0, -30.0);
  assert.ok(cobbleDepth < 2.2, `Expected shallow cobblestone point < 2.2m (got ${cobbleDepth.toFixed(2)}m)`);
  assert.ok(channelDepth > 11.0, `Expected deep outer channel > 11m (got ${channelDepth.toFixed(2)}m)`);
  console.log(`PASS 1: Rincon point peel & cobble shelf (dx=${dx.toFixed(2)}m, dz=${dz.toFixed(2)}m, cobble=${cobbleDepth.toFixed(2)}m vs channel=${channelDepth.toFixed(2)}m)`);
}

function testCleanSantaAnaFace() {
  const settings = new GameSettings();
  const wf = new WaveField(settings);
  const pts = wf.getActivePeelPoints(15.0);
  assert.ok(pts.length > 0);
  const p = pts[0];
  const sample = wf.evaluateRaw(p.x - 10.0, p.z + 4.0, 15.0);
  assert.ok(sample.foam < 0.14, `Expected groomed offshore face foam < 0.14 (got ${sample.foam.toFixed(3)})`);
  assert.ok(sample.faceEnergy > 0.35, `Expected strong Rincon face energy > 0.35 (got ${sample.faceEnergy.toFixed(3)})`);
  console.log(`PASS 2: Groomed Santa Ana face (foam=${sample.foam.toFixed(3)}, energy=${sample.faceEnergy.toFixed(2)})`);
}

function testEggAutoDropInAndPointRide() {
  const settings = new GameSettings();
  const wf = new WaveField(settings);
  const board = new SupBoard(wf, null, settings);

  let maxSpeed = 0;
  const startPos = board.position.clone();
  for (let i = 0; i < 650; i++) {
    wf.step(1 / 60);
    board.step(1 / 60);
    maxSpeed = Math.max(maxSpeed, board.velocity.length());
  }
  const travel = board.position.distanceTo(startPos);
  assert.ok(maxSpeed > 8.8, `Expected fast 6'10" Egg trim speed > 8.8 m/s (got ${maxSpeed.toFixed(2)})`);
  assert.ok(travel > 25.0, `Expected long Rincon point travel > 25m (got ${travel.toFixed(2)}m)`);
  console.log(`PASS 3: 6'10" Egg drop-in & point ride (maxSpeed=${maxSpeed.toFixed(2)} m/s, travel=${travel.toFixed(2)}m)`);
}

function testEggFlowPumpBoost() {
  function runCase(pumpWave) {
    const settings = new GameSettings();
    const wf = new WaveField(settings);
    const board = new SupBoard(wf, null, settings);
    let maxPump = 0;
    let peakSpeed = 0;
    for (let i = 0; i < 520; i++) {
      wf.step(1 / 60);
      if (pumpWave && !board.isWaitingOutBack) {
        board.armCarveInput = Math.sin(i * 0.15) * 0.65;
      } else {
        board.armCarveInput = 0.0;
      }
      board.step(1 / 60);
      maxPump = Math.max(maxPump, board.pumpBoost);
      peakSpeed = Math.max(peakSpeed, board.velocity.length());
    }
    return { maxPump, peakSpeed };
  }

  const straight = runCase(false);
  const pumped = runCase(true);
  assert.ok(pumped.maxPump > 0.35, `Expected rail-to-rail flow to build pumpBoost > 0.35 (got ${pumped.maxPump.toFixed(2)})`);
  assert.ok(pumped.peakSpeed > straight.peakSpeed + 0.35, `Expected pumped speed (${pumped.peakSpeed.toFixed(2)}) > straight (${straight.peakSpeed.toFixed(2)})`);
  console.log(`PASS 4: Single-fin Egg flow pump (pump=${pumped.maxPump.toFixed(2)}, straight=${straight.peakSpeed.toFixed(2)} m/s -> pumped=${pumped.peakSpeed.toFixed(2)} m/s)`);
}

function testTriggerStallAndTrim() {
  function runWithTriggers(stall, trim) {
    const settings = new GameSettings();
    const wf = new WaveField(settings);
    const board = new SupBoard(wf, null, settings);
    let activeFrames = 0;
    let sumSpeed = 0;
    let samples = 0;
    for (let i = 0; i < 480; i++) {
      wf.step(1 / 60);
      if (!board.isWaitingOutBack) {
        activeFrames++;
        board.stallInput = stall;
        board.trimInput = trim;
      }
      board.step(1 / 60);
      if (activeFrames >= 30 && activeFrames <= 150) {
        sumSpeed += board.velocity.length();
        samples++;
      }
    }
    return samples > 0 ? sumSpeed / samples : 0;
  }

  const vStall = runWithTriggers(0.95, 0.0);
  const vNeutral = runWithTriggers(0.0, 0.0);
  const vTrim = runWithTriggers(0.0, 0.95);
  assert.ok(vStall < vNeutral - 0.8, `Expected stall (${vStall.toFixed(2)}) slower than neutral (${vNeutral.toFixed(2)})`);
  assert.ok(vTrim > vNeutral + 0.35, `Expected trim (${vTrim.toFixed(2)}) faster than neutral (${vNeutral.toFixed(2)})`);
  console.log(`PASS 5: Trigger stall/trim (stall=${vStall.toFixed(2)}, neutral=${vNeutral.toFixed(2)}, trim=${vTrim.toFixed(2)} m/s)`);
}

function testWavePresetScaling() {
  const settings = new GameSettings();
  const wf = new WaveField(settings);

  settings.wavePresetIndex = 0; // The Cove (1.8m)
  const pts0 = wf.getActivePeelPoints(15.0);
  const hSmall = wf.sampleHeight(pts0[0].x - 5.0, pts0[0].z, 15.0);

  settings.wavePresetIndex = 3; // Queen of the Coast (5.2m)
  const pts3 = wf.getActivePeelPoints(15.0);
  const hMax = wf.sampleHeight(pts3[0].x - 5.0, pts3[0].z, 15.0);

  assert.ok(hMax > hSmall * 2.1, `Expected Queen of the Coast (${hMax.toFixed(2)}m) >> The Cove (${hSmall.toFixed(2)}m)`);
  console.log(`PASS 6: Preset scaling (The Cove=${hSmall.toFixed(2)}m -> Queen of the Coast=${hMax.toFixed(2)}m)`);
}

testRinconPointPeelAndCobbleShelf();
testCleanSantaAnaFace();
testEggAutoDropInAndPointRide();
testEggFlowPumpBoost();
testTriggerStallAndTrim();
testWavePresetScaling();
console.log('ALL SANTA ANA TESTS PASSED');
