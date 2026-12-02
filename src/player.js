// ---------------------------------------------------------------------------
// Player — the diver: procedural model, swim physics, oxygen & hull.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { OCEAN, ZONES, zoneAtDepth, zoneAtSite, MAX_DEPTH_LIMIT } from './config.js';
import { makeGlowSprite, getGlowTexture } from './world.js';

export class Player {
  constructor(scene, camera, sound) {
    this.scene = scene;
    this.camera = camera;
    this.sound = sound;

    this.pos = new THREE.Vector3(0, 0.9, 4);
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI; // face the boat initially
    this.pitch = -0.12;
    this.roll = 0;

    this.oxygen = 45;
    this.maxOxygen = 45;
    this.hull = 100;
    this.carried = [];        // { rarity, zone }
    this.bagSize = 3;
    this.speed = 7.2;
    this.lightRadius = 13;
    this.suit = 0;
    this.staminaLevel = 0;

    this.cameraMode = 'third';
    this.cameraDist = 8.2;
    this.sprinting = false;
    this.swimming = false;
    this.lastBubble = 0;
    this.hurtFlash = 0;
    this.stamina = 1;

    this.input = {
      forward: false, back: false, left: false, right: false,
      up: false, down: false, sprint: false,
      joyX: 0, joyY: 0, touchUp: false, touchDown: false,
    };

    this._buildModel();
    this._buildLights();

    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
  }

  _buildModel() {
    const g = new THREE.Group();
    const suitMat = new THREE.MeshLambertMaterial({ color: 0xf0712f });
    const suitDark = new THREE.MeshLambertMaterial({ color: 0xc24e1c });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xffd0a6 });
    const glassMat = new THREE.MeshLambertMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.75, emissive: 0x2a7f96, emissiveIntensity: 0.6 });

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), suitMat);
    torso.scale.set(1, 1.35, 0.82);
    g.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), skinMat);
    head.position.y = 0.72; g.add(head);

    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10, 0, Math.PI, 0, Math.PI * 0.6), glassMat);
    mask.position.set(0, 0.74, 0.16); mask.rotation.x = -0.5; g.add(mask);
    const maskRim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 6, 18), suitDark);
    maskRim.position.set(0, 0.76, 0.2); maskRim.rotation.x = 1.05; g.add(maskRim);

    // air tank
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.72, 10), new THREE.MeshLambertMaterial({ color: 0xd9e3e8, metalness: 0.4, roughness: 0.4 }));
    tank.position.set(0, 0.3, -0.42); tank.rotation.x = 0.12; g.add(tank);
    const tankTop = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffc93c }));
    tankTop.position.set(0, 0.68, -0.46); g.add(tankTop);

    // arms & legs with pivots
    const limb = (x, y, z, mat, len, r) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), mat);
      mesh.position.y = -len / 2 - r;
      pivot.add(mesh);
      g.add(pivot);
      return pivot;
    };
    this.armL = limb(-0.5, 0.32, 0, suitMat, 0.36, 0.11);
    this.armR = limb(0.5, 0.32, 0, suitMat, 0.36, 0.11);
    this.legL = limb(-0.17, -0.45, 0, suitDark, 0.5, 0.13);
    this.legR = limb(0.17, -0.45, 0, suitDark, 0.5, 0.13);

    // fins on feet
    for (const leg of [this.legL, this.legR]) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.5, 4), new THREE.MeshLambertMaterial({ color: 0xffb14e }));
      fin.rotation.x = Math.PI / 2;
      fin.position.set(0, -0.95, 0.18);
      fin.scale.set(1.4, 1, 0.35);
      leg.add(fin);
    }

    g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    this.group = g;
    this.scene.add(g);

    // surface ring (shows interact radius on water)
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.75, 28),
      new THREE.MeshBasicMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(this.pos).y = 0.05;
    this.surfaceRing = ring;
    this.scene.add(ring);
  }

  _buildLights() {
    this.lamp = new THREE.SpotLight(0xd8fbff, 45, this.lightRadius * 4, Math.PI / 4.2, 0.55, 1.2);
    this.lamp.position.set(0, 0.4, 0.2);
    this.lampTarget = new THREE.Object3D();
    this.lampTarget.position.set(0, 0, -6);
    this.scene.add(this.lampTarget);
    this.group.add(this.lamp);
    this.lamp.target = this.lampTarget;

    this.glowSprite = makeGlowSprite(0xbfefff, 3.2, 0.0);
    this.glowSprite.position.set(0, 0.2, 0.3);
    this.group.add(this.glowSprite);

    this.bubbleTex = getGlowTexture();
  }

  setStats({ speed, bagSize, lightRadius, suit, oxygenMax, staminaLevel }) {
    this.speed = speed;
    this.bagSize = bagSize;
    this.lightRadius = lightRadius;
    this.suit = suit;
    if (staminaLevel !== undefined) this.staminaLevel = staminaLevel;
    if (oxygenMax !== undefined) {
      const wasFull = this.oxygen >= this.maxOxygen - 0.5;
      this.maxOxygen = oxygenMax;
      if (wasFull) this.oxygen = oxygenMax;
      this.oxygen = Math.min(this.oxygen, this.maxOxygen);
    }
  }

  // which biome cell the diver is in (falls back to the open-water hub zone)
  get zone() { return zoneAtSite(this.pos.x, this.pos.z, this.pos.y) || ZONES[0]; }
  get inSite() { return !!zoneAtSite(this.pos.x, this.pos.z, this.pos.y); }
  get depth() { return Math.max(0, -this.pos.y); }
  get inWater() { return !this.onLand && this.pos.y < 0.55; }

  // The suit is rated to a working depth, and the reef floors sit just above
  // each rating so every site is divable at its intended tier:
  // Shallows 8.5 m · Twilight 11.5 · Kelp 14.5 · Abyss 17.5 · Vault 21.
  get depthLimit() {
    return 12 + Math.min(4, this.suit) * 5; // 12 / 17 / 22 / 27 / 32 m
  }

  // Past the rating the water squeezes: the deeper you go over, the faster the
  // hull bites down. You can always pop back to the surface to recover.
  get pressureExcess() { return Math.max(0, this.depth - this.depthLimit); }
  get overPressure() { return this.pressureExcess > 2; }

  get bagFull() { return this.carried.length >= this.bagSize; }

  damage(amount) {
    this.hull = Math.max(0, this.hull - amount);
    this.hurtFlash = 1;
  }

  knockback(from, force = 9) {
    const dir = new THREE.Vector3().subVectors(this.pos, from);
    dir.y = Math.abs(dir.y) * 0.4 + 0.6;
    dir.normalize().multiplyScalar(force);
    this.vel.add(dir);
  }

  // returns null | 'washed'
  update(dt, now, paused) {
    const inp = this.input;
    const moving = !paused;

    // camera-relative movement basis
    const fwd = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    if (!this.inWater) fwd.y = 0;
    fwd.normalize();
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));

    const wish = new THREE.Vector3();
    if (moving) {
      if (inp.forward) wish.add(fwd);
      if (inp.back) wish.sub(fwd);
      if (inp.right) wish.add(right);
      if (inp.left) wish.sub(right);
      if (inp.joyX || inp.joyY) {
        wish.addScaledVector(right, inp.joyX);
        const jf = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
        wish.addScaledVector(jf, inp.joyY);
      }
      if (inp.up || inp.touchUp) wish.y += 1;
      if (inp.down || inp.touchDown) wish.y -= 1;
    }

    const horiz = Math.hypot(wish.x, wish.z);
    if (horiz > 1) { wish.x /= horiz; wish.z /= horiz; }
    if (wish.lengthSq() > 1) wish.normalize();

    this.sprinting = inp.sprint && this.inWater && wish.lengthSq() > 0.1;
    const speed = this.speed * (this.sprinting ? 1.55 : 1) * (this.inWater ? 1 : 0.55);

    const target = wish.multiplyScalar(speed);
    const accel = this.inWater ? 5.2 : 9;
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, target.x, Math.min(1, dt * accel));
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, target.z, Math.min(1, dt * accel));
    if (this.inWater) {
      this.vel.y = THREE.MathUtils.lerp(this.vel.y, target.y, Math.min(1, dt * 4.2));
      if (!moving) this.vel.y += Math.sin(now * 1.2) * dt * 0.06; // gentle bob
    } else {
      this.vel.y = THREE.MathUtils.lerp(this.vel.y, target.y, Math.min(1, dt * 9));
    }

    this.pos.addScaledVector(this.vel, dt);

    // --- constraints ---
    const r = Math.hypot(this.pos.x, this.pos.z);
    const maxR = OCEAN.radius - 3;
    if (r > maxR) {
      const s = maxR / r;
      this.pos.x *= s; this.pos.z *= s;
      this.vel.x *= 0.2; this.vel.z *= 0.2;
    }
    // island ground: walk on the plateau / pier, otherwise swim
    this.onLand = false;
    const rad = Math.hypot(this.pos.x, this.pos.z);
    const onPier = Math.abs(this.pos.x) < 2 && this.pos.z < -20 && this.pos.z > -33.5;
    if ((rad < OCEAN.baseRadius || onPier) && this.pos.y < OCEAN.baseDeckY + 1.2) {
      if (this.pos.y < OCEAN.baseDeckY) {
        this.pos.y = OCEAN.baseDeckY;
        this.vel.y = Math.max(0, this.vel.y);
      }
      this.onLand = true;
      // no walking off into thin air: step up onto the deck from the water
      if (this.pos.y > OCEAN.baseDeckY + 0.02 && this.pos.y < OCEAN.baseDeckY + 0.6) this.vel.y *= 0.5;
    } else if (this.pos.y > 0.9) {
      this.pos.y = 0.9; this.vel.y = Math.min(0, this.vel.y);
    }
    const floor = OCEAN.seabedY + 2.4;
    if (this.pos.y < floor) { this.pos.y = floor; this.vel.y = Math.max(0, this.vel.y); }
    if (this.pos.y < MAX_DEPTH_LIMIT + 2) { this.pos.y = MAX_DEPTH_LIMIT + 2; this.vel.y = Math.max(0, this.vel.y); }

    this.swimming = this.inWater && this.vel.lengthSq() > 1.2;

    // --- oxygen ---
    let washed = null;
    if (this.inWater && !paused) {
      const zone = this.zone;
      const drain = (1 + zone.pressure * 0.14) * (this.sprinting ? 1.3 : 1) + (this.depth > 480 ? 0.3 : 0);
      this.oxygen = Math.max(0, this.oxygen - dt * drain);
      if (this.oxygen <= 0) this.damage(dt * 9);
    } else {
      this.oxygen = Math.min(this.maxOxygen, this.oxygen + dt * (this.pos.y > -0.4 ? 16 : 6));
      this.hull = Math.min(100, this.hull + dt * 4);
    }

    // pressure damage — scales with how far past the suit rating you dive
    if (this.overPressure && !paused) this.damage(dt * (3 + this.pressureExcess * 2));

    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.2);

    if (this.hull <= 0) washed = 'washed';

    // --- visuals ---
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw + Math.PI;

    // tilt toward movement direction
    const localVel = this.vel.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -(this.yaw + Math.PI));
    const tPitch = THREE.MathUtils.clamp(-localVel.z * 0.055, -0.9, 0.9);
    const tRoll = THREE.MathUtils.clamp(-localVel.x * 0.05, -0.7, 0.7);
    this.group.rotation.x = THREE.MathUtils.lerp(this.group.rotation.x, tPitch, Math.min(1, dt * 4));
    this.group.rotation.z = THREE.MathUtils.lerp(this.group.rotation.z, tRoll, Math.min(1, dt * 4));

    // paddling
    const t = now;
    const paddle = this.swimming ? Math.sin(t * 9) * 0.9 : Math.sin(t * 2.2) * 0.18;
    this.armL.rotation.x = paddle;
    this.armR.rotation.x = -paddle;
    this.legL.rotation.x = -paddle * 0.7;
    this.legR.rotation.x = paddle * 0.7;

    // lamp glow by depth
    const depthT = THREE.MathUtils.clamp(-this.pos.y / 22, 0, 1);
    this.lamp.intensity = 15 + depthT * 50 + this.lightRadius * 1.6;
    this.lamp.angle = Math.PI / (4.6 - depthT * 0.8);
    this.lamp.distance = this.lightRadius * 5;
    this.glowSprite.material.opacity = 0.06 + depthT * 0.42;
    this.glowSprite.scale.setScalar(2.4 + this.lightRadius * 0.12);

    // surface ring
    this.surfaceRing.position.set(this.pos.x, 0.05, this.pos.z);
    this.surfaceRing.material.opacity = this.pos.y > -6 ? 0.3 : 0;
    this.surfaceRing.visible = this.pos.y > -6 && !this.inSite;

    // bubbles
    if (this.inWater && now - this.lastBubble > (this.sprinting ? 0.28 : 0.55)) {
      this.lastBubble = now;
      if (this.onBubble) this.onBubble(new THREE.Vector3(this.pos.x, this.pos.y + 0.6, this.pos.z));
    }

    // camera
    this._updateCamera(dt);

    return washed;
  }

  _updateCamera(dt) {
    const cam = this.camera;
    if (this.cameraMode === 'first') {
      cam.position.set(this.pos.x, this.pos.y + 0.62, this.pos.z);
      const dir = new THREE.Vector3(
        Math.sin(this.yaw) * Math.cos(this.pitch),
        Math.sin(this.pitch),
        Math.cos(this.yaw) * Math.cos(this.pitch)
      );
      cam.lookAt(this.pos.x + dir.x * 10, this.pos.y + 0.62 + dir.y * 10, this.pos.z + dir.z * 10);
      if (this.group) this.group.visible = false;
      return;
    }
    this.group.visible = true;
    const pivotY = this.pos.y + 1.2;
    const dist = this.cameraDist;
    const cp = Math.cos(this.pitch);
    let tx = this.pos.x - Math.sin(this.yaw) * cp * dist;
    let ty = pivotY - Math.sin(this.pitch) * dist + 1.3;
    let tz = this.pos.z - Math.cos(this.yaw) * cp * dist;
    // keep camera out of the seabed
    const minY = OCEAN.seabedY + 3;
    const aboveWater = this.pos.y > -0.6;
    if (ty < minY) ty = minY;
    if (aboveWater && ty < this.pos.y + 0.3) ty = Math.min(this.pos.y + 2.6, 2.6);
    if (!aboveWater && ty > 0.2) ty = 0.2;

    const k = Math.min(1, dt * 10);
    cam.position.lerp(new THREE.Vector3(tx, ty, tz), k);
    cam.lookAt(this.pos.x, pivotY + (this.pitch < -0.4 ? -0.4 : 0.5), this.pos.z);
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0024;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0022, -1.25, 0.95);
  }

  teleportToBoat() {
    this.pos.set(-5, OCEAN.baseDeckY + 0.5, -12);
    this.vel.set(0, 0, 0);
    this.oxygen = this.maxOxygen;
    this.hull = 100;
    this.carried = [];
  }
}
