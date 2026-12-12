import * as THREE from 'three';

// A tile covers 3.2 m. Staggered courses wrap across both edges.
export function masonry(canvasTex, paving=false){
  let seed=298;
  const noise=()=> (seed=seed*16807%2147483647)/2147483647;
  const map=canvasTex(512,512,c=>{
    c.fillStyle=paving?'#736b66':'#bcaa98';
    c.fillRect(0,0,512,512);
    const dy=paving?16:12.8;
    for(let row=0;row<512/dy;row++)for(let j=0;j<16;j++){
      const x=j*32-(row%2)*16,y=row*dy;
      const l=(paving?57:47)+noise()*13;
      for(const u of x<0?[x,x+512]:[x]){
        c.fillStyle=paving?'hsl('+(12+noise()*18)+' 10% '+l+'%)':'hsl(21 24% '+l+'%)';
        c.fillRect(u+.6,y+.6,30.8,dy-1.2);
        c.fillStyle='#ffedde42';c.fillRect(u+1,y+1,30,1);
        c.fillStyle='#29160435';c.fillRect(u+1,y+dy-1.6,30,1);
      }
    }
    for(let i=0;i<58000;i++){
      c.fillStyle=noise()<.5?'#26161024':'#fff9ee26';
      c.fillRect(noise()*512,noise()*512,1.6,1.6);
    }
  });
  map.anisotropy=4;
  return new THREE.MeshStandardMaterial({map,roughness:.92});
}

export function lettering(canvasTex,name,color,style=0){
  const map=canvasTex(1024,128,(c,w,h)=>{
    c.fillStyle=color;c.fillRect(0,0,w,h);
    c.fillStyle=style===1?'#fff9ee':'#f6dfac';
    c.fillRect(8,6,w-16,2);c.fillRect(8,h-8,w-16,2);
    c.font=['bold 72px Georgia','bold 73px Arial','italic bold 80px Georgia','68px Georgia'][style];
    c.textAlign='center';c.textBaseline='middle';
    c.fillText(style===2?name:name.toUpperCase(),512,68,894);
  });
  return new THREE.MeshStandardMaterial({map,roughness:.75});
}

// Painted merchandise behind the shop glass, shared by product type.
export function displayWindow(canvasTex,flowers){
  const map=canvasTex(768,384,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#1c2528');g.addColorStop(.3,'#63594b');g.addColorStop(.8,'#2c2321');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let i=0;i<4;i++){
      const glow=c.createRadialGradient(90+i*195,94,0,90+i*195,94,158);
      glow.addColorStop(0,'#ffe8b6');glow.addColorStop(1,'#ffb55d00');
      c.fillStyle=glow;c.fillRect(i*195-70,0,330,264);
    }
    function oval(x,y,a,b,angle,color){
      c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,angle,0,Math.PI*2);c.fill();
    }
    for(let row=0;row<2;row++){
      const y=215+row*130;
      for(let j=0;j<7;j++){
        const x=55+j*110;
        if(flowers){
          for(let k=0;k<15;k++){
            const t=k*7+j;
            oval(x+32*Math.sin(t),y-82+21*Math.cos(t*4),10,20,t,'#42613a');
            oval(x+31*Math.cos(t),y-103+17*Math.sin(5*t),9,10,t,['#ecc16e','#f6dfd0','#bb493e','#c67473'][j%4]);
          }
          c.fillStyle=j%2?'#b16342':'#a2ac9e';c.fillRect(x-30,y-64,60,64);
        }else{
          for(let k=0;k<3;k++){
            oval(x,y-45+k*15,45,17,-.1,'#bb7433');
            for(let a=-1;a<=1;a++)oval(x+a*20,y-52+k*15,4,8,-.52,'#fad89c');
          }
        }
      }
      c.fillStyle='#956843';c.fillRect(0,y,w,7);
      c.fillStyle='#201715';c.fillRect(0,y+7,w,9);
    }
    c.fillStyle='#c2dfeb22';
    for(let i=0;i<5;i++)c.fillRect(160*i,0,150,167);
  });
  return new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffcea1,emissiveIntensity:.26,roughness:.28});
}
