/**
 * INCOMING — all tuning lives here. Numbers are metres / seconds / points.
 * p = 0..1 progress through a run.
 */
export const CFG = {
  version: '0.1.0',
  title: 'INCOMING',
  tagline: 'Everything is coming at you. Catch it — or duck.',
  links: {
    home: 'incoming.game',
    hashtag: '#INCOMING',
  },

  modes: {
    sprint: {
      id: 'sprint',
      label: 'Sprint',
      kicker: '60 seconds',
      duration: 60,
      seeded: false,
      spawnInterval: [1.5, 0.64],
      flightTime: [2.1, 1.24],
      maxConcurrent: [2, 4],
      rampSeconds: 60,
      duckAfter: 9,
      duckChance: [0.02, 0.24],
      duckGuarantee: [11, 7.5],
      rareChance: [0.1, 0.26],
      legendaryChance: 0.045,
      ranks: { S: 65000, A: 40000, B: 21000, C: 9000 },
    },
    daily: {
      id: 'daily',
      label: 'Daily',
      kicker: 'Same storm for everyone',
      duration: 60,
      seeded: true,
      spawnInterval: [1.42, 0.6],
      flightTime: [2.05, 1.2],
      maxConcurrent: [2, 4],
      rampSeconds: 60,
      duckAfter: 7,
      duckChance: [0.03, 0.26],
      duckGuarantee: [10, 7],
      rareChance: [0.12, 0.3],
      legendaryChance: 0.055,
      ranks: { S: 70000, A: 43000, B: 23000, C: 10000 },
    },
    demo: {
      id: 'demo',
      label: 'Attract',
      kicker: 'Demo',
      duration: 0,
      seeded: true,
      spawnInterval: [1.7, 1.2],
      flightTime: [2.2, 1.7],
      maxConcurrent: [2, 3],
      rampSeconds: 90,
      duckAfter: 999,
      duckChance: [0, 0],
      duckGuarantee: [999, 999],
      rareChance: [0.2, 0.3],
      legendaryChance: 0.1,
      ranks: { S: 65000, A: 40000, B: 21000, C: 9000 },
    },
  },

  scoring: {
    perfectWindow: 0.16,   // last 16% of the flight = perfect timing
    catchWindow: 0.56,     // cannot catch before 56% of the flight
    comboStep: 5,          // +0.5x every 5 catches
    comboMult: 0.5,
    maxMult: 5,
    perfectMul: 2,
    dodge: 250,
    bonk: -180,
    slowmoTime: 0.2,
    slowmoScale: 0.24,
    legendarySlowmo: 0.34,
    frenzyCombo: 15,
    frenzySeconds: 6,
    frenzyMul: 2,
  },

  spawn: {
    distance: [8.5, 12.5],
    flightTimeJitter: 0.14,
    profiles: {
      xr: { azimuth: 2.55, elevation: [-0.12, 0.6], radius: 1.0 },
      flat: { azimuth: 0.95, elevation: [-0.04, 0.44], radius: 1.0 },
    },
    target: { x: [-0.32, 0.32], y: [1.08, 1.42], z: -0.62 },
    arc: [0.4, 1.6],
  },

  arena: {
    floorY: 0,
    playerZ: 4.4,
    playerY: 1.62,
    padRadius: 3.4,
    fogDensity: 0.014,
  },

  camera: {
    fov: 62,
    near: 0.05,
    far: 260,
  },

  clip: {
    enabled: true,
    preRoll: 1.65,
    duration: 5.4,
    extend: 1.5,
    minValue: 260,
    fps: 30,
    bitrate: 5_000_000,
  },
};

export const COMBO_RAMP = (combo) => Math.min(
  CFG.scoring.maxMult,
  1 + Math.floor(combo / CFG.scoring.comboStep) * CFG.scoring.comboMult,
);
