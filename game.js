import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { Sky } from 'three/addons/objects/Sky.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const startButton = $('start-button');
const resumeButton = $('resume-button');
const restartButton = $('restart-button');
const menuButton = $('menu-button');
const menu = $('menu');
const pause = $('pause');
const result = $('result');
const hud = $('hud');
const crosshair = $('crosshair');
const toast = $('toast');
const timerElement = $('timer');
const scoreElement = $('score');
const stageValueElement = $('stage-value');
const gemCountElement = $('gem-count');
const stageGemCountElement = $('stage-gem-count');
const gemStatusElement = $('gem-status');
const scoreboardList = $('scoreboard-list');
const resultBreakdown = $('result-breakdown');
const missionCount = $('mission-count');
const nearestDistance = $('nearest-distance');
const progress = $('progress');
const hotbar = $('hotbar');
const comboElement = $('combo');
const comboCountElement = $('combo-count');
const comboBonusElement = $('combo-bonus');
const mapCanvas = $('minimap');
const mapContext = mapCanvas.getContext('2d');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ed8e5);
scene.fog = new THREE.Fog(0x9ed8e5, 32, 84);
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.08, 180);
camera.rotation.order = 'YXZ';
const BLOOM_LAYER = 1;
const BLOOM_SCALE = 0.5;
const bloomLayer = new THREE.Layers();
bloomLayer.set(BLOOM_LAYER);
const bloomRenderTarget = new THREE.WebGLRenderTarget(
  Math.max(1, Math.floor(window.innerWidth * BLOOM_SCALE)),
  Math.max(1, Math.floor(window.innerHeight * BLOOM_SCALE)),
  { type: THREE.HalfFloatType }
);
const bloomComposer = new EffectComposer(renderer, bloomRenderTarget);
bloomComposer.renderToScreen = false;
bloomComposer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.5, 0.25, 0);
bloomComposer.addPass(bloomPass);
const mixPass = new ShaderPass(new THREE.ShaderMaterial({
  uniforms: {
    baseTexture: { value: null },
    bloomTexture: { value: bloomComposer.renderTarget2.texture },
    bloomStrength: { value: 0.5 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D baseTexture;
    uniform sampler2D bloomTexture;
    uniform float bloomStrength;
    varying vec2 vUv;
    void main() {
      gl_FragColor = texture2D(baseTexture, vUv) + texture2D(bloomTexture, vUv) * bloomStrength;
    }
  `
}), 'baseTexture');
mixPass.needsSwap = true;
const finalRenderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, finalRenderTarget);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(mixPass);
composer.addPass(new OutputPass());
const gradePass = new ShaderPass(new THREE.ShaderMaterial({
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.05 },
    uVignette: { value: 0.16 },
    uTint: { value: new THREE.Vector3(1.02, 1.0, 0.98) }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignette;
    uniform vec3 uTint;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float luminance = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
      color.rgb = mix(vec3(luminance), color.rgb, uSaturation);
      color.rgb = (color.rgb - 0.5) * uContrast + 0.5;
      color.rgb *= uTint;
      vec2 centered = vUv - 0.5;
      float vignette = 1.0 - uVignette * dot(centered, centered) * 2.0;
      color.rgb *= clamp(vignette, 0.0, 1.0);
      gl_FragColor = vec4(clamp(color.rgb, 0.0, 1.0), color.a);
    }
  `
}), 'tDiffuse');
gradePass.needsSwap = true;
composer.addPass(gradePass);
const fxaaPass = new ShaderPass(FXAAShader);
composer.addPass(fxaaPass);
const updateFxaaResolution = () => {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  fxaaPass.material.uniforms.resolution.value.set(1 / size.x, 1 / size.y);
};
updateFxaaResolution();
const bloomBackground = new THREE.Color(0x000000);
function renderFrame() {
  const previousBackground = scene.background;
  const previousCameraLayers = camera.layers.mask;
  scene.background = bloomBackground;
  camera.layers.set(BLOOM_LAYER);
  try {
    bloomComposer.render();
  } finally {
    scene.background = previousBackground;
    camera.layers.mask = previousCameraLayers;
  }
  composer.render();
}
const resizeBloomComposer = () => {
  bloomComposer.setPixelRatio(renderer.getPixelRatio());
  bloomComposer.setSize(window.innerWidth * BLOOM_SCALE, window.innerHeight * BLOOM_SCALE);
};
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(window.innerWidth, window.innerHeight);
resizeBloomComposer();

const hemisphere = new THREE.HemisphereLight(0xe4f7ff, 0x71806a, 1.2);
const ambient = new THREE.AmbientLight(0xffffff, 0.55);
scene.add(ambient, hemisphere);
const sunLight = new THREE.DirectionalLight(0xfff0c2, 1.8);
sunLight.position.set(35, 55, 20);
scene.add(sunLight);
const fillLight = new THREE.DirectionalLight(0x8fc9e8, 0.35);
fillLight.position.set(-30, 20, -30);
scene.add(fillLight);
for (const light of [hemisphere, ambient, sunLight, fillLight]) light.layers.enable(BLOOM_LAYER);

const WORLD_SIZE = 80;
const CHUNK_SIZE = 16;
const MAX_HEIGHT = 44;
const WATER_LEVEL = 3;
const GAME_DURATION = 300;
const RENDER_DISTANCE = 44;
const EYE_HEIGHT = 1.62;
const PLAYER_HEIGHT = 1.8;
const PLAYER_RADIUS = 0.32;
const BLOCK = Object.freeze({ AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, SAND: 4, WOOD: 5, LEAVES: 6 });
const BIOME = Object.freeze({ BEACH: 0, DRY: 1, PLAINS: 2, FOREST: 3, WETLAND: 4 });
const BLOCK_TYPES = [
  { id: BLOCK.GRASS, name: '풀', color: '#82ce72' },
  { id: BLOCK.DIRT, name: '흙', color: '#9a7251' },
  { id: BLOCK.STONE, name: '돌', color: '#839198' },
  { id: BLOCK.SAND, name: '모래', color: '#e2c77e' },
  { id: BLOCK.WOOD, name: '나무', color: '#8b5a3c' },
  { id: BLOCK.LEAVES, name: '잎', color: '#4b9e68' }
];
const COLORS = {
  grassTop: new THREE.Color(0x82ce72),
  grassSide: new THREE.Color(0x82b96b),
  dirt: new THREE.Color(0x9a7251),
  stone: new THREE.Color(0x839198),
  sand: new THREE.Color(0xe2c77e),
  wood: new THREE.Color(0x8b5a3c),
  woodTop: new THREE.Color(0xb17a4e),
  leaves: new THREE.Color(0x4b9e68),
  leavesTop: new THREE.Color(0x65b876),
  dryGrassTop: new THREE.Color(0xc4b76a),
  dryGrassSide: new THREE.Color(0xa89554),
  forestGrassTop: new THREE.Color(0x5fa75f),
  forestGrassSide: new THREE.Color(0x568e52),
  wetGrassTop: new THREE.Color(0x4f9e68),
  wetGrassSide: new THREE.Color(0x437f58),
  dryLeaves: new THREE.Color(0x8fa45c),
  dryLeavesTop: new THREE.Color(0xa9b96a),
  wetLeaves: new THREE.Color(0x2f8560),
  wetLeavesTop: new THREE.Color(0x43a66f)
};
const FACES = [
  { direction: [1, 0, 0], normal: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.86 },
  { direction: [-1, 0, 0], normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.78 },
  { direction: [0, 1, 0], normal: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.04 },
  { direction: [0, -1, 0], normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.66 },
  { direction: [0, 0, 1], normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.92 },
  { direction: [0, 0, -1], normal: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.82 }
];
const FACE_ORDER = [0, 1, 2, 0, 2, 3];
const FACE_UVS = [[0.001, 0.001], [0.999, 0.001], [0.999, 0.999], [0.001, 0.999]];
const blocks = new Uint8Array(WORLD_SIZE * WORLD_SIZE * MAX_HEIGHT);
const biomeMap = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
const moistureMap = new Float32Array(WORLD_SIZE * WORLD_SIZE);
let biomeMapReady = false;
const chunkMeshes = new Map();
const treeTrunks = new Set();
const treeShadowRecords = [];
const crystals = [];
const particles = [];
const resourceDrops = [];
const inventory = { [BLOCK.GRASS]: 0, [BLOCK.DIRT]: 0, [BLOCK.STONE]: 0, [BLOCK.SAND]: 0, [BLOCK.WOOD]: 0, [BLOCK.LEAVES]: 0 };
const STAGE_BONUS = { 1: 250, 2: 500, 3: 750 };
const gemReservedCells = new Set();
let gemSites = [];
let gemRandomState = 0;
let pondCenter = null;
let initialBlocks = null;
let hasStartedExpedition = false;
const pickupGains = { [BLOCK.GRASS]: 0, [BLOCK.DIRT]: 0, [BLOCK.STONE]: 0, [BLOCK.SAND]: 0, [BLOCK.WOOD]: 0, [BLOCK.LEAVES]: 0 };
const pickupGainExpiresAt = { [BLOCK.GRASS]: 0, [BLOCK.DIRT]: 0, [BLOCK.STONE]: 0, [BLOCK.SAND]: 0, [BLOCK.WOOD]: 0, [BLOCK.LEAVES]: 0 };
const ambientSystems = { pollen: null, fireflies: null, pollenData: [], fireflyData: [] };
const clouds = [];
const keys = new Set();
const voxelMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const particleGeometry = new THREE.BoxGeometry(0.09, 0.09, 0.09);
const resourceDropGeometry = new THREE.BoxGeometry(0.18, 0.18, 0.18);
const particleMaterials = new Map();
const rayDirection = new THREE.Vector3();
const player = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), onGround: false };
const skyDay = new THREE.Color(0x9ed8e5);
const skyNight = new THREE.Color(0x17233b);
const skyDusk = new THREE.Color(0xe8a17d);
const skyColor = new THREE.Color();
const underwaterColor = new THREE.Color(0x123f55);
let spawn = { x: 40, z: 40, ground: 8 };
let selectedBlock = BLOCK.GRASS;
let gameState = 'menu';
let gameTime = 0;
let visualTime = 0;
let environmentDaylight = 1;
let environmentMode = 'day';
let lastFrame = performance.now();
let scoreValue = 0;
let collectedCount = 0;
let currentStage = 1;
let stageGemCount = 0;
let stageBonusTotal = 0;
let comboCount = 0;
let comboExpiresAt = 0;
let comboUiKey = '';
let yaw = 0;
let pitch = -0.08;
let toastTimeout = 0;
let mapAccumulator = 0;
let hudAccumulator = 0;
let hasPointerLock = false;
let mouseGraceUntil = 0;
let audioContext = null;
let noiseBuffer;
let lastPickupSoundAt = -Infinity;
let pickupSoundStep = 0;
let footstepTimer = 0;
let footstepDistance = 0;
let audioRandomState = 0x4c554d45;
let wasInWater = false;
let water;
let starMaterial;
let skyDome;
let sunMesh;
let moonMesh;
let spawnMarker;
let playerShadow;
let mapBase;
let randomState = 0x4c554d45;
let worldSeed = 0x4c554d45;
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = reducedMotionQuery.matches;
reducedMotionQuery.addEventListener('change', (event) => {
  reducedMotion = event.matches;
  if (reducedMotion) {
    for (const particle of particles) scene.remove(particle.mesh);
    particles.length = 0;
  }
});

function random() {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  return randomState / 4294967296;
}

function seedWorld() {
  const seedParameter = new URLSearchParams(window.location.search).get('seed');
  if (seedParameter !== null && Number.isFinite(Number(seedParameter))) {
    worldSeed = Number(seedParameter) >>> 0;
  } else {
    const values = new Uint32Array(1);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(values);
    else values[0] = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    worldSeed = values[0];
  }
  randomState = worldSeed;
}

function hash2(x, z) {
  const value = Math.sin(x * 127.1 + z * 311.7 + (worldSeed % 100000) * 0.013 + 19.19) * 43758.5453123;
  return value - Math.floor(value);
}

function hash3(x, y, z) {
  const value = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453123;
  return value - Math.floor(value);
}

function createBlockAtlas() {
  const tileSize = 16;
  const canvas = document.createElement('canvas');
  canvas.width = tileSize * BLOCK_TYPES.length;
  canvas.height = tileSize;
  const context = canvas.getContext('2d');
  for (let tile = 0; tile < BLOCK_TYPES.length; tile += 1) {
    const type = BLOCK_TYPES[tile].id;
    const offset = tile * tileSize;
    for (let y = 0; y < tileSize; y += 1) {
      for (let x = 0; x < tileSize; x += 1) {
        const grain = hash2(x + tile * 31, y + tile * 47);
        let value = 0.92 + grain * 0.08;
        if (type === BLOCK.GRASS && hash2(x + 11, y + 23) > 0.92) value += 0.06;
        if (type === BLOCK.DIRT && grain < 0.16) value -= 0.09;
        if (type === BLOCK.STONE && grain < 0.18) value -= 0.08;
        if (type === BLOCK.SAND && grain > 0.86) value += 0.05;
        if (type === BLOCK.LEAVES && grain < 0.22) value -= 0.08;
        const channel = Math.round(THREE.MathUtils.clamp(value, 0.55, 1) * 255);
        context.fillStyle = `rgb(${channel},${channel},${channel})`;
        context.fillRect(offset + x, y, 1, 1);
      }
    }
    if (type === BLOCK.STONE) {
      context.fillStyle = 'rgb(105,105,105)';
      context.fillRect(offset + 3, 2, 1, 5);
      context.fillRect(offset + 4, 7, 1, 4);
      context.fillRect(offset + 5, 11, 3, 1);
      context.fillRect(offset + 11, 4, 1, 6);
    }
    if (type === BLOCK.WOOD) {
      for (let x = 2; x < tileSize; x += 4) {
        context.fillStyle = 'rgb(155,155,155)';
        context.fillRect(offset + x, 0, 1, tileSize);
        context.fillStyle = 'rgb(225,225,225)';
        context.fillRect(offset + x + 1, (x * 3) % tileSize, 1, 4);
      }
    }
    if (type === BLOCK.LEAVES) {
      for (let i = 0; i < 8; i += 1) {
        const x = Math.floor(hash2(i + 71, tile) * tileSize);
        const y = Math.floor(hash2(i + 91, tile + 9) * tileSize);
        context.fillStyle = i % 2 ? 'rgb(220,220,220)' : 'rgb(120,120,120)';
        context.fillRect(offset + x, y, 2, 1);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function noise2(x, z) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = x - x0;
  const tz = z - z0;
  const sx = tx * tx * (3 - 2 * tx);
  const sz = tz * tz * (3 - 2 * tz);
  const a = hash2(x0, z0);
  const b = hash2(x0 + 1, z0);
  const c = hash2(x0, z0 + 1);
  const d = hash2(x0 + 1, z0 + 1);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return top + (bottom - top) * sz;
}

function fbm(x, z) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  for (let octave = 0; octave < 4; octave += 1) {
    value += noise2(x * frequency, z * frequency) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value / total;
}

function heightAt(x, z) {
  const edge = Math.min(x, z, WORLD_SIZE - 1 - x, WORLD_SIZE - 1 - z);
  if (edge < 3) return 0;
  const center = WORLD_SIZE / 2;
  const dx = (x - center) / center;
  const dz = (z - center) / center;
  const distance = Math.sqrt(dx * dx + dz * dz);
  const coast = 0.82 + noise2(x * 0.035 + 20, z * 0.035 - 10) * 0.2;
  const island = Math.max(0, 1 - distance / coast);
  const warpX = (fbm(x * 0.028 + 40, z * 0.028 - 70) - 0.5) * 12;
  const warpZ = (fbm(x * 0.028 - 90, z * 0.028 + 60) - 0.5) * 12;
  const warpedX = x + warpX;
  const warpedZ = z + warpZ;
  const detail = (fbm(warpedX * 0.065, warpedZ * 0.065) - 0.5) * 8;
  const ridgeNoise = 1 - Math.abs(fbm(warpedX * 0.11 + 30, warpedZ * 0.11 - 20) * 2 - 1);
  const ridge = Math.max(0, 1 - Math.abs(distance - 0.32) * 4) * (ridgeNoise - 0.3) * 6;
  const fine = (fbm(x * 0.19, z * 0.19) - 0.5) * 2 * island;
  return Math.max(0, Math.min(28, Math.floor(1.2 + island * 8 + detail * island + ridge + fine)));
}

function classifyBiome(height, moisture) {
  if (height <= WATER_LEVEL) return BIOME.BEACH;
  if (moisture < 0.34) return BIOME.DRY;
  if (moisture > 0.64) return BIOME.WETLAND;
  if (moisture > 0.52) return BIOME.FOREST;
  return BIOME.PLAINS;
}

function buildBiomeMap() {
  for (let z = 0; z < WORLD_SIZE; z += 1) {
    for (let x = 0; x < WORLD_SIZE; x += 1) {
      const index = x + WORLD_SIZE * z;
      const moisture = fbm(x * 0.045 + 100, z * 0.045 - 50);
      moistureMap[index] = moisture;
      biomeMap[index] = classifyBiome(heightAt(x, z), moisture);
    }
  }
  biomeMapReady = true;
}

function moistureAt(x, z) {
  if (x < 0 || x >= WORLD_SIZE || z < 0 || z >= WORLD_SIZE) return 0.5;
  const index = x + WORLD_SIZE * z;
  return biomeMapReady ? moistureMap[index] : fbm(x * 0.045 + 100, z * 0.045 - 50);
}

function biomeAt(x, z) {
  if (x < 0 || x >= WORLD_SIZE || z < 0 || z >= WORLD_SIZE) return BIOME.PLAINS;
  if (biomeMapReady) return biomeMap[x + WORLD_SIZE * z];
  return classifyBiome(heightAt(x, z), moistureAt(x, z));
}

function blockIndex(x, y, z) {
  return x + WORLD_SIZE * (z + WORLD_SIZE * y);
}

function getBlock(x, y, z) {
  x = Math.floor(x);
  y = Math.floor(y);
  z = Math.floor(z);
  if (x < 0 || x >= WORLD_SIZE || z < 0 || z >= WORLD_SIZE || y < 0 || y >= MAX_HEIGHT) return BLOCK.AIR;
  return blocks[blockIndex(x, y, z)];
}

function setRawBlock(x, y, z, type) {
  if (x < 0 || x >= WORLD_SIZE || z < 0 || z >= WORLD_SIZE || y < 0 || y >= MAX_HEIGHT) return;
  blocks[blockIndex(x, y, z)] = type;
}

function terrainHeight(x, z) {
  for (let y = MAX_HEIGHT - 1; y >= 0; y -= 1) {
    const type = getBlock(x, y, z);
    if (type === BLOCK.GRASS || type === BLOCK.DIRT || type === BLOCK.STONE || type === BLOCK.SAND) return y;
  }
  return 0;
}

function generateTerrain() {
  for (let z = 0; z < WORLD_SIZE; z += 1) {
    for (let x = 0; x < WORLD_SIZE; x += 1) {
      const height = heightAt(x, z);
      const biome = biomeAt(x, z);
      const beach = height <= WATER_LEVEL || (biome === BIOME.DRY && moistureAt(x, z) < 0.22);
      for (let y = 0; y <= height; y += 1) {
        let type = BLOCK.STONE;
        if (y === height) type = beach ? BLOCK.SAND : BLOCK.GRASS;
        else if (y > height - 3) type = beach ? BLOCK.SAND : BLOCK.DIRT;
        setRawBlock(x, y, z, type);
      }
    }
  }
}

function findSpawn() {
  let best = null;
  let bestScore = Infinity;
  for (let z = 12; z < WORLD_SIZE - 12; z += 2) {
    for (let x = 12; x < WORLD_SIZE - 12; x += 2) {
      const height = heightAt(x, z);
      if (height < WATER_LEVEL + 2) continue;
      const slope = Math.abs(heightAt(x + 1, z) - heightAt(x - 1, z)) + Math.abs(heightAt(x, z + 1) - heightAt(x, z - 1));
      const score = slope * 2.2 + Math.abs(x - WORLD_SIZE / 2) * 0.06 + Math.abs(z - WORLD_SIZE / 2) * 0.06 - height * 0.1 + hash2(x, z) * 0.2;
      if (score < bestScore) {
        bestScore = score;
        best = { x, z, ground: height + 1 };
      }
    }
  }
  return best || { x: 40, z: 40, ground: Math.max(5, heightAt(40, 40) + 1) };
}

function chooseCrystalSpots() {
  const candidates = [];
  for (let z = 4; z < WORLD_SIZE - 4; z += 2) {
    for (let x = 4; x < WORLD_SIZE - 4; x += 2) {
      const height = heightAt(x, z);
      if (height <= WATER_LEVEL + 1) continue;
      const distance = Math.hypot(x - spawn.x, z - spawn.z);
      if (distance < 7) continue;
      candidates.push({ x, z, h: height, distance });
    }
  }
  if (!candidates.length) return [{ x: spawn.x + 8, z: spawn.z, h: heightAt(spawn.x + 8, spawn.z) }];
  let first = candidates[0];
  let firstScore = Infinity;
  for (const candidate of candidates) {
    const score = Math.abs(candidate.distance - 13) + random() * 0.8;
    if (score < firstScore) {
      firstScore = score;
      first = candidate;
    }
  }
  const spots = [first];
  while (spots.length < 6) {
    let best = null;
    let bestScore = -Infinity;
    for (const candidate of candidates) {
      if (spots.some((spot) => Math.hypot(spot.x - candidate.x, spot.z - candidate.z) < 10)) continue;
      const nearest = Math.min(...spots.map((spot) => Math.hypot(spot.x - candidate.x, spot.z - candidate.z)));
      const score = nearest + random() * 3 - candidate.distance * 0.015;
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (!best) {
      best = candidates.find((candidate) => !spots.includes(candidate));
    }
    if (!best) break;
    spots.push(best);
  }
  spots.sort((a, b) => a.distance - b.distance);
  return spots;
}

function reshapeColumn(x, z, height) {
  const biome = biomeAt(x, z);
  const beach = height <= WATER_LEVEL || (biome === BIOME.DRY && moistureAt(x, z) < 0.22);
  for (let y = 0; y < MAX_HEIGHT; y += 1) {
    if (y > height) {
      setRawBlock(x, y, z, BLOCK.AIR);
      continue;
    }
    let type = BLOCK.STONE;
    if (y === height) type = beach ? BLOCK.SAND : BLOCK.GRASS;
    else if (y > height - 3) type = beach ? BLOCK.SAND : BLOCK.DIRT;
    setRawBlock(x, y, z, type);
  }
}

function reshapeSpawn(crystalSpots) {
  const first = crystalSpots[0];
  if (!first) return;
  const baseHeight = spawn.ground - 1;
  const flatten = (centerX, centerZ, radius, height) => {
    for (let dz = -Math.ceil(radius); dz <= Math.ceil(radius); dz += 1) {
      for (let dx = -Math.ceil(radius); dx <= Math.ceil(radius); dx += 1) {
        if (Math.hypot(dx, dz) <= radius) reshapeColumn(centerX + dx, centerZ + dz, height);
      }
    }
  };
  flatten(spawn.x, spawn.z, 5, baseHeight);
  const distance = Math.hypot(first.x - spawn.x, first.z - spawn.z);
  const steps = Math.max(1, Math.ceil(distance * 2));
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const centerX = Math.round(spawn.x + (first.x - spawn.x) * t);
    const centerZ = Math.round(spawn.z + (first.z - spawn.z) * t);
    flatten(centerX, centerZ, 2.5, baseHeight);
  }
  flatten(first.x, first.z, 3, baseHeight);
  flatten(spawn.x, spawn.z, 5, baseHeight);
  spawn.ground = baseHeight + 1;
  first.h = baseHeight;
}

function createPond(crystalSpots) {
  const first = crystalSpots[0];
  if (!first) return;
  const pathX = first.x - spawn.x;
  const pathZ = first.z - spawn.z;
  const length = Math.hypot(pathX, pathZ) || 1;
  const forwardX = pathX / length;
  const forwardZ = pathZ / length;
  const perpendicularX = -forwardZ;
  const perpendicularZ = forwardX;
  const options = [1, -1].map((side) => ({
    x: Math.round(spawn.x + perpendicularX * side * 11 + forwardX * 10),
    z: Math.round(spawn.z + perpendicularZ * side * 11 + forwardZ * 10)
  }));
  options.sort((a, b) => {
    const distance = (point) => Math.min(...crystalSpots.map((spot) => Math.hypot(spot.x - point.x, spot.z - point.z)));
    return distance(b) - distance(a);
  });
  const pond = options[0];
  pondCenter = { x: pond.x, z: pond.z };
  for (let dz = -7; dz <= 7; dz += 1) {
    for (let dx = -7; dx <= 7; dx += 1) {
      const distance = Math.hypot(dx, dz);
      let height;
      if (distance <= 3.5) height = 2;
      else if (distance <= 6) height = 3 + Math.floor((distance - 3.5) / 2);
      else continue;
      reshapeColumn(pond.x + dx, pond.z + dz, height);
    }
  }
}

function generateTrees(crystalSpots) {
  for (let z = 3; z < WORLD_SIZE - 3; z += 1) {
    for (let x = 3; x < WORLD_SIZE - 3; x += 1) {
      const biome = biomeAt(x, z);
      const treeChance = biome === BIOME.FOREST ? 0.075 : biome === BIOME.WETLAND ? 0.052 : biome === BIOME.DRY ? 0.012 : 0.032;
      if (random() > treeChance) continue;
      const height = terrainHeight(x, z);
      if (height <= WATER_LEVEL || getBlock(x, height, z) !== BLOCK.GRASS) continue;
      if (Math.hypot(x - spawn.x, z - spawn.z) < 8) continue;
      if (crystalSpots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 3)) continue;
      const firstSpot = crystalSpots[0];
      if (firstSpot) {
        const pathX = firstSpot.x - spawn.x;
        const pathZ = firstSpot.z - spawn.z;
        const pathLength = pathX * pathX + pathZ * pathZ;
        const pathT = pathLength ? THREE.MathUtils.clamp(((x - spawn.x) * pathX + (z - spawn.z) * pathZ) / pathLength, 0, 1) : 0;
        const pathDistance = Math.hypot(x - (spawn.x + pathX * pathT), z - (spawn.z + pathZ * pathT));
        if (pathDistance < 4.5) continue;
      }
      let crowded = false;
      for (let dz = -2; dz <= 2 && !crowded; dz += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          if (treeTrunks.has(`${x + dx},${z + dz}`)) {
            crowded = true;
            break;
          }
        }
      }
      if (crowded) continue;
      const trunkHeight = 3 + Math.floor(random() * 3);
      treeShadowRecords.push({ x, z, radius: 1.8 + trunkHeight * 0.25 });
      for (let y = 1; y <= trunkHeight; y += 1) setRawBlock(x, height + y, z, BLOCK.WOOD);
      treeTrunks.add(`${x},${z}`);
      const top = height + trunkHeight;
      for (let dy = -1; dy <= 1; dy += 1) {
        const radius = dy === 1 ? 1 : 2;
        for (let dx = -radius; dx <= radius; dx += 1) {
          for (let dz = -radius; dz <= radius; dz += 1) {
            if (Math.abs(dx) + Math.abs(dz) > radius + 1) continue;
            if (dx === 0 && dz === 0 && dy === -1) continue;
            if (random() < 0.1) continue;
            const leafY = top + dy;
            if (getBlock(x + dx, leafY, z + dz) === BLOCK.AIR) setRawBlock(x + dx, leafY, z + dz, BLOCK.LEAVES);
          }
        }
      }
      if (getBlock(x, top + 2, z) === BLOCK.AIR) setRawBlock(x, top + 2, z, BLOCK.LEAVES);
    }
  }
}

function gemRandom() {
  gemRandomState = (Math.imul(gemRandomState, 1664525) + 1013904223) >>> 0;
  return gemRandomState / 4294967296;
}

function gemSiteExcluded(x, z, ground, surfaceSpots, plans) {
  if (ground <= WATER_LEVEL + 2) return true;
  if (Math.hypot(x - spawn.x, z - spawn.z) < 10) return true;
  if (pondCenter && Math.hypot(x - pondCenter.x, z - pondCenter.z) < 10) return true;
  if (surfaceSpots.some((spot) => Math.hypot(x - spot.x, z - spot.z) < 6)) return true;
  if (plans.some((site) => Math.hypot(x - site.x, z - site.z) < 10)) return true;
  for (let dz = -2; dz <= 2; dz += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      if (treeTrunks.has(`${x + dx},${z + dz}`)) return true;
    }
  }
  return false;
}

function gemPadIsFlat(x, z, ground) {
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (terrainHeight(x + dx, z + dz) !== ground) return false;
      if (getBlock(x + dx, ground + 1, z + dz) !== BLOCK.AIR) return false;
      if (getBlock(x + dx, ground + 2, z + dz) !== BLOCK.AIR) return false;
    }
  }
  return true;
}

function prepareGemSite(site, kind, amount) {
  const { x, z, ground } = site;
  const clearTop = kind === 'climb' ? ground + amount + 3 : ground + 4;
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      reshapeColumn(x + dx, z + dz, ground);
      for (let y = ground + 1; y < clearTop; y += 1) setRawBlock(x + dx, y, z + dz, BLOCK.AIR);
    }
  }
  if (kind === 'underground') {
    const gemY = ground - amount;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        setRawBlock(x + dx, gemY - 1, z + dz, BLOCK.STONE);
        for (let y = gemY; y <= gemY + 1; y += 1) {
          setRawBlock(x + dx, y, z + dz, BLOCK.AIR);
          gemReservedCells.add(`${x + dx},${y},${z + dz}`);
        }
      }
    }
    return { x, z, ground, baseY: gemY + 1, stage: 2, kind, depth: amount };
  }
  const requiredFeet = ground + amount;
  gemReservedCells.add(`${x},${Math.floor(requiredFeet + 1.15)},${z}`);
  return { x, z, ground, baseY: requiredFeet + 1.15, stage: 3, kind, lift: amount, requiredFeet };
}

function findGemSite(kind, amount, surfaceSpots, plans) {
  let best = null;
  let bestScore = Infinity;
  for (let z = 6; z < WORLD_SIZE - 6; z += 2) {
    for (let x = 6; x < WORLD_SIZE - 6; x += 2) {
      const ground = terrainHeight(x, z);
      if (kind === 'underground' && ground < amount + 4) continue;
      if (kind === 'climb' && ground + amount + 3 >= MAX_HEIGHT) continue;
      if (!gemPadIsFlat(x, z, ground) || gemSiteExcluded(x, z, ground, surfaceSpots, plans)) continue;
      const distance = Math.hypot(x - spawn.x, z - spawn.z);
      const score = distance + gemRandom() * 4;
      if (score < bestScore) {
        bestScore = score;
        best = { x, z, ground };
      }
    }
  }
  if (best) return best;
  const fallbackIndex = plans.length;
  const fallbackX = THREE.MathUtils.clamp(spawn.x + 12 + fallbackIndex * 5, 6, WORLD_SIZE - 7);
  const fallbackZ = THREE.MathUtils.clamp(spawn.z + 10 + fallbackIndex * 4, 6, WORLD_SIZE - 7);
  if (kind === 'underground') return { x: fallbackX, z: fallbackZ, ground: amount + 5 };
  const maxGround = MAX_HEIGHT - amount - 4;
  const ground = Math.max(WATER_LEVEL + 5, Math.min(terrainHeight(fallbackX, fallbackZ), maxGround));
  return { x: fallbackX, z: fallbackZ, ground };
}

function planGemSites(surfaceSpots) {
  gemRandomState = (worldSeed ^ 0x9e3779b9) >>> 0;
  gemReservedCells.clear();
  const plans = [];
  for (let index = 0; index < 2; index += 1) {
    const spot = surfaceSpots[index] || { x: THREE.MathUtils.clamp(spawn.x + 8 + index * 6, 6, WORLD_SIZE - 7), z: spawn.z };
    let ground = terrainHeight(spot.x, spot.z);
    if (ground <= WATER_LEVEL + 2) {
      ground = Math.max(WATER_LEVEL + 4, heightAt(spot.x, spot.z));
      reshapeColumn(spot.x, spot.z, ground);
    }
    plans.push({ x: spot.x, z: spot.z, ground, baseY: ground + 2.15, stage: 1, kind: 'surface' });
  }
  for (let index = 0; index < 2; index += 1) {
    const amount = index === 0 ? 4 : 7;
    const site = findGemSite('underground', amount, surfaceSpots, plans);
    plans.push(prepareGemSite(site, 'underground', amount));
  }
  for (let index = 0; index < 2; index += 1) {
    const amount = index === 0 ? 6 : 8;
    const site = findGemSite('climb', amount, surfaceSpots, plans);
    plans.push(prepareGemSite(site, 'climb', amount));
  }
  return plans;
}

function baseColor(type, faceIndex, x = 0, z = 0) {
  if (type === BLOCK.GRASS) {
    const biome = biomeAt(x, z);
    if (faceIndex === 2) {
      if (biome === BIOME.DRY) return COLORS.dryGrassTop;
      if (biome === BIOME.FOREST) return COLORS.forestGrassTop;
      if (biome === BIOME.WETLAND) return COLORS.wetGrassTop;
      return COLORS.grassTop;
    }
    if (faceIndex === 3) return COLORS.dirt;
    if (biome === BIOME.DRY) return COLORS.dryGrassSide;
    if (biome === BIOME.FOREST) return COLORS.forestGrassSide;
    if (biome === BIOME.WETLAND) return COLORS.wetGrassSide;
    return COLORS.grassSide;
  }
  if (type === BLOCK.DIRT) return COLORS.dirt;
  if (type === BLOCK.STONE) return COLORS.stone;
  if (type === BLOCK.SAND) return COLORS.sand;
  if (type === BLOCK.WOOD) return faceIndex === 2 || faceIndex === 3 ? COLORS.woodTop : COLORS.wood;
  const biome = biomeAt(x, z);
  if (biome === BIOME.DRY) return faceIndex === 2 ? COLORS.dryLeavesTop : COLORS.dryLeaves;
  if (biome === BIOME.WETLAND) return faceIndex === 2 ? COLORS.wetLeavesTop : COLORS.wetLeaves;
  return faceIndex === 2 ? COLORS.leavesTop : COLORS.leaves;
}

function contactShadowAt(x, z) {
  let shade = 1;
  for (const record of treeShadowRecords) {
    const dx = x - record.x;
    const dz = z - record.z;
    const distanceSquared = dx * dx + dz * dz;
    const radiusSquared = record.radius * record.radius;
    if (distanceSquared >= radiusSquared) continue;
    const influence = 1 - Math.sqrt(distanceSquared) / record.radius;
    shade = Math.min(shade, 1 - influence * influence * 0.38);
  }
  return shade;
}

function buildChunkGeometry(cx, cz) {
  const positions = [];
  const normals = [];
  const colors = [];
  const uvs = [];
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;
  for (let y = 0; y < MAX_HEIGHT; y += 1) {
    for (let z = startZ; z < startZ + CHUNK_SIZE; z += 1) {
      for (let x = startX; x < startX + CHUNK_SIZE; x += 1) {
        const type = getBlock(x, y, z);
        if (type === BLOCK.AIR) continue;
        for (let faceIndex = 0; faceIndex < FACES.length; faceIndex += 1) {
          const face = FACES[faceIndex];
          const neighborX = x + face.direction[0];
          const neighborY = y + face.direction[1];
          const neighborZ = z + face.direction[2];
          if (getBlock(neighborX, neighborY, neighborZ) !== BLOCK.AIR) continue;
          const color = baseColor(type, faceIndex, x, z);
          const contactShadow = faceIndex === 2 && type !== BLOCK.WOOD && type !== BLOCK.LEAVES ? contactShadowAt(x, z) : 1;
          const shade = face.shade * (0.9 + hash3(x, y, z) * 0.16) * contactShadow;
          for (const cornerIndex of FACE_ORDER) {
            const corner = face.corners[cornerIndex];
            positions.push(x - startX + corner[0], y + corner[1], z - startZ + corner[2]);
            normals.push(face.normal[0], face.normal[1], face.normal[2]);
            colors.push(color.r * shade, color.g * shade, color.b * shade);
            const uv = FACE_UVS[cornerIndex];
            uvs.push((type - 1 + uv[0]) / BLOCK_TYPES.length, uv[1]);
          }
        }
      }
    }
  }
  if (!positions.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

function rebuildChunk(cx, cz) {
  if (cx < 0 || cx >= WORLD_SIZE / CHUNK_SIZE || cz < 0 || cz >= WORLD_SIZE / CHUNK_SIZE) return;
  const key = `${cx},${cz}`;
  const previous = chunkMeshes.get(key);
  if (previous) {
    scene.remove(previous);
    previous.geometry.dispose();
  }
  const geometry = buildChunkGeometry(cx, cz);
  if (!geometry) {
    chunkMeshes.delete(key);
    return;
  }
  const mesh = new THREE.Mesh(geometry, voxelMaterial);
  mesh.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
  mesh.userData.chunk = { cx, cz };
  scene.add(mesh);
  chunkMeshes.set(key, mesh);
}

function rebuildAround(x, z) {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cz = Math.floor(z / CHUNK_SIZE);
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) rebuildChunk(cx + dx, cz + dz);
  }
}

function setBlock(x, y, z, type) {
  setRawBlock(x, y, z, type);
  rebuildAround(x, z);
}

function createWaterAndSky() {
  skyDome = new Sky();
  skyDome.scale.setScalar(450000);
  skyDome.position.set(WORLD_SIZE / 2, 0, WORLD_SIZE / 2);
  skyDome.renderOrder = -10;
  skyDome.material.transparent = true;
  skyDome.material.uniforms.turbidity.value = 3.5;
  skyDome.material.uniforms.rayleigh.value = 1.6;
  skyDome.material.uniforms.mieCoefficient.value = 0.004;
  skyDome.material.uniforms.mieDirectionalG.value = 0.8;
  skyDome.material.uniforms.uOpacity = { value: 1 };
  skyDome.material.uniforms.uIntensity = { value: 0.5 };
  skyDome.material.fragmentShader = 'uniform float uOpacity;\nuniform float uIntensity;\n' + skyDome.material.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', 'retColor *= uIntensity;\n\t\t\tgl_FragColor = vec4( retColor, uOpacity );');
  skyDome.material.needsUpdate = true;
  scene.add(skyDome);
  const waterGeometry = new THREE.PlaneGeometry(WORLD_SIZE + 24, WORLD_SIZE + 24, 24, 24);
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDaylight: { value: 1 },
      uDeepColor: { value: new THREE.Color(0x1f6f8f) },
      uShallowColor: { value: new THREE.Color(0x55c6d4) },
      uSkyColor: { value: new THREE.Color(0x9ed8e5) },
      uFogColor: { value: new THREE.Color(0x9ed8e5) },
      uSunDirection: { value: new THREE.Vector3(0.4, 0.8, 0.2).normalize() },
      uOpacity: { value: 0.42 }
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPosition;
      uniform float uTime;
      uniform float uDaylight;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFogColor;
      uniform vec3 uSunDirection;
      uniform float uOpacity;
      void main() {
        vec2 p = vWorldPosition.xz;
        float wave = sin(p.x * 1.8 + uTime * 1.1) * 0.5 + sin(p.y * 1.4 - uTime * 0.8) * 0.5 + sin((p.x + p.y) * 2.2 + uTime * 1.5) * 0.25;
        vec3 normal = normalize(vec3(
          cos(p.x * 1.8 + uTime * 1.1) * 0.12 + cos((p.x + p.y) * 2.2 + uTime * 1.5) * 0.05,
          1.0,
          cos(p.y * 1.4 - uTime * 0.8) * 0.12 + cos((p.x + p.y) * 2.2 + uTime * 1.5) * 0.05
        ));
        if (!gl_FrontFacing) normal = -normal;
        vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
        float fresnel = pow(1.0 - clamp(dot(normal, viewDirection), 0.0, 1.0), 3.0);
        float ripple = 0.5 + 0.5 * sin(wave * 3.0);
        vec3 color = mix(uDeepColor, uShallowColor, 0.35 + ripple * 0.25);
        color = mix(color, uSkyColor, fresnel * 0.65);
        vec3 reflected = reflect(-uSunDirection, normal);
        float specular = pow(max(dot(reflected, viewDirection), 0.0), 64.0);
        color += vec3(1.0, 0.92, 0.65) * specular * (0.35 + uDaylight * 0.65);
        float sparkle = pow(max(0.0, sin(p.x * 3.0 + p.y * 2.0 + uTime * 1.8)), 18.0) * 0.08;
        color += vec3(sparkle);
        color *= 0.25 + uDaylight * 0.75;
        float fogFactor = smoothstep(32.0, 84.0, distance(cameraPosition, vWorldPosition));
        color = mix(color, uFogColor, fogFactor);
        gl_FragColor = vec4(color, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.set(WORLD_SIZE / 2, WATER_LEVEL + 0.55, WORLD_SIZE / 2);
  water.renderOrder = 1;
  scene.add(water);
  const starPositions = [];
  for (let i = 0; i < 260; i += 1) {
    const theta = random() * Math.PI * 2;
    const phi = random() * Math.PI * 0.42;
    const radius = 105;
    starPositions.push(
      WORLD_SIZE / 2 + Math.cos(theta) * Math.cos(phi) * radius,
      18 + Math.sin(phi) * radius,
      WORLD_SIZE / 2 + Math.sin(theta) * Math.cos(phi) * radius
    );
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  starMaterial = new THREE.PointsMaterial({ color: 0xe6f2ff, size: 0.48, transparent: true, opacity: 0, depthWrite: false, fog: false });
  scene.add(new THREE.Points(starGeometry, starMaterial));
  sunMesh = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe6a3, fog: false }));
  moonMesh = new THREE.Mesh(new THREE.SphereGeometry(2.5, 12, 8), new THREE.MeshBasicMaterial({ color: 0xd9e5ff, fog: false }));
  scene.add(sunMesh, moonMesh);
  const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0xe9f4ef, transparent: true, opacity: 0.58, depthWrite: false });
  for (let i = 0; i < 6; i += 1) {
    const cloud = new THREE.Group();
    for (let j = 0; j < 4; j += 1) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(4 + random() * 4, 1.1 + random() * 1.2, 2 + random() * 2), cloudMaterial);
      box.position.set(j * 3.2 - 5, random() * 1.2, random() * 2 - 1);
      cloud.add(box);
    }
    const cloudAngle = (i / 6) * Math.PI * 2;
    cloud.position.set(WORLD_SIZE / 2 + Math.cos(cloudAngle) * 36, 32 + random() * 7, WORLD_SIZE / 2 + Math.sin(cloudAngle) * 36);
    cloud.scale.setScalar(0.8);
    scene.add(cloud);
    clouds.push(cloud);
  }
}

function createCrystals(spots) {
  const crystalGeometry = new THREE.OctahedronGeometry(0.55, 0);
  const haloGeometry = new THREE.OctahedronGeometry(0.85, 0);
  const crystalMaterial = new THREE.MeshStandardMaterial({ color: 0x8df5e4, emissive: 0x1b8f9c, emissiveIntensity: 1.5, roughness: 0.25, metalness: 0.1, flatShading: true });
  const haloMaterial = new THREE.MeshBasicMaterial({ color: 0x4cb3f0, transparent: true, opacity: 0.12, side: THREE.BackSide, depthWrite: false });
  spots.forEach((spot, index) => {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(crystalGeometry, crystalMaterial);
    mesh.scale.set(0.75, 1.25, 0.75);
    mesh.layers.enable(BLOOM_LAYER);
    group.add(mesh);
    const halo = new THREE.Mesh(haloGeometry, haloMaterial);
    halo.layers.enable(BLOOM_LAYER);
    halo.scale.set(0.8, 1.2, 0.8);
    group.add(halo);
    const baseY = spot.baseY ?? spot.h + 2.15;
    group.position.set(spot.x + 0.5, baseY, spot.z + 0.5);
    group.visible = spot.stage === 1;
    scene.add(group);
    crystals.push({ group, mesh, halo, baseY, phase: index * 1.7, collected: false, stage: spot.stage, kind: spot.kind, depth: spot.depth || 0, lift: spot.lift || 0 });
  });
}

function createFlowers(crystalSpots) {
  const maximum = 220;
  const stemGeometry = new THREE.BoxGeometry(0.08, 0.35, 0.08);
  const bloomGeometry = new THREE.BoxGeometry(0.22, 0.16, 0.22);
  const stems = new THREE.InstancedMesh(stemGeometry, new THREE.MeshLambertMaterial({ color: 0x4b9e68 }), maximum);
  const blooms = new THREE.InstancedMesh(bloomGeometry, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), maximum);
  const dummy = new THREE.Object3D();
  const flowerPalettes = {
    [BIOME.DRY]: [0xf6d37a, 0xe8b06a, 0xf29a9a, 0xe8f1f2].map((color) => new THREE.Color(color)),
    [BIOME.PLAINS]: [0xf6d37a, 0xf29a9a, 0xe8f1f2, 0x8dc9ef].map((color) => new THREE.Color(color)),
    [BIOME.FOREST]: [0xf29a9a, 0xe8f1f2, 0x8dc9ef, 0xf6d37a].map((color) => new THREE.Color(color)),
    [BIOME.WETLAND]: [0x8dc9ef, 0xe8f1f2, 0x9de0d0, 0xf6d37a].map((color) => new THREE.Color(color))
  };
  let count = 0;
  for (let attempt = 0; attempt < 1000 && count < maximum; attempt += 1) {
    const x = 4 + Math.floor(random() * (WORLD_SIZE - 8));
    const z = 4 + Math.floor(random() * (WORLD_SIZE - 8));
    const height = terrainHeight(x, z);
    if (height <= WATER_LEVEL || getBlock(x, height, z) !== BLOCK.GRASS || getBlock(x, height + 1, z) !== BLOCK.AIR) continue;
    const biome = biomeAt(x, z);
    if (biome === BIOME.BEACH) continue;
    if (Math.hypot(x - spawn.x, z - spawn.z) < 3) continue;
    if (crystalSpots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 2)) continue;
    dummy.position.set(x + 0.5, height + 1.18, z + 0.5);
    dummy.rotation.set(0, random() * Math.PI, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    stems.setMatrixAt(count, dummy.matrix);
    dummy.position.y = height + 1.42;
    dummy.scale.set(0.8 + random() * 0.5, 0.8 + random() * 0.5, 0.8 + random() * 0.5);
    dummy.updateMatrix();
    blooms.setMatrixAt(count, dummy.matrix);
    const palette = flowerPalettes[biome] || flowerPalettes[BIOME.PLAINS];
    blooms.setColorAt(count, palette[Math.floor(random() * palette.length)]);
    count += 1;
  }
  stems.count = count;
  blooms.count = count;
  stems.instanceMatrix.needsUpdate = true;
  blooms.instanceMatrix.needsUpdate = true;
  if (blooms.instanceColor) blooms.instanceColor.needsUpdate = true;
  scene.add(stems, blooms);
}

function createGroundDetails(crystalSpots) {
  const grassMaximum = 850;
  const rockMaximum = 110;
  const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.55, 4), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), grassMaximum);
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.28, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), rockMaximum);
  const dummy = new THREE.Object3D();
  const grassPalettes = {
    [BIOME.DRY]: [0xa89554, 0xc4b76a, 0x8fa45c].map((color) => new THREE.Color(color)),
    [BIOME.PLAINS]: [0x4b9e68, 0x65b876, 0x82ce72].map((color) => new THREE.Color(color)),
    [BIOME.FOREST]: [0x2f8560, 0x4b9e68, 0x5fa75f].map((color) => new THREE.Color(color)),
    [BIOME.WETLAND]: [0x2f8560, 0x43a66f, 0x9de0d0].map((color) => new THREE.Color(color))
  };
  const rockPalettes = {
    [BIOME.DRY]: [0xa89554, 0xc4b76a, 0x9a7251].map((color) => new THREE.Color(color)),
    [BIOME.PLAINS]: [0x839198, 0x9aa6a0, 0x71867a].map((color) => new THREE.Color(color)),
    [BIOME.FOREST]: [0x71867a, 0x839198, 0x568e52].map((color) => new THREE.Color(color)),
    [BIOME.WETLAND]: [0x71867a, 0x9de0d0, 0x437f58].map((color) => new THREE.Color(color))
  };
  let grassCount = 0;
  for (let attempt = 0; attempt < 2200 && grassCount < grassMaximum; attempt += 1) {
    const x = 3 + Math.floor(random() * (WORLD_SIZE - 6));
    const z = 3 + Math.floor(random() * (WORLD_SIZE - 6));
    const height = terrainHeight(x, z);
    if (height <= WATER_LEVEL || getBlock(x, height, z) !== BLOCK.GRASS || getBlock(x, height + 1, z) !== BLOCK.AIR) continue;
    const biome = biomeAt(x, z);
    if (biome === BIOME.BEACH || treeTrunks.has(`${x},${z}`)) continue;
    if (Math.hypot(x - spawn.x, z - spawn.z) < 2.5) continue;
    if (crystalSpots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 1.5)) continue;
    const scale = 0.65 + random() * 0.75;
    const heightScale = 0.7 + random() * 0.65;
    dummy.position.set(x + 0.5, height + 1 + 0.275 * heightScale, z + 0.5);
    dummy.rotation.set(0, random() * Math.PI, 0);
    dummy.scale.set(scale, heightScale, scale);
    dummy.updateMatrix();
    grass.setMatrixAt(grassCount, dummy.matrix);
    const palette = grassPalettes[biome] || grassPalettes[BIOME.PLAINS];
    grass.setColorAt(grassCount, palette[Math.floor(random() * palette.length)]);
    grassCount += 1;
  }
  let rockCount = 0;
  for (let attempt = 0; attempt < 500 && rockCount < rockMaximum; attempt += 1) {
    const x = 3 + Math.floor(random() * (WORLD_SIZE - 6));
    const z = 3 + Math.floor(random() * (WORLD_SIZE - 6));
    const height = terrainHeight(x, z);
    const type = getBlock(x, height, z);
    if (height <= WATER_LEVEL || (type !== BLOCK.GRASS && type !== BLOCK.SAND) || getBlock(x, height + 1, z) !== BLOCK.AIR) continue;
    if (treeTrunks.has(`${x},${z}`) || Math.hypot(x - spawn.x, z - spawn.z) < 2) continue;
    if (crystalSpots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 1.5)) continue;
    const biome = biomeAt(x, z);
    const scale = 0.45 + random() * 0.85;
    dummy.position.set(x + 0.5, height + 1 + 0.16 * scale, z + 0.5);
    dummy.rotation.set(random() * 0.4, random() * Math.PI, random() * 0.4);
    dummy.scale.set(scale, scale * (0.65 + random() * 0.35), scale);
    dummy.updateMatrix();
    rocks.setMatrixAt(rockCount, dummy.matrix);
    const palette = rockPalettes[biome] || rockPalettes[BIOME.PLAINS];
    rocks.setColorAt(rockCount, palette[Math.floor(random() * palette.length)]);
    rockCount += 1;
  }
  grass.count = grassCount;
  rocks.count = rockCount;
  grass.instanceMatrix.needsUpdate = true;
  rocks.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  scene.add(grass, rocks);
}

function createAmbientParticles() {
  const pollenCount = 240;
  const fireflyCount = 110;
  const pollenData = [];
  const fireflyData = [];
  const pollenPositions = new Float32Array(pollenCount * 3);
  const fireflyPositions = new Float32Array(fireflyCount * 3);
  const fireflyColors = new Float32Array(fireflyCount * 3);
  const fireflyPalette = [0xd9ff9a, 0x8de6f5, 0xfff0a0].map((color) => new THREE.Color(color));
  for (let i = 0; i < pollenCount; i += 1) {
    const x = random() * WORLD_SIZE;
    const z = random() * WORLD_SIZE;
    const ground = terrainHeight(Math.floor(x), Math.floor(z));
    const y = Math.max(WATER_LEVEL + 1.2, ground + 1.2) + random() * 3.5;
    pollenData.push({ x, y, z, phase: random() * Math.PI * 2, speed: 0.2 + random() * 0.35 });
    pollenPositions[i * 3] = x;
    pollenPositions[i * 3 + 1] = y;
    pollenPositions[i * 3 + 2] = z;
  }
  for (let i = 0; i < fireflyCount; i += 1) {
    const x = random() * WORLD_SIZE;
    const z = random() * WORLD_SIZE;
    const ground = terrainHeight(Math.floor(x), Math.floor(z));
    const y = Math.max(WATER_LEVEL + 1, ground + 1) + random() * 2.5;
    const color = fireflyPalette[i % fireflyPalette.length];
    fireflyData.push({ x, y, z, phase: random() * Math.PI * 2, speed: 0.15 + random() * 0.25, r: color.r, g: color.g, b: color.b });
    fireflyPositions[i * 3] = x;
    fireflyPositions[i * 3 + 1] = y;
    fireflyPositions[i * 3 + 2] = z;
    fireflyColors[i * 3] = color.r;
    fireflyColors[i * 3 + 1] = color.g;
    fireflyColors[i * 3 + 2] = color.b;
  }
  const spriteCanvas = document.createElement('canvas');
  spriteCanvas.width = 32;
  spriteCanvas.height = 32;
  const spriteContext = spriteCanvas.getContext('2d');
  const spriteGradient = spriteContext.createRadialGradient(16, 16, 0, 16, 16, 16);
  spriteGradient.addColorStop(0, 'rgba(255,255,255,1)');
  spriteGradient.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  spriteGradient.addColorStop(1, 'rgba(255,255,255,0)');
  spriteContext.fillStyle = spriteGradient;
  spriteContext.fillRect(0, 0, 32, 32);
  const ambientSprite = new THREE.CanvasTexture(spriteCanvas);
  const pollenGeometry = new THREE.BufferGeometry();
  pollenGeometry.setAttribute('position', new THREE.BufferAttribute(pollenPositions, 3));
  const pollenMaterial = new THREE.PointsMaterial({ color: 0xfff0b0, size: 0.16, map: ambientSprite, alphaTest: 0.01, transparent: true, opacity: 0.65, depthWrite: false, sizeAttenuation: true });
  ambientSystems.pollen = new THREE.Points(pollenGeometry, pollenMaterial);
  ambientSystems.pollen.frustumCulled = false;
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
  fireflyGeometry.setAttribute('color', new THREE.BufferAttribute(fireflyColors, 3));
  const fireflyMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 0.24, map: ambientSprite, alphaTest: 0.01, transparent: true, opacity: 0, depthWrite: false, vertexColors: true, sizeAttenuation: true });
  ambientSystems.fireflies = new THREE.Points(fireflyGeometry, fireflyMaterial);
  ambientSystems.fireflies.frustumCulled = false;
  ambientSystems.fireflies.layers.enable(BLOOM_LAYER);
  ambientSystems.pollenData = pollenData;
  ambientSystems.fireflyData = fireflyData;
  scene.add(ambientSystems.pollen, ambientSystems.fireflies);
}

function createSpawnMarker() {
  spawnMarker = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.055, 6, 24), new THREE.MeshBasicMaterial({ color: 0x8de6f5, transparent: true, opacity: 0.82 }));
  spawnMarker.rotation.x = Math.PI / 2;
  spawnMarker.position.set(spawn.x + 0.5, spawn.ground + 0.06, spawn.z + 0.5);
  scene.add(spawnMarker);
}

function createContactShadows() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(0,0,0,0.62)');
  gradient.addColorStop(0.45, 'rgba(0,0,0,0.38)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.3, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  const playerMaterial = material.clone();
  playerMaterial.opacity = 0.34;
  playerShadow = new THREE.Mesh(geometry, playerMaterial);
  playerShadow.rotation.x = -Math.PI / 2;
  playerShadow.renderOrder = 3;
  scene.add(playerShadow);
}

function updatePlayerShadow() {
  if (!playerShadow) return;
  const x = Math.floor(player.position.x);
  const z = Math.floor(player.position.z);
  const ground = terrainHeight(x, z) + 1;
  const feet = player.position.y - EYE_HEIGHT;
  const height = Math.max(0, feet - ground);
  const scale = 1.05 + Math.min(height, 6) * 0.08;
  playerShadow.position.set(player.position.x, ground + 0.035, player.position.z);
  playerShadow.scale.set(scale, scale, 1);
  playerShadow.material.opacity = THREE.MathUtils.clamp(0.34 - height * 0.04, 0.1, 0.34);
}

function createMapBase() {
  mapBase = document.createElement('canvas');
  mapBase.width = WORLD_SIZE;
  mapBase.height = WORLD_SIZE;
  const context = mapBase.getContext('2d');
  for (let z = 0; z < WORLD_SIZE; z += 1) {
    for (let x = 0; x < WORLD_SIZE; x += 1) {
      const height = terrainHeight(x, z);
      const biome = biomeAt(x, z);
      let color = '#2b6c83';
      if (height < WATER_LEVEL) color = '#2b6c83';
      else if (height <= WATER_LEVEL || biome === BIOME.BEACH) color = '#d7c48a';
      else if (height > 12) color = '#78936f';
      else if (biome === BIOME.DRY) color = '#c4b76a';
      else if (biome === BIOME.WETLAND) color = '#3f8f68';
      else if (biome === BIOME.FOREST) color = '#3f7f52';
      else color = '#5d9b68';
      context.fillStyle = color;
      context.fillRect(x, z, 1, 1);
    }
  }
}

function createHotbar() {
  BLOCK_TYPES.forEach((type, index) => {
    const button = document.createElement('button');
    button.className = 'slot';
    button.type = 'button';
    button.setAttribute('aria-label', `${index + 1}번 ${type.name} 블록 선택`);
    button.innerHTML = `<span class="slot-top"><span class="slot-number">${index + 1}</span><span class="slot-gain"></span><span class="swatch" style="background:${type.color}"></span></span><span class="slot-name">${type.name}<span class="slot-count">×0</span></span>`;
    button.addEventListener('click', () => selectBlock(type.id));
    hotbar.appendChild(button);
  });
  for (let i = 0; i < 6; i += 1) {
    const segment = document.createElement('span');
    segment.className = 'progress-segment';
    progress.appendChild(segment);
  }
  selectBlock(selectedBlock);
  updateHotbarCounts();
}

function updateHotbarCounts() {
  Array.from(hotbar.children).forEach((button, index) => {
    const type = BLOCK_TYPES[index];
    const count = inventory[type.id] || 0;
    const countElement = button.querySelector('.slot-count');
    if (countElement) countElement.textContent = `×${count}`;
    const gain = pickupGains[type.id] || 0;
    const activeGain = gain > 0 && gameTime < pickupGainExpiresAt[type.id];
    const gainElement = button.querySelector('.slot-gain');
    if (gainElement) {
      gainElement.textContent = activeGain ? `+${gain}` : '';
      gainElement.classList.toggle('show', activeGain);
    }
    button.classList.toggle('empty', count === 0);
    button.setAttribute('aria-label', `${index + 1}번 ${type.name} 블록 선택 · 보유 ${count}개`);
  });
}

function selectBlock(type) {
  selectedBlock = type;
  Array.from(hotbar.children).forEach((button, index) => button.classList.toggle('active', BLOCK_TYPES[index].id === type));
  playUiSound();
}

function collides(x, feetY, z) {
  const minX = Math.floor(x - PLAYER_RADIUS);
  const maxX = Math.floor(x + PLAYER_RADIUS);
  const minZ = Math.floor(z - PLAYER_RADIUS);
  const maxZ = Math.floor(z + PLAYER_RADIUS);
  const minY = Math.floor(feetY + 0.001);
  const maxY = Math.floor(feetY + PLAYER_HEIGHT - 0.001);
  for (let y = minY; y <= maxY; y += 1) {
    for (let blockZ = minZ; blockZ <= maxZ; blockZ += 1) {
      for (let blockX = minX; blockX <= maxX; blockX += 1) {
        if (getBlock(blockX, y, blockZ) !== BLOCK.AIR) return true;
      }
    }
  }
  return false;
}

function blockTouchesPlayer(x, y, z) {
  const feet = player.position.y - EYE_HEIGHT;
  return x + 1 > player.position.x - PLAYER_RADIUS && x < player.position.x + PLAYER_RADIUS &&
    z + 1 > player.position.z - PLAYER_RADIUS && z < player.position.z + PLAYER_RADIUS &&
    y + 1 > feet + 0.001 && y < feet + PLAYER_HEIGHT - 0.001;
}

function respawn() {
  player.position.set(spawn.x + 0.5, spawn.ground + EYE_HEIGHT + 0.02, spawn.z + 0.5);
  player.velocity.set(0, 0, 0);
  player.onGround = false;
  footstepTimer = 0;
  footstepDistance = 0;
  wasInWater = false;
  pitch = -0.08;
  updateCamera();
}

function updateCamera() {
  const feet = player.position.y - EYE_HEIGHT;
  const seabed = terrainHeight(Math.floor(player.position.x), Math.floor(player.position.z));
  const waterSurface = WATER_LEVEL + 0.55;
  const inWater = seabed < WATER_LEVEL && feet < waterSurface;
  camera.position.copy(player.position);
  if (inWater) {
    const eyeHeight = THREE.MathUtils.clamp(waterSurface - feet - 0.12, 0.35, EYE_HEIGHT);
    camera.position.y = feet + eyeHeight;
  }
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
  updatePlayerShadow();
}

function getFootstepBlock() {
  const feet = player.position.y - EYE_HEIGHT;
  return getBlock(Math.floor(player.position.x), Math.floor(feet - 0.08), Math.floor(player.position.z));
}

function updatePlayer(dt) {
  const previousX = player.position.x;
  const previousZ = player.position.z;
  const forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const side = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const length = Math.hypot(forward, side) || 1;
  const feet = player.position.y - EYE_HEIGHT;
  const seabed = terrainHeight(Math.floor(player.position.x), Math.floor(player.position.z));
  const waterSurface = WATER_LEVEL + 0.55;
  const inWater = seabed < WATER_LEVEL && feet < waterSurface;
  const nearWater = seabed < WATER_LEVEL && feet < waterSurface + 1.25;
  if (inWater && !wasInWater) playWaterSound();
  wasInWater = inWater;
  let speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 7.2 : 5.4;
  if (inWater) speed *= 0.58;
  const moveX = ((-Math.sin(yaw) * forward + Math.cos(yaw) * side) / length) * speed * dt;
  const moveZ = ((-Math.cos(yaw) * forward - Math.sin(yaw) * side) / length) * speed * dt;
  if (!collides(player.position.x + moveX, feet, player.position.z)) player.position.x += moveX;
  if (!collides(player.position.x, feet, player.position.z + moveZ)) player.position.z += moveZ;
  player.position.x = THREE.MathUtils.clamp(player.position.x, 0.4, WORLD_SIZE - 0.4);
  player.position.z = THREE.MathUtils.clamp(player.position.z, 0.4, WORLD_SIZE - 0.4);
  if (keys.has('Space') && player.onGround && !inWater) {
    player.velocity.y = 8.1;
    player.onGround = false;
    playJumpSound();
  }
  if (nearWater && keys.has('Space')) {
    player.velocity.y = Math.max(player.velocity.y, inWater ? 5.4 : 7.4);
    player.onGround = false;
  }
  player.velocity.y -= (inWater ? 6 : nearWater ? 18 : 22) * dt;
  player.velocity.y = Math.max(player.velocity.y, -25);
  const nextFeet = feet + player.velocity.y * dt;
  if (collides(player.position.x, nextFeet, player.position.z)) {
    if (player.velocity.y < 0) {
      player.position.y = Math.floor(nextFeet) + 1 + EYE_HEIGHT;
      player.onGround = true;
    }
    player.velocity.y = 0;
  } else {
    player.position.y = nextFeet + EYE_HEIGHT;
    player.onGround = false;
  }
  footstepTimer -= dt;
  const horizontalDistance = Math.hypot(player.position.x - previousX, player.position.z - previousZ);
  const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const moving = horizontalDistance > 0.0001;
  if (moving && (player.onGround || inWater)) {
    footstepDistance += horizontalDistance;
    const stride = sprinting ? 1.8 : 1.45;
    if (footstepDistance >= stride && footstepTimer <= 0) {
      const type = inWater ? BLOCK.AIR : getFootstepBlock();
      if (inWater || type !== BLOCK.AIR) playFootstepSound(type, inWater);
      footstepDistance = 0;
      footstepTimer = sprinting ? 0.28 : 0.42;
    }
  } else {
    footstepDistance = 0;
    footstepTimer = 0;
  }
  if (player.position.y < -8) respawn();
  updateCamera();
}

function getTarget() {
  camera.getWorldDirection(rayDirection);
  let previousX = Math.floor(camera.position.x);
  let previousY = Math.floor(camera.position.y);
  let previousZ = Math.floor(camera.position.z);
  const step = 0.04;
  for (let distance = step; distance <= 6; distance += step) {
    const x = Math.floor(camera.position.x + rayDirection.x * distance);
    const y = Math.floor(camera.position.y + rayDirection.y * distance);
    const z = Math.floor(camera.position.z + rayDirection.z * distance);
    if (getBlock(x, y, z) !== BLOCK.AIR) {
      const normal = new THREE.Vector3(previousX - x, previousY - y, previousZ - z);
      if (normal.lengthSq() === 0) normal.set(0, 1, 0);
      return {
        x,
        y,
        z,
        normal
      };
    }
    previousX = x;
    previousY = y;
    previousZ = z;
  }
  return null;
}

function particleMaterial(color) {
  if (!particleMaterials.has(color)) particleMaterials.set(color, new THREE.MeshBasicMaterial({ color }));
  return particleMaterials.get(color);
}

function spawnParticles(x, y, z, color, count = 8) {
  if (reducedMotion) return;
  for (let i = 0; i < count; i += 1) {
    const mesh = new THREE.Mesh(particleGeometry, particleMaterial(color));
    mesh.position.set(x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 0.7, z + (Math.random() - 0.5) * 0.7);
    mesh.scale.setScalar(0.6 + Math.random() * 0.8);
    scene.add(mesh);
    particles.push({
      mesh,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 4, (Math.random() - 0.5) * 4),
      life: 0.65 + Math.random() * 0.35,
      maximumLife: 1
    });
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const particle = particles[i];
    particle.life -= dt;
    if (particle.life <= 0) {
      scene.remove(particle.mesh);
      particles.splice(i, 1);
      continue;
    }
    particle.velocity.y -= (particle.gravity ?? 9) * dt;
    particle.mesh.position.addScaledVector(particle.velocity, dt);
    particle.mesh.rotation.x += dt * 5;
    particle.mesh.rotation.z += dt * 4;
    particle.mesh.scale.setScalar(Math.max(0.05, particle.life / particle.maximumLife));
  }
}

function updateAmbientParticles() {
  if (!ambientSystems.pollen || !ambientSystems.fireflies) return;
  if (reducedMotion) {
    ambientSystems.pollen.material.opacity = environmentDaylight * 0.65;
    ambientSystems.pollen.visible = environmentDaylight > 0.02;
    ambientSystems.fireflies.material.opacity = (1 - environmentDaylight) * 0.9;
    ambientSystems.fireflies.visible = environmentDaylight < 0.98;
    return;
  }
  const time = visualTime;
  const pollenPositions = ambientSystems.pollen.geometry.attributes.position.array;
  for (let i = 0; i < ambientSystems.pollenData.length; i += 1) {
    const particle = ambientSystems.pollenData[i];
    pollenPositions[i * 3] = particle.x + Math.sin(time * particle.speed + particle.phase) * 1.2;
    pollenPositions[i * 3 + 1] = particle.y + Math.sin(time * particle.speed * 1.4 + particle.phase) * 0.4;
    pollenPositions[i * 3 + 2] = particle.z + Math.cos(time * particle.speed * 0.8 + particle.phase) * 1.2;
  }
  ambientSystems.pollen.geometry.attributes.position.needsUpdate = true;
  ambientSystems.pollen.material.opacity = environmentDaylight * 0.65;
  ambientSystems.pollen.visible = environmentDaylight > 0.02;
  const fireflyPositions = ambientSystems.fireflies.geometry.attributes.position.array;
  const fireflyColors = ambientSystems.fireflies.geometry.attributes.color.array;
  for (let i = 0; i < ambientSystems.fireflyData.length; i += 1) {
    const particle = ambientSystems.fireflyData[i];
    fireflyPositions[i * 3] = particle.x + Math.sin(time * particle.speed + particle.phase) * 0.6;
    fireflyPositions[i * 3 + 1] = particle.y + Math.sin(time * particle.speed * 1.7 + particle.phase) * 0.25;
    fireflyPositions[i * 3 + 2] = particle.z + Math.cos(time * particle.speed * 0.9 + particle.phase) * 0.6;
    const brightness = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(time * 2.8 + particle.phase));
    fireflyColors[i * 3] = particle.r * brightness;
    fireflyColors[i * 3 + 1] = particle.g * brightness;
    fireflyColors[i * 3 + 2] = particle.b * brightness;
  }
  ambientSystems.fireflies.geometry.attributes.position.needsUpdate = true;
  ambientSystems.fireflies.geometry.attributes.color.needsUpdate = true;
  ambientSystems.fireflies.material.opacity = (1 - environmentDaylight) * 0.9;
  ambientSystems.fireflies.visible = environmentDaylight < 0.98;
}

function spawnResourceDrops(x, y, z, type) {
  const color = baseColor(type, 2, Math.floor(x), Math.floor(z)).getHex();
  for (let i = 0; i < 2; i += 1) {
    const mesh = new THREE.Mesh(resourceDropGeometry, particleMaterial(color));
    mesh.position.set(x + (Math.random() - 0.5) * 0.4, y + (Math.random() - 0.5) * 0.3, z + (Math.random() - 0.5) * 0.4);
    mesh.scale.setScalar(0.75 + Math.random() * 0.35);
    scene.add(mesh);
    resourceDrops.push({
      mesh,
      type,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 2.8, 2.2 + Math.random() * 2.2, (Math.random() - 0.5) * 2.8),
      life: 60
    });
  }
  while (resourceDrops.length > 120) {
    const oldest = resourceDrops.shift();
    scene.remove(oldest.mesh);
  }
}

function updateComboUi() {
  const visible = comboCount > 1;
  const key = `${visible}:${comboCount}`;
  if (key === comboUiKey) return;
  comboUiKey = key;
  if (!comboElement) return;
  comboElement.classList.toggle('visible', visible);
  comboElement.setAttribute('aria-hidden', String(!visible));
  comboCountElement.textContent = `STREAK ×${comboCount}`;
  comboBonusElement.textContent = '조각 수집';
}

function resetCombo() {
  comboCount = 0;
  comboExpiresAt = 0;
  updateComboUi();
}

function updateCombo() {
  if (comboCount > 0 && gameTime >= comboExpiresAt) resetCombo();
}

function spawnPickupBurst(position, color) {
  if (reducedMotion) return;
  const activePickupParticles = particles.reduce((count, particle) => count + (particle.pickup ? 1 : 0), 0);
  const count = Math.min(3, 24 - activePickupParticles);
  const direction = player.position.clone().sub(position);
  direction.y += 0.35;
  direction.normalize();
  for (let i = 0; i < count; i += 1) {
    const mesh = new THREE.Mesh(particleGeometry, particleMaterial(color));
    mesh.position.copy(position);
    mesh.scale.setScalar(0.45 + Math.random() * 0.25);
    scene.add(mesh);
    particles.push({
      mesh,
      velocity: direction.clone().multiplyScalar(2.2 + Math.random() * 1.2),
      life: 0.25,
      maximumLife: 0.25,
      gravity: 0,
      pickup: true
    });
  }
}

function registerFragmentPickups(pickedDrops) {
  const gains = new Map();
  for (const pickup of pickedDrops) {
    inventory[pickup.type] = (inventory[pickup.type] || 0) + 1;
    if (gameTime >= comboExpiresAt) comboCount = 0;
    comboCount = Math.min(comboCount + 1, 12);
    comboExpiresAt = gameTime + 3;
    gains.set(pickup.type, (gains.get(pickup.type) || 0) + 1);
    spawnPickupBurst(pickup.position, pickup.color);
  }
  for (const [type, amount] of gains) {
    pickupGains[type] = (pickupGains[type] || 0) + amount;
    pickupGainExpiresAt[type] = gameTime + 1;
  }
  updateHotbarCounts();
  updateComboUi();
  playPickupSound(pickedDrops[0].type);
}

function updateResourceDrops(dt) {
  const feet = player.position.y - EYE_HEIGHT;
  const pickedDrops = [];
  for (let i = resourceDrops.length - 1; i >= 0; i -= 1) {
    const drop = resourceDrops[i];
    drop.life -= dt;
    if (drop.life <= 0 || drop.mesh.position.y < -2) {
      scene.remove(drop.mesh);
      resourceDrops.splice(i, 1);
      continue;
    }
    drop.velocity.y -= 12 * dt;
    drop.mesh.position.addScaledVector(drop.velocity, dt);
    if (!reducedMotion) {
      drop.mesh.rotation.x += dt * 5;
      drop.mesh.rotation.z += dt * 4;
    }
    const dropX = Math.floor(drop.mesh.position.x);
    const dropY = Math.floor(drop.mesh.position.y);
    const dropZ = Math.floor(drop.mesh.position.z);
    if (getBlock(dropX, dropY, dropZ) === BLOCK.AIR && getBlock(dropX, dropY - 1, dropZ) !== BLOCK.AIR && drop.mesh.position.y < dropY + 0.2) {
      drop.mesh.position.y = dropY + 0.2;
      drop.velocity.y = Math.abs(drop.velocity.y) * 0.25;
      drop.velocity.x *= 0.72;
      drop.velocity.z *= 0.72;
    }
    const dx = drop.mesh.position.x - player.position.x;
    const dz = drop.mesh.position.z - player.position.z;
    const dy = drop.mesh.position.y - feet;
    if (gameState === 'playing' && dx * dx + dz * dz < 1.44 && Math.abs(dy) < 1.8) {
      pickedDrops.push({ type: drop.type, position: drop.mesh.position.clone(), color: drop.mesh.material.color.getHex() });
      scene.remove(drop.mesh);
      resourceDrops.splice(i, 1);
    }
  }
  if (pickedDrops.length) registerFragmentPickups(pickedDrops);
}

function breakBlock() {
  const target = getTarget();
  if (!target || target.y <= 0) return;
  const type = getBlock(target.x, target.y, target.z);
  if (type === BLOCK.AIR) return;
  const color = baseColor(type, 2, target.x, target.z).getHex();
  setBlock(target.x, target.y, target.z, BLOCK.AIR);
  spawnParticles(target.x + 0.5, target.y + 0.5, target.z + 0.5, color, 8);
  spawnResourceDrops(target.x + 0.5, target.y + 0.5, target.z + 0.5, type);
  playBlockSound(type);
}

function placeBlock() {
  const target = getTarget();
  if (!target) return;
  const x = target.x + target.normal.x;
  const y = target.y + target.normal.y;
  const z = target.z + target.normal.z;
  if (x < 0 || x >= WORLD_SIZE || z < 0 || z >= WORLD_SIZE || y <= 0 || y >= MAX_HEIGHT) return;
  if (gemReservedCells.has(`${x},${y},${z}`)) return;
  if (getBlock(x, y, z) !== BLOCK.AIR || blockTouchesPlayer(x, y, z)) return;
  if ((inventory[selectedBlock] || 0) <= 0) {
    showToast('블록 조각을 먼저 수집해줘');
    playUiSound();
    return;
  }
  inventory[selectedBlock] -= 1;
  pickupGains[selectedBlock] = 0;
  pickupGainExpiresAt[selectedBlock] = 0;
  updateHotbarCounts();
  setBlock(x, y, z, selectedBlock);
  const color = baseColor(selectedBlock, 2, x, z).getHex();
  spawnParticles(x + 0.5, y + 0.5, z + 0.5, color, 6);
  playBlockSound(selectedBlock, true);
}

function ensureAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    if (!audioContext) audioContext = new AudioContextClass();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  } catch {}
}

function getNoiseBuffer() {
  if (noiseBuffer) return noiseBuffer;
  const length = Math.floor(audioContext.sampleRate * 2);
  noiseBuffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

function audioRandom() {
  audioRandomState = (Math.imul(audioRandomState, 1664525) + 1013904223) >>> 0;
  return audioRandomState / 4294967296;
}

function playNoise(duration = 0.1, volume = 0.025, frequency = 1000, delay = 0, filterType = 'bandpass', offset = 0) {
  if (!audioContext) return;
  const now = audioContext.currentTime + delay;
  const source = audioContext.createBufferSource();
  const filter = audioContext.createBiquadFilter();
  const gain = audioContext.createGain();
  source.buffer = getNoiseBuffer();
  filter.type = filterType;
  filter.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(audioContext.destination);
  source.start(now, offset);
  source.stop(now + duration);
}

function playSweep(startFrequency, endFrequency, duration = 0.15, type = 'sine', volume = 0.035, delay = 0) {
  if (!audioContext) return;
  const now = audioContext.currentTime + delay;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(startFrequency, now);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + duration);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

function playBlockSound(type, placing = false) {
  const profiles = {
    [BLOCK.GRASS]: [170, 900],
    [BLOCK.DIRT]: [125, 650],
    [BLOCK.STONE]: [90, 480],
    [BLOCK.SAND]: [210, 1200],
    [BLOCK.WOOD]: [105, 550],
    [BLOCK.LEAVES]: [155, 800]
  };
  const [base, noiseFrequency] = profiles[type] || profiles[BLOCK.DIRT];
  playSweep(base * (placing ? 1.25 : 1), base * 0.65, 0.09, 'triangle', 0.035);
  playNoise(0.08, 0.022, noiseFrequency);
}

function playJumpSound() {
  playSweep(180, 420, 0.16, 'sine', 0.035);
  playNoise(0.06, 0.012, 900, 0, 'highpass');
}

function playWaterSound() {
  playNoise(0.22, 0.035, 650, 0, 'lowpass');
  playSweep(240, 90, 0.18, 'sine', 0.025);
}

const FOOTSTEP_PROFILES = {
  [BLOCK.GRASS]: [110, 65, 850, 0.065, 0.014, 'triangle', 'bandpass'],
  [BLOCK.DIRT]: [95, 55, 600, 0.07, 0.013, 'sine', 'bandpass'],
  [BLOCK.STONE]: [145, 85, 1350, 0.055, 0.016, 'square', 'bandpass'],
  [BLOCK.SAND]: [175, 105, 1700, 0.075, 0.012, 'sine', 'highpass'],
  [BLOCK.WOOD]: [125, 75, 800, 0.06, 0.015, 'triangle', 'bandpass'],
  [BLOCK.LEAVES]: [185, 115, 2100, 0.07, 0.011, 'sine', 'highpass']
};

function playFootstepSound(type, inWater = false) {
  const pitch = 0.95 + audioRandom() * 0.1;
  const volume = 0.92 + audioRandom() * 0.16;
  const offset = audioRandom() * 1.5;
  if (inWater) {
    playNoise(0.1, 0.018 * volume, 450 * pitch, 0, 'lowpass', offset);
    playSweep(110 * pitch, 75 * pitch, 0.08, 'sine', 0.012 * volume);
    return;
  }
  const [base, end, noiseFrequency, duration, noiseVolume, wave, filter] = FOOTSTEP_PROFILES[type] || FOOTSTEP_PROFILES[BLOCK.DIRT];
  playNoise(duration, noiseVolume * volume, noiseFrequency * pitch, 0, filter, offset);
  playSweep(base * pitch, end * pitch, duration, wave, noiseVolume * 0.8 * volume);
}

function playUiSound() {
  playSweep(520, 760, 0.06, 'sine', 0.025);
}

function playPickupSound(type) {
  if (!audioContext) return;
  const now = audioContext.currentTime;
  if (now - lastPickupSoundAt > 0.45) pickupSoundStep = 0;
  if (now - lastPickupSoundAt < 0.065) return;
  lastPickupSoundAt = now;
  const base = 320 + type * 35;
  const ratios = [1, 1.25, 1.5, 2];
  const ratio = ratios[pickupSoundStep];
  pickupSoundStep = (pickupSoundStep + 1) % ratios.length;
  playSweep(base * ratio, base * ratio * 1.35, 0.07, 'sine', 0.022);
  playSweep(base * ratio * 1.5, base * ratio * 1.8, 0.06, 'triangle', 0.012, 0.045);
}

function playTone(frequency, duration = 0.08, type = 'sine', volume = 0.04, delay = 0) {
  if (!audioContext) return;
  const now = audioContext.currentTime + delay;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove('show'), 1800);
}

function collectCrystal(crystal) {
  if (gameState !== 'playing' || gameTime >= GAME_DURATION || crystal.collected || crystal.stage !== currentStage) return;
  crystal.collected = true;
  crystal.group.visible = false;
  collectedCount += 1;
  stageGemCount += 1;
  scoreValue += 100;
  const stageCleared = stageGemCount >= 2;
  const bonus = stageCleared ? STAGE_BONUS[crystal.stage] || 0 : 0;
  if (stageCleared) {
    scoreValue += bonus;
    stageBonusTotal += bonus;
  }
  spawnParticles(crystal.group.position.x, crystal.group.position.y, crystal.group.position.z, 0x8de6f5, 20);
  if (stageCleared) {
    const next = currentStage < 3 ? ` · Stage ${currentStage + 1} 잠금 해제` : '';
    showToast(`Stage ${crystal.stage} 클리어 · +${bonus}${next}`);
    if (currentStage < 3) {
      currentStage += 1;
      stageGemCount = 0;
    }
  } else {
    showToast(`젬 ${collectedCount} / ${crystals.length} 획득 · +100`);
  }
  playTone(660, 0.12, 'sine', 0.055);
  playTone(880, 0.14, 'sine', 0.045, 0.1);
  playTone(1320, 0.18, 'sine', 0.035, 0.21);
  if (collectedCount === crystals.length) endGame(true);
}

function hasGemLineOfSight(crystal) {
  const start = player.position;
  const end = crystal.group.position;
  const distance = start.distanceTo(end);
  if (distance < 0.3) return true;
  const steps = Math.ceil(distance / 0.25);
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const x = start.x + (end.x - start.x) * t;
    const y = start.y + (end.y - start.y) * t;
    const z = start.z + (end.z - start.z) * t;
    const type = getBlock(x, y, z);
    if (type !== BLOCK.AIR && type !== BLOCK.LEAVES) return false;
  }
  return true;
}

function updateCrystals(dt) {
  camera.getWorldDirection(rayDirection);
  for (const crystal of crystals) {
    if (crystal.collected || crystal.stage !== currentStage) {
      crystal.group.visible = false;
      continue;
    }
    const dx = crystal.group.position.x - player.position.x;
    const dy = crystal.group.position.y - player.position.y;
    const dz = crystal.group.position.z - player.position.z;
    const distanceSquared = dx * dx + dy * dy + dz * dz;
    const facing = dx * rayDirection.x + dy * rayDirection.y + dz * rayDirection.z;
    const inRange = facing > 0 && distanceSquared < RENDER_DISTANCE * RENDER_DISTANCE;
    const lineOfSight = inRange && (crystal.kind !== 'underground' || hasGemLineOfSight(crystal));
    crystal.group.visible = lineOfSight;
    if (reducedMotion) {
      crystal.group.rotation.y = 0;
      crystal.halo.rotation.y = 0;
      crystal.group.position.y = crystal.baseY;
    } else {
      crystal.group.rotation.y += dt * 0.85;
      crystal.halo.rotation.y -= dt * 0.45;
      crystal.group.position.y = crystal.baseY + Math.sin(visualTime * 2 + crystal.phase) * 0.16;
    }
    if (gameState !== 'playing' || !lineOfSight) continue;
    if (dx * dx + dz * dz < 2.7 && Math.abs(dy) < 2.4) {
      const previousStage = currentStage;
      collectCrystal(crystal);
      if (currentStage !== previousStage) break;
    }
  }
}

function updateEnvironment(dt) {
  const phase = (0.12 + gameTime / 240) % 1;
  const sunHeight = Math.sin(phase * Math.PI * 2);
  const daylight = THREE.MathUtils.clamp((sunHeight + 0.25) / 1.1, 0, 1);
  const dusk = Math.max(0, 1 - Math.abs(sunHeight) * 3);
  environmentDaylight = daylight;
  skyColor.copy(skyNight).lerp(skyDay, daylight);
  if (dusk > 0) skyColor.lerp(skyDusk, dusk * 0.42);
  scene.background.copy(skyColor);
  scene.fog.color.copy(skyColor);
  scene.fog.far = 42 + daylight * 10;
  voxelMaterial.color.setScalar(0.48 + daylight * 0.52);
  ambient.intensity = 0.25 + daylight * 0.45;
  hemisphere.intensity = 0.35 + daylight * 0.95;
  sunLight.intensity = 0.18 + daylight * 1.65;
  fillLight.intensity = 0.15 + daylight * 0.25;
  starMaterial.opacity = (1 - daylight) * 0.85;
  renderer.toneMappingExposure = 1;
  bloomPass.strength = 0.35 + daylight * 0.25;
  mixPass.material.uniforms.bloomStrength.value = bloomPass.strength;
  const angle = phase * Math.PI * 2;
  if (skyDome) {
    skyDome.material.uniforms.uOpacity.value = THREE.MathUtils.clamp((daylight - 0.05) * 2.5, 0, 1);
    skyDome.material.uniforms.sunPosition.value.set(Math.cos(angle), sunHeight, -0.65).normalize();
    skyDome.material.uniforms.rayleigh.value = 1.2 + daylight * 0.8;
    skyDome.material.uniforms.turbidity.value = 3 + dusk * 2;
  }
  sunMesh.position.set(WORLD_SIZE / 2 + Math.cos(angle) * 65, 25 + sunHeight * 55, WORLD_SIZE / 2 - 55);
  moonMesh.position.set(WORLD_SIZE / 2 - Math.cos(angle) * 65, 25 - sunHeight * 55, WORLD_SIZE / 2 - 55);
  sunMesh.visible = sunHeight > -0.2;
  moonMesh.visible = sunHeight < 0.2;
  water.position.y = reducedMotion ? WATER_LEVEL + 0.55 : WATER_LEVEL + 0.55 + Math.sin(visualTime * 1.3) * 0.035;
  const underwater = camera.position.y < water.position.y;
  const nextEnvironmentMode = underwater ? 'underwater' : daylight < 0.35 ? 'night' : daylight < 0.7 ? 'dusk' : 'day';
  if (nextEnvironmentMode !== environmentMode) {
    environmentMode = nextEnvironmentMode;
    document.body.dataset.environment = environmentMode;
  }
  if (underwater) {
    scene.background.copy(underwaterColor);
    scene.fog.color.copy(underwaterColor);
    scene.fog.near = 1;
    scene.fog.far = 18;
    if (skyDome) skyDome.visible = false;
    starMaterial.opacity = 0;
    sunMesh.visible = false;
    moonMesh.visible = false;
  } else {
    scene.fog.near = 32;
    if (skyDome) skyDome.visible = true;
  }
  if (water.material.uniforms) {
    water.material.uniforms.uTime.value = reducedMotion ? 0 : visualTime;
    water.material.uniforms.uDaylight.value = daylight;
    water.material.uniforms.uSkyColor.value.copy(skyColor);
    water.material.uniforms.uFogColor.value.copy(skyColor);
    water.material.uniforms.uSunDirection.value.copy(sunMesh.position).sub(water.position).normalize();
    water.material.uniforms.uOpacity.value = 0.34 + daylight * 0.14;
    if (underwater) {
      water.material.uniforms.uSkyColor.value.copy(underwaterColor);
      water.material.uniforms.uFogColor.value.copy(underwaterColor);
    }
  }
  if (!reducedMotion) {
    for (let i = 0; i < clouds.length; i += 1) {
      clouds[i].position.x += dt * (0.18 + i * 0.025);
      if (clouds[i].position.x > WORLD_SIZE + 18) clouds[i].position.x = -18;
    }
  }
  if (spawnMarker) {
    const pulse = reducedMotion ? 1 : 1 + Math.sin(visualTime * 2.5) * 0.08;
    spawnMarker.scale.set(pulse, pulse, pulse);
  }
}

function getNearestCrystal() {
  let nearest = null;
  let nearestDistanceValue = Infinity;
  for (const crystal of crystals) {
    if (crystal.collected || crystal.stage !== currentStage) continue;
    const dx = crystal.group.position.x - player.position.x;
    const dy = crystal.group.position.y - player.position.y;
    const dz = crystal.group.position.z - player.position.z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance < nearestDistanceValue) {
      nearestDistanceValue = distance;
      nearest = crystal;
    }
  }
  return { crystal: nearest, distance: nearestDistanceValue };
}

function updateHud() {
  const remaining = Math.max(0, GAME_DURATION - gameTime);
  const minutes = Math.floor(remaining / 60);
  const seconds = Math.floor(remaining % 60);
  timerElement.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  scoreElement.textContent = scoreValue.toLocaleString('ko-KR');
  missionCount.textContent = `${collectedCount} / ${crystals.length || 6}`;
  if (stageValueElement) stageValueElement.textContent = `Stage ${currentStage} / 3`;
  if (gemCountElement) gemCountElement.textContent = `${collectedCount} / ${crystals.length || 6}`;
  if (stageGemCountElement) stageGemCountElement.textContent = `${stageGemCount} / 2`;
  updateComboUi();
  updateHotbarCounts();
  Array.from(progress.children).forEach((segment, index) => segment.classList.toggle('filled', index < collectedCount));
  const nearest = getNearestCrystal();
  nearestDistance.textContent = nearest.crystal ? `${Math.round(nearest.distance)}m` : '완료';
  if (gemStatusElement) {
    if (collectedCount >= crystals.length) gemStatusElement.textContent = '모든 stage 완료';
    else if (nearest.crystal) {
      const crystal = nearest.crystal;
      const kind = crystal.kind === 'underground' ? `지하 ${crystal.depth}m` : crystal.kind === 'climb' ? `고지대 +${crystal.lift}m` : '지면';
      gemStatusElement.textContent = `${kind} 젬 · ${Math.round(nearest.distance)}m`;
    } else gemStatusElement.textContent = `Stage ${currentStage} · 다음 젬을 찾아`;
  }
}

function drawMinimap() {
  if (!mapBase) return;
  const size = mapCanvas.width;
  mapContext.imageSmoothingEnabled = false;
  mapContext.clearRect(0, 0, size, size);
  mapContext.drawImage(mapBase, 0, 0, size, size);
  const scale = size / WORLD_SIZE;
  const nearest = getNearestCrystal();
  for (const crystal of crystals) {
    if (crystal.collected || crystal.stage !== currentStage) continue;
    const x = crystal.group.position.x * scale;
    const z = crystal.group.position.z * scale;
    if (crystal === nearest.crystal) {
      mapContext.save();
      mapContext.translate(x, z);
      mapContext.rotate(Math.PI / 4);
      mapContext.fillStyle = '#8de6f5';
      mapContext.fillRect(-5, -5, 10, 10);
      mapContext.strokeStyle = '#ffffff';
      mapContext.lineWidth = 2;
      mapContext.strokeRect(-7, -7, 14, 14);
      mapContext.restore();
    } else if (crystal.kind === 'underground') {
      mapContext.beginPath();
      mapContext.moveTo(x, z + 7);
      mapContext.lineTo(x - 6, z - 5);
      mapContext.lineTo(x + 6, z - 5);
      mapContext.closePath();
      mapContext.fillStyle = '#8de6f5';
      mapContext.fill();
      mapContext.lineWidth = 2;
      mapContext.strokeStyle = '#111111';
      mapContext.stroke();
    } else if (crystal.kind === 'climb') {
      mapContext.beginPath();
      mapContext.moveTo(x, z - 7);
      mapContext.lineTo(x - 6, z + 5);
      mapContext.lineTo(x + 6, z + 5);
      mapContext.closePath();
      mapContext.fillStyle = '#8de6f5';
      mapContext.fill();
      mapContext.lineWidth = 2;
      mapContext.strokeStyle = '#111111';
      mapContext.stroke();
    } else {
      mapContext.beginPath();
      mapContext.arc(x, z, 5, 0, Math.PI * 2);
      mapContext.fillStyle = '#8de6f5';
      mapContext.fill();
      mapContext.lineWidth = 2;
      mapContext.strokeStyle = '#111111';
      mapContext.stroke();
    }
    if (crystal.kind !== 'surface') {
      mapContext.fillStyle = '#ffffff';
      mapContext.font = '10px Inter';
      mapContext.fillText(crystal.kind === 'underground' ? '↓' : '↑', x + 8, z + 3);
    }
  }
  mapContext.save();
  mapContext.translate(player.position.x * scale, player.position.z * scale);
  mapContext.rotate(-yaw);
  mapContext.beginPath();
  mapContext.moveTo(0, -10);
  mapContext.lineTo(7, 8);
  mapContext.lineTo(0, 5);
  mapContext.lineTo(-7, 8);
  mapContext.closePath();
  mapContext.fillStyle = '#ffffff';
  mapContext.fill();
  mapContext.restore();
}

function captureMouse() {
  mouseGraceUntil = performance.now() + 220;
  if (!canvas.requestPointerLock) return;
  try {
    const request = canvas.requestPointerLock();
    if (request && request.catch) request.catch(() => {});
  } catch {}
}

function beginExpedition() {
  ensureAudio();
  playUiSound();
  gameTime = 0;
  scoreValue = 0;
  collectedCount = 0;
  currentStage = 1;
  stageGemCount = 0;
  stageBonusTotal = 0;
  Object.keys(inventory).forEach((key) => { inventory[key] = 0; });
  for (const drop of resourceDrops) scene.remove(drop.mesh);
  resourceDrops.length = 0;
  Object.keys(pickupGains).forEach((key) => {
    pickupGains[key] = 0;
    pickupGainExpiresAt[key] = 0;
  });
  resetCombo();
  pickupSoundStep = 0;
  lastPickupSoundAt = -Infinity;
  updateHotbarCounts();
  if (hasStartedExpedition && initialBlocks) {
    blocks.set(initialBlocks);
    for (let cz = 0; cz < WORLD_SIZE / CHUNK_SIZE; cz += 1) {
      for (let cx = 0; cx < WORLD_SIZE / CHUNK_SIZE; cx += 1) rebuildChunk(cx, cz);
    }
  }
  hasStartedExpedition = true;
  crystals.forEach((crystal) => {
    crystal.collected = false;
    crystal.group.visible = crystal.stage === 1;
  });
  respawn();
  const first = crystals.find((crystal) => !crystal.collected && crystal.stage === currentStage);
  if (first) {
    const dx = first.group.position.x - player.position.x;
    const dz = first.group.position.z - player.position.z;
    yaw = Math.atan2(-dx, -dz);
  }
  gameState = 'playing';
  menu.classList.add('hidden');
  pause.classList.add('hidden');
  result.classList.add('hidden');
  hud.classList.add('visible');
  crosshair.classList.add('visible');
  updateCamera();
  updateHud();
  captureMouse();
}

function resumeExpedition() {
  ensureAudio();
  playUiSound();
  gameState = 'playing';
  pause.classList.add('hidden');
  crosshair.classList.add('visible');
  captureMouse();
}

function readLocalScores() {
  try {
    const value = JSON.parse(localStorage.getItem('lumen-scoreboard-v1') || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function renderLocalScoreboard() {
  if (!scoreboardList) return;
  const entries = readLocalScores();
  scoreboardList.replaceChildren();
  if (!entries.length) {
    const item = document.createElement('li');
    item.textContent = '아직 기록이 없어';
    scoreboardList.appendChild(item);
    return;
  }
  for (const entry of entries) {
    const item = document.createElement('li');
    item.textContent = `${Number(entry.score || 0).toLocaleString('ko-KR')}점 · Stage ${entry.stage || 1} · ${Math.floor(entry.remaining || 0)}초 남음`;
    scoreboardList.appendChild(item);
  }
}

function saveLocalScore(remaining) {
  const entries = readLocalScores();
  entries.push({ score: scoreValue, stage: currentStage, collected: collectedCount, seed: worldSeed, remaining: Math.floor(remaining), date: Date.now() });
  entries.sort((a, b) => b.score - a.score || b.remaining - a.remaining);
  try {
    localStorage.setItem('lumen-scoreboard-v1', JSON.stringify(entries.slice(0, 5)));
  } catch {}
}

function endGame(won) {
  if (gameState === 'ended') return;
  gameState = 'ended';
  resetCombo();
  keys.clear();
  crosshair.classList.remove('visible');
  if (document.pointerLockElement) document.exitPointerLock();
  const remaining = Math.max(0, GAME_DURATION - gameTime);
  $('result-title').textContent = won ? '탐험 완료' : '시간이 끝났습니다';
  $('result-copy').textContent = won ? `모든 stage 클리어 · Stage ${currentStage} · 남은 시간 ${Math.floor(remaining)}초` : `Stage ${currentStage} · 젬 ${collectedCount} / ${crystals.length}`;
  $('result-score').textContent = scoreValue.toLocaleString('ko-KR');
  if (resultBreakdown) resultBreakdown.textContent = `젬 ${collectedCount} × 100 + Stage bonus ${stageBonusTotal} = ${scoreValue}`;
  if (won) saveLocalScore(remaining);
  renderLocalScoreboard();
  result.classList.remove('hidden');
}

function returnToMenu() {
  gameState = 'menu';
  keys.clear();
  result.classList.add('hidden');
  pause.classList.add('hidden');
  menu.classList.remove('hidden');
  hud.classList.remove('visible');
  crosshair.classList.remove('visible');
  if (document.pointerLockElement) document.exitPointerLock();
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;
  visualTime += dt;
  if (gameState === 'playing') {
    gameTime += dt;
    updatePlayer(dt);
    updateCrystals(dt);
    if (gameTime >= GAME_DURATION) endGame(false);
  } else {
    updateCrystals(dt);
  }
  updateEnvironment(dt);
  for (const mesh of chunkMeshes.values()) {
    const dx = mesh.position.x + CHUNK_SIZE / 2 - player.position.x;
    const dz = mesh.position.z + CHUNK_SIZE / 2 - player.position.z;
    mesh.visible = dx * dx + dz * dz < RENDER_DISTANCE * RENDER_DISTANCE;
  }
  updateParticles(dt);
  if (gameState === 'playing') {
    updateResourceDrops(dt);
    updateCombo();
  }
  updateAmbientParticles();
  hudAccumulator += dt;
  if (hudAccumulator >= 0.2) {
    updateHud();
    hudAccumulator = 0;
  }
  mapAccumulator += dt;
  if (mapAccumulator > 0.16) {
    drawMinimap();
    mapAccumulator = 0;
  }
  renderFrame();
}

startButton.addEventListener('click', beginExpedition);
resumeButton.addEventListener('click', resumeExpedition);
restartButton.addEventListener('click', () => window.location.reload());
menuButton.addEventListener('click', returnToMenu);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('mousedown', (event) => {
  if (gameState !== 'playing') return;
  if (document.pointerLockElement !== canvas) {
    captureMouse();
    return;
  }
  if (event.button === 0) breakBlock();
  if (event.button === 2) placeBlock();
});
document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== canvas || gameState !== 'playing' || performance.now() < mouseGraceUntil) return;
  const movementX = THREE.MathUtils.clamp(event.movementX || 0, -90, 90);
  const movementY = THREE.MathUtils.clamp(event.movementY || 0, -90, 90);
  yaw -= movementX * 0.0022;
  pitch -= movementY * 0.0022;
  pitch = THREE.MathUtils.clamp(pitch, -1.45, 1.45);
  updateCamera();
});
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (locked) {
    hasPointerLock = true;
    mouseGraceUntil = performance.now() + 220;
    return;
  }
  if (hasPointerLock && gameState === 'playing') {
    gameState = 'paused';
    keys.clear();
    crosshair.classList.remove('visible');
    pause.classList.remove('hidden');
  }
});
document.addEventListener('pointerlockerror', () => {
  hasPointerLock = false;
  showToast('마우스 캡처가 차단되었습니다. 다시 시도해 주세요.');
});
document.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' && gameState === 'menu' && !startButton.disabled) beginExpedition();
  if (event.code === 'KeyR' && gameState === 'playing') respawn();
  if (/^Digit[1-6]$/.test(event.code)) selectBlock(BLOCK_TYPES[Number(event.code.slice(-1)) - 1].id);
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight'].includes(event.code)) {
    keys.add(event.code);
    if (event.code === 'Space') event.preventDefault();
  }
});
document.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  resizeBloomComposer();
  updateFxaaResolution();
});

function init() {
  seedWorld();
  voxelMaterial.map = createBlockAtlas();
  voxelMaterial.needsUpdate = true;
  buildBiomeMap();
  generateTerrain();
  spawn = findSpawn();
  const crystalSpots = chooseCrystalSpots();
  reshapeSpawn(crystalSpots);
  createPond(crystalSpots);
  generateTrees(crystalSpots);
  gemSites = planGemSites(crystalSpots);
  for (let cz = 0; cz < WORLD_SIZE / CHUNK_SIZE; cz += 1) {
    for (let cx = 0; cx < WORLD_SIZE / CHUNK_SIZE; cx += 1) rebuildChunk(cx, cz);
  }
  createWaterAndSky();
  createCrystals(gemSites);
  createFlowers(gemSites);
  createGroundDetails(gemSites);
  createAmbientParticles();
  createSpawnMarker();
  createContactShadows();
  createMapBase();
  initialBlocks = blocks.slice();
  createHotbar();
  renderLocalScoreboard();
  respawn();
  const first = crystals.find((crystal) => crystal.stage === 1);
  if (first) yaw = Math.atan2(-(first.group.position.x - player.position.x), -(first.group.position.z - player.position.z));
  updateCamera();
  updateEnvironment(0);
  updateHud();
  drawMinimap();
  renderFrame();
  startButton.disabled = false;
  startButton.textContent = '모험 시작';
  $('loading').classList.add('hidden');
  lastFrame = performance.now();
  requestAnimationFrame(animate);
}

init();
