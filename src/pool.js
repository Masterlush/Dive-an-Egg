// ---------------------------------------------------------------------------
// Current Pool — the dive-treadmill (upgradable tiers 1-10).
// A stationary walled swim-pool in the hub with a current pushing +X.
// Swim against it to train STAMINA. Higher tiers train faster.
// Also builds the map's dock walkways + diving-bell trails that lead out to
// each ocean biome site.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { POOL, ZONE_ANGLES, ZONES, poolTier } from './config.js';
import { getGlowTexture } from './world.js';

const DECK_Y = 1.06; // island deck surface height

// floating name plate used over each reef site
function sitePlate(zone) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const hex = '#' + zone.color.toString(16).padStart(6, '0');
  ctx.fillStyle = 'rgba(4,20,34,0.9)';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = hex; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 504, 120);
  ctx.textAlign = 'center';
  ctx.fillStyle = hex;
  ctx.font = 'bold 40px Trebuchet MS, sans-serif';
  ctx.fillText(zone.name.toUpperCase(), 256, 58);
  ctx.fillStyle = '#cfe9f5';
  ctx.font = 'bold 22px Trebuchet MS, sans-serif';
  ctx.fillText(zone.staminaReq ? `STAMINA ${zone.staminaReq} REQUIRED` : 'OPEN TO DIVERS', 256, 96);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
  sp.scale.set(7.2, 1.8, 1);
  return sp;
}
const WATER_LINE = DECK_Y - 0.14; // pool water sits just below the deck

export class CurrentPool {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.time = 0;
    this.streaks = [];
    this.jets = [];
    this.flowActive = false;
    this.tier = 1;
    this._buildDock();
    this._buildPool(1);
    this._buildTrails();
  }

  // ---------------------------------------------------------------- dock
  _buildDock() {
    const wood = new THREE.MeshLambertMaterial({ color: 0x9a6a3c });
    const woodDark = new THREE.MeshLambertMaterial({ color: 0x6f4726 });
    const g = this.group;

    const deck = (w, d, x, z, rot = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.34, d), wood);
      m.position.set(x, DECK_Y - 0.17, z);
      m.rotation.y = rot;
      g.add(m);
      // plank lines
      const line = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.02, d * 0.98), woodDark);
      line.position.set(x, DECK_Y + 0.005, z);
      line.rotation.y = rot;
      line.material = new THREE.MeshLambertMaterial({ color: 0x8a5d33, transparent: true, opacity: 0.35 });
      g.add(line);
    };

    // a short pier from the island beach out over the water (dive-off point)
    const pierLen = 12;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.34, pierLen), wood);
    pier.position.set(0, DECK_Y - 0.17, -(21 + pierLen / 2 - 1));
    g.add(pier);
    for (const sx of [-1.5, 1.5]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, pierLen), woodDark);
      line.position.set(sx, DECK_Y + 0.01, pier.position.z);
      g.add(line);
    }
    const piling = new THREE.CylinderGeometry(0.18, 0.22, 6, 6);
    for (const [x, z] of [[0, -26], [0, -33], [-1.4, -29], [1.4, -29]]) {
      const p = new THREE.Mesh(piling, woodDark);
      p.position.set(x, DECK_Y - 2.6, z);
      g.add(p);
    }
    // glowing edge strips along the pier
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x7dffcf, transparent: true, opacity: 0.55 });
    for (const sx of [-1.6, 1.6]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, pierLen), stripMat);
      strip.position.set(sx, DECK_Y + 0.02, pier.position.z);
      g.add(strip);
    }
    this.dockStrips = g.children.filter((c) => c.material === stripMat);
  }

  // ---------------------------------------------------------------- pool
  _buildPool(tier) {
    if (this.poolGroup) {
      this.group.remove(this.poolGroup);
      this.poolGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
    const def = poolTier(tier);
    this.tier = tier;
    this.jets = [];
    this.streaks = [];

    const grp = new THREE.Group();
    this.group.add(grp);
    this.poolGroup = grp;

    const c = new THREE.Vector3(POOL.center.x, POOL.center.y, POOL.center.z);
    const stone = new THREE.MeshLambertMaterial({ color: 0x5d7482, flatShading: true });
    const stoneDark = new THREE.MeshLambertMaterial({ color: 0x3d4e5c });
    const trimMat = new THREE.MeshBasicMaterial({ color: def.trim, transparent: true, opacity: 0.85 });

    const add = (mesh, x, y, z) => {
      mesh.position.set(c.x + x, c.y + y, c.z + z);
      grp.add(mesh);
      return mesh;
    };

    // sunken basin: floor a little below the deck, tiled walls, bright water
    add(new THREE.Mesh(new THREE.BoxGeometry(POOL.halfX * 2, 0.5, POOL.halfZ * 2), stoneDark), 0, POOL.floorY - 0.3, 0);
    const waterMat = new THREE.MeshLambertMaterial({
      color: 0x29b6d6, transparent: true, opacity: 0.5, emissive: 0x0d6a80, emissiveIntensity: 0.5,
    });
    add(new THREE.Mesh(new THREE.BoxGeometry(POOL.halfX * 2 - 0.3, 0.1, POOL.halfZ * 2 - 0.3), waterMat), 0, WATER_LINE, 0);
    // tiled inner walls
    for (const s2 of [-1, 1]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(POOL.halfX * 2, 1.4, 0.3), stone), 0, WATER_LINE - 0.7, s2 * POOL.halfZ);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.4, POOL.halfZ * 2), stone), s2 * POOL.halfX, WATER_LINE - 0.7, 0);
    }

    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.BoxGeometry(POOL.halfX * 2, 0.55, 0.6), stone), 0, POOL.wallTop - 0.4, s * POOL.halfZ);
      add(new THREE.Mesh(new THREE.BoxGeometry(POOL.halfX * 2, 0.1, 0.16), trimMat), 0, POOL.wallTop - 0.1, s * (POOL.halfZ - 0.18));
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.9, POOL.halfZ * 2), stone), -POOL.halfX, 0.35, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, POOL.halfZ * 2), trimMat), -POOL.halfX + 0.35, 0.9, 0);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.1, 6), stoneDark), sx * POOL.halfX, POOL.wallTop + 0.6, sz * POOL.halfZ);
        add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: def.trim })), sx * POOL.halfX, POOL.wallTop + 1.8, sz * POOL.halfZ);
      }
    }

    // jets scale with the tier
    for (let i = 0; i < def.jets; i++) {
      const z = -POOL.halfZ + 0.9 + i * ((POOL.halfZ * 2 - 1.8) / Math.max(1, def.jets - 1));
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.1, 6, 14),
        new THREE.MeshBasicMaterial({ color: def.trim, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      ring.position.set(c.x - POOL.halfX + 0.1, WATER_LINE - 0.55, c.z + z);
      ring.rotation.y = Math.PI / 2;
      grp.add(ring);
      this.jets.push(ring);
    }

    // flow streaks
    const streakTex = getGlowTexture();
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: streakTex, color: 0xc8fbff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      s.scale.set(1.6 + Math.random() * 1.2, 0.28, 1);
      s.position.set(
        c.x + (Math.random() - 0.5) * POOL.halfX * 1.8,
        WATER_LINE + 0.04,
        c.z + (Math.random() - 0.5) * (POOL.halfZ * 2 - 1)
      );
      grp.add(s);
      this.streaks.push({ sprite: s, speed: 3.4 + Math.random() * 2.6 });
    }

    // sign (regenerated per tier so the tier + rate show)
    const sign = this._makeSign(def);
    sign.position.set(c.x, c.y + 5.2, c.z - POOL.halfZ - 2.4);
    grp.add(sign);

    const entryGlow = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 1.7, 24),
      new THREE.MeshBasicMaterial({ color: 0x7dffcf, transparent: true, opacity: 0.3, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    entryGlow.rotation.x = -Math.PI / 2;
    entryGlow.position.set(c.x + POOL.halfX + 1.6, DECK_Y + 0.04, c.z);
    this.entryGlow = entryGlow;
    grp.add(entryGlow);
  }

  _makeSign(def) {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(4, 24, 40, 0.94)';
    ctx.fillRect(0, 0, 640, 128);
    const trimHex = '#' + def.trim.toString(16).padStart(6, '0');
    ctx.strokeStyle = trimHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 630, 118);
    ctx.fillStyle = trimHex;
    ctx.font = 'bold 42px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CURRENT POOL', 320, 54);
    ctx.fillStyle = '#ffd76a';
    ctx.font = 'bold 21px Trebuchet MS, sans-serif';
    ctx.fillText(`Tier ${def.tier} · ${def.name} · stamina ×${def.rate}`, 320, 84);
    ctx.fillStyle = '#a9d8e8';
    ctx.font = 'bold 17px Trebuchet MS, sans-serif';
    ctx.fillText('swim against the current to train', 320, 110);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, fog: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.3), mat);
    sign.userData.billboard = true;
    return sign;
  }

  setTier(tier) {
    if (tier === this.tier) return;
    this._buildPool(tier);
  }

  // ---------------------------------------------------------------- biome trails
  _buildTrails() {
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5d33 });
    const g = this.group;
    ZONES.forEach((zone, zi) => {
      const angle = ZONE_ANGLES[zi];
      const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const startR = 21.5;   // island shoreline
      const endR = 26.3;     // just short of the reef rim
      const len = endR - startR;
      const mid = dir.clone().multiplyScalar((startR + endR) / 2);
      const walk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, len), wood);
      walk.position.set(mid.x, DECK_Y - 0.16, mid.z);
      walk.rotation.y = -angle + Math.PI / 2;
      g.add(walk);

      // rope rails
      for (const side of [-1, 1]) {
        const off = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(1.0 * side);
        const rope = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, len, 4),
          new THREE.MeshLambertMaterial({ color: 0x4f3a24 })
        );
        rope.position.set(mid.x + off.x, DECK_Y + 0.55, mid.z + off.z);
        rope.rotation.set(Math.PI / 2, 0, -angle + Math.PI / 2);
        g.add(rope);
        // rail posts
        for (let d = 0; d <= len; d += 5.5) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.1, 5), new THREE.MeshLambertMaterial({ color: 0x6f4726 }));
          const px = mid.x + dir.x * (d - len / 2) + off.x;
          const pz = mid.z + dir.z * (d - len / 2) + off.z;
          post.position.set(px, DECK_Y + 0.1, pz);
          g.add(post);
        }
      }

      // gate posts at the biome entrance, colored by the zone
      const zoneCol = new THREE.Color(zone.color);
      const gateMat = new THREE.MeshBasicMaterial({ color: zoneCol });
      for (const side of [-1, 1]) {
        const off = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(1.35 * side);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 3.2, 6), gateMat);
        post.position.set(mid.x + dir.x * (len / 2) + off.x, DECK_Y + 1.5, mid.z + dir.z * (len / 2) + off.z);
        g.add(post);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshBasicMaterial({ color: zoneCol }));
        lamp.position.copy(post.position).y += 1.85;
        g.add(lamp);
      }

      // floating zone marker: a glowing totem + banner above the gate
      const marker = new THREE.Group();
      marker.position.set(mid.x + dir.x * (len / 2 + 1.4), 4.2, mid.z + dir.z * (len / 2 + 1.4));
      const totem = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.0, 0),
        new THREE.MeshStandardMaterial({ color: zoneCol, emissive: zoneCol, emissiveIntensity: 1.1, roughness: 0.4 })
      );
      marker.add(totem);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowTexture(), color: zoneCol, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      halo.scale.setScalar(7);
      marker.add(halo);
      g.add(marker);
      this.totems = this.totems || [];
      this.totems.push({ totem, marker, zone, baseY: 3.4 });

      // depth buoy where the trail ends — dive here
      const buoy = new THREE.Mesh(
        new THREE.SphereGeometry(1.9, 14, 10),
        new THREE.MeshStandardMaterial({ color: zoneCol, emissive: zoneCol, emissiveIntensity: 0.9, roughness: 0.5 })
      );
      buoy.position.set(dir.x * 30.2, 0.2, dir.z * 30.2);
      g.add(buoy);
      // dark trench mouth under the buoy
      const mouth = new THREE.Mesh(
        new THREE.CircleGeometry(7.5, 28),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(zone.fogColor).multiplyScalar(0.35), transparent: true, opacity: 0.75 })
      );
      mouth.rotation.x = -Math.PI / 2;
      mouth.position.set(dir.x * 30.2, 0.03, dir.z * 30.2);
      g.add(mouth);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(7.1, 7.9, 36),
        new THREE.MeshBasicMaterial({ color: zoneCol, transparent: true, opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(dir.x * 30.2, 0.05, dir.z * 30.2);
      g.add(ring);
      this.rings = this.rings || [];
      this.rings.push({ buoy, ring, mouth, zone });

      // floating biome name plate over the reef (reads from the base + aerial)
      const plate = sitePlate(zone);
      plate.position.set(dir.x * 30.2, 7.2, dir.z * 30.2);
      g.add(plate);
      this.plates = this.plates || [];
      this.plates.push({ sprite: plate, baseY: 7.2, zone });
    });
  }

  // ---------------------------------------------------------------- runtime
  isInside(pos) {
    const c = POOL.center;
    return (
      Math.abs(pos.x - c.x) < POOL.halfX &&
      Math.abs(pos.z - c.z) < POOL.halfZ &&
      pos.y < DECK_Y + 0.8 &&
      pos.y > POOL.floorY - 1
    );
  }

  isTraining(player, input) {
    if (!this.isInside(player.pos)) return false;
    const pushingForward = input.forward || Math.abs(input.joyY) > 0.2;
    if (!pushingForward) return false;
    const facingUpstream = Math.sin(player.yaw) < -0.2; // forward.x = sin(yaw)
    return facingUpstream;
  }

  constrain(player) {
    const c = POOL.center;
    const p = player.pos;
    const inX = Math.abs(p.x - c.x) < POOL.halfX + 0.4;
    const inZ = Math.abs(p.z - c.z) < POOL.halfZ + 0.4;
    if (!inX || !inZ) return;
    if (p.y > DECK_Y + 1 || p.y < POOL.floorY - 1) return;
    const wallZ = POOL.halfZ - 0.45;
    if (Math.abs(p.z - c.z) > wallZ) {
      p.z = c.z + Math.sign(p.z - c.z) * wallZ;
      player.vel.z = 0;
    }
    const minX = c.x - POOL.halfX + 0.45;
    if (p.x < minX) {
      p.x = minX;
      player.vel.x = Math.max(0, player.vel.x);
    }
    if (p.y < POOL.floorY + 1.0) {
      p.y = POOL.floorY + 1.0;
      player.vel.y = Math.max(0, player.vel.y);
    }
  }

  update(dt, player, input, camera) {
    this.time += dt;
    const t = this.time;

    const inside = this.isInside(player.pos);
    const training = this.isTraining(player, input);
    this.flowActive = inside || training;

    if (inside) {
      const factor = training ? 0.55 : 1;
      player.vel.x += POOL.current * dt * factor * 2.4;
    }

    const c = POOL.center;
    for (const st of this.streaks) {
      st.sprite.material.opacity = this.flowActive ? 0.5 : 0.12;
      st.sprite.position.x += st.speed * dt * (this.flowActive ? 1 : 0.35);
      if (st.sprite.position.x > c.x + POOL.halfX) {
        st.sprite.position.x = c.x - POOL.halfX;
        st.sprite.position.z = c.z + (Math.random() - 0.5) * (POOL.halfZ * 2 - 1);
      }
    }

    for (let i = 0; i < this.jets.length; i++) {
      const j = this.jets[i];
      j.material.opacity = (training ? 0.75 : 0.25) * (0.6 + Math.sin(t * 5 + i) * 0.4);
      j.scale.setScalar(1 + Math.sin(t * 4 + i * 1.7) * (training ? 0.35 : 0.12));
    }

    for (const child of this.poolGroup.children) {
      if (child.userData.billboard) child.quaternion.copy(camera.quaternion);
    }
    if (this.entryGlow) this.entryGlow.material.opacity = 0.22 + Math.sin(t * 2) * 0.1;

    // biome markers: bob + spin the totems, pulse the trench rings
    if (this.totems) {
      for (const m of this.totems) {
        if (m.marker) m.marker.position.y = m.baseY + Math.sin(t * 1.3 + m.zone.id) * 0.35;
        if (m.totem) m.totem.rotation.y = t * 0.7;
      }
    }
    if (this.plates) {
      for (const pl of this.plates) {
        pl.sprite.position.y = pl.baseY + Math.sin(t * 0.9 + pl.zone.id) * 0.25;
      }
    }
    if (this.rings) {
      for (const r of this.rings) {
        if (!r.ring) continue;
        r.ring.material.opacity = 0.35 + Math.sin(t * 2 + r.zone.id) * 0.18;
        r.buoy.position.y = 0.2 + Math.sin(t * 1.1 + r.zone.id) * 0.18;
      }
    }
  }
}
