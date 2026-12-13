/* Hervatbare wachtrij met herhaalpogingen en exponentiële backoff (puur; persistentie doet de aanroeper). */
export class JobQueue{
  constructor(state){this.items=state?.items||{};this.maxAttempts=state?.maxAttempts||5;}
  add(key,payload){if(!this.items[key])this.items[key]={key,payload,status:'pending',attempts:0,notBefore:0};return this;}
  /** Volgende uitvoerbare job; 'running'-jobs uit een onderbroken run worden opnieuw opgepakt (hervatten). */
  next(now=Date.now()){for(const it of Object.values(this.items)){if((it.status==='pending'||it.status==='running'||it.status==='retry')&&it.notBefore<=now)return it;}return null;}
  start(it){it.status='running';it.attempts++;}
  done(it,result){it.status='done';it.result=result;delete it.error;}
  fail(it,err,{retryAfterMs=0,now=Date.now()}={}){
    it.error=String(err?.message||err);
    if(it.attempts>=this.maxAttempts){it.status='failed';return;}
    it.status='retry';it.notBefore=now+Math.max(retryAfterMs,Math.min(60000,1000*2**it.attempts));
  }
  counts(){const c={pending:0,running:0,retry:0,done:0,failed:0};for(const it of Object.values(this.items))c[it.status]=(c[it.status]||0)+1;return c;}
  /** Wachttijd tot de eerstvolgende retry (ms) of null. */
  waitMs(now=Date.now()){let m=null;for(const it of Object.values(this.items))if(it.status==='retry')m=m===null?it.notBefore-now:Math.min(m,it.notBefore-now);return m===null?null:Math.max(0,m);}
  toJSON(){return {maxAttempts:this.maxAttempts,items:this.items};}
}
