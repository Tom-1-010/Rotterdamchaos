/* Performance Engine: grafische profielen + adaptieve controller (dynamische resolutie, zichtafstand, schaduwen, dichtheid).
   Pure logica (geen three/DOM): de game past `state` toe via apply(). Doel (geen garantie): 60 FPS desktop, 30 FPS mobiel. */
export const PROFILES={
  low:   {name:'low',   maxPixelRatio:1,   shadowSize:0,    shadowOn:false,viewDistance:170,trafficTarget:6, pedLimit:14,ao:false,detailRadius:60, animHzFar:2},
  medium:{name:'medium',maxPixelRatio:1.25,shadowSize:1024, shadowOn:true, viewDistance:240,trafficTarget:10,pedLimit:24,ao:false,detailRadius:90, animHzFar:3},
  high:  {name:'high',  maxPixelRatio:1.75,shadowSize:2048, shadowOn:true, viewDistance:330,trafficTarget:15,pedLimit:36,ao:true, detailRadius:120,animHzFar:4},
  ultra: {name:'ultra', maxPixelRatio:2,   shadowSize:4096, shadowOn:true, viewDistance:420,trafficTarget:20,pedLimit:48,ao:true, detailRadius:160,animHzFar:6}
};
export const PROFILE_ORDER=['low','medium','high','ultra'];
export const BASE_VIEW_DISTANCE=330;

/** Effectieve zichtschaal t.o.v. het referentieprofiel. Puur en idempotent: dezelfde state geeft altijd dezelfde schaal. */
export function effectiveViewScale(state,baseDistance=BASE_VIEW_DISTANCE){
  const view=Number.isFinite(state?.viewDistance)?state.viewDistance:baseDistance;
  const scale=Number.isFinite(state?.viewScale)?state.viewScale:1;
  return Math.max(.25,Math.min(2,(view/baseDistance)*scale));
}

/** Kiest een startprofiel uit apparaatinformatie (conservatief; de controller corrigeert verder). */
export function detectProfile({mobile=false,cores=4,memoryGB=4,gpu='',width=1280}={}){
  const g=String(gpu).toLowerCase();
  if(/swiftshader|llvmpipe|software/.test(g))return 'low';
  if(mobile)return memoryGB>=6&&cores>=6?'medium':'low';
  if(/apple m[2-9]|rtx|radeon rx [5-9]|geforce (gtx 1[06]|rtx)/.test(g))return width>2000?'high':'ultra';
  if(cores>=8&&memoryGB>=8)return 'high';
  return cores>=4?'medium':'low';
}

/** Adaptieve regelaar. Voeg elke frame sample(dtSeconds) aan; lees daarna .state. Callback onChange(state,reason) bij wijziging. */
export class PerformanceController{
  constructor({profile='high',targetFps=60,onChange=()=>{},minResolution=.55,step=.1}={}){
    this.targetFps=targetFps;this.onChange=onChange;this.minResolution=minResolution;this.step=step;
    this.slowT=0;this.fastT=0;this.ema=1/targetFps;this.frames=0;this.history=[];this.lastAction=-99;this.t=0;
    this.setProfile(profile,false);
  }
  setProfile(name,notify=true){
    if(!PROFILES[name])throw new Error('onbekend profiel '+name);
    this.profileName=name;this.profile=PROFILES[name];
    this.state={resolutionScale:1,viewScale:1,shadowOn:this.profile.shadowOn,shadowSize:this.profile.shadowSize,
      trafficTarget:this.profile.trafficTarget,pedLimit:this.profile.pedLimit,ao:this.profile.ao,pixelRatioMax:this.profile.maxPixelRatio,
      viewDistance:this.profile.viewDistance,detailRadius:this.profile.detailRadius,animHzFar:this.profile.animHzFar};
    this.slowT=this.fastT=0;if(notify)this.onChange(this.state,'profile:'+name);
  }
  get fps(){return 1/this.ema;}
  get budget(){return 1/this.targetFps;}
  sample(dt){
    if(!(dt>0)||dt>1)return this.state;                 // pauze/tabwissel negeren
    this.t+=dt;this.frames++;this.ema+= (dt-this.ema)*Math.min(1,dt*2.5);
    const budget=this.budget;
    if(this.ema>budget*1.3){this.slowT+=dt;this.fastT=0;}
    else if(this.ema<budget*.82){this.fastT+=dt;this.slowT=Math.max(0,this.slowT-dt);}
    else{this.slowT=Math.max(0,this.slowT-dt*.5);this.fastT=Math.max(0,this.fastT-dt*.5);}
    if(this.slowT>2.5&&this.t-this.lastAction>1.5)this._degrade();
    else if(this.fastT>10&&this.t-this.lastAction>5)this._improve();
    return this.state;
  }
  /** Volgorde van degradatie: resolutie → AO → zichtafstand → schaduwformaat → dichtheid → schaduw uit → lager profiel. */
  _degrade(){
    const s=this.state;let reason=null;
    if(s.resolutionScale>this.minResolution+1e-6){s.resolutionScale=Math.max(this.minResolution,+(s.resolutionScale-this.step).toFixed(2));reason='resolution';}
    else if(s.ao){s.ao=false;reason='ao-off';}
    else if(s.viewScale>.65){s.viewScale=+(s.viewScale-.1).toFixed(2);reason='view-distance';}
    else if(s.shadowOn&&s.shadowSize>1024){s.shadowSize/=2;reason='shadow-size';}
    else if(s.pedLimit>10||s.trafficTarget>5){s.pedLimit=Math.max(10,Math.floor(s.pedLimit*.75));s.trafficTarget=Math.max(5,Math.floor(s.trafficTarget*.75));reason='density';}
    else if(s.shadowOn){s.shadowOn=false;reason='shadows-off';}
    else{const i=PROFILE_ORDER.indexOf(this.profileName);if(i>0){this.setProfile(PROFILE_ORDER[i-1]);this.lastAction=this.t;return;}}
    this._done(reason);
  }
  _improve(){
    const s=this.state,p=this.profile;let reason=null;
    if(s.resolutionScale<1){s.resolutionScale=Math.min(1,+(s.resolutionScale+this.step).toFixed(2));reason='resolution+';}
    else if(s.viewScale<1){s.viewScale=Math.min(1,+(s.viewScale+.1).toFixed(2));reason='view-distance+';}
    else if(!s.shadowOn&&p.shadowOn){s.shadowOn=true;s.shadowSize=Math.min(p.shadowSize,1024);reason='shadows-on';}
    else if(s.shadowSize<p.shadowSize){s.shadowSize*=2;reason='shadow-size+';}
    else if(s.pedLimit<p.pedLimit||s.trafficTarget<p.trafficTarget){s.pedLimit=Math.min(p.pedLimit,Math.ceil(s.pedLimit*1.25));s.trafficTarget=Math.min(p.trafficTarget,Math.ceil(s.trafficTarget*1.25));reason='density+';}
    else{this.fastT=0;return;}
    this._done(reason);
  }
  _done(reason){this.lastAction=this.t;this.slowT=this.fastT=0;this.history.push({t:+this.t.toFixed(1),reason,fps:+this.fps.toFixed(1)});if(this.history.length>50)this.history.shift();this.onChange(this.state,reason);}
}
