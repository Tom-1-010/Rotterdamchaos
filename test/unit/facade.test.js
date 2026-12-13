import test from 'node:test';
import assert from 'node:assert/strict';
import {STYLES,layoutWall,bayGrid,rowSpan,rowOf,windowRect,pointInPoly,countKinds,hash01} from '../../src/world/facade.js';

// gevel van 30 m breed en 20 m hoog langs de x-as, naar het zuiden gericht (+z): normaal [0,1] → u-as = (1,0,0)·… (nz,-nx)
const wall=(w,h,y0=0)=>[[[0,y0,0],[w,y0,0],[w,y0+h,0],[0,y0+h,0]]];
test('bayGrid verdeelt de breedte exact',()=>{const g=bayGrid(STYLES.main,0,30);assert.equal(g.nb,20);assert.ok(Math.abs(g.bay*g.nb-30)<1e-9);});
test('rowSpan/rowOf zijn elkaars inverse',()=>{const s=STYLES.tower;for(let k=0;k<12;k++){const [a,b]=rowSpan(s,2,k);assert.equal(rowOf(s,2,(a+b)/2),k);assert.ok(Math.abs(rowSpan(s,2,k)[1]-(k+1<1?0:rowSpan(s,2,k+1)[0]))<1e-9);}});
test('windowRect past binnen de rij',()=>{for(const s of Object.values(STYLES)){const [sill,h]=windowRect(s,s.floor);assert.ok(sill+h<=s.floor+1e-9&&h>0);}});
test('layoutWall: ramen en panelen binnen de polygoon, geen overlap van ramen',()=>{
  const L=layoutWall(wall(30,20),[0,1],STYLES.main,{ground:0,seed:3});
  const c=countKinds(L);assert.ok(c.glass>=20*3,'minstens 3 verdiepingen ramen');assert.ok(c.panel>0&&c.mullion>0);
  for(const e of L.elements){assert.ok(e.u>=L.umin-.01&&e.u<=L.umax+.01);assert.ok(e.y>=-.1&&e.y<=20.1);}
  const gl=L.elements.filter(e=>e.kind==='glass');
  for(let i=1;i<gl.length;i++)if(gl[i].row===gl[i-1].row)assert.ok(Math.abs(gl[i].u-gl[i-1].u)>=gl[i].w-1e-6);
});
test('layoutWall is deterministisch',()=>{const a=JSON.stringify(layoutWall(wall(17,12),[0,1],STYLES.sophia,{ground:0,seed:9}).elements);const b=JSON.stringify(layoutWall(wall(17,12),[0,1],STYLES.sophia,{ground:0,seed:9}).elements);assert.equal(a,b);});
test('ondergrondse rijen krijgen geen detail',()=>{const L=layoutWall(wall(20,40,-10),[0,1],STYLES.tower,{ground:0,seed:1});assert.ok(L.elements.every(e=>e.y>-1.5||e.kind==='panel'&&e.y>-2),'niets diep onder maaiveld');});
test('gevel met gat (binnenhof) laat de cellen in het gat weg',()=>{
  const outer=wall(30,20)[0],hole=[[10,6,0],[18,6,0],[18,14,0],[10,14,0]];
  const full=countKinds(layoutWall([outer],[0,1],STYLES.ribbon,{ground:0})).glass,holed=countKinds(layoutWall([outer,hole],[0,1],STYLES.ribbon,{ground:0})).glass;
  assert.ok(holed<full);
});
test('schuine gevel (L-vorm): cellen buiten de polygoon blijven weg',()=>{
  const L=[[0,0,0],[30,0,0],[30,8,0],[10,8,0],[10,20,0],[0,20,0]];
  const lay=layoutWall([L],[0,1],STYLES.main,{ground:0});
  for(const e of lay.elements.filter(e=>e.kind==='glass')){const u=e.u,y=e.y;assert.ok(pointInPoly([u,y],lay.rings[0].map(p=>[p[0],p[1]])),`raam buiten polygoon bij ${u},${y}`);}
});
test('hash01 ligt in [0,1) en is stabiel',()=>{for(let i=0;i<100;i++){const h=hash01(i,3,7);assert.ok(h>=0&&h<1);assert.equal(h,hash01(i,3,7));}});
