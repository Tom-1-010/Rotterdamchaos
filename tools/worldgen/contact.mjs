// Grondschaduw uit de bestaande BGT-objecten en pandcontouren, één kanaal.
import fs from 'node:fs';
import sharp from 'sharp';
const path = new URL('../../public/world/',import.meta.url);
const read = name => fs.readFileSync(new URL(name,path));
const {x0,z0,width,height,cell} = JSON.parse(read('terrain.json'));
const props = JSON.parse(read('props.json'));
const size = 2048;
const pixels = Buffer.alloc(size*size,255);
function shade(x,z,radius,depth) {
  const u = (x-x0)*size/(width*cell)-.5;
  const v = (z-z0)*size/(height*cell)-.5;
  const r = radius*size/(width*cell);
  for(let j=Math.max(0,Math.ceil(v-r));j<=Math.min(size-1,v+r);j++)
    for(let i=Math.max(0,Math.ceil(u-r));i<=Math.min(size-1,u+r);i++){
      const weight = Math.max(0,1-((u-i)**2+(v-j)**2)/(r*r));
      const k = j*size+i;
      pixels[k]=Math.min(pixels[k],Math.round(255-depth*weight**3));
    }
}
for(const [kind,r,d] of [['tree',4,104],['bin',1.45,100],['lamp',1.35,85],
  ['cabinet',1.9,113],['container',2,130],['shelter',2.8,90],['meter',1.3,82]])
  for(const [x,z] of props[kind])shade(x,z,r,d);
const walls=read('colliders.bin');
for(let i=0;i<walls.length;i+=8){
  const [x,z,a,b]=[0,2,4,6].map(k=>walls.readInt16LE(i+k)/10);
  const steps=Math.ceil(Math.hypot(a-x,b-z)/.6);
  for(let j=0;j<steps;j++)shade(x+(a-x)*j/steps,z+(b-z)*j/steps,4.7,120);
}
fs.writeFileSync(new URL('contact.webp',path),await sharp(pixels,{raw:{width:size,height:size,channels:1}}).toColourspace('b-w').webp({quality:86}).toBuffer());
