/* Besturing en toestand van één voertuig: deuren, motorkap, kofferbak, spiegels,
 * verlichting, richtingaanwijzers, schade per onderdeel en interieur.
 * Werkt uitsluitend op de standaard `parts` die de VehicleLibrary aanlevert. */
import {VehicleInventory, defaultVehicleItems} from './inventory.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function animEntry(id, node, axis, openAngle) {
  return {id, node, axis, openAngle, angle: 0, target: 0, state: 'closed', autoCloseT: 0};
}

export class VehicleControls {
  constructor(v, def) {
    this.v = v;
    this.def = def;
    this.damage = {front: 0, rear: 0, left: 0, right: 0, engine: 0, wheels: 0, glass: 0};
    this.lightsOn = false;
    this.indicator = null;
    this.hazard = false;
    this.indicatorT = 0;
    this.blinkPhase = false;
    this.blinkTick = 0;
    this.mirrorsFolded = false;
    this.inventory = new VehicleInventory({capacityL: def?.inventoryL || 40, items: defaultVehicleItems(def || {style: 'hatch'})});
    this.plate = v.plate || '—';
    this._bind(v.group?.userData?.parts);
  }

  _bind(parts) {
    this.parts = parts || {};
    const doors = [];
    for (const d of this.parts.doors || []) doors.push(animEntry(d.id, d.node, 'y', d.openAngle ?? 1.1));
    if (!doors.length && this.parts.doorNodes) {
      for (const [id, node] of Object.entries(this.parts.doorNodes)) doors.push(animEntry(id, node, 'y', node.userData?.openAngle ?? (id.endsWith('L') ? 1.1 : -1.1)));
    }
    this.doors = doors;
    this.hood = this.parts.hood ? animEntry('hood', this.parts.hood.node, 'x', this.parts.hood.openAngle ?? -.95) : null;
    this.trunk = this.parts.trunk ? animEntry('trunk', this.parts.trunk.node, 'x', this.parts.trunk.openAngle ?? 1.0) : null;
    this.mirrors = (this.parts.mirrors || []).map(m => ({...m, angle: 0, target: 0}));
  }

  door(id) { return this.doors.find(d => d.id === id) || null; }

  openDoor(id, {autoClose = 0} = {}) {
    const d = this.door(id); if (!d) return false;
    d.target = d.openAngle; d.state = 'opening'; d.autoCloseT = autoClose;
    return true;
  }
  closeDoor(id) {
    const d = this.door(id); if (!d) return false;
    d.target = 0; d.state = 'closing'; d.autoCloseT = 0;
    return true;
  }
  toggleDoor(id) {
    const d = this.door(id); if (!d) return false;
    return (d.state === 'open' || d.state === 'opening') ? this.closeDoor(id) : this.openDoor(id);
  }
  get driverDoor() { return this.doors.find(d => d.id === 'door_FL') || this.doors[0] || null; }
  get passengerDoor() { return this.doors.find(d => d.id === 'door_FR') || null; }

  toggleHood() {
    if (!this.hood) return false;
    this.hood.target = this.hood.target ? 0 : this.hood.openAngle;
    this.hood.state = this.hood.target ? 'opening' : 'closing';
    return true;
  }
  toggleTrunk() {
    if (!this.trunk) return false;
    this.trunk.target = this.trunk.target ? 0 : this.trunk.openAngle;
    this.trunk.state = this.trunk.target ? 'opening' : 'closing';
    return true;
  }
  toggleMirrors() {
    this.mirrorsFolded = !this.mirrorsFolded;
    for (const m of this.mirrors) m.target = this.mirrorsFolded ? (m.foldAngle || (m.side > 0 ? 1.15 : -1.15)) : 0;
    return this.mirrorsFolded;
  }
  setLights(on = !this.lightsOn) {
    this.lightsOn = !!on;
    this._applyLights();
    return this.lightsOn;
  }
  setIndicator(side) {
    if (side === null) this.indicator = null;
    else this.indicator = this.indicator === side ? null : side;
    this.indicatorT = 0;
    this._applyIndicators(true);
    return this.indicator;
  }
  toggleHazard() {
    this.hazard = !this.hazard;
    this._applyIndicators(true);
    return this.hazard;
  }

  _applyLights() {
    const p = this.parts;
    if (p.headMat) p.headMat.emissiveIntensity = this.lightsOn ? 3.2 : .25;
    if (p.tailMat) p.tailMat.emissiveIntensity = this.lightsOn ? .8 : .35;
    for (const m of p.drlMats || []) m.emissiveIntensity = this.lightsOn ? 1.4 : .65;
  }
  _applyIndicators(force = false) {
    const p = this.parts, t = this.blinkPhase;
    for (const [side, key] of [[-1, 'L'], [1, 'R']]) {
      const on = (this.hazard || this.indicator === (side < 0 ? 'left' : 'right')) && t;
      for (const m of (p.indicatorMats?.[key] || [])) m.emissiveIntensity = on ? 4.0 : .22;
    }
    if (force) this._applyReverse();
  }
  _applyReverse() {
    const on = this.v.speed < -.2 && !this.v.wrecked;
    for (const m of this.parts.reverseMats || []) m.emissiveIntensity = on ? 1.1 : .08;
  }

  impact(zone, amount) {
    if (!(amount > 0)) return;
    const key = ['front', 'rear', 'left', 'right', 'engine', 'wheels', 'glass'].includes(zone) ? zone : 'front';
    this.damage[key] = clamp(this.damage[key] + amount, 0, 100);
    if (key === 'front') { this.damage.engine = clamp(this.damage.engine + amount * .45, 0, 100); this.damage.glass = clamp(this.damage.glass + amount * .16, 0, 100); }
    if (key === 'rear') { this.damage.glass = clamp(this.damage.glass + amount * .1, 0, 100); }
    if (key === 'left' || key === 'right') { this.damage.wheels = clamp(this.damage.wheels + amount * .18, 0, 100); }
    this._applyDamageVisuals();
  }

  _applyDamageVisuals() {
    const p = this.parts;
    // wielen scheef bij zware schade
    for (const w of p.wheels || []) {
      if (!w.pivot) continue;
      const wobble = clamp((this.damage.wheels - 45) / 55, 0, 1) * .10;
      w.pivot.rotation.z = (w.side || 1) * wobble;
    }
    // gedeukte motorkap/klep blijft iets open
    if (this.hood && this.damage.front > 72 && this.hood.target === 0) this.hood.target = Math.min(.12, this.hood.openAngle * .12);
    if (this.trunk && this.damage.rear > 78 && this.trunk.target === 0) this.trunk.target = Math.min(.10, this.trunk.openAngle * .10);
    // lak doffer bij zware schade (alleen de eigen lakmaterialen)
    const char = clamp((this.v.health ?? 100) < 30 ? (30 - (this.v.health ?? 0)) / 40 : 0, 0, 1);
    for (const m of p.paintMaterials || []) {
      if (!m.userData || !m.userData.baseColor) continue;
      m.color.setHex(m.userData.baseColor).multiplyScalar(1 - char * .45);
    }
  }

  wreck() {
    this.lightsOn = false; this.hazard = true;
    if (this.parts.headMat) this.parts.headMat.emissiveIntensity = 0;
    for (const m of this.parts.headlightMats || []) m.emissiveIntensity = 0;
    for (const m of this.parts.paintMaterials || []) {
      if (m.userData?.baseColor) m.color.setHex(0x24252a);
    }
    if (this.hood) { this.hood.target = this.hood.openAngle * .7; this.hood.state = 'opening'; }
    if (this.trunk) { this.trunk.target = this.trunk.openAngle * .55; this.trunk.state = 'opening'; }
    for (const d of this.doors) if (Math.random() < .3) { d.target = d.openAngle * .6; d.state = 'opening'; }
  }
  repair() {
    for (const k of Object.keys(this.damage)) this.damage[k] = 0;
    for (const d of this.doors) { d.target = 0; d.state = 'closing'; }
    if (this.hood) { this.hood.target = 0; this.hood.state = 'closing'; }
    if (this.trunk) { this.trunk.target = 0; this.trunk.state = 'closing'; }
    this.hazard = false; this.indicator = null; this.lightsOn = false;
    for (const m of this.parts.paintMaterials || []) if (m.userData?.baseColor) m.color.setHex(m.userData.baseColor);
    this._applyLights(); this._applyIndicators(true);
  }

  update(dt) {
    for (const d of this.doors) this._stepAnim(d, dt, .42);
    if (this.hood) this._stepAnim(this.hood, dt, .55);
    if (this.trunk) this._stepAnim(this.trunk, dt, .62);
    for (const m of this.mirrors) {
      m.angle = lerp(m.angle, m.target, clamp(dt * 8, 0, 1));
      if (m.node) m.node.rotation.y = m.angle;
    }
    if (this.indicatorT > 0) {
      this.indicatorT -= dt;
      if (this.indicatorT <= 0 && !this.hazard) this.indicator = null;
    }
    this.blinkTick -= dt;
    if (this.blinkTick <= 0) {
      this.blinkTick = .38;
      this.blinkPhase = !this.blinkPhase;
      this._applyIndicators();
    }
    this._applyReverse();
    // stuurwiel volgt de besturing
    const sw = this.parts.steeringWheel;
    if (sw) sw.rotation.z = -(this.v.steerVis || 0) * .55;
    // motorkap trilt bij stationair draaien en schade
    if (this.hood) {
      const vib = (this.damage.engine > 55 ? .005 : 0) * Math.sin(performance.now() * .02);
      this.hood.node.rotation.x = this.hood.angle + vib;
    }
  }

  _stepAnim(a, dt, speed) {
    if (!a.node) return;
    const target = a.target;
    if (Math.abs(a.angle - target) < .005) {
      a.angle = target;
      if (target === 0) a.state = 'closed'; else a.state = 'open';
      if (a.autoCloseT > 0) a.autoCloseT = 0;
    } else {
      a.angle = lerp(a.angle, target, clamp(dt * speed * 2.2, 0, 1));
    }
    if (a.autoCloseT > 0) {
      a.autoCloseT -= dt;
      if (a.autoCloseT <= 0) { a.target = 0; a.state = 'closing'; }
    }
    if (a.axis === 'x') a.node.rotation.x = a.angle;
    else a.node.rotation.y = a.angle;
  }

  state() {
    return {
      lightsOn: this.lightsOn, indicator: this.indicator, hazard: this.hazard, mirrorsFolded: this.mirrorsFolded,
      doors: Object.fromEntries(this.doors.map(d => [d.id, {state: d.state, angle: +d.angle.toFixed(3)}])),
      hood: this.hood ? {state: this.hood.state, angle: +this.hood.angle.toFixed(3)} : null,
      trunk: this.trunk ? {state: this.trunk.state, angle: +this.trunk.angle.toFixed(3)} : null,
      damage: {...this.damage}, inventory: this.inventory.snapshot(),
    };
  }
}

export function createVehicleControls(v, def) { return new VehicleControls(v, def); }
