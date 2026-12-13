/* rc.streetref — Street Reference-API (client). Zelfde functies als de editor en de CLI (`rc streetref …`). Analyse draait buiten de runtime (CLI/dev-server);
   hier worden alleen metadata, voorstellen en een vergelijkingsrender opgehaald. Er worden geen AI-modellen of referentiefoto's tijdens het spelen geladen. */
import {applyToFeature,revertFeature} from '../streetref/analysis.js';
import {buildingsFromObjects} from '../streetref/match.js';

export function createStreetRef(ctx){
  const {registry,renderer,scene,camera}=ctx;
  const post=async(action,body={})=>{const r=await fetch('/__rc/streetref/'+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const j=await r.json().catch(()=>({error:'ongeldig antwoord'}));if(!r.ok||j.error)throw new Error(j.error||('HTTP '+r.status));return j;};
  const featsOf=id=>registry.getObject(id)?.props?.features||[];
  const center=id=>{const o=registry.getObject(id);if(!o)throw new Error('onbekend object '+id);const b=buildingsFromObjects([o]);if(!b.length)return {x:o.position[0],z:o.position[2]};
    return {x:b.reduce((s,v)=>s+v.cx,0)/b.length,z:b.reduce((s,v)=>s+v.cz,0)/b.length};};
  const api={
    available:()=>post('report').then(()=>true,()=>false),
    report:()=>post('report'),
    coverage:street=>post('coverage',{street}),
    /** Foto's voor een object (gekoppeld via analyse + in de buurt) of rond een positie {x,z,r}. */
    images:async({objectId,near,street,limit=24}={})=>{
      if(objectId){const c=center(objectId);return post('images',{featureIds:featsOf(objectId).map(f=>f.id),includeNearby:true,near:{...c,r:near?.r||90},limit});}
      return post('images',{near,street,limit});},
    proposals:({objectId,status}={})=>post('proposals',{featureIds:objectId?featsOf(objectId).map(f=>f.id):undefined,status}),
    missing:({objectId,x,z,r}={})=>{const c=objectId?center(objectId):{x,z};return post('missing',{x:c.x,z:c.z,r:r||80});},
    imageUrl:(id,{az,fov}={})=>`/__rc/streetref/img/${id}.jpg`+(az!=null?`?az=${Math.round(az)}&fov=${fov||70}`:''),
    /** Accepteer een voorstel: past het live toe op de wereld (undo via revert) en zet de status in de database. Opslaan = editor 💾. */
    accept:async id=>{const [p]=(await post('proposals',{})).filter(x=>x.id===id);if(!p)throw new Error('onbekend voorstel');
      const o=registry.getObject(p.objectId);if(!o)throw new Error('object niet geladen: '+p.objectId);
      const features=JSON.parse(JSON.stringify(o.props.features)),f=features.find(x=>x.id===p.featureId);if(!f)throw new Error('gebouw niet gevonden');
      applyToFeature(f,p);registry.updateObject(o.id,{props:{features}});await post('setStatus',{id,status:'accepted'});return {id,applied:true,uncertain:p.uncertain};},
    revert:async id=>{const [p]=(await post('proposals',{})).filter(x=>x.id===id);if(!p)throw new Error('onbekend voorstel');
      const o=registry.getObject(p.objectId);if(!o)throw new Error('object niet geladen');
      const features=JSON.parse(JSON.stringify(o.props.features)),f=features.find(x=>x.id===p.featureId);if(f)revertFeature(f,p.kind);
      registry.updateObject(o.id,{props:{features}});await post('setStatus',{id,status:'reverted'});return {id,reverted:true};},
    reject:id=>post('setStatus',{id,status:'rejected'}),
    /** Bulkanalyse (dev-server, lokaal, gratis): analyseert tot `limit` nog niet geanalyseerde beelden en maakt voorstellen. */
    analyze:(opts={})=>post('analyze',opts),
    collect:(opts={})=>post('collect',opts),
    /** Render de gamewereld vanaf een fotopositie. pose: {x,z,heading,fov,height}. Geeft een PNG-data-URL; de gamecamera wordt hersteld. */
    renderFrom:({x,z,heading,fov=62,height=1.7})=>{
      const sv={p:camera.position.clone(),q:camera.quaternion.clone(),fov:camera.fov},r=heading*Math.PI/180;
      camera.position.set(x,height,z);camera.lookAt(x+Math.sin(r)*30,height+0.6,z-Math.cos(r)*30);camera.fov=fov;camera.updateProjectionMatrix();
      renderer.render(scene,camera);const url=renderer.domElement.toDataURL('image/png');
      camera.position.copy(sv.p);camera.quaternion.copy(sv.q);camera.fov=sv.fov;camera.updateProjectionMatrix();return url;},
    /** Vergelijking echte foto ↔ gamerender voor één afbeelding; featureId kiest het doelgebouw (richt de blik bij panorama's). */
    compare:async(imageId,{featureId=null,fov=64}={})=>{
      const {image,analysis}=await post('image',{id:imageId});
      const t=analysis?.targets?.find(x=>x.featureId===featureId)||analysis?.targets?.[0];
      let az=image.heading??analysis?.heading??null;if(image.pano&&t?.azimuth)az=(t.azimuth[0]+(t.azimuth[1]-t.azimuth[0])/2)%360;
      if(az==null)return {image,analysis,error:'geen kijkrichting bekend: vergelijking niet mogelijk'};
      return {image,analysis,azimuth:az,photoUrl:api.imageUrl(imageId,{az:image.pano?az:undefined,fov}),renderUrl:api.renderFrom({x:image.dev[0],z:image.dev[1],heading:az,fov})};}
  };
  return api;
}
