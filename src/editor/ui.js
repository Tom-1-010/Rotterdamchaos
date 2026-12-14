/* DOM-opbouw en stijl van de editor (geen logica). Panelen: links hiërarchie/categorieën, rechts eigenschappen, onder tabbladen. */
export const CSS=`
#rc-editor{position:fixed;inset:0;z-index:50;pointer-events:none;font:12px/1.35 system-ui,sans-serif;color:#d8dde3}
#rc-editor *{box-sizing:border-box}
#rc-editor .pn{position:absolute;background:rgba(22,25,30,.94);border:1px solid #333a44;pointer-events:auto;overflow:auto}
#rc-editor .l{left:0;top:34px;bottom:190px;width:250px}
#rc-editor .r{right:0;top:34px;bottom:190px;width:290px}
#rc-editor .b{left:0;right:0;bottom:0;height:190px;display:flex;flex-direction:column}
#rc-editor .tb{left:0;right:0;top:0;height:34px;display:flex;gap:6px;align-items:center;padding:0 8px}
#rc-editor h4{margin:0;padding:5px 8px;background:#2a303a;font-size:11px;letter-spacing:.06em;text-transform:uppercase;position:sticky;top:0}
#rc-editor button,#rc-editor select,#rc-editor input,#rc-editor textarea{background:#2b323d;color:#e6eaee;border:1px solid #434c59;border-radius:3px;padding:3px 6px;font:inherit}
#rc-editor button{cursor:pointer}#rc-editor button:hover{background:#3a4452}#rc-editor button.on{background:#2f6fda;border-color:#5b95f0}
#rc-editor .row{display:flex;gap:4px;align-items:center;padding:2px 8px}#rc-editor .row label{width:74px;color:#98a2af;flex:none}
#rc-editor .row input,#rc-editor .row select{flex:1;min-width:0}
#rc-editor .it{padding:2px 8px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#rc-editor .it:hover{background:#2c3440}#rc-editor .it.sel{background:#2f6fda}
#rc-editor .grp{padding:3px 8px;color:#8fb4ff;background:#1b1f26;cursor:pointer}
#rc-editor .tabs{display:flex;flex-wrap:wrap;gap:2px;background:#1b1f26;padding:3px 6px}#rc-editor .tabs button.on{background:#2f6fda}
#rc-editor .body{flex:1;overflow:auto;padding:4px 8px;font-family:ui-monospace,monospace;font-size:11px}
#rc-editor .log{white-space:pre-wrap;word-break:break-word}#rc-editor .err{color:#ff8b8b}#rc-editor .warn{color:#ffd277}
#rc-editor canvas{background:#111;border:1px solid #333}
#rc-editor .spacer{flex:1}
#rc-editor .vstudio-title{padding:4px 0 6px;color:#9fc2ff;font-weight:700}
#rc-editor input[type=range]{padding:0}
`;
export function el(tag,attrs={},...kids){
  const e=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(v!==false&&v!==undefined)e.setAttribute(k,v===true?'':v);}
  for(const c of kids.flat())if(c!=null)e.append(c.nodeType?c:document.createTextNode(c));
  return e;
}
export function mountShell(){
  const style=el('style',{},CSS);document.head.append(style);
  const root=el('div',{id:'rc-editor'});
  const toolbar=el('div',{class:'pn tb'}),left=el('div',{class:'pn l'}),right=el('div',{class:'pn r'}),bottom=el('div',{class:'pn b'});
  root.append(toolbar,left,right,bottom);document.body.append(root);
  return {root,toolbar,left,right,bottom,style,destroy(){root.remove();style.remove();}};
}
