// Slots run clockwise from north. Icons are SVG paths in a 24×24 viewBox.
// model may hold a Three.js object or asset URL for use by the action.
export function createInventory(actions,extra=[]){
  return new Inventory([
    {slot:0,id:'phone',name:'Telefoon',category:'Navigatie',model:null,quantity:1,
      icon:'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2ZM10 5h4M11 19h2',
      description:'Open de kaart van Rotterdam.',action:actions.map},
    {slot:2,id:'radio',name:'Radio',category:'Audio',model:null,quantity:1,
      icon:'M3 8l16-6M4 8h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2v-9q0-2 2-2ZM5 12h5m-5 3h4m-4 3h3M20 15a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
      description:'Schakel naar de volgende zender.',action:actions.radio},
    {slot:4,id:'sandwich',name:'Broodje',category:'Eten',model:null,quantity:3,
      icon:'M2 11a10 7 0 0 1 20 0ZM2 14l4 2 4-2 4 2 4-2 4 1M3 18q0 3 3 3h12q3 0 3-3ZM9 8h.3M14 7h.3',
      description:'Herstel tot 25 gezondheidspunten.',action:actions.eat},
    {slot:6,id:'notes',name:'Notitieboek',category:'Missie',model:null,quantity:1,
      icon:'M5 3h13q2 0 2 2v14q0 2-2 2H5ZM3 7h4M3 12h4M3 17h4M10 8h6M10 12h5',
      description:'Bekijk je huidige opdracht.',action:actions.objective},
    ...extra
  ]);
}

export class Inventory {
  constructor(items){
    this.slots=Array(8).fill(null);
    this.stock={};
    // Fictieve handelsvoorraad (partijen met kwaliteit) leeft in dezelfde inventaris;
    // de wiel-items blijven ongewijzigd. Zie src/game/crime/products.js.
    this.lots=[];
    this.goodsCapacity=24;
    this.nextLotId=1;
    for(const item of items){
      if(!Number.isInteger(item.slot)||this.slots[item.slot]!==null||item.id in this.stock||
         !Number.isInteger(item.quantity)||item.quantity<0||typeof item.action!=='function')
        throw new Error('Invalid inventory item: '+item.id);
      this.slots[item.slot]=item;
      this.stock[item.id]=item.quantity;
    }
  }
  restore(saved){
    for(const item of this.slots){
      if(!item||item.noSave)continue;
      const count=saved?.[item.id];
      item.quantity=Number.isSafeInteger(count)&&count>=0?count:this.stock[item.id];
    }
  }
  snapshot(){
    return Object.fromEntries(this.slots.filter(i=>i&&!i.noSave).map(i=>[i.id,i.quantity]));
  }
  get(slot){
    const item=this.slots[slot];
    return item?.quantity>0?item:null;
  }
  goodsSnapshot(){
    return {capacity:this.goodsCapacity,nextLotId:this.nextLotId,lots:this.lots.map(l=>({...l}))};
  }
  restoreGoods(saved){
    if(!saved||!Array.isArray(saved.lots)){this.lots=[];return;}
    this.lots=saved.lots.map(l=>({...l}));
    if(saved.nextLotId)this.nextLotId=saved.nextLotId;
    if(saved.capacity)this.goodsCapacity=saved.capacity;
  }
}

export class WheelState {
  active=false;
  slot=-1;
  recovery=0;
  open(){
    this.active=true;
    this.slot=-1;
    this.recovery=0;
  }
  point(x,y,radius){
    this.slot=Math.hypot(x,y)<radius*.19?-1:(Math.round(Math.atan2(x,-y)*4/Math.PI)+8)%8;
  }
  close(immediate=false){
    if(this.active)this.recovery=.22;
    if(immediate)this.recovery=0;
    this.active=false;
  }
  get scale(){
    if(this.active)return .15;
    const u=this.recovery/.22;
    return 1-.85*u*u*(3-2*u);
  }
  step(seconds){
    if(!this.active)this.recovery=Math.max(0,this.recovery-seconds);
    return seconds*this.scale;
  }
}
