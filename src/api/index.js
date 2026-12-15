import {searchAll} from '../assets/providers/index.js';
import {WORLD_ASSET_REGISTRY_URL} from './constants.js';
import {createStreetRef} from './streetref.js';

/* AI Development Interface — `window.rc` (alleen in dev of met ?rc=1).
   Eén programmeerbaar oppervlak voor Claude, de editor en tests. Alle methoden zijn synchroon tenzij ze een Promise teruggeven.
   De editor gebruikt dezelfde functies: wat de UI kan, kan Claude via code. Zie CLAUDE.md voor het volledige overzicht. */
const num=(v,d=0)=>Number.isFinite(+v)?+v:d;

export function createApi(ctx){
  const {registry,runtime,assets,assetLoader,materials,perf,THREE,renderer,scene,camera,game}=ctx;
  const post=async(url,body)=>{
    const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json().catch(()=>({error:'ongeldig antwoord'}));if(!r.ok||j.error)throw new Error(j.error||('HTTP '+r.status));return j;
  };
  const api={
    world:{
      listObjects:(filter={})=>registry.listObjects(filter).map(o=>({...o,_chunk:undefined})),
      getObject:id=>{const o=registry.getObject(id);return o?{...o,_chunk:undefined}:null;},
      addObject:(config,opts)=>{const o=registry.addObject(config,{district:config.district||ctx.activeDistrict,...opts});return o.id;},
      removeObject:id=>registry.removeObject(id),
      updateObject:(id,config)=>{registry.updateObject(id,config);return api.world.getObject(id);},
      loadDistrict:id=>{if(!registry.districts[id])throw new Error('onbekend district '+id);return runtime.loadDistrict(id);},
      unloadDistrict:id=>runtime.unloadDistrict(id),
      districts:()=>Object.entries(registry.districts).map(([id,d])=>({id,name:d.name,bounds:d.bounds,objects:registry.listObjects({district:id}).length})),
      validate:()=>registry.validate(),
      export:district=>registry.export(district||null),
      import:(json,opts)=>registry.importDistrict(json,opts),
      /** Schrijft districtbestand(en) naar config/worlds/** via de dev-server (permanent in de repository). */
      save:async(district=ctx.activeDistrict)=>{const d=registry.districts[district];if(!d)throw new Error('onbekend district');return post('/__rc/world/save',{file:d.file,data:registry.export(district)});},
      select:id=>ctx.editor?.select?.(id),
      stats:()=>runtime.getStats(),
      get active(){return ctx.activeDistrict;},set active(v){ctx.activeDistrict=v;}
    },
    assets:{
      list:filter=>assets.list(filter),
      get:id=>assets.get(id),
      search:async(query,{type='model',remote=false,limit=10}={})=>{
        const local=assets.search(query);
        if(!remote)return {local,remote:[],errors:[]};
        const {results,errors}=await searchAll(query,{type,limit});return {local,remote:results,errors};
      },
      /** import("polyhaven:street_lamp_01",{type:"model",res:"1k"}) — downloadt, optimaliseert en registreert via de dev-server. */
      import:async(source,opts={})=>{const r=await post('/__rc/assets/import',{source,...opts});await api.assets.reload();return r;},
      optimize:async(id,opts={})=>{const r=await post('/__rc/assets/optimize',{id,...opts});await api.assets.reload();return r;},
      reload:async()=>{const j=await (await fetch(WORLD_ASSET_REGISTRY_URL+'?t='+Date.now())).json();assets.map.clear();for(const a of j.assets)assets.map.set(a.id,a);return assets.map.size;},
      loadStats:()=>assetLoader.stats(),
      validate:()=>assets.validate()
    },
    vehicles:{
      list:()=>ctx.vehicles?.list?.()||[],
      pipeline:()=>ctx.vehicles?.pipeline?.()||{models:0},
      instances:()=>ctx.vehicles?.instances?.()||[],
      state:id=>ctx.vehicles?.state?.(id)||null,
      spawn:(modelId,opts)=>ctx.vehicles?.spawn?.(modelId,opts),
      studio:(modelId,opts)=>ctx.vehicles?.studio?.(modelId,opts),
      remove:id=>ctx.vehicles?.remove?.(id),
      setPart:(id,part,open)=>ctx.vehicles?.setPart?.(id,part,open),
      setColor:(id,hex)=>ctx.vehicles?.setColor?.(id,hex),
      setLights:(id,on)=>ctx.vehicles?.setLights?.(id,on),
      setIndicator:(id,side)=>ctx.vehicles?.setIndicator?.(id,side),
      setDamage:(id,zone,v)=>ctx.vehicles?.setDamage?.(id,zone,v),
      setHandling:(id,patch)=>ctx.vehicles?.setHandling?.(id,patch),
      setLOD:(id,level)=>ctx.vehicles?.setLOD?.(id,level),
      repair:id=>ctx.vehicles?.repair?.(id),
      inventory:(id,op,arg)=>ctx.vehicles?.inventory?.(id,op,arg),
      modelInfo:id=>ctx.vehicles?.modelInfo?.(id)||null,
    },
    materials:{
      create:cfg=>materials.create(cfg).id,
      apply:(objectId,materialId)=>{
        const o=registry.getObject(objectId);if(!o)throw new Error('onbekend object '+objectId);
        registry.updateObject(objectId,{material:materialId});return true;
      },
      list:()=>materials.list()
    },
    lighting:{
      /** set({timeOfDay:18.5, freezeTime:true, exposure:1, fogScale:1}) */
      set:cfg=>{
        if(cfg.timeOfDay!==undefined)game.setTime(num(cfg.timeOfDay,12));
        if(cfg.freezeTime!==undefined)game.freezeTime(!!cfg.freezeTime);
        if(cfg.exposure!==undefined)renderer.toneMappingExposure=num(cfg.exposure,1);
        if(cfg.sunIntensityScale!==undefined)game.setLightScale(num(cfg.sunIntensityScale,1));
        return api.lighting.get();
      },
      get:()=>({timeOfDay:game.getTime(),exposure:renderer.toneMappingExposure,frozen:game.isTimeFrozen()}),
      setEnvironment:async hdriId=>{const {environment}=await assetLoader.loadHDRI(hdriId);scene.environment=environment;return true;}
    },
    camera:{
      /** setPosition({position:[x,y,z], target:[x,y,z], fov:55}) — vergrendelt de gamecamera tot camera.release(). */
      setPosition:cfg=>{game.setCameraOverride({position:cfg.position,target:cfg.target,fov:cfg.fov});return api.camera.get();},
      release:()=>game.setCameraOverride(null),
      get:()=>({position:camera.position.toArray().map(v=>+v.toFixed(3)),fov:camera.fov,locked:game.isCameraLocked()})
    },
    performance:{
      getStats:()=>{
        const i=renderer.info;
        return {fps:+perf.fps.toFixed(1),frameMs:+(perf.ema*1000).toFixed(2),profile:perf.profileName,state:{...perf.state},
          drawCalls:i.render.calls,triangles:i.render.triangles,geometries:i.memory.geometries,textures:i.memory.textures,programs:i.programs?.length||0,
          pixelRatio:renderer.getPixelRatio(),world:runtime.getStats(),assets:assetLoader.stats(),history:perf.history.slice(-10)};
      },
      setProfile:name=>{perf.setProfile(name);return perf.state;},
      budgets:()=>ctx.budgets
    },
    game:{
      state:()=>JSON.parse(window.render_game_to_text()),
      teleport:(x,z)=>game.teleport(num(x),num(z)),
      advance:ms=>window.advanceTime(ms),
      entities:()=>game.entities()
    },
    weapons:{
      state:()=>ctx.game?.weapons?.state?.()||null,
      give:(id,ammo)=>ctx.game?.weapons?.give?.(id,ammo),
      equip:id=>ctx.game?.weapons?.equip?.(id),
      select:i=>ctx.game?.weapons?.select?.(i),
      cycle:dir=>ctx.game?.weapons?.cycle?.(dir),
      reload:()=>ctx.game?.weapons?.reload?.(),
      fire:()=>ctx.game?.weapons?.fire?.(),
      ammo:(amount,id)=>ctx.game?.weapons?.ammo?.(amount,id)
    },
    crime:{
      summary:()=>ctx.game?.crime?.summary?.()||null,
      products:()=>ctx.game?.crime?.products?.()||[],
      businesses:()=>ctx.game?.crime?.businesses?.()||[],
      missions:()=>ctx.game?.crime?.missions?.()||null,
      phone:()=>ctx.game?.crime?.phone?.()||null,
      finance:()=>ctx.game?.crime?.finance?.()||null,
      factions:()=>ctx.game?.crime?.factions?.()||[],
      events:()=>ctx.game?.crime?.events?.()||null,
      startMission:id=>ctx.game?.crime?.startMission?.(id)||null,
      talk:contactId=>ctx.game?.crime?.talk?.(contactId)||null,
      buyBusiness:id=>ctx.game?.crime?.buyBusiness?.(id)||null,
      buySupplies:(id,pack)=>ctx.game?.crime?.buySupplies?.(id,pack)||null,
      startProduction:(id,product,qty,score)=>ctx.game?.crime?.startProduction?.(id,product,qty,score)||null,
      collect:(id,machine,target)=>ctx.game?.crime?.collect?.(id,machine,target)||null,
      enterBusiness:id=>ctx.game?.crime?.enterBusiness?.(id)||null,
      exitBusiness:()=>ctx.game?.crime?.exitBusiness?.()||null,
      triggerEvent:id=>ctx.game?.crime?.triggerEvent?.(id)||null,
      resolveDecision:(id,opt)=>ctx.game?.crime?.resolveDecision?.(id,opt)||null,
      advanceMinutes:m=>ctx.game?.crime?.advanceMinutes?.(m)||null,
    },
    editor:{
      enable:()=>ctx.editor?.enable(),disable:()=>ctx.editor?.disable(),toggle:()=>ctx.editor?.toggle(),
      select:id=>ctx.editor?.select(id),get enabled(){return !!ctx.editor?.enabled;},
      log:(...a)=>ctx.editor?.log?.(...a),
      setTool:t=>ctx.editor?.setTool(t),focus:id=>ctx.editor?.focus(id),place:cfg=>ctx.editor?.place(cfg),snapshot:()=>ctx.editor?.snapshot()
    },
    version:'1'
  };
  api.streetref=createStreetRef(ctx);
  return api;
}
