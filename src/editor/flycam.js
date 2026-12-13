/* Vrije editor-camera: WASD/QE bewegen, rechtermuisknop = kijken, wiel = snelheid, Shift = snel. Schrijft via setCameraOverride. */
export class FlyCam{
  constructor(dom,{onChange}){
    this.dom=dom;this.pos=[0,30,0];this.yaw=0;this.pitch=-.4;this.speed=25;this.keys=new Set();this.look=false;this.onChange=onChange;this.enabled=false;
    this._kd=e=>{if(this.enabled&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))this.keys.add(e.code);};
    this._ku=e=>this.keys.delete(e.code);
    this._pd=e=>{if(this.enabled&&e.button===2){this.look=true;dom.setPointerCapture?.(e.pointerId);}};
    this._pu=e=>{if(e.button===2)this.look=false;};
    this._pm=e=>{if(this.enabled&&this.look){this.yaw-=e.movementX*.003;this.pitch=Math.max(-1.5,Math.min(1.5,this.pitch-e.movementY*.003));}};
    this._wh=e=>{if(this.enabled){this.speed=Math.max(2,Math.min(300,this.speed*(e.deltaY<0?1.2:1/1.2)));}};
    this._cm=e=>{if(this.enabled)e.preventDefault();};
  }
  attach(){addEventListener('keydown',this._kd,true);addEventListener('keyup',this._ku,true);this.dom.addEventListener('pointerdown',this._pd);addEventListener('pointerup',this._pu);this.dom.addEventListener('pointermove',this._pm);this.dom.addEventListener('wheel',this._wh,{passive:true});this.dom.addEventListener('contextmenu',this._cm);}
  detach(){removeEventListener('keydown',this._kd,true);removeEventListener('keyup',this._ku,true);this.dom.removeEventListener('pointerdown',this._pd);removeEventListener('pointerup',this._pu);this.dom.removeEventListener('pointermove',this._pm);this.dom.removeEventListener('wheel',this._wh);this.dom.removeEventListener('contextmenu',this._cm);}
  setFrom(position,target){
    this.pos=[...position];const dx=target[0]-position[0],dy=target[1]-position[1],dz=target[2]-position[2];
    this.yaw=Math.atan2(-dx,-dz);this.pitch=Math.atan2(dy,Math.hypot(dx,dz));
  }
  forward(){const c=Math.cos(this.pitch);return [-Math.sin(this.yaw)*c,Math.sin(this.pitch),-Math.cos(this.yaw)*c];}
  update(dt){
    const k=this.keys,f=this.forward(),sp=this.speed*(k.has('ShiftLeft')?3:1)*dt;
    const r=[Math.cos(this.yaw),0,-Math.sin(this.yaw)];
    const mv=(v,s)=>{this.pos[0]+=v[0]*s;this.pos[1]+=v[1]*s;this.pos[2]+=v[2]*s;};
    if(k.has('KeyW'))mv(f,sp);if(k.has('KeyS'))mv(f,-sp);if(k.has('KeyD'))mv(r,sp);if(k.has('KeyA'))mv(r,-sp);
    if(k.has('KeyE'))this.pos[1]+=sp;if(k.has('KeyQ'))this.pos[1]-=sp;
    this.pos[1]=Math.max(.5,this.pos[1]);
    this.onChange(this.pos,[this.pos[0]+f[0],this.pos[1]+f[1],this.pos[2]+f[2]]);
  }
}
