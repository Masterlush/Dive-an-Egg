// ---------------------------------------------------------------------------
// The Base — "Safe Zone" island in the middle of the ocean.
// A raised sandy plateau above the water with wooden fenced pens (the
// aquarium), the Current Pool swim-treadmill, and upgrade stations:
// Rebirths / Money / Speed / Trails, each with a floating name sign.
// Fish live in the pens once hatched; everything else stays underwater.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { getGlowTexture, makeFishMesh } from './world.js';
import { ZONES, POOL, poolTier, OCEAN } from './config.js';

const DECK = 1.06;          // walking surface (matches the dock)
const ISLAND_R = 24;        // plateau radius

// crude canvas text -> sprite (works for any billboard label)
function textSprite(lines, { width = 512, height = 160, bg = 'rgba(4,24,40,0.92)', accent = '#8ff5ff' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, width - 8, height - 8);
  let y = height / 2 - (lines.length - 1) * 24;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillStyle = i === 0 ? accent : '#cfe9f5';
    ctx.font = i === 0 ? 'bold 40px Trebuchet MS, sans-serif' : 'bold 22px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(lines[i], width / 2, y);
    y += i === 0 ? 44 : 26;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(width / 108, height / 108, 1);
  return sp;
}

export class Base {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.fishMeshes = [];
    this.signs = [];
    this._signSpecs = [];
    this._buildIsland();
    this._buildPens();
    this._buildStations();
    this._buildSigns();
  }

  // ------------------------------------------------------------- island body
  _buildIsland() {
    const g = this.group;
    const sand = new THREE.MeshLambertMaterial({ color: 0xe8d6a8 });
    const sandDark = new THREE.MeshLambertMaterial({ color: 0xcbb384 });
    const grass = new THREE.MeshLambertMaterial({ color: 0x8fd47c });
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x6f7f8c, flatShading: true });

    // main plateau — top face sits just above the water line
    const plateau = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R, ISLAND_R * 1.16, 4.2, 44), grass);
    plateau.position.set(0, DECK - 2.1, 0);
    g.add(plateau);

    // sandy skirt around the waterline + beach lip
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R * 1.03, ISLAND_R * 1.09, 0.9, 44), sand);
    lip.position.set(0, 0.28, 0);
    g.add(lip);
    const shore = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R * 1.14, ISLAND_R * 1.3, 1.8, 44), sandDark);
    shore.position.set(0, -0.75, 0);
    g.add(shore);

    // a grass top disc so the plateau reads green like the reference base
    const top = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R * 0.995, ISLAND_R * 0.995, 0.12, 44), grass);
    top.position.set(0, DECK + 0.02, 0);
    g.add(top);

    // rocks at the waterline
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const r = ISLAND_R * (1.04 + Math.random() * 0.16);
      const sc = 0.7 + Math.random() * 1.6;
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(sc, 0), rockMat);
      rock.position.set(Math.cos(a) * r, -0.4 + Math.random() * 0.7, Math.sin(a) * r);
      rock.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      g.add(rock);
    }

    // a couple of palm trees for the land silhouette
    for (const [px, pz, h] of [[-13, 9, 6.5], [15, 11, 5.4], [-9, -14, 5.8]]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, h, 6),
        new THREE.MeshLambertMaterial({ color: 0x9a6a3c }));
      trunk.position.set(px, DECK + h / 2, pz);
      trunk.rotation.z = (Math.random() - 0.5) * 0.16;
      g.add(trunk);
      const leafMat = new THREE.MeshLambertMaterial({ color: 0x3fa85a, side: THREE.DoubleSide });
      for (let i = 0; i < 6; i++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3.2, 4), leafMat);
        const a = (i / 6) * Math.PI * 2;
        leaf.position.set(px + Math.cos(a) * 1.1, DECK + h + 0.2, pz + Math.sin(a) * 1.1);
        leaf.rotation.set(Math.cos(a) * 1.15, 0, -Math.sin(a) * 1.15);
        g.add(leaf);
      }
      const coco = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6),
        new THREE.MeshLambertMaterial({ color: 0x6b4a26 }));
      coco.position.set(px + 0.3, DECK + h - 0.5, pz + 0.2);
      g.add(coco);
    }
  }

  // ---------------------------------------------------------------- fish pens
  _buildPens() {
    const g = this.group;
    const penCount = 3;
    this.penSpots = [];
    for (let i = 0; i < penCount; i++) {
      const px = -11 + i * 6.8;
      const pz = 10.5 - i * 5.6;
      const w = 6.0;
      const d = 4.0;
      this._pen(g, px, pz, w, d, i);
      this.penSpots.push(new THREE.Vector3(px, 0.9, pz));
    }
  }

  _pen(g, x, z, w, d, idx) {
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5d33 });
    const postMat = new THREE.MeshLambertMaterial({ color: 0x5f3f22 });

    // pen floor (sand bed so it reads as an aquarium enclosure)
    const bed = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d),
      new THREE.MeshLambertMaterial({ color: 0xbfd9e8 }));
    bed.position.set(x, DECK + 0.03, z);
    g.add(bed);
    const water = new THREE.Mesh(new THREE.BoxGeometry(w - 0.5, 0.3, d - 0.5),
      new THREE.MeshLambertMaterial({ color: 0x3fc9e8, transparent: true, opacity: 0.55, emissive: 0x0d6a80, emissiveIntensity: 0.6 }));
    water.position.set(x, DECK + 0.26, z);
    g.add(water);

    // corner posts + rails
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sx, sz] of corners) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.3, 6), postMat);
      post.position.set(x + sx * (w / 2 - 0.1), DECK + 0.65, z + sz * (d / 2 - 0.1));
      g.add(post);
    }
    for (const sz of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.12), wood);
      rail.position.set(x, DECK + 1.05, z + sz * (d / 2 - 0.1));
      g.add(rail);
      const rail2 = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.1), wood);
      rail2.position.set(x, DECK + 0.6, z + sz * (d / 2 - 0.1));
      g.add(rail2);
    }
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, d), wood);
      rail.position.set(x + sx * (w / 2 - 0.1), DECK + 1.05, z);
      g.add(rail);
      const rail2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, d), wood);
      rail2.position.set(x + sx * (w / 2 - 0.1), DECK + 0.6, z);
      g.add(rail2);
    }
  }

  // ------------------------------------------------------- upgrade stations
  _buildStations() {
    const g = this.group;
    const stone = new THREE.MeshLambertMaterial({ color: 0x9aaab8, flatShading: true });
    this.stations = [];

    // rebirth / money / speed / trails pads along the east edge
    const defs = [
      { id: 'rebirth', x: -9.0, z: -17.5, color: 0xc77dff },
      { id: 'money', x: -3.0, z: -17.5, color: 0xffc93c },
      { id: 'speed', x: 3.0, z: -17.5, color: 0x5fd0ff },
      { id: 'trails', x: 9.0, z: -17.5, color: 0xff8a5c },
    ];
    for (const def of defs) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 1.6), stone);
      base.position.set(def.x, DECK + 0.45, def.z);
      g.add(base);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 1.8),
        new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.55 }));
      pad.position.set(def.x, DECK + 0.95, def.z);
      g.add(pad);
      // a token obelisk that glows in the station colour
      const obelisk = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.6, 4),
        new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.9, roughness: 0.4 }));
      obelisk.position.set(def.x, DECK + 2.2, def.z);
      obelisk.rotation.y = Math.PI / 4;
      g.add(obelisk);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowTexture(), color: def.color, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      halo.scale.setScalar(5);
      halo.position.copy(pad.position).y += 0.4;
      g.add(halo);
      this.stations.push({ ...def, pad, obelisk });
    }

    // SAFE ZONE starburst on the floor in front of the stations
    const star = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.9, 8, 1),
      new THREE.MeshBasicMaterial({ color: 0x1b2c3a, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    star.rotation.x = -Math.PI / 2;
    star.rotation.z = Math.PI / 8;
    star.position.set(0, DECK + 0.1, -11.5);
    g.add(star);
    const star2 = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.1, 8, 1),
      new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    star2.rotation.x = -Math.PI / 2;
    star2.rotation.z = Math.PI / 8;
    star2.position.copy(star.position).y += 0.02;
    g.add(star2);
    this.safeStar = star2;

    // hatching pad — the deposit point on the island deck
    const hx = OCEAN.depositPos.x, hz = OCEAN.depositPos.z;
    const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.08, 6, 32),
      new THREE.MeshBasicMaterial({ color: 0x8fffd0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending }));
    hatchRing.rotation.x = Math.PI / 2;
    hatchRing.position.set(hx, DECK + 0.12, hz);
    g.add(hatchRing);
    this.hatchRing = hatchRing;
    const hatchGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), color: 0x7dffcf, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    hatchGlow.scale.setScalar(6);
    hatchGlow.position.set(hx, DECK + 0.5, hz);
    g.add(hatchGlow);
    const hatchSign = textSprite(['HATCH EGGS', 'stand here · press E']);
    hatchSign.scale.set(3.4, 1.07, 1);
    hatchSign.position.set(hx, DECK + 2.9, hz - 1.5);
    g.add(hatchSign);
    this.signs.push({ sprite: hatchSign, baseY: DECK + 2.9 });

    // welcome sign by the dock entrance
    const welcome = textSprite(['SAFE ZONE', 'hatch eggs on land · train in the pool']);
    welcome.scale.set(4.6, 1.44, 1);
    welcome.position.set(2, DECK + 3.4, -16.5);
    g.add(welcome);
    this.signs.push({ sprite: welcome, baseY: DECK + 3.4 });

    // fish tank pedestal sign near the pens
    const pens = textSprite(['AQUARIUM PENS', 'hatched fish live here']);
    pens.scale.set(3.8, 1.21, 1);
    pens.position.set(-4, DECK + 3.2, 15.6);
    g.add(pens);
    this.signs.push({ sprite: pens, baseY: DECK + 3.2 });
  }

  _buildSigns() {
    const g = this.group;
    const label = {
      rebirth: ['REBIRTHS', 'reset to earn permanent ×income'],
      money: ['MONEY', 'fish pay coins every second'],
      speed: ['SPEED', 'fins + stamina make you faster'],
      trails: ['TRAILS', 'the swim-treadmill pool tiers'],
    };
    for (const st of this.stations) {
      const sp = textSprite(label[st.id], { accent: '#' + st.color.toString(16).padStart(6, '0') });
      sp.scale.set(3.1, 0.99, 1);
      sp.position.set(st.x, DECK + 4.6, st.z);
      g.add(sp);
      this.signs.push({ sprite: sp, baseY: DECK + 4.6 });
      this._signSpecs.push(st.id);
    }
  }

  // ------------------------------------------------------------- live fish
  addFishMesh(fishSave) {
    // drop a swimming fish into one of the pens
    const spot = this.penSpots[Math.floor(Math.random() * this.penSpots.length)] || this.penSpots[0];
    const species = { body: 0x7fd8e8, fin: 0x3fb3cc, shape: 'round', name: 'fish', id: 'glimmerfin' };
    const mesh = makeFishMesh(species, 0.16 + Math.random() * 0.09);
    mesh.position.set(
      spot.x + (Math.random() - 0.5) * 2.4,
      DECK + 0.45,
      spot.z + (Math.random() - 0.5) * 1.4
    );
    this.group.add(mesh);
    this.fishMeshes.push({
      mesh, spot,
      angle: Math.random() * Math.PI * 2,
      r: 0.7 + Math.random() * 1.2,
      speed: 0.3 + Math.random() * 0.35,
      bob: Math.random() * Math.PI * 2,
    });
    return mesh;
  }

  syncFish(fishList) {
    // rebuild the visible school to match the save (cheap: only on change)
    const n = Math.min(18, fishList.length);
    const palette = ZONES.map((z) => z.color);
    while (this.fishMeshes.length < n) this.addFishMesh({});
    this.fishCount = n;
    for (let i = 0; i < this.fishMeshes.length; i++) {
      const f = this.fishMeshes[i];
      f.mesh.visible = i < n;
      if (i < fishList.length && f.mesh.userData.tinted !== true) {
        f.mesh.userData.tinted = true;
        const c = palette[i % palette.length];
        if (f.mesh.userData.bodyMat) f.mesh.userData.bodyMat.color.lerp(new THREE.Color(c), 0.45);
      }
    }
  }

  update(dt, t) {
    for (const f of this.fishMeshes) {
      if (!f.mesh.visible) continue;
      f.angle += f.speed * dt * 0.8;
      const x = f.spot.x + Math.cos(f.angle) * f.r;
      const z = f.spot.z + Math.sin(f.angle) * f.r * 0.55;
      f.mesh.position.set(x, DECK + 0.45 + Math.sin(t * 1.6 + f.bob) * 0.06, z);
      f.mesh.rotation.y = -f.angle + Math.PI / 2;
    }
    // billboards face the camera (sprites do this automatically, but keep bob)
    for (const s of this.signs) s.sprite.position.y = s.baseY + Math.sin(t * 1.1 + s.baseY) * 0.08;
    if (this.safeStar) this.safeStar.rotation.z += dt * 0.25;
    if (this.hatchRing) {
      this.hatchRing.rotation.z = t * 0.5;
      this.hatchRing.material.opacity = 0.6 + Math.sin(t * 2.2) * 0.25;
    }
    for (const st of this.stations) {
      st.obelisk.rotation.y += dt * 0.6;
      st.pad.material.opacity = 0.42 + Math.sin(t * 2 + st.x) * 0.14;
    }
  }
}
