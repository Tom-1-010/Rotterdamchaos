/* Kleine HUD-overlay voor de voertuiginventaris en schade per onderdeel.
 * Wordt alleen bij interactie (B) opgebouwd; geen invloed op de bestaande HUD. */
let panel = null;
let openFor = null;
let styled = false;

function injectStyle() {
  if (styled) return; styled = true;
  const s = document.createElement('style');
  s.textContent = `
#vehicle-inventory{position:fixed;right:18px;bottom:120px;width:320px;max-height:62vh;overflow:auto;z-index:40;
  background:rgba(14,18,24,.94);border:1px solid #3b4756;border-radius:8px;color:#e6ebf1;
  font:12px/1.35 system-ui,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.45);display:none}
#vehicle-inventory.on{display:block}
#vehicle-inventory header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #2c3642;background:#1b232d;border-radius:8px 8px 0 0}
#vehicle-inventory header b{font-size:13px;letter-spacing:.02em}
#vehicle-inventory header span{color:#8fa2b5;font-size:11px;margin-left:auto}
#vehicle-inventory .vi-body{padding:10px 12px}
#vehicle-inventory .vi-bar{height:7px;background:#26303b;border-radius:4px;overflow:hidden;margin:4px 0 10px}
#vehicle-inventory .vi-bar i{display:block;height:100%;background:linear-gradient(90deg,#3f8cff,#59d0b0)}
#vehicle-inventory h5{margin:10px 0 4px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#8fa2b5}
#vehicle-inventory .vi-item{display:flex;gap:8px;padding:3px 0;border-bottom:1px dashed #26303b}
#vehicle-inventory .vi-item em{margin-left:auto;color:#8fa2b5;font-style:normal}
#vehicle-inventory .vi-dmg{display:grid;grid-template-columns:86px 1fr 34px;gap:6px;align-items:center;font-size:11px}
#vehicle-inventory .vi-dmg i{height:5px;background:#26303b;border-radius:3px;overflow:hidden;display:block}
#vehicle-inventory .vi-dmg i b{display:block;height:100%;background:#e06045}
#vehicle-inventory footer{padding:7px 12px;color:#7f8f9f;font-size:10px;border-top:1px solid #2c3642}
`;
  document.head.append(s);
}

export function toggleVehicleInventory(v, {AudioSys, showSubtitle} = {}) {
  injectStyle();
  if (openFor === v && panel?.classList.contains('on')) { panel.classList.remove('on'); openFor = null; return false; }
  openFor = v;
  if (!panel) { panel = document.createElement('div'); panel.id = 'vehicle-inventory'; document.body.append(panel); }
  const c = v.controls;
  if (!c) return false;
  const inv = c.inventory;
  const pct = Math.round(inv.usedL / inv.capacityL * 100);
  const damageRows = Object.entries(c.damage).map(([k, val]) => `<div class="vi-dmg"><span>${({front: 'Voor', rear: 'Achter', left: 'Links', right: 'Rechts', engine: 'Motor', wheels: 'Wielen', glass: 'Ruiten'})[k] || k}</span><i><b style="width:${Math.round(val)}%"></b></i><span>${Math.round(val)}</span></div>`).join('');
  const rows = inv.list().map(i => `<div class="vi-item"><span>${i.name}</span><em>${i.quantity}×${i.weightL ? ` · ${i.weightL} L` : ''}</em></div>`).join('') || '<div class="vi-item">Leeg</div>';
  panel.innerHTML = `<header><b>${v.modelName || 'Voertuig'}</b><span>${v.plate || '—'}</span></header>
    <div class="vi-body">
      <div>Kofferbak: ${inv.usedL.toFixed(1)} / ${inv.capacityL} L (${pct}%)</div>
      <div class="vi-bar"><i style="width:${pct}%"></i></div>
      <h5>Inventaris</h5>${rows}
      <h5>Schade per onderdeel</h5>${damageRows}
    </div>
    <footer>B sluiten · O deur · K motorkap · L kofferbak · I licht · Z/X knipper</footer>`;
  panel.classList.add('on');
  AudioSys?.beep?.(720, .05, 'triangle', .07);
  if (showSubtitle) showSubtitle(`Kofferbak: ${inv.freeL.toFixed(0)} L vrij.`, 1100);
  return true;
}

export function vehicleInventoryVisible() { return !!panel?.classList.contains('on'); }
export function closeVehicleInventory() { if (panel) panel.classList.remove('on'); openFor = null; }
