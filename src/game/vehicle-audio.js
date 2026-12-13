// Geluid bij voertuigonderdelen: gesynthetiseerd (zoals alle audio in het spel): plastieken deur die
// ontgrendelt, het doffe klikken van een slot, het latch-geluid van een kap of klep en een kort glasgerinkel.
export function installPanelSounds(AudioSys){
  if(AudioSys.__panels)return AudioSys;
  const noise=(dur=.12,vol=.3,freq=900,q=1)=>{
    if(!AudioSys.ctx)return;
    const t=AudioSys.ctx.currentTime,s=AudioSys.ctx.createBufferSource();
    s.buffer=AudioSys.noiseBuf;s.loop=true;
    const f=AudioSys.ctx.createBiquadFilter();f.type='bandpass';f.frequency.value=freq;f.Q.value=q;
    const g=AudioSys.ctx.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    s.connect(f).connect(g).connect(AudioSys.master);s.start(t);s.stop(t+dur+.02);
  };
  const click=(freq=2200,dur=.05,vol=.1)=>{
    if(!AudioSys.ctx)return;
    const t=AudioSys.ctx.currentTime,o=AudioSys.ctx.createOscillator(),g=AudioSys.ctx.createGain();
    o.type='square';o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(freq*.55,t+dur);
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    o.connect(g).connect(AudioSys.master);o.start(t);o.stop(t+dur+.02);
  };
  AudioSys.panel={
    door:open=>{noise(open?.13:.1,open?.3:.26,open?860:640,.9);if(!open)click(1900,.06,.12);},
    hood:open=>{noise(.1,.22,open?760:520,1.2);click(open?2400:1500,.04,.06);},
    trunk:open=>{noise(open?.16:.14,open?.24:.2,open?700:580,1.4);if(!open)click(1400,.05,.09);},
    small:()=>{click(2600,.035,.07);noise(.05,.1,1500,1.6);},
    lock:()=>{click(1700,.05,.12);setTimeout(()=>click(1400,.05,.1),70);},
    unlock:()=>{click(2000,.04,.1);setTimeout(()=>click(2400,.05,.09),60);},
    glass:()=>{noise(.32,.4,3200,.7);setTimeout(()=>noise(.2,.22,4200,.8),40);},
    alarm:()=>{AudioSys.beep(880,.18,'square',.12);setTimeout(()=>AudioSys.beep(1240,.18,'square',.1),200);},
    search:()=>{noise(.05,.16,1200,1.8);},
  };
  AudioSys.__panels=true;
  return AudioSys;
}
