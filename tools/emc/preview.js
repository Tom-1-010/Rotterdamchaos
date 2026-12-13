/* Snelle voorbeeldpagina voor het Erasmus MC (zonder de volledige stad): bouwt de gebouwen uit config/worlds/legacy/legacy-all.json
   met dezelfde bouwer als het spel, op een vlakke grond met RoomEnvironment-reflecties. Voor snelle gevel-iteraties.
   window.shot({position,target,fov,time}) → rendert direct. */
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {registerEmc,updateEmc,setEmcNight} from '../../src/world/emc.js';
const W=innerWidth,H=innerHeight;
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(W,H);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.outputColorSpace=THREE.SRGBColorSpace;document.body.appendChild(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color('#aebfce');scene.fog=new THREE.Fog('#aebfce',500,2200);
const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.9;
const hemi=new THREE.HemisphereLight('#dfe9f5','#6d6a60',.5);scene.add(hemi);
const sun=new THREE.DirectionalLight('#fff4e4',2.6);sun.castShadow=true;sun.shadow.mapSize.set(4096,4096);const sc=sun.shadow.camera;sc.left=-260;sc.right=260;sc.top=260;sc.bottom=-260;sc.near=10;sc.far=900;sc.updateProjectionMatrix();sun.shadow.bias=-.0004;scene.add(sun,sun.target);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(3000,3000),new THREE.MeshStandardMaterial({color:'#7d8a6c',roughness:1}));ground.rotation.x=-Math.PI/2;ground.position.set(-1139,1.2,-170);ground.receiveShadow=true;scene.add(ground);
const camera=new THREE.PerspectiveCamera(60,W/H,.5,4000);
const procs=new Map();const runtime={registerProcedural:(n,f)=>procs.set(n,f)};registerEmc(runtime);
const world=await (await fetch('/config/worlds/legacy/legacy-all.json')).json();
for(const o of world.objects){const g=procs.get(o.proc)({...o,props:o.props||{}},runtime);g.position.set(...o.position);scene.add(g);}
window.shot=async({position,target,fov=60,time=13,night=0})=>{
  const az=(time-12)/12*Math.PI*.9,el=Math.max(.15,Math.cos((time-12)/12*Math.PI*.5)*.95);
  sun.position.set(target[0]+Math.sin(az+2.2)*400*Math.cos(el),target[1]+400*Math.sin(el),target[2]+Math.cos(az+2.2)*400*Math.cos(el));sun.target.position.set(...target);sun.intensity=night?.05:2.6;hemi.intensity=night?.12:.5;scene.environmentIntensity=night?.12:.9;
  const bg=night?'#10151f':'#aebfce';scene.background.set(bg);scene.fog.color.set(bg);
  setEmcNight(night);camera.fov=fov;camera.position.set(...position);camera.lookAt(...target);camera.updateProjectionMatrix();
  for(let i=0;i<12;i++){updateEmc(camera);await new Promise(r=>setTimeout(r,60));}
  updateEmc(camera);renderer.render(scene,camera);
  return {calls:renderer.info.render.calls,tris:renderer.info.render.triangles};
};
window.ready=true;
