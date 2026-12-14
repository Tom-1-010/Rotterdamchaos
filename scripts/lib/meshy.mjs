/* Minimale Meshy-API-client met hard creditplafond.
 * Sleutel: alleen via omgevingsvariabele MESHY_API_KEY (nooit in de repo).
 * Uitgaven worden gemeten als saldo-verschil (GET /openapi/v1/balance) t.o.v. de start van de run. */
const BASE = 'https://api.meshy.ai/openapi';

// Geschatte kosten per taak (credits); controleer in je dashboard. Bij twijfel gebruikt het plafond het saldoverschil.
export const COST = {'text-preview': 20, 'image-to-3d': 20, texture: 10};

export class MeshyClient {
  constructor({key = process.env.MESHY_API_KEY, cap = 300, fetchImpl = fetch, log = console.error} = {}) {
    if (!key) throw new Error('MESHY_API_KEY ontbreekt (zet als omgevingsvariabele, nooit in de repo)');
    this.key = key; this.cap = cap; this.fetch = fetchImpl; this.log = log; this.startBalance = null; this.balance = null;
  }
  async req(method, path, body) {
    const r = await this.fetch(BASE + path, {method, headers: {Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json'}, body: body ? JSON.stringify(body) : undefined});
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = {raw: text}; }
    if (!r.ok) throw new Error(`Meshy ${method} ${path} → ${r.status}: ${text.slice(0, 300)}`);
    return json;
  }
  async refreshBalance() {
    const b = await this.req('GET', '/v1/balance');
    this.balance = b.balance;
    if (this.startBalance == null) this.startBalance = b.balance;
    return b.balance;
  }
  get spent() { return this.startBalance == null ? 0 : this.startBalance - this.balance; }
  /** Weigert een taak als de uitgaven + geschatte kosten het plafond overschrijden. */
  async guard(estimate) {
    await this.refreshBalance();
    if (this.spent + estimate > this.cap) throw new Error(`creditplafond: uitgegeven ${this.spent} + geschat ${estimate} > cap ${this.cap}`);
    if (this.balance < estimate) throw new Error(`te laag saldo: ${this.balance} < ${estimate}`);
  }
  async textToMesh(prompt, {aiModel = 'meshy-5', polycount = 30000} = {}) {
    await this.guard(COST['text-preview']);
    const r = await this.req('POST', '/v2/text-to-3d', {mode: 'preview', prompt, ai_model: aiModel, topology: 'triangle', target_polycount: polycount, should_remesh: true});
    return {id: r.result, kind: 'v2/text-to-3d'};
  }
  async imageToMesh(imageUrl, {aiModel = 'meshy-5', polycount = 30000} = {}) {
    await this.guard(COST['image-to-3d']);
    const r = await this.req('POST', '/v1/image-to-3d', {image_url: imageUrl, ai_model: aiModel, should_texture: false, topology: 'triangle', target_polycount: polycount});
    return {id: r.result, kind: 'v1/image-to-3d'};
  }
  async wait(task, {intervalMs = 8000, timeoutMs = 15 * 60e3} = {}) {
    const t0 = Date.now();
    for (;;) {
      const r = await this.req('GET', `/${task.kind}/${task.id}`);
      if (r.status === 'SUCCEEDED') return r;
      if (r.status === 'FAILED' || r.status === 'CANCELED') throw new Error(`Meshy-taak ${task.id}: ${r.status} ${r.task_error?.message || ''}`);
      if (Date.now() - t0 > timeoutMs) throw new Error(`Meshy-taak ${task.id}: time-out`);
      await new Promise(res => setTimeout(res, intervalMs));
    }
  }
}
