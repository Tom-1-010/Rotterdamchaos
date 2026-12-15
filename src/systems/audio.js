import {clamp,rand,choice} from '../engine/math.js';

/* ================= AUDIO (alles gesynthetiseerd) ================= */
export const AudioSys={
  ctx:null,master:null,musicGain:null,noiseBuf:null,engineOsc:null,engineGain:null,engineFilter:null,
  sirenOsc:null,sirenGain:null,radio:1,step:0,nextTime:0,timer:null,
  stations:[
    {name:'RADIO UIT',tempo:104},
    {name:'MSK SYNTHWAVE 85.5',tempo:102,roots:[110,87.31,98,130.81],wave:'sawtooth',bass:'square',kick:true},
    {name:'HAVEN FM 99.5',tempo:112,roots:[130.81,98,110,87.31],wave:'triangle',bass:'square',kick:true,funk:true}
  ],
  init(){
    if(this.ctx) return;
    try{
      this.ctx=new (window.AudioContext||window.webkitAudioContext)();
      this.master=this.ctx.createGain();this.master.gain.value=.55;this.master.connect(this.ctx.destination);
      this.musicGain=this.ctx.createGain();this.musicGain.gain.value=.5;this.musicGain.connect(this.master);
      const len=this.ctx.sampleRate*1.2;this.noiseBuf=this.ctx.createBuffer(1,len,this.ctx.sampleRate);
      const d=this.noiseBuf.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
      // motor
      this.engineOsc=this.ctx.createOscillator();this.engineOsc.type='sawtooth';this.engineOsc.frequency.value=55;
      this.engineFilter=this.ctx.createBiquadFilter();this.engineFilter.type='lowpass';this.engineFilter.frequency.value=320;
      this.engineGain=this.ctx.createGain();this.engineGain.gain.value=0;
      this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);this.engineOsc.start();
      // sirene
      this.sirenOsc=this.ctx.createOscillator();this.sirenOsc.type='triangle';this.sirenOsc.frequency.value=800;
      this.sirenGain=this.ctx.createGain();this.sirenGain.gain.value=0;
      this.sirenOsc.connect(this.sirenGain).connect(this.master);this.sirenOsc.start();
      this.nextTime=this.ctx.currentTime+.1;
      this.timer=setInterval(()=>this.schedule(),80);
    }catch(e){console.warn('Audio niet beschikbaar',e);}
  },
  resume(){ if(this.ctx&&this.ctx.state==='suspended')this.ctx.resume(); },
  freq(root,semi){return root*Math.pow(2,semi/12);},
  schedule(){
    if(!this.ctx)return;
    const st=this.stations[this.radio];
    if(this.radio===0||!st.roots){this.nextTime=Math.max(this.nextTime,this.ctx.currentTime+.05);return;}
    const spb=60/st.tempo/4; // 16de noot
    // na een lange pauze/tabswitch niet honderden noten in één keer inplannen (vastloper)
    if(this.nextTime<this.ctx.currentTime-.25)this.nextTime=this.ctx.currentTime+.05;
    let guard=0;
    while(this.nextTime<this.ctx.currentTime+.18&&guard++<24){
      this.playStep(this.step,this.nextTime,st,spb);
      this.step=(this.step+1)%64;this.nextTime+=spb;
    }
  },
  playStep(step,t,st,spb){
    const bar=Math.floor(step/16),s16=step%16,root=st.roots[bar%st.roots.length];
    const ctx=this.ctx,out=this.musicGain;
    // kick
    if(st.kick&&(s16%4===0)){
      const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';
      o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(38,t+.11);
      g.gain.setValueAtTime(.8,t);g.gain.exponentialRampToValueAtTime(.001,t+.13);
      o.connect(g).connect(out);o.start(t);o.stop(t+.14);
    }
    // hat
    if(s16%4===2){
      const src=ctx.createBufferSource();src.buffer=this.noiseBuf;
      const f=ctx.createBiquadFilter();f.type='highpass';f.frequency.value=6500;
      const g=ctx.createGain();g.gain.setValueAtTime(.14,t);g.gain.exponentialRampToValueAtTime(.001,t+.05);
      src.connect(f).connect(g).connect(out);src.start(t);src.stop(t+.06);
    }
    // bas (8sten)
    if(s16%2===0){
      const pat=[0,0,12,0,0,7,0,10];const semi=pat[Math.floor(s16/2)%8];
      const o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();
      o.type=st.bass;o.frequency.value=this.freq(root,semi);
      f.type='lowpass';f.frequency.value=st.funk?900:520;
      g.gain.setValueAtTime(.26,t);g.gain.exponentialRampToValueAtTime(.01,t+spb*1.8);
      o.connect(f).connect(g).connect(g);g.connect(out);o.start(t);o.stop(t+spb*2);
    }
    // pad aan het begin van de maat
    if(s16===0){
      const chord=[0,3,7,12];
      chord.forEach(semi=>{
        const o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();
        o.type=st.wave;o.frequency.value=this.freq(root*2,semi);o.detune.value=rand(-6,6);
        f.type='lowpass';f.frequency.value=st.funk?1600:1100;
        const dur=spb*16;
        g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(.055,t+.4);
        g.gain.setValueAtTime(.055,t+dur-.4);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
        o.connect(f).connect(g);g.connect(out);o.start(t);o.stop(t+dur+.05);
      });
    }
    // sparkle-melodie op 16den
    const scale=[0,3,5,7,10,12,15];
    if(s16%2===1&&Math.random()<.55){
      const semi=choice(scale)+12;
      const o=ctx.createOscillator(),g=ctx.createGain();
      o.type=st.funk?'square':'sawtooth';o.frequency.value=this.freq(root*2,semi);
      const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=2400;
      g.gain.setValueAtTime(.06,t);g.gain.exponentialRampToValueAtTime(.001,t+.22);
      o.connect(f).connect(g);g.connect(out);o.start(t);o.stop(t+.25);
    }
  },
  beep(freq,dur=.12,type='square',vol=.15){
    if(!this.ctx)return;const t=this.ctx.currentTime;
    const o=this.ctx.createOscillator(),g=this.ctx.createGain();o.type=type;o.frequency.value=freq;
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    o.connect(g).connect(this.master);o.start(t);o.stop(t+dur+.02);
  },
  noiseHit(dur=.18,vol=.3,freq=1200){
    if(!this.ctx)return;const t=this.ctx.currentTime;
    const s=this.ctx.createBufferSource();s.buffer=this.noiseBuf;s.loop=true;
    const f=this.ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=freq;
    const g=this.ctx.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    s.connect(f).connect(g).connect(this.master);s.start(t);s.stop(t+dur+.02);
  },
  cash(){this.beep(880,.09,'square',.12);setTimeout(()=>this.beep(1320,.16,'square',.12),70);},
  pickup(){this.beep(660,.1,'triangle',.2);setTimeout(()=>this.beep(990,.18,'triangle',.2),80);},
  punch(){this.noiseHit(.09,.35,700);},
  gunshot(kind='pistol'){
    if(!this.ctx)return;
    const t=this.ctx.currentTime+.001;
    const dur=kind==='shotgun'?.32:kind==='pistol'?.17:.08;
    const vol=kind==='shotgun'?.85:kind==='pistol'?.6:.34;
    // scherpe knal (gefilterde ruis)
    const src=this.ctx.createBufferSource();src.buffer=this.noiseBuf;
    const f=this.ctx.createBiquadFilter();f.type='lowpass';
    f.frequency.setValueAtTime(kind==='shotgun'?1500:kind==='pistol'?2600:3200,t);
    f.frequency.exponentialRampToValueAtTime(kind==='shotgun'?180:450,t+dur);
    const g=this.ctx.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
    src.connect(f);f.connect(g);g.connect(this.master);src.start(t);src.stop(t+dur+.02);
    // lage dreun
    const o=this.ctx.createOscillator(),og=this.ctx.createGain();o.type='sine';
    o.frequency.setValueAtTime(kind==='shotgun'?95:160,t);
    o.frequency.exponentialRampToValueAtTime(kind==='shotgun'?32:55,t+dur*.85);
    og.gain.setValueAtTime(vol*.7,t);og.gain.exponentialRampToValueAtTime(.001,t+dur*.9);
    o.connect(og);og.connect(this.master);o.start(t);o.stop(t+dur+.02);
  },
  dryFire(){this.beep(170,.045,'square',.05);},
  reloadStart(){this.noiseHit(.06,.16,700);this.beep(230,.05,'square',.045);},
  reloadDone(){this.noiseHit(.05,.2,900);this.beep(420,.07,'square',.06);},
  bulletHit(){this.noiseHit(.055,.2,1300);},
  crash(intensity=1){this.noiseHit(.25,.4*intensity,900);this.beep(70,.2,'sine',.3*intensity);},
  door(){this.noiseHit(.07,.25,500);this.beep(160,.08,'sine',.2);},
  horn(){this.beep(370,.32,'sawtooth',.12);this.beep(440,.32,'sawtooth',.12);},
  missionDone(){[523,659,784,1046].forEach((f,i)=>setTimeout(()=>this.beep(f,.22,'square',.13),i*110));},
  missionFail(){[392,330,262,196].forEach((f,i)=>setTimeout(()=>this.beep(f,.25,'sawtooth',.1),i*130));},
  explosion(){this.noiseHit(.8,.7,420);this.beep(48,.7,'sine',.6);},
  trainHorn(){if(!this.ctx)return;const t=this.ctx.currentTime;[311,370].forEach(f=>{const o=this.ctx.createOscillator(),g=this.ctx.createGain();o.type='sawtooth';o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.09,t+.15);g.gain.setValueAtTime(.09,t+1.1);g.gain.exponentialRampToValueAtTime(.0001,t+1.5);o.connect(g).connect(this.master);o.start(t);o.stop(t+1.6);});},
  setEngine(speed,maxSpeed,active,profile=null){
    if(!this.ctx||!this.engineGain)return;
    const p=profile||{};
    const ev=p.type==='ev';
    const sp=Math.abs(speed);
    const target=active?(ev?.035:.05)+sp/Math.max(1,maxSpeed)*(ev?.05:.09) : 0;
    this.engineGain.gain.setTargetAtTime(target,this.ctx.currentTime,.08);
    if(this.engineOsc.type!== (ev?'sine':p.type==='diesel'?'square':'sawtooth')){
      this.engineOsc.type=ev?'sine':p.type==='diesel'?'square':'sawtooth';
    }
    const base=ev?(p.idleHz||900)/3:(p.idleHz||44);
    const per=ev?(p.hzPerMs||26):(p.hzPerMs||3.3);
    this.engineOsc.frequency.setTargetAtTime(base+sp*per,this.ctx.currentTime,.06);
    const filter=ev?(p.filter||2600):(p.filter||300)+sp*(ev?18:9);
    this.engineFilter.frequency.setTargetAtTime(filter,this.ctx.currentTime,.1);
  },
  setSiren(vol){
    if(!this.ctx||!this.sirenGain)return;
    this.sirenGain.gain.setTargetAtTime(clamp(vol,0,.16),this.ctx.currentTime,.15);
    this.sirenOsc.frequency.setTargetAtTime(700+Math.sin(performance.now()*.006)*180,this.ctx.currentTime,.05);
  },
  cycleRadio(){
    this.radio=(this.radio+1)%this.stations.length;
    this.step=0;if(this.ctx)this.nextTime=this.ctx.currentTime+.06;
    return this.stations[this.radio].name;
  },
  message(){this.beep(880,.07,'triangle',.11);setTimeout(()=>this.beep(1175,.12,'triangle',.1),85);},
  ring(){this.beep(740,.28,'sine',.12);setTimeout(()=>this.beep(988,.28,'sine',.12),260);},
  talk(){this.beep(320,.035,'sine',.035);},
  machine(){this.noiseHit(.18,.09,900);this.beep(120,.2,'sawtooth',.035);},
  malfunction(){this.beep(180,.35,'square',.11);this.noiseHit(.22,.12,700);},
  repair(){this.noiseHit(.08,.14,1200);setTimeout(()=>this.beep(520,.1,'triangle',.08),110);},
  cabinet(){this.noiseHit(.06,.14,520);this.beep(140,.08,'sine',.08);},
  unlock(){this.beep(660,.09,'triangle',.09);setTimeout(()=>this.beep(990,.14,'triangle',.08),90);},
  reputation(){[523,659,880].forEach((f,i)=>setTimeout(()=>this.beep(f,.16,'triangle',.09),i*90));},
  warning(){this.beep(440,.16,'square',.08);setTimeout(()=>this.beep(330,.22,'square',.08),160);},
  step(){this.noiseHit(.035,.045,520);},
  conflict(){this.noiseHit(.12,.28,650);this.beep(110,.18,'sawtooth',.08);}
};

