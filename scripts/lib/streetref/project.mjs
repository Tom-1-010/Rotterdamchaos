/* Equirect-panorama -> perspectiefbeeld (voor vergelijking foto <-> render). Gebruikt de yaw-schatting (shift: kolom van kompas a = (a+shift) mod 360). */
import sharp from 'sharp';
export async function perspectiveView(buf,{azimuth,shift,fov=70,width=640,height=400,pitch=8}){
  const {data,info}=await sharp(buf).removeAlpha().raw().toBuffer({resolveWithObject:true}),W=info.width,H=info.height,C=info.channels;
  const out=Buffer.alloc(width*height*3),f=(width/2)/Math.tan(fov*Math.PI/360),pr=pitch*Math.PI/180,cp=Math.cos(pr),sp=Math.sin(pr);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const dx=x-width/2,dy=height/2-y,dz=f;                       // camera: x rechts, y omhoog, z vooruit
    const vy=dy*cp+dz*sp,vz=-dy*sp+dz*cp;                        // pitch
    const az=azimuth+Math.atan2(dx,vz)*180/Math.PI,el=Math.atan2(vy,Math.hypot(dx,vz))*180/Math.PI;
    const col=((((az+shift)%360)+360)%360)/360*W,row=(90-el)/180*H;
    const x0=Math.floor(col)%W,x1=(x0+1)%W,y0=Math.max(0,Math.min(H-1,Math.floor(row))),y1=Math.min(H-1,y0+1),tx=col-Math.floor(col),ty=row-Math.floor(row);
    for(let c=0;c<3;c++){const a=data[(y0*W+x0)*C+c],b=data[(y0*W+x1)*C+c],d=data[(y1*W+x0)*C+c],e=data[(y1*W+x1)*C+c];out[(y*width+x)*3+c]=(a*(1-tx)+b*tx)*(1-ty)+(d*(1-tx)+e*tx)*ty;}
  }
  return sharp(out,{raw:{width,height,channels:3}}).jpeg({quality:85}).toBuffer();
}
