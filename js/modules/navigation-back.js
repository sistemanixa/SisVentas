/* Un solo retorno visible por módulo; respeta los retornos de sus vistas internas. */
(function(){
'use strict';
if(window.SVBackNavigation?.rememberList)return;
const listPages=new Set(['ordenes','ordentrabajo','caja','facturas','relevamientos']);
const positions=new Map();
let restoring=null,lastControl=null;
function cancelPosition(){
  restoring?.observer?.disconnect();
  restoring=null;
}
function rememberList(page,to,back){
  cancelPosition();
  const name=page?.id?.replace(/^page-/,'');
  if(!back)positions.delete(to);
  if(!listPages.has(name)||name===to||back||!window.fbDB||window._impersonacionOriginal)return;
  const valid=window.svCapturarContextoOperacion?.(),db=window.fbDB;
  if(!valid?.()||!window.permisoModulo?.(name))return;
  const active=page.contains(document.activeElement)?document.activeElement:lastControl;
  const control=active&&page.contains(active)?active:null;
  const field=control?.id, key=control?.dataset?.otReturnKey;
  const survey=control?.closest?.('details[data-survey-key]')?.dataset.surveyKey;
  const content=document.querySelector('.content');
  const offsets=[document.scrollingElement,content,...page.querySelectorAll('.table-wrap,[data-scroll-list]')]
    .filter(el=>el&&(el.scrollTop||el.scrollLeft)).map(el=>({el,x:el.scrollLeft,y:el.scrollTop}));
  positions.set(name,{page,control,field,key,survey,offsets,
    list:name==='relevamientos'&&!!page.querySelector('.rel-saved'),
    valid:()=>valid()&&db===window.fbDB&&!window._impersonacionOriginal&&window.permisoModulo(name)&&page===document.getElementById('page-'+name)});
  lastControl=null;
}
function returningList(name){
  const saved=positions.get(name);
  return !!(window._svNavegandoAtras&&saved?.valid()&&saved.list);
}
function restoreList(name){
  const saved=positions.get(name);
  positions.delete(name);
  if(!window._svNavegandoAtras||!saved?.valid())return;
  const {page,field,key,survey,offsets}=saved;
  const initial=document.activeElement;
  restoring=saved;
  function apply(){
    if(restoring!==saved)return;
    if(document.hidden||!saved.valid()||page!==document.querySelector('.page.active'))return cancelPosition();
    if(saved.list&&!page.querySelector('.rel-saved'))return;
    const find=(selector,prop,value)=>Array.from(page.querySelectorAll(selector)).find(el=>el.dataset[prop]===value);
    let target=saved.control;
    if(!target?.isConnected||!page.contains(target)){
      target=field?document.getElementById(field):key?find('[data-ot-return-key]','otReturnKey',key):
        survey?find('details[data-survey-key]','surveyKey',survey)?.querySelector('summary'):null;
    }
    if(target&&page.contains(target)&&document.activeElement===initial&&target.getClientRects().length)
      target.focus({preventScroll:true});
    for(const {el,x,y} of offsets)if(el.isConnected){el.scrollLeft=x;el.scrollTop=y;}
    if(offsets.every(({el,x,y})=>!el.isConnected||(el.scrollTop===y&&el.scrollLeft===x)))cancelPosition();
  }
  if(window.MutationObserver){
    saved.observer=new window.MutationObserver(apply);
    saved.observer.observe(page,{childList:true,subtree:true});
  }
  requestAnimationFrame(apply);
}
document.addEventListener('focusin',e=>{if(e.target?.closest?.('.page.active'))lastControl=e.target;});
for(const type of ['pointerdown','wheel','touchstart','keydown'])document.addEventListener(type,cancelPosition,{capture:true,passive:true});

function svSincronizarVolverGlobal() {
  var barra = document.querySelector('.sv-retorno-modulo');
  if (!barra) return;
  var pagina = document.querySelector('.page.active');
  var propio = pagina && Array.from(pagina.querySelectorAll('button,a')).some(function(b) {
    return /^(?:[\s\uE000-\uF8FF←↩]*)(?:Volver|Atrás)(?:\s|$)/i.test(b.textContent.trim()) && _svElementoVisible(b);
  });
  var actual = pagina ? String(pagina.id || '').replace(/^page-/, '') : '';
  var anterior = (window._svHistorialPaginas || []).some(function(id) {
    return id && id !== actual && document.getElementById('page-' + id) && typeof window.permisoModulo === 'function' && window.permisoModulo(id);
  });
  var ocultar = actual === 'dashboard' || !!propio || !anterior;
  if (barra.hidden !== ocultar) barra.hidden = ocultar;
}
var _svVolverPendiente = false;
function svProgramarVolverGlobal() {
  if (_svVolverPendiente) return;
  _svVolverPendiente = true;
  requestAnimationFrame(function(){_svVolverPendiente=false;svSincronizarVolverGlobal();});
}
function start(){
  svSincronizarVolverGlobal();
  var contenido = document.querySelector('.content');
  if(contenido && window.MutationObserver) new MutationObserver(svProgramarVolverGlobal).observe(contenido,{subtree:true,childList:true,attributes:true,attributeFilter:['style','class','hidden']});
}

// Only entries owned by this document have a known neighbour. Never infer
// adjacency from history.length, the hash, a referrer or a stored page name.
const entries=new Map();
let here=null, pending=null, serial=0, retired=0, owner=null;
const prefix=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-';
const historyEntry=()=>entries.get(window.history?.state?.svCursor);
function saveStack(stack){
  if(!Array.isArray(window._svHistorialPaginas))return;
  window._svHistorialPaginas.splice(0,window._svHistorialPaginas.length,...stack);
  window._svGuardarHistorialPaginas?.();
  svProgramarVolverGlobal();
}
// Internal views do not create history entries. Only the top registration
// can answer. A stale release cannot remove a newer view.
const levels=[];
const pageId=()=>document.querySelector('.page.active')?.id;
function registerLevel({canLeave=()=>true,back}={}){
  const page=pageId();
  if(!page||typeof back!=='function'||typeof canLeave!=='function')
    throw TypeError('Falta la vista activa o la acción de retorno.');
  live();
  const item={page,back,canLeave,valid:window.svCapturarContextoOperacion(),db:window.fbDB};
  if(pending?.level&&!pending.restore&&!pending.closing)pending=null;
  levels.push(item);
  return function release(){
    const index=levels.indexOf(item);
    if(index!==-1)levels.splice(index,1);
    if(pending?.level===item&&!pending.restore&&!pending.closing)pending=null;
  };
}
function retainPage(page){
  for(let i=levels.length-1;i>=0;i--){
    if(levels[i].page!=='page-'+page)levels.splice(i,1);
  }
}
function topLevel(){
  const item=levels[levels.length-1];
  return item?.page===pageId()?item:null;
}
function consumeLevel(){
  const item=topLevel();
  if(!item)return false;
  if(pending||!live())return true;
  const wait={level:item};
  pending=wait;
  function current(){
    if(pending!==wait||topLevel()!==item||!live())return false;
    if(item.db===window.fbDB&&item.valid())return true;
    invalidate();
    return false;
  }
  function finish(allow){
    try{
      if(allow!==true||!current())return;
      wait.closing=true;
      if(item.back()===true){
        const index=levels.indexOf(item);
        if(index!==-1)levels.splice(index,1);
      }
    }finally{if(pending===wait)pending=null;}
  }
  let answer;
  try{answer=current()&&item.canLeave();}catch{answer=false;}
  if(answer&&typeof answer.then==='function')Promise.resolve(answer).then(finish,()=>finish(false));
  else finish(answer);
  return true;
}
function invalidate(){
  cancelPosition();positions.clear();lastControl=null;
  levels.length=0;
  here=pending=owner=null;
  retired=serial;
  entries.clear();
}
function live(){
  if(!here)return true;
  if(here.valid()&&here.db===window.fbDB)return true;
  invalidate();
  return false;
}
function record(page,url,replace,previous,stack){
  const id=prefix+(++serial);
  const state=replace?{...window.history.state}:{};
  const entry={id,page,previous,stack:stack.slice(-30),db:window.fbDB,
    valid:window.svCapturarContextoOperacion()};
  window.history[replace?'replaceState':'pushState']({...state,sisventasPage:page,svCursor:id},'',url);
  entries.set(id,entry);
  if(entries.size>32)entries.delete(entries.keys().next().value);
  here=entry;
}
function route(page,url,replace,returning){
  const h=window.history;
  if(!h?.replaceState||!h.back||!h.go||typeof window.svCapturarContextoOperacion!=='function')return false;
  live();
  retainPage(page);
  const stack=window._svHistorialPaginas||[];
  const same=window.location.hash==='#/'+encodeURIComponent(page);
  if(same&&here&&historyEntry()===here&&here.page===page)return true;
  const replacing=!!(replace||returning||same);
  const top=stack[stack.length-1];
  if(!replacing&&!here&&top&&window.location.hash==='#/'+encodeURIComponent(top)&&!h.state?.svCursor&&!h.state?.svPurchaseOrderDetail){
    record(top,window.location.pathname+window.location.search+window.location.hash,true,null,stack.slice(0,-1));
  }
  const parent=!replacing&&here&&historyEntry()===here&&!h.state?.svPurchaseOrderDetail&&here.page===top?here.id:null;
  pending=null;
  record(page,url,replacing,parent,returning&&top===page?stack.slice(0,-1):stack);
  return true;
}
// One opt-in guard for the currently mounted editor. No implicit save/discard.
function guard(check){
  if(typeof check!=='function')throw TypeError('Falta la consulta de salida.');
  const token={check,page:document.querySelector('.page.active')?.id};
  owner=token;
  return ()=>{if(owner===token)owner=null;};
}
function ask(from,to,resume,cancel){
  const token=owner;
  if(!token||token.page!=='page-'+from)return false;
  const entry=window.history.state?.svCursor,wait={asking:true,entry};
  pending=wait;
  function finish(ok){
    if(pending!==wait||!live())return;
    pending=null;
    if(entry!==window.history.state?.svCursor||document.querySelector('.page.active')?.id!=='page-'+from)return;
    if(ok!==true||owner!==token){cancel();return;}
    pending={approved:true};
    try{resume();}finally{if(pending?.approved)pending=null;}
  }
  let answer;
  try{answer=token.check({from,to});}catch{answer=false;}
  Promise.resolve(answer).then(finish,()=>finish(false));
  return true;
}
function back(page,target){
  if(!live()||(pending&&!pending.approved))return true;
  if(!pending&&ask(page,target,()=>window.volverAtrasSisVentas(),()=>{}))return true;
  if(!here||historyEntry()!==here||here.page!==page||window.history.state?.svPurchaseOrderDetail)return false;
  const parent=entries.get(here.previous);
  if(!parent||parent.page!==target)return false;
  pending={id:parent.id,allowed:pending?.approved===true};
  try{window.history.back();}catch(e){pending=null;throw e;}
  return true;
}
function beforePop(page,actual){
  if(!live())return true;
  const dest=historyEntry();
  // Discard late traversals after session invalidation, including hashchange.
  const key=window.history?.state?.svCursor;
  if(!dest&&typeof key==='string'&&key.startsWith(prefix)&&Number(key.slice(prefix.length))<=retired)return true;
  if(pending?.asking){
    if(pending.entry!==key&&here&&dest){
      pending=null;
      if(dest!==here)afterPop(page,actual,'page-'+actual);
    }
    return true;
  }
  if(pending?.restore){
    if(dest===here&&page===actual){
      const item=pending.level;
      pending=null;
      if(item&&topLevel()===item)window.volverAtrasSisVentas();
    }
    return true;
  }
  const item=topLevel();
  if(item&&here&&dest&&dest!==here&&dest.page===page&&here.page===actual){
    // Compensate only traversals inside this document. The matching
    // hashchange is swallowed while waiting for the original entry.
    const step=distance(here,dest)||-distance(dest,here);
    if(step){
      pending={restore:true,level:pending?.level?null:item};
      try{window.history.go(step);}catch(e){pending=null;throw e;}
      return true;
    }
  }
  if(item&&pending?.level)return true;
  const allowed=pending?.approved||(pending?.allowed&&pending.id===dest?.id);
  pending=null;
  if(here&&dest&&dest.page===page&&page!==actual&&actual==='productos'&&window.cerrarAccionesProducto?.()){
    afterPop(page,actual,'page-'+actual);
    return true;
  }
  if(!allowed&&here&&dest&&dest.page===page&&page!==actual&&
     ask(actual,page,()=>window._svAbrirRutaActual(),()=>afterPop(page,actual,'page-'+actual)))return true;
  if(page===actual&&dest?.page===page)here=dest;
  return false;
}
function distance(start,end){
  let steps=0;
  for(let item=start;item;item=entries.get(item.previous)){
    if(item===end)return steps;
    steps++;
  }
  return 0;
}
function afterPop(page,actual,visible){
  if(!live())return true;
  const dest=historyEntry();
  if(!here||!dest||dest.page!==page||here.page!==actual)return false;
  if(visible==='page-'+page){
    retainPage(page);
    here=dest;
    saveStack(dest.stack);
    return true;
  }
  // A veto leaves the editor mounted. Undo only the browser traversal.
  if(visible==='page-'+actual){
    const step=distance(here,dest)||-distance(dest,here);
    if(step){
      pending={restore:true};
      try{window.history.go(step);}catch(e){pending=null;throw e;}
    }
  }
  return true;
}

window.SVBackNavigation=Object.freeze({schedule:svProgramarVolverGlobal,sync:svSincronizarVolverGlobal,
  rememberList,returningList,restoreList,route,back,beforePop,afterPop,busy:()=>!!pending&&!pending.approved&&live(),invalidate,guard,registerLevel,consumeLevel});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
