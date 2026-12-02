// ---------------------------------------------------------------------------
// World — the vast ocean: sky, water column, seabed & reef walls, kelp, fish,
// glowing eggs, zone guardians + big eggs, boat, particles & particle bursts.
// Everything procedural, no external assets.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OCEAN, ZONES, RARITIES, GUARDIANS, zoneAtDepth, zoneAtSite, rarityById, speciesForZone, ZONE_ANGLES, SITE_HALF, BRAMBLE_ZONE, CHASE, BRAMBLE_MODEL } from './config.js';
import { Base } from './base.js';

// biome site centres (same bearings as the dock trails)
export const SITE_RADIUS = 40;
export function siteCenter(zoneId) {
  const a = ZONE_ANGLES[zoneId] || 0;
  const r = SITE_RADIUS;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
}

let glowTex = null;
export function getGlowTexture() {
  if (glowTex) return glowTex;
  glowTex = new THREE.Texture();
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    glowTex.image = c;
  }
  glowTex.needsUpdate = true;
  return glowTex;
}

export function makeGlowSprite(color, scale, opacity = 0.9) {
  const mat = new THREE.SpriteMaterial({
    map: getGlowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(scale);
  return s;
}

// ---------------------------------------------------------------------------
export function makeEggMesh(rarity, scale = 1) {
  const group = new THREE.Group();
  // bigger eggs get a dimmer emissive so a Big Egg up close does not blow out
  const emissive = 1.35 / Math.max(1, scale * 0.75);
  const mat = new THREE.MeshStandardMaterial({
    color: rarity.glow, emissive: rarity.glow, emissiveIntensity: emissive,
    roughness: 0.35, metalness: 0.15,
  });
  const egg = new THREE.Mesh(new THREE.SphereGeometry(0.85, 20, 16), mat);
  egg.scale.set(1, 1.28, 1);
  group.add(egg);
  const spots = new THREE.Mesh(
    new THREE.SphereGeometry(0.87, 12, 8, 0, Math.PI * 2, 0.9, 0.9),
    new THREE.MeshBasicMaterial({ color: rarity.color, transparent: true, opacity: 0.5, wireframe: true })
  );
  spots.scale.set(1, 1.28, 1);
  group.add(spots);
  const halo = makeGlowSprite(rarity.glow, 4.4 * scale, scale > 1.5 ? 0.3 : 0.5);
  halo.material.fog = false;
  group.add(halo);
  group.scale.setScalar(scale);
  group.userData.halo = halo;
  return group;
}

export function makeFishMesh(species, scale = 1) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: species.body, emissive: species.body, emissiveIntensity: 0.12 });
  const finMat = new THREE.MeshLambertMaterial({ color: species.fin, side: THREE.DoubleSide });

  const dims = {
    round: [1.5, 1.15, 0.62],
    flat: [1.45, 1.35, 0.28],
    long: [2.2, 0.68, 0.42],
  }[species.shape || 'round'];

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), bodyMat);
  body.scale.set(dims[0], dims[1], dims[2]);
  g.add(body);

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 4), finMat);
  tail.rotation.z = Math.PI / 2;
  tail.rotation.y = Math.PI / 4;
  tail.position.x = -dims[0] * 0.55;
  tail.scale.z = 0.4;
  g.add(tail);

  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 3), finMat);
  dorsal.position.set(0, dims[1] * 0.42, 0);
  dorsal.scale.z = 0.35;
  g.add(dorsal);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0a1020 });
  const eyeWMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), eyeWMat);
    eye.position.set(dims[0] * 0.33, 0.16, s * dims[2] * 0.36 * 1.6);
    g.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), eyeMat);
    pupil.position.copy(eye.position).x += 0.05;
    g.add(pupil);
  }
  g.scale.setScalar(scale);
  g.userData.bodyMat = bodyMat;
  return g;
}

function makeGuardian(zoneIdx, scale = 1) {
  const g = new THREE.Group();
  const hue = [0x2fa87a, 0x3d6fd6, 0x9b4fd0, 0xd04f8f, 0xf0a020][zoneIdx] || 0xd04f8f;
  const dark = new THREE.Color(hue).multiplyScalar(0.45).getHex();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: dark, emissive: hue, emissiveIntensity: 0.85, roughness: 0.55, metalness: 0.25, flatShading: true, fog: false,
  });
  const finMat = new THREE.MeshLambertMaterial({ color: hue, side: THREE.DoubleSide, transparent: true, opacity: 0.85, fog: false });

  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), bodyMat);
  body.scale.set(1.7, 1.25, 2.7);
  g.add(body);
  g.userData.bodyMat = bodyMat;

  const tail = new THREE.Mesh(new THREE.ConeGeometry(1.05, 2.1, 4), finMat);
  tail.rotation.z = Math.PI / 2; tail.rotation.y = Math.PI / 4; tail.position.x = -2.4; tail.scale.z = 0.35;
  g.add(tail);

  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.9, 4), finMat);
    fin.rotation.z = s * Math.PI / 2; fin.rotation.y = Math.PI / 4;
    fin.position.set(-0.4, -0.25, s * 1.55); fin.scale.z = 0.28;
    g.add(fin);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff3c0, fog: false }));
    eye.position.set(1.25, 0.35, s * 0.62); g.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0x180c0c }));
    pupil.position.set(1.52, 0.35, s * 0.62); g.add(pupil);
    // lure barbel
    const barb = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 1.6, 4), finMat);
    barb.position.set(1.5, 0.9, s * 0.3); barb.rotation.z = 0.5; g.add(barb);
  }
  const halo = makeGlowSprite(hue, 13, 0.7);
  halo.material.fog = false;
  g.add(halo);
  const light = new THREE.PointLight(hue, 0, 46, 1.6);
  light.position.set(0, 1, 0);
  g.add(light);
  g.userData.light = light;
  g.scale.setScalar(scale);
  return g;
}

// ---------------------------------------------------------------------------
export class World {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.eggs = [];
    this.bigEggs = [];
    this.ambientFish = [];
    this.bursts = [];
    this.bubblePool = [];
    this.bubbleIdx = 0;
    this._tmp = new THREE.Vector3();

    this._buildLights();
    this._buildSkyAndWater();
    this._buildSeabedAndWalls();
    this.base = new Base(this.scene);
    this._buildEggs();
    this._buildBigEggsAndGuardians();
    this._loadBramblePet();
    this._buildAmbientFish();
    this._buildParticles();
    this._buildBubbles();
    this._buildSurface();
  }

  // --- lights --------------------------------------------------------------
  _buildLights() {
    this.hemi = new THREE.HemisphereLight(0xcdf2ff, 0x0d3a52, 1.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2cf, 2.1);
    this.sun.position.set(60, 140, 40);
    this.scene.add(this.sun);
    this.ambient = new THREE.AmbientLight(0xbfe8f5, 0.45);
    this.scene.add(this.ambient);
    // dedicated underwater fill so dives stay readable at every depth
    this.abyssLight = new THREE.PointLight(0x9fd8ff, 0, 320, 1.5);
    this.abyssLight.position.set(0, -180, 0);
    this.scene.add(this.abyssLight);
    this.abyssLight2 = new THREE.PointLight(0x8fb8ff, 0, 340, 1.5);
    this.abyssLight2.position.set(0, -420, 0);
    this.scene.add(this.abyssLight2);
  }

  // --- sky, sun, water column ---------------------------------------------
  _buildSkyAndWater() {
    const skyGeo = new THREE.SphereGeometry(900, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x6cb9f0) },
        horizon: { value: new THREE.Color(0xdff4ff) },
        bottom: { value: new THREE.Color(0x0a3350) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom;
        varying vec3 vDir;
        void main(){
          float h = vDir.y;
          vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h,0.0,1.0), 0.6))
                             : mix(horizon, bottom, pow(clamp(-h,0.0,1.0), 0.45));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(skyGeo, skyMat);
    this.sky.renderOrder = -1000;
    this.scene.add(this.sky);

    // Sun disc
    const sunSprite = makeGlowSprite(0xfff6d0, 260, 0.85);
    sunSprite.position.set(-320, 330, -520);
    sunSprite.renderOrder = -999;
    this.scene.add(sunSprite);

    // water column behind everything (big cylinder, inside-out)
    const colGeo = new THREE.CylinderGeometry(880, 700, 1500, 32, 1, true);
    const colMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, transparent: true,
      uniforms: {
        deep: { value: new THREE.Color(0x0a2a44) },
        mid: { value: new THREE.Color(0x14708f) },
      },
      vertexShader: `
        varying float vY;
        void main(){
          vY = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }`,
      fragmentShader: `
        uniform vec3 deep; uniform vec3 mid;
        varying float vY;
        void main(){
          float t = smoothstep(-760.0, 40.0, vY);
          gl_FragColor = vec4(mix(deep, mid, t), 1.0);
        }`,
    });
    this.waterColumn = new THREE.Mesh(colGeo, colMat);
    this.waterColumn.position.y = -300;
    this.waterColumn.renderOrder = -990;
    this.scene.add(this.waterColumn);

    // surface plane (seen from below / above)
    const surfGeo = new THREE.CircleGeometry(900, 48);
    surfGeo.rotateX(-Math.PI / 2);
    this.surfaceMat = new THREE.MeshLambertMaterial({
      color: 0x59d3e6, transparent: true, opacity: 0.42, side: THREE.DoubleSide,
      emissive: 0x1e8ba3, emissiveIntensity: 0.55,
    });
    this.surface = new THREE.Mesh(surfGeo, this.surfaceMat);
    this.surface.position.y = 0;
    this.surface.renderOrder = 5;
    this.scene.add(this.surface);
  }

  _buildSurface() {
    // sparkling crest points just on the surface
    const n = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 10 + Math.random() * 340;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.06;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.crest = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffffff, size: 1.6, transparent: true, opacity: 0.8,
      map: getGlowTexture(), blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.crest.renderOrder = 6;
    this.scene.add(this.crest);

    // god rays near the surface
    this.rays = new THREE.Group();
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0xbdf6ff, transparent: true, opacity: 0.07,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    for (let i = 0; i < 7; i++) {
      const w = 8 + Math.random() * 14;
      const h = 160 + Math.random() * 120;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), rayMat.clone());
      m.position.set((Math.random() - 0.5) * 150, -h / 2 + 2, (Math.random() - 0.5) * 150);
      m.rotation.y = Math.random() * Math.PI;
      m.rotation.z = (Math.random() - 0.5) * 0.25;
      this.rays.add(m);
    }
    this.rays.renderOrder = -50;
    this.scene.add(this.rays);
  }

  // --- seabed & reef walls -------------------------------------------------
  _buildSeabedAndWalls() {
    // deep seafloor far below the playable map (backdrop only)
    const floorGeo = new THREE.PlaneGeometry(520, 520, 1, 1);
    floorGeo.rotateX(-Math.PI / 2);
    const seabed = new THREE.Mesh(floorGeo, new THREE.MeshLambertMaterial({ color: 0x16303f }));
    seabed.position.y = OCEAN.seabedY;
    this.scene.add(seabed);
    this.seabed = seabed;

    // scattered rocks on the deep floor
    const rockGeo = new THREE.IcosahedronGeometry(1, 0);
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x2b4257, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 160);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 30 + Math.random() * 150;
      const sc = 2.5 + Math.random() * 8;
      e.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      q.setFromEuler(e);
      m4.compose(
        new THREE.Vector3(Math.cos(a) * r, OCEAN.seabedY + sc * 0.3, Math.sin(a) * r),
        q, new THREE.Vector3(sc, sc * 0.7, sc)
      );
      rocks.setMatrixAt(i, m4);
      col.setHSL(0.55 + Math.random() * 0.06, 0.2, 0.16 + Math.random() * 0.1);
      rocks.setColorAt(i, col);
    }
    rockGeo.computeBoundingSphere();
    if (rockGeo.boundingSphere) rockGeo.boundingSphere.radius = 10000;
    rocks.frustumCulled = false;
    this.scene.add(rocks);

    // ---------------------------------------------------------------- cells
    // Each biome is a shallow reef bowl in open water: sandy floor a few
    // metres down, a lip of rock around the rim and coloured props inside.
    this.zoneWalls = [];
    this.coral = this.coral || [];
    ZONES.forEach((zone) => {
      const c = siteCenter(zone.id);
      const half = SITE_HALF;
      const fy = zone.floorY;
      const zc = new THREE.Color(zone.color);
      const rockCol = zc.clone().lerp(new THREE.Color(0x53687a), 0.55);
      const rockMat = new THREE.MeshLambertMaterial({ color: rockCol, flatShading: true });
      const sandMat = new THREE.MeshLambertMaterial({ color: zc.clone().lerp(new THREE.Color(0xd9c9a3), 0.72) });

      // sandy bowl floor (two stacked plates give it a shallow dome)
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(half * 1.05, half * 1.15, 1.6, 40), sandMat);
      plate.position.set(c.x, fy - 0.8, c.z);
      this.scene.add(plate);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(half * 1.02, 0.55, 8, 44), rockMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(c.x, fy + 0.1, c.z);
      this.scene.add(rim);
      this.zoneWalls.push(rim);

      // flat "site plate" ring hovering just under the surface: from the hub
      // this reads like a Steal-an-Egg biome pad on the map
      const pad = new THREE.Mesh(
        new THREE.RingGeometry(half * 1.06, half * 1.26, 48),
        new THREE.MeshBasicMaterial({
          color: zone.color, transparent: true, opacity: 0.5,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(c.x, -0.35, c.z);
      this.scene.add(pad);


      // four coral pinnacles at the rim, each with a zone-coloured lamp
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const h = 2.6 + zone.id * 0.5;
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.62, h, 6), rockMat);
          pillar.position.set(c.x + sx * half * 1.03, fy + h / 2, c.z + sz * half * 1.03);
          this.scene.add(pillar);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8),
            new THREE.MeshBasicMaterial({ color: zone.color }));
          lamp.position.set(pillar.position.x, fy + h + 0.4, pillar.position.z);
          this.scene.add(lamp);
          const gl = new THREE.Sprite(new THREE.SpriteMaterial({
            map: getGlowTexture(), color: zone.color, transparent: true, opacity: 0.5,
            blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
          }));
          gl.scale.setScalar(2.8);
          gl.position.copy(lamp.position);
          this.scene.add(gl);
        }
      }

      // props: kelp, coral, crystals (short, so they read from the surface)
      if (zone.id === 1 || zone.id === 2) {
        const kelpMat = new THREE.MeshLambertMaterial({ color: 0x2f9c62, side: THREE.DoubleSide });
        for (let i = 0; i < 18; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 2 + Math.random() * (half - 2.5);
          const h = Math.min(Math.abs(fy) - 1.2, 1.6 + Math.random() * (Math.abs(fy) * 0.7));
          const k = new THREE.Mesh(new THREE.ConeGeometry(0.35, h, 5), kelpMat);
          k.position.set(c.x + Math.cos(a) * r, fy + h / 2, c.z + Math.sin(a) * r);
          k.rotation.z = (Math.random() - 0.5) * 0.2;
          this.scene.add(k);
        }
      }
      if (zone.id === 0 || zone.id === 1) {
        const coralMat = new THREE.MeshLambertMaterial({ color: 0xe86a8a, flatShading: true });
        const coralMat2 = new THREE.MeshLambertMaterial({ color: 0xffb14e, flatShading: true });
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 1.5 + Math.random() * (half - 2.5);
          const h = Math.min(Math.abs(fy) - 1, 1.0 + Math.random() * 2.6);
          const cr = new THREE.Mesh(new THREE.ConeGeometry(0.55, h, 5), i % 2 ? coralMat : coralMat2);
          cr.position.set(c.x + Math.cos(a) * r, fy + h / 2, c.z + Math.sin(a) * r);
          cr.rotation.z = (Math.random() - 0.5) * 0.3;
          this.scene.add(cr);
        }
      }
      if (zone.id >= 3) {
        const crysMat = new THREE.MeshStandardMaterial({
          color: zone.color, emissive: zone.color, emissiveIntensity: 1.1, roughness: 0.3, flatShading: true,
        });
        for (let i = 0; i < 16; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 2 + Math.random() * (half - 2);
          const h = Math.min(Math.abs(fy) - 1, 1.2 + Math.random() * 4);
          const cr = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), crysMat);
          cr.scale.set(0.55, h * 0.6, 0.55);
          cr.position.set(c.x + Math.cos(a) * r, fy + h * 0.4, c.z + Math.sin(a) * r);
          cr.rotation.y = Math.random() * 3;
          this.scene.add(cr);
        }
      }

      // bioluminescent dots over the bowl
      const n = 70;
      const pos = new Float32Array(n * 3);
      const cols = new Float32Array(n * 3);
      const cc = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 2 + Math.random() * (half - 1);
        pos[i * 3] = c.x + Math.cos(a) * r;
        pos[i * 3 + 1] = fy + 1 + Math.random() * (Math.abs(fy) + 2);
        pos[i * 3 + 2] = c.z + Math.sin(a) * r;
        cc.setHSL(Math.random() < 0.5 ? 0.52 + Math.random() * 0.1 : 0.78 + Math.random() * 0.08, 0.9, 0.45 + Math.random() * 0.25);
        cols[i * 3] = cc.r; cols[i * 3 + 1] = cc.g; cols[i * 3 + 2] = cc.b;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const dots = new THREE.Points(g, new THREE.PointsMaterial({
        size: 0.85, vertexColors: true, map: getGlowTexture(),
        transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      this.scene.add(dots);
      this.coral.push(dots);

      // hazard props per biome
      if (zone.hazard === 'kelp') {
        const tangleMat = new THREE.MeshLambertMaterial({ color: 0x2f7a4c, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
        zone.tangles = [];
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 3 + Math.random() * (half - 4);
          const disc = new THREE.Mesh(new THREE.CircleGeometry(2.4, 10), tangleMat);
          disc.position.set(c.x + Math.cos(a) * r, fy + 1.5 + Math.random() * (Math.abs(fy) * 0.7), c.z + Math.sin(a) * r);
          this.scene.add(disc);
          zone.tangles.push(disc);
        }
      }
      if (zone.hazard === 'current') {
        // a visible ring of streaming current arrows at the shallows/reef edge
        zone.streamers = [];
        const streamMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ef, transparent: true, opacity: 0.35 });
        for (let i = 0; i < 6; i++) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, 0.3), streamMat);
          const a = (i / 6) * Math.PI * 2;
          m.position.set(c.x + Math.cos(a) * (half - 2), fy + 2, c.z + Math.sin(a) * (half - 2));
          m.rotation.y = a;
          this.scene.add(m);
          zone.streamers.push(m);
        }
      }
      if (zone.kind === 'forest') this._buildBrambleGrove(zone, c, half, fy);
    });
  }

  // --- bramble hollow: the drowned grove + its guardian --------------------
  // One block, one monster. A ring of twisted bramble trees leans over a mossy
  // clearing, a root arch marks the way in, and the Bramble Mother naps in her
  // vine nest beside the Big Egg. Steal that egg and she hunts you down.
  // Nothing here is dry land: the grove is just a denser patch of seafloor.
  _buildBrambleGrove(zone, c, half, fy) {
    const mossMat = new THREE.MeshLambertMaterial({ color: 0x2b5a34, flatShading: true });
    const barkMat = new THREE.MeshLambertMaterial({ color: 0x3c2c1f, flatShading: true });
    const thornMat = new THREE.MeshLambertMaterial({ color: 0x8fae4e, flatShading: true });
    const vineMat = new THREE.MeshLambertMaterial({ color: 0x4d7f37, flatShading: true });
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const rnd = (a, b) => a + Math.random() * (b - a);

    // mossy floor + the mound the nest sits on
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(half * 1.04, half * 1.12, 1.5, 34, 1), mossMat);
    floor.position.set(c.x, fy - 0.62, c.z);
    this.scene.add(floor);
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 7.6, 1.2, 26, 1), mossMat);
    mound.position.set(c.x, fy + 0.6, c.z);
    this.scene.add(mound);

    // ---- twisted trunks around the rim (instanced) ------------------------
    const N = 14;
    const trunkGeo = new THREE.CylinderGeometry(0.3, 0.55, 9.5, 6, 1);
    const trunks = new THREE.InstancedMesh(trunkGeo, barkMat, N);
    const canopy = new THREE.InstancedMesh(new THREE.ConeGeometry(1.25, 2.4, 5), thornMat, N * 2);
    const vineCount = 20;
    const vines = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.1, 7.5, 4), vineMat, vineCount);
    const trees = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + rnd(-0.12, 0.12);
      // leave the +z face thinned out so you can swim straight into the clearing
      const open = Math.max(0, Math.cos(a - Math.PI / 2));
      const r = rnd(half * 0.74, half * 0.96) * (1 + open * 0.14);
      const h = rnd(6, 11);
      const lean = rnd(-0.3, 0.3);
      const x = c.x + Math.cos(a) * r;
      const z = c.z + Math.sin(a) * r;
      trees.push({ x, z, h, a });
      dummy.position.set(x, fy + h / 2 - 0.4, z);
      dummy.rotation.set(lean * 0.6, rnd(0, 3), lean);
      dummy.scale.set(1, h / 9.5, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 2; k++) {
        dummy.position.set(x + rnd(-1.1, 1.1), fy + h + k * 0.9 + rnd(-0.3, 0.3), z + rnd(-1.1, 1.1));
        dummy.rotation.set(rnd(-0.6, 0.6), rnd(0, 3), rnd(-0.6, 0.6));
        const sc = rnd(0.65, 1.0);
        dummy.scale.set(sc, sc * rnd(0.9, 1.3), sc);
        dummy.updateMatrix();
        canopy.setMatrixAt(i * 2 + k, dummy.matrix);
        col.setHSL(0.24 + rnd(-0.04, 0.05), 0.45, 0.22 + rnd(0, 0.1));
        canopy.setColorAt(i * 2 + k, col);
      }
    }
    for (let i = 0; i < vineCount; i++) {
      const tr = trees[i % trees.length];
      dummy.position.set(tr.x + rnd(-2.4, 2.4), fy + tr.h * 0.58 + rnd(-1, 1.5), tr.z + rnd(-2.4, 2.4));
      dummy.rotation.set(rnd(-0.18, 0.18), rnd(0, 3), rnd(-0.18, 0.18));
      dummy.scale.set(1, rnd(0.7, 1.5), 1);
      dummy.updateMatrix();
      vines.setMatrixAt(i, dummy.matrix);
    }
    for (const im of [trunks, canopy, vines]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      this.scene.add(im);
    }

    // ---- thorn stems pushing up out of the moss (instanced) --------------
    const TH = 60;
    const thorns = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 1.5, 4), thornMat, TH);
    for (let i = 0; i < TH; i++) {
      const a = rnd(0, Math.PI * 2);
      const rim = Math.random() < 0.75;
      const r = rim ? rnd(half * 0.55, half * 0.95) : rnd(2.6, half * 0.5);
      dummy.position.set(c.x + Math.cos(a) * r, fy + rnd(0.3, 0.8), c.z + Math.sin(a) * r);
      dummy.rotation.set(rnd(-0.6, 0.6), rnd(0, 3), rnd(-0.6, 0.6));
      dummy.scale.set(rnd(0.9, 2.1), rnd(1.0, 2.4), rnd(0.9, 2.1));
      dummy.updateMatrix();
      thorns.setMatrixAt(i, dummy.matrix);
    }
    thorns.instanceMatrix.needsUpdate = true;
    thorns.computeBoundingSphere();
    this.scene.add(thorns);

    // ---- root arch over the entrance (+z face) ---------------------------
    const archMat = new THREE.MeshLambertMaterial({ color: 0x4a3524, flatShading: true });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(half * 0.6, 0.45, 6, 24, Math.PI), archMat);
    arch.position.set(c.x, fy + 1.1, c.z + half * 0.62);
    this.scene.add(arch);
    const ribs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.24, 2.6, 4), thornMat, 6);
    for (let i = 0; i < 6; i++) {
      const ang = Math.PI * ((i + 0.5) / 6);
      dummy.position.set(
        c.x + Math.cos(ang) * half * 0.6,
        fy + 1.1 + Math.sin(ang) * half * 0.6 + 0.9,
        c.z + half * 0.62
      );
      dummy.rotation.set(0, 0, rnd(-0.9, 0.9));
      dummy.scale.setScalar(rnd(0.7, 1.2));
      dummy.updateMatrix();
      ribs.setMatrixAt(i, dummy.matrix);
    }
    ribs.instanceMatrix.needsUpdate = true;
    ribs.computeBoundingSphere();
    this.scene.add(ribs);

    // ---- glowing spores: the only light down here ------------------------
    const spores = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.14, 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xd6ff9a }),
      60
    );
    for (let i = 0; i < 60; i++) {
      dummy.position.set(
        c.x + rnd(-half, half),
        fy + rnd(0.8, Math.min(Math.abs(fy), 9)),
        c.z + rnd(-half, half)
      );
      dummy.scale.setScalar(rnd(0.6, 1.6));
      dummy.updateMatrix();
      spores.setMatrixAt(i, dummy.matrix);
    }
    spores.instanceMatrix.needsUpdate = true;
    spores.computeBoundingSphere();
    this.scene.add(spores);

    // dim green halos (kept weak: additive glow washes out compact bowls)
    zone.lamps = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowTexture(), color: 0x8fe36a, transparent: true, opacity: 0.34,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      s.scale.setScalar(rnd(3.5, 6));
      s.position.set(
        c.x + Math.cos(a) * rnd(4, half * 0.95),
        fy + rnd(2.5, 8),
        c.z + Math.sin(a) * rnd(4, half * 0.95)
      );
      this.scene.add(s);
      zone.lamps.push(s);
    }
    zone.grove = { trunks, canopy, vines, spores };
  }

  // --- the Bramble Mother --------------------------------------------------
  // The sculpt is dropped onto zone 5 in place of the procedural guardian.
  // Its vine nest is split off the mesh at load time so the nest can stay put
  // under the Big Egg while the creature itself walks, turns and charges.
  _loadBramblePet() {
    const be = this.bigEggs[BRAMBLE_ZONE];
    if (!be) return;
    const zone = ZONES[BRAMBLE_ZONE];
    this.bramble = { pet: null, ready: false, be, provoked: false };
    const S = 2.0;              // sculpt is ~3.2 units tall -> ~6.4 m beast
    const NEST = new THREE.Vector3(2.05, 0.35, 0.72);   // nest centre, model units
    const BODY = new THREE.Vector3(0, 1.4, 0.2);        // body centre, model units
    new GLTFLoader().load(BRAMBLE_MODEL, (gltf) => {
      const src = gltf.scene;
      src.scale.setScalar(S);
      src.updateMatrixWorld(true);

      // ---- split the sculpted nest off the body -------------------------
      const inNest = (x, y, z) => x > 1.40 && x < 2.85 && y < 1.15 && z > 0.05 && z < 1.45;
      const nestParts = [];
      const meshes = [];
      src.traverse((o) => { if (o.isMesh) meshes.push(o); });
      for (const m of meshes) {
        const g = m.geometry;
        const pos = g.attributes.position;
        const idx = g.index ? g.index.array : null;
        const triCount = (idx ? idx.length : pos.count) / 3;
        const keep = [], nest = [];
        for (let t = 0; t < triCount; t++) {
          let isNest = true;
          for (let k = 0; k < 3; k++) {
            const vi = idx ? idx[t * 3 + k] : t * 3 + k;
            if (!inNest(pos.getX(vi), pos.getY(vi), pos.getZ(vi))) { isNest = false; break; }
          }
          (isNest ? nest : keep).push(t);
        }
        if (!nest.length) continue;
        const sub = (tris) => {
          const out = new THREE.BufferGeometry();
          for (const name of Object.keys(g.attributes)) {
            const a = g.attributes[name];
            const item = a.itemSize;
            const arr = new Float32Array(tris.length * 3 * item);
            let w = 0;
            for (const t of tris) {
              for (let k = 0; k < 3; k++) {
                const vi = idx ? idx[t * 3 + k] : t * 3 + k;
                for (let j = 0; j < item; j++) arr[w++] = a.array[vi * item + j];
              }
            }
            out.setAttribute(name, new THREE.BufferAttribute(arr, item));
          }
          out.computeBoundingSphere();
          return out;
        };
        nestParts.push(new THREE.Mesh(sub(nest), m.material));
        m.geometry = sub(keep);          // body keeps everything else
      }

      // ---- the creature -------------------------------------------------
      src.traverse((o) => {
        if (o.isMesh) {
          if (o.material) {
            o.material.flatShading = true;
            o.material.roughness = 0.95;
            o.material.metalness = 0;
            if (o.material.color) o.material.color.multiplyScalar(0.8);
            o.material.needsUpdate = true;
          }
        }
      });
      const root = new THREE.Group();
      root.add(src);
      // body centre -> group origin, and face +Z at yaw 0
      src.position.set(-BODY.x * S, -BODY.y * S, -BODY.z * S);
      const nestBase = new THREE.Vector3(be.home.x, zone.floorY + 0.35, be.home.z);
      const rest = new THREE.Vector3(
        nestBase.x + (BODY.x - NEST.x) * S,
        zone.floorY + 0.9 + BODY.y * S,     // feet on top of the moss mound
        nestBase.z + (BODY.z - NEST.z) * S
      );
      root.position.copy(rest);
      this.scene.add(root);

      // ---- the nest, parked under the Big Egg ---------------------------
      const nestGroup = new THREE.Group();
      for (const n of nestParts) nestGroup.add(n);
      nestGroup.scale.setScalar(S);
      nestGroup.position.copy(nestBase).sub(new THREE.Vector3(NEST.x * S, NEST.y * S, NEST.z * S));
      const nestLight = new THREE.PointLight(0x9cf08a, 9, 17, 1.8);
      nestLight.position.set(nestBase.x, nestBase.y + 2.6, nestBase.z + 0.6);
      this.scene.add(nestLight);
      this.scene.add(nestGroup);

      be.pet = root;
      be.petNest = nestGroup;
      be.petNestHome = nestBase.clone();
      be.petRest = rest.clone();
      be.petYaw = 0;
      be.chase = { active: false, dist: 0, lastHit: 0, gaveUpAt: 0 };
      be.guardian.visible = false;
      this.bramble.pet = root;
      this.bramble.ready = true;
    }, undefined, (err) => {
      console.warn('[world] bramble mother failed to load; procedural guardian stays', err);
    });
  }

  startBrambleChase(be) {
    if (!be || !be.pet) return false;
    if (be.chase.active) return true;
    be.chase.active = true;
    be.chase.lastHit = -99;
    return true;
  }

  stopBrambleChase(be) {
    if (!be || !be.chase) return;
    be.chase.active = false;
  }

  _updateBramble(dt, t, playerPos) {
    const br = this.bramble;
    if (!br || !br.ready) return;
    const be = br.be;
    const pet = be.pet;
    const ch = be.chase;
    const leashHome = be.home;
    const body = pet.position;

    if (ch.active && playerPos) {
      const dx = playerPos.x - body.x;
      const dz = playerPos.z - body.z;
      const d = Math.hypot(dx, dz);
      ch.dist = d;
      if (d > 0.001) {
        const want = Math.atan2(dx, dz);
        let diff = want - pet.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        pet.rotation.y += THREE.MathUtils.clamp(diff, -dt * 6, dt * 6);
        if (d > CHASE.catchRadius * 0.75) {
          const spd = ZONES[BRAMBLE_ZONE].guardianSpeed * CHASE.speedMul;
          body.x += (dx / d) * spd * dt;
          body.z += (dz / d) * spd * dt;
        }
      }
      // never swim above the canopy or below the moss
      body.y = THREE.MathUtils.lerp(body.y, be.petRest.y + Math.sin(t * 7) * 0.28, Math.min(1, dt * 6));
      // she gives up once you leave the grove or she has strayed too far
      const playerFar = Math.hypot(playerPos.x - leashHome.x, playerPos.z - leashHome.z) > CHASE.leash;
      if (playerFar || Math.hypot(body.x - leashHome.x, body.z - leashHome.z) > CHASE.leash) {
        ch.active = false;
        ch.gaveUpAt = t;
      }
      // heavy stomping sway
      pet.rotation.z = Math.sin(t * 8) * 0.06;
    } else {
      // asleep beside the nest: slow breathing + small head sway
      const back = be.petRest;
      body.x = THREE.MathUtils.lerp(body.x, back.x, Math.min(1, dt * 1.4));
      body.z = THREE.MathUtils.lerp(body.z, back.z, Math.min(1, dt * 1.4));
      body.y = THREE.MathUtils.lerp(body.y, back.y + Math.sin(t * 0.9) * 0.12, Math.min(1, dt * 2));
      let diff = 0 - pet.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      pet.rotation.y += THREE.MathUtils.clamp(diff, -dt * 1.2, dt * 1.2);
      pet.rotation.z = Math.sin(t * 0.9) * 0.03;
      pet.scale.setScalar(1 + Math.sin(t * 0.9) * 0.012);
    }
  }

  _weightedRarity() {
    const total = RARITIES.reduce((s, r) => s + r.weight, 0);
    let roll = Math.random() * total;
    for (const r of RARITIES) { roll -= r.weight; if (roll <= 0) return r; }
    return RARITIES[0];
  }

  spawnEggForZone(zone, existing) {
    const c = siteCenter(zone.id);
    const inner = SITE_HALF * 0.68;
    for (let tries = 0; tries < 24; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.5 + Math.random() * inner;
      const rTop = -1.6;                       // just under the surface
      const rBot = zone.floorY + 1.6;          // just above the sand
      const y = rTop + Math.random() * (rBot - rTop);
      const p = { x: c.x + Math.cos(a) * r, y, z: c.z + Math.sin(a) * r };
      let ok = true;
      for (const o of existing) {
        if (o.active && Math.abs(o.pos.x - p.x) < 7 && Math.abs(o.pos.y - p.y) < 7 && Math.abs(o.pos.z - p.z) < 7) { ok = false; break; }
      }
      if (ok) return p;
    }
    return { x: c.x, y: (zone.floorY + -1.6) / 2, z: c.z };
  }

  _buildEggs() {
    this.eggGroup = new THREE.Group();
    this.scene.add(this.eggGroup);
    for (const zone of ZONES) {
      for (let i = 0; i < zone.count; i++) {
        const rarity = this._weightedRarity();
        const mesh = makeEggMesh(rarity);
        const pos = this.spawnEggForZone(zone, this.eggs);
        mesh.position.set(pos.x, pos.y, pos.z);
        this.eggGroup.add(mesh);
        this.eggs.push({
          mesh, rarity, zone, pos: { ...pos },
          phase: Math.random() * Math.PI * 2,
          active: true, respawnAt: 0, spin: 0.35 + Math.random() * 0.5,
        });
      }
    }
  }

  takeEgg(egg, now) {
    egg.active = false;
    egg.mesh.visible = false;
    egg.respawnAt = now + 5 + Math.random() * 6;
  }

  _respawnEgg(egg, now) {
    const rarity = this._weightedRarity();
    const old = egg.mesh;
    this.eggGroup.remove(old);
    const mesh = makeEggMesh(rarity);
    const others = this.eggs.filter((e) => e !== egg);
    const pos = this.spawnEggForZone(egg.zone, others);
    mesh.position.set(pos.x, pos.y, pos.z);
    this.eggGroup.add(mesh);
    egg.mesh = mesh;
    egg.rarity = rarity;
    egg.pos = pos;
    egg.active = true;
    egg.mesh.visible = true;
    egg.phase = Math.random() * Math.PI * 2;
  }

  // --- big eggs + guardians ------------------------------------------------
  _buildBigEggsAndGuardians() {
    this.guardianGroup = new THREE.Group();
    this.scene.add(this.guardianGroup);
    ZONES.forEach((zone, zi) => {
      const c = siteCenter(zi);
      // zone 5's egg rests inside the sculpted vine nest instead of floating
      const y = zone.floorY + (zi === BRAMBLE_ZONE ? 2.83 : 3.2);
      const bump = zi === 4 ? 1.9 : 1.4 + zi * 0.08;
      const pos = new THREE.Vector3(c.x, y, c.z);

      const eggScale = zi === BRAMBLE_ZONE ? 0.95 : 3.4;
      const mesh = makeEggMesh({ glow: 0xffd76a, color: '#ffe9a8', id: 'big' }, eggScale);
      mesh.position.copy(pos);
      this.scene.add(mesh);

      const guardian = makeGuardian(zi, zi === 4 ? 2.0 : 1.35 + zi * 0.12);
      guardian.position.copy(pos).add(new THREE.Vector3(0, 5.5, 0));
      this.guardianGroup.add(guardian);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(5.5, 0.14, 6, 40),
        new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(pos).add(new THREE.Vector3(0, -3, 0));
      this.scene.add(ring);

      this.bigEggs.push({
        zone: zi, mesh, guardian, ring, home: pos.clone(),
        radius: zi === 4 ? 7 : zi === BRAMBLE_ZONE ? 7.5 : 6 + zi * 1.1,
        angle: Math.random() * Math.PI * 2,
        speed: zone.guardianSpeed,
        hp: 3,
        claimed: false,
        respawnAt: 0,
        aggro: 0,
        name: GUARDIANS[zi],
        phase: Math.random() * Math.PI * 2,
      });
    });
  }

  claimBigEgg(be, now) {
    be.claimed = true;
    be.mesh.visible = false;
    be.guardian.visible = false;
    be.ring.visible = false;
    be.respawnAt = now + 240; // 4 min
    this.burst(be.home, 0xffd76a, 90, 26);
  }

  _respawnBigEgg(be) {
    if (be.pet && be.chase) {
      be.chase.active = false;
      be.chase.dist = 0;
      if (this.bramble) this.bramble.provoked = false;
    }
    be.claimed = false;
    be.mesh.visible = true;
    be.guardian.visible = true;
    be.ring.visible = true;
    be.hp = 3;
    be.aggro = 0;
  }

  setGuardianAggro(be, on) { be.aggroTarget = on; }

  // --- ambient fish --------------------------------------------------------
  _buildAmbientFish() {
    for (let zebra = 0; zebra < ZONES.length; zebra++) {
      const zone = ZONES[zebra];
      const count = 6 + zebra * 2;
      const sc = siteCenter(zebra);
      for (let i = 0; i < count; i++) {
        const species = speciesForZone(zebra);
        const scale = 0.18 + Math.random() * 0.3;
        const fish = makeFishMesh(species, scale);
        const a = Math.random() * Math.PI * 2;
        const r = 1.5 + Math.random() * (SITE_HALF * 0.5);
        const y = zone.floorY + 1.5 + Math.random() * (Math.abs(zone.floorY) + 1);
        fish.position.set(sc.x + Math.cos(a) * r, y, sc.z + Math.sin(a) * r);
        this.scene.add(fish);
        this.ambientFish.push({
          mesh: fish, center: new THREE.Vector3(sc.x, y, sc.z), radius: r,
          angle: a, speed: (0.04 + Math.random() * 0.1) * (Math.random() < 0.5 ? 1 : -1),
          bob: Math.random() * Math.PI * 2, bobAmp: 0.5 + Math.random() * 1.4,
          scale,
        });
      }
    }
  }

  // --- particles -----------------------------------------------------------
  _buildParticles() {
    const n = 640;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 116;
      pos[i * 3 + 1] = 2 - Math.random() * 90;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 116;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xa8e8f0, size: 0.55, transparent: true, opacity: 0.55,
      map: getGlowTexture(), blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.scene.add(this.motes);
  }

  _buildBubbles() {
    const tex = getGlowTexture();
    for (let i = 0; i < 46; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, color: 0xd7fbff, transparent: true, opacity: 0.0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      s.scale.setScalar(0.35);
      this.scene.add(s);
      this.bubblePool.push({ sprite: s, life: 0, vel: new THREE.Vector3() });
    }
  }

  bubble(pos) {
    const b = this.bubblePool[this.bubbleIdx++ % this.bubblePool.length];
    b.sprite.position.copy(pos).add(this._tmp.set((Math.random() - 0.5) * 0.6, -0.3, (Math.random() - 0.5) * 0.6));
    b.sprite.material.opacity = 0.65;
    b.sprite.scale.setScalar(0.22 + Math.random() * 0.3);
    b.life = 1.4 + Math.random() * 1.4;
    b.vel.set((Math.random() - 0.5) * 0.7, 2.4 + Math.random() * 1.6, (Math.random() - 0.5) * 0.7);
  }

  burst(pos, color, count = 40, speed = 12) {
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const v = [];
    for (let i = 0; i < count; i++) {
      p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z;
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
      v.push(dir);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const mat = new THREE.PointsMaterial({
      color, size: 1.1, transparent: true, opacity: 1,
      map: getGlowTexture(), blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    this.scene.add(pts);
    this.bursts.push({ pts, v, life: 1.1, max: 1.1 });
  }

  // --- deposit helper -------------------------------------------------------
  get depositPoint() {
    const d = OCEAN.depositPos;
    return new THREE.Vector3(d.x, d.y, d.z);
  }

  nearestZoneName(y, x = 0, z = 0) { return (zoneAtSite(x, z, y) || ZONES[0]).name; }

  // --- per-frame update -----------------------------------------------------
  update(dt, camera, playerPos, now) {
    this.time += dt;
    const t = this.time;
    const camY = camera.position.y;

    // depth lighting + fog
    const depthT = THREE.MathUtils.clamp(-camY / 26, 0, 1);
    const zone = zoneAtSite(camera.position.x, camera.position.z, camera.position.y) || ZONES[0];
    const surfaceTint = new THREE.Color(0x8fe6f2);
    const zoneCol = new THREE.Color(zone.fogColor).lerp(surfaceTint, (1 - depthT) * 0.5);
    this.fogColor = zoneCol;
    this.scene.fog.color.copy(zoneCol);
    this.scene.fog.density = THREE.MathUtils.lerp(0.0055, 0.020, depthT);
    this.scene.background = zoneCol;
    const underwater = camY < -0.3;
    this.hemi.intensity = THREE.MathUtils.lerp(1.65, 0.55, depthT);
    this.hemi.color.copy(new THREE.Color(zone.ambient));
    this.hemi.groundColor.set(0x0a2438);
    this.sun.intensity = THREE.MathUtils.lerp(2.15, 0.05, Math.pow(depthT, 0.7));
    this.ambient.intensity = THREE.MathUtils.lerp(0.42, 0.75, depthT);
    this.ambient.color.copy(new THREE.Color(zone.ambient));
    // keeps the trench legible; a touch stronger when underwater
    this.abyssLight.intensity = (underwater ? 120 : 0) + depthT * 160;
    this.abyssLight.position.set(camera.position.x, camera.position.y - 14, camera.position.z);
    this.abyssLight.color.copy(new THREE.Color(zone.ambient).lerp(new THREE.Color(0x9fd8ff), 0.5));
    this.abyssLight2.intensity = (underwater ? 70 : 0) + depthT * 180;
    this.abyssLight2.position.set(camera.position.x, camera.position.y - 60, camera.position.z);
    this.abyssLight2.color.copy(new THREE.Color(zone.ambient));

    // sky/surface visibility
    const under = camY < 0.2;
    // water volume: keep it far outside the map so it never engulfs the camera
    this.waterColumn.scale.setScalar(1);
    this.waterColumn.visible = camY < 2.5;
    this.sky.visible = camY > 2.5;
    this.surface.visible = !under;
    this.crest.visible = camY > 1.2;
    this.surface.position.y = Math.sin(t * 0.8) * 0.08;
    this.rays.visible = camY > -30;
    for (const r of this.rays.children) r.material.opacity = 0.09 * Math.max(0, 1 + camY / 30);

    if (this.base) this.base.update(dt, t);

    // crest sparkle waves
    this.crest.rotation.y = t * 0.004;
    this.crest.material.opacity = 0.55 + Math.sin(t * 1.3) * 0.18;

    // biome hazards: dark site blinds you, kelp forest sways
    const zoneNow = zone;
    this.darkness = zoneNow.hazard === 'dark'
      ? THREE.MathUtils.clamp(1 - (zoneNow.hazardPower || 0.35) * 2.4, 0.15, 1)
      : 1;
    if (this.darkness < 0.99) {
      this.hemi.intensity *= this.darkness;
      this.sun.intensity *= this.darkness;
      this.ambient.intensity *= this.darkness;
    }
    for (const zone of ZONES) {
      if (zone.streamers) {
        for (let i = 0; i < zone.streamers.length; i++) {
          const m = zone.streamers[i];
          m.position.x += Math.cos(m.rotation.y) * 0.06;
          m.position.z += Math.sin(m.rotation.y) * 0.06;
          m.material.opacity = 0.18 + Math.abs(Math.sin(t * 1.6 + i)) * 0.3;
        }
      }
      if (zone.tangles) {
        for (let i = 0; i < zone.tangles.length; i++) {
          const tg = zone.tangles[i];
          tg.rotation.z = Math.sin(t * 0.8 + i) * 0.25;
          tg.rotation.y = t * 0.1 + i;
        }
      }
    }

    // drifting motes + coral shimmer
    const mp = this.motes.geometry.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      let y = mp.getY(i) + dt * (0.5 + (i % 5) * 0.18);
      if (y > 0) y = -760;
      mp.setY(i, y);
      mp.setX(i, mp.getX(i) + Math.sin(t * 0.25 + i) * dt * 0.12);
    }
    mp.needsUpdate = true;
    if (this.coral) for (const cc of this.coral) cc.material.opacity = 0.62 + Math.sin(t * 1.7) * 0.22;

    // deposit ring pulse (slot lives on the island deck now)
    if (this.depositRing) {
      this.depositRing.rotation.z = t * 0.6;
      this.depositRing.scale.setScalar(1 + Math.sin(t * 2.4) * 0.05);
    }

    // eggs bob + spin
    for (const egg of this.eggs) {
      if (!egg.active) {
        if (now >= egg.respawnAt) this._respawnEgg(egg, now);
        continue;
      }
      const m = egg.mesh;
      m.position.y = egg.pos.y + Math.sin(t * 1.5 + egg.phase) * 0.5;
      m.rotation.y += dt * egg.spin;
      const halo = m.userData.halo;
      halo.material.opacity = 0.3 + Math.sin(t * 2.4 + egg.phase) * 0.12;
      halo.scale.setScalar((3.3 + Math.sin(t * 3 + egg.phase) * 0.35));
    }

    // ambient fish
    for (const f of this.ambientFish) {
      f.angle += f.speed * dt;
      f.bob += dt * 1.4;
      const x = Math.cos(f.angle) * f.radius;
      const z = Math.sin(f.angle) * f.radius;
      f.mesh.position.set(x, f.center.y + Math.sin(f.bob) * f.bobAmp, z);
      const dir = f.speed >= 0 ? 1 : -1;
      f.mesh.rotation.y = -f.angle + (dir > 0 ? Math.PI : 0);
      f.mesh.rotation.z = Math.sin(f.bob * 0.9) * 0.08;
    }

    // guardian lamps: only the 2 nearest to the camera get a point light so
    // the per-pixel light count stays low deep in the trench
    const litGuardians = this.bigEggs
      .filter((b) => !b.claimed)
      .map((b) => ({ b, d: b.guardian.position.distanceTo(camera.position) }))
      .sort((a, z) => a.d - z.d)
      .slice(0, 2);
    for (const be of this.bigEggs) {
      const gg = be.guardian;
      if (gg.userData.light) {
        const near = litGuardians.some((e) => e.b === be);
        gg.userData.light.intensity = near && !be.claimed ? 30 : 0;
      }
    }

    this._updateBramble(dt, t, playerPos);

    // big eggs + guardians
    for (const be of this.bigEggs) {
      if (be.claimed) {
        if (now >= be.respawnAt) this._respawnBigEgg(be);
        continue;
      }
      const mb = be.mesh;
      mb.position.y = be.home.y + Math.sin(t * 1.2 + be.phase) * 0.7;
      mb.rotation.y += dt * 0.25;
      mb.userData.halo.material.opacity = 0.42 + Math.sin(t * 1.6 + be.phase) * 0.14;
      be.ring.rotation.z = t * 0.3;
      be.ring.material.opacity = 0.35 + Math.sin(t * 2) * 0.15;

      // the bramble mother runs her own AI (see _updateBramble)
      if (be.pet) { be.ring.material.opacity = 0.3; continue; }

      // guardian circles its egg, speeds up when aggro
      const g = be.guardian;
      const angry = be.aggro > 0;
      const spd = be.speed * (angry ? 2.4 : 1);
      be.angle += (spd / be.radius) * dt * (angry ? 1 : 0.55);
      const gx = be.home.x + Math.cos(be.angle) * be.radius;
      const gz = be.home.z + Math.sin(be.angle) * be.radius;
      const gy = be.home.y + 4.5 + Math.sin(t * 1.3 + be.phase) * 1.4;
      g.position.x = THREE.MathUtils.lerp(g.position.x, gx, Math.min(1, dt * (angry ? 6 : 2.4)));
      g.position.y = THREE.MathUtils.lerp(g.position.y, gy, Math.min(1, dt * 2.4));
      g.position.z = THREE.MathUtils.lerp(g.position.z, gz, Math.min(1, dt * (angry ? 6 : 2.4)));
      const look = Math.atan2(be.home.z - g.position.z, be.home.x - g.position.x);
      g.rotation.y = -look + Math.PI;
      g.rotation.z = Math.sin(t * 2 + be.phase) * 0.1;
      const bm = g.userData.bodyMat;
      const targetEmissive = angry ? 1.35 : 0.55;
      bm.emissiveIntensity = THREE.MathUtils.lerp(bm.emissiveIntensity, targetEmissive, dt * 4);
      if (angry) be.aggro = Math.max(0, be.aggro - dt);
    }

    // bubbles
    for (const b of this.bubblePool) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.sprite.position.addScaledVector(b.vel, dt);
      b.vel.x += Math.sin(t * 6 + b.sprite.position.x) * dt * 0.8;
      b.sprite.material.opacity = Math.max(0, Math.min(0.65, b.life * 0.5));
      if (b.life <= 0) b.sprite.material.opacity = 0;
    }

    // bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const bu = this.bursts[i];
      bu.life -= dt;
      const p = bu.pts.geometry.attributes.position;
      for (let k = 0; k < bu.v.length; k++) {
        p.setXYZ(k, p.getX(k) + bu.v[k].x * dt, p.getY(k) + bu.v[k].y * dt, p.getZ(k) + bu.v[k].z * dt);
        bu.v[k].multiplyScalar(0.965);
      }
      p.needsUpdate = true;
      bu.pts.material.opacity = Math.max(0, bu.life / bu.max);
      if (bu.life <= 0) {
        this.scene.remove(bu.pts);
        bu.pts.geometry.dispose();
        bu.pts.material.dispose();
        this.bursts.splice(i, 1);
      }
    }
  }

  rarityAt(index) { return rarityById(index); }
}
