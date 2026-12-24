(function(root){'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const allowed=()=>root.currentRole==='admin'&&!root._impersonacionOriginal&&!!root.permisoModulo?.('ordenes')&&!!root.permisoModulo?.('productos');
function countJournal(root,actor,current){
 const db=root.fbDB,user=root.fbAuth.currentUser,base=db.app.options.databaseURL.replace(/\/$/,'');
 const prefix='sv:count:1:'+encodeURIComponent(JSON.stringify([base,actor.uid]))+':';
 const slot=key=>prefix+encodeURIComponent(key);
 function check(){
  if(!current()||root.fbDB!==db||root.fbAuth.currentUser!==user||user.uid!==actor.uid||
     actor.role!=='admin'||actor.viewing||!root.localStorage||!root.navigator?.locks?.request)
   throw Error('Verificá la sesión, los permisos y el almacenamiento del navegador.');
 }
 const pending=key=>{check();return root.localStorage.getItem(slot(key))!==null;};
 const lock=(key,fn)=>{
  check();
  return root.navigator.locks.request(slot(key),{ifAvailable:true},async held=>{
   check();
   if(!held)throw Error('Hay otro recuento en curso para este producto.');
   return fn(root.localStorage,slot(key));
  });
 };
 async function digest(key,id,physical,read,event){
  const pairs=Object.keys(event).sort().map(k=>[k,event[k]]);
  const bytes=new TextEncoder().encode(JSON.stringify([slot(key),id,physical,read,pairs]));
  const hash=await root.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 }
 function clear(store,path,raw){
  check();
  if(store.getItem(path)!==raw)throw Error('Cambió el intento de recuento.');
  store.removeItem(path);
  if(store.getItem(path)!==null)throw Error('Verificá de nuevo el recuento.');
 }
 function save(key,baseRow,command){
  return lock(key,async(store,path)=>{
   if(pending(key))throw Error('Hay un recuento pendiente de verificar.');
   const next=root.SVInventoryCountModel.plan(baseRow,command);
   const id=command.id,physical=next.stockFlowRevision,read=(command.expectedReadRevision??0)+1;
   if(command.uid!==actor.uid||!Number.isSafeInteger(read)||read<1||!root.SVOperationalReadModel.key(key)||
      command.expectedRevision===undefined||baseRow?.ajustesConteo?.[id])throw Error('Actualizá el producto antes de contar.');
   const hash=await digest(key,id,physical,read,next.ajustesConteo[id]);
   check();
   const raw=JSON.stringify({id,physical,read,hash});
   const result=await root.SVOperationalWrites.recountTracked(key,command,()=>{
    check();
    if(pending(key))throw Error('Hay otro recuento en curso.');
    store.setItem(path,raw);
    if(store.getItem(path)!==raw)throw Error('No se pudo conservar el intento.');
   });
   if(!result?.committed||!result.value)throw Error('No se confirmó el ajuste.');
   if(pending(key))clear(store,path,raw);
   return result;
  });
 }
 function resolve(key){
  return lock(key,async(store,path)=>{
   const raw=store.getItem(path);
   if(raw===null)return null;
   const {id,physical,read,hash}=JSON.parse(raw);
   const M=root.SVOperationalReadModel,domain='inventario_operativo';
   const uncertain=()=>{throw Error('No se pudo comprobar el recuento. No vuelvas a cargarlo.');};
   if(!M.key(key)||!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.(?:firebaseio\.com|firebasedatabase\.app)$/i.test(base)||
      typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(id)||![physical,read].every(x=>Number.isSafeInteger(x)&&x>0)||
      raw!==JSON.stringify({id,physical,read,hash}))uncertain();
   const token=await user.getIdToken();
   check();
   if(!token)uncertain();
   const [row,mirror]=await Promise.all(['sisventas',M.index].map(async parent=>{
    const url=new URL(base+'/'+parent+'/'+domain+'/'+encodeURIComponent(key)+'.json');
    url.searchParams.set('auth',token);
    const response=await root.fetch(url.href,{cache:'no-store',credentials:'omit',redirect:'error',signal:actor.signal});
    if(!response.ok)uncertain();
    return response.json();
   }));
   check();
   const event=row?.ajustesConteo?.[id];
   if(!event||!mirror||event.usuarioUid!==actor.uid||event.tipo!=='conteo_oficina'||
      !Number.isSafeInteger(row._svReadRevision)||row._svReadRevision<read||
      typeof row._svReadOperation!=='string'||!row._svReadOperation.trim()||
      (row._svReadRevision===read)!==(row._svReadOperation===id)||
      (row._svReadRevision===read&&row.stockFlowRevision!==physical)||
      !Number.isFinite(row.general)||row.general<0||
      ['general','stockFlowRevision','_svReadRevision','_svReadOperation'].some(k=>row[k]!==mirror[k])||
      hash!==await digest(key,id,physical,read,event))uncertain();
   root.SVInventoryCountModel.plan(row,{id,uid:actor.uid,ts:event.fecha,count:event.cantidadContada,
    reason:event.motivo,expectedGeneral:event.cantidadAnterior,expectedRevision:physical-1});
   const value={...M.summary(domain,row),_svSummary:true};
   clear(store,path,raw);
   return value;
  });
 }
 return {pending,save,resolve};
}
function open(){
 if(!allowed()){root.notify?.('Sólo el administrador puede ajustar existencias.');return;}
 const state=root.SisVentasCompras?.state,model=root.SVInventoryCountModel;if(!state||!model||document.getElementById('sv-inventory-count'))return;
 const session=root.SVV4Session.bind(root),actor=session.capture();
 if(!state.started||!state.loaded?.inventario_operativo||state.errors?.inventario_operativo||
    !state.readContext?.valid?.()||state.readContext.db!==root.fbDB||state.readContext.user!==root.fbAuth.currentUser){
   root.notify?.('Esperá a que el stock esté actualizado antes de contar.');return;
 }
 const valid=()=>session.current(actor)&&allowed()&&state.readContext?.valid?.()&&state.started&&!state.errors?.inventario_operativo;
 const journal=countJournal(root,actor,valid);
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const rows=new Map(),inventory=state.inventory||{};
 for(const p of Object.values(root.prodData||root.productosData||{})){
  if(!p||root.esProductoManoDeObra?.(p)||p.esManoDeObra===true||/SERVICIO|MANO DE OBRA/i.test(String(p.tipo||'')+' '+String(p.categoria||'')))continue;
  const key=String(root._claveInventarioProducto?.(p)||p.fbKey||p.codigo||p.cod||'');if(!key||/[.#$\[\]\/]/.test(key))continue;
  rows.set(key,{key,catalogKey:p.fbKey,code:p.codigo||p.cod||key,name:p.nombre||p.descripcion||'Producto',unit:p.unidad||'Unidad',image:p.imagenUrl||''});
 }
 for(const [key,inv] of Object.entries(inventory))if(!rows.has(key)&&!/[.#$\[\]\/]/.test(key))rows.set(key,{key,code:inv.codigo||key,name:inv.descripcion||'Producto',unit:inv.unidad||'Unidad',image:inv.imagenUrl||''});
 const clone=v=>JSON.parse(JSON.stringify(v||{}));
 for(const r of rows.values()){r.initial=!Object.hasOwn(inventory,r.key);r.base=clone(inventory[r.key]);r.value=String(Number(r.base.general)||0);r.whole=/^(unidad|unidades|u|un|ud|uds)$/i.test(r.unit);}
 const focus=document.activeElement,overflow=document.body.style.overflow,dialog=document.createElement('dialog');let busy=false,dirty=new Set(),errors=new Map();
 dialog.id='sv-inventory-count';dialog.className='modal';dialog.style.cssText='width:min(1100px,96vw);max-width:1100px;max-height:92dvh;margin:auto;padding:0;background:var(--bg2);color:var(--text);border:1px solid var(--border2);border-radius:14px;overflow:hidden';
 dialog.innerHTML='<style>#sv-inventory-count[open]{display:flex;flex-direction:column}#sv-inventory-count .ic-head,#sv-inventory-count .ic-foot{padding:12px 16px;background:var(--bg2);flex:none}#sv-inventory-count .ic-head{border-bottom:1px solid var(--border)}#sv-inventory-count .ic-foot{border-top:1px solid var(--border);display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}#sv-inventory-count .ic-row{display:grid;grid-template-columns:48px minmax(0,1fr) 160px;align-items:center;gap:10px;padding:10px 4px;border-bottom:1px solid var(--border)}#sv-inventory-count .ic-qty{display:flex;align-items:center;gap:4px}#sv-inventory-count .ic-qty button{min-width:36px;min-height:40px;padding:4px}#sv-inventory-count .ic-qty input{width:76px;min-height:40px;text-align:center;padding:4px}#sv-inventory-count .ic-copy{min-width:0;overflow-wrap:anywhere}#sv-inventory-count .ic-copy small{display:block;color:var(--text3);font-size:11px}#sv-inventory-count .ic-error{grid-column:2/-1;color:var(--amber);font-size:12px}#sv-inventory-count .ic-detail{font-size:12px;color:var(--text2)}@media(max-width:520px){#sv-inventory-count .ic-row{grid-template-columns:40px minmax(0,1fr);gap:8px}#sv-inventory-count .ic-qty{grid-column:2;justify-self:end}#sv-inventory-count .ic-row .oc-product-thumb{width:40px!important;height:40px!important}#sv-inventory-count .ic-head,#sv-inventory-count .ic-foot{padding:10px}}</style><div class="ic-head"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><strong>Stock de oficina</strong><button type="button" class="btn btn-sm" data-close aria-label="Cerrar auditoría">Cerrar</button></div><p style="font-size:12px;color:var(--text2);margin:8px 0">Ingresá el total físico en depósito. Excluí los materiales entregados.</p><input class="search-input" type="search" data-search aria-label="Buscar producto" placeholder="Buscar por código o nombre…" style="width:100%"></div><div data-list style="overflow:auto;min-height:0;flex:1;padding:0 12px"></div><div class="ic-foot"><div><strong data-summary></strong><div role="status" data-status style="font-size:12px;color:var(--amber)"></div><details class="ic-detail"><summary>Observación opcional</summary><input class="search-input" data-note maxlength="450" aria-label="Observación opcional" placeholder="Recuento de oficina" style="max-width:100%;margin-top:6px"></details></div><button class="btn btn-primary" data-save disabled>Guardar cambios</button></div>';
 const search=dialog.querySelector('[data-search]'),list=dialog.querySelector('[data-list]'),save=dialog.querySelector('[data-save]'),status=dialog.querySelector('[data-status]'),note=dialog.querySelector('[data-note]');
 const quantity=r=>{const v=model.quantity(r.value.replace(',','.'));if(r.whole&&!Number.isInteger(v))throw Error('Ingresá unidades enteras.');return v;};
 if(root.SVCountReader?.allowed()){
  const scan=document.createElement('button');
  scan.type='button';scan.className='btn btn-sm';scan.textContent='Escanear y contar';
  dialog.querySelector('.ic-head').append(scan);
  scan.onclick=()=>root.SVCountReader.open({
   valid:()=>dialog.open&&!busy&&allowed(),
   items:Array.from(rows.values()).filter(r=>!r.pending).map(r=>({...r,min:0,info:'Libre '+Number(r.base.general||0)+' · Contado '+r.value})),
   apply(item,n){
    const r=rows.get(item.key);if(!r||r.pending)throw Error('Revisá la línea pendiente.');
    const value=String(n);quantity({...r,value});r.value=value;r.command=null;errors.delete(r.key);
    if(n===Number(r.base.general||0))dirty.delete(r.key);else dirty.add(r.key);
    search.value='';render();
   }
  });
 }
 function refreshSummary(){dialog.querySelector('[data-summary]').textContent=dirty.size?dirty.size+' producto'+(dirty.size===1?'':'s')+' por guardar':'Sin cambios pendientes';save.disabled=busy||!dirty.size;save.textContent=busy?'Guardando…':'Guardar cambios'+(dirty.size?' ('+dirty.size+')':'');}
 function history(r){return Object.values(r.base.ajustesConteo||{}).sort((a,b)=>b.fecha-a.fecha).slice(0,10).map(h=>'<p>'+esc(h.cantidadAnterior)+' → '+esc(h.cantidadContada)+' · '+esc(h.usuario)+' · '+esc(new Date(h.fecha).toLocaleString('es-AR'))+'<br>'+esc(h.motivo)+'</p>').join('')||'Sin ajustes registrados.';}
 function render(){const tokens=norm(search.value).split(/\s+/).filter(Boolean);let visible=Array.from(rows.values()).filter(r=>tokens.length?tokens.every(t=>(globalThis.SVSmartSearch?.contains(norm(r.code+' '+r.name), t) ?? norm(r.code+' '+r.name).includes(t))):r.pending||Number(r.base.general)>0||dirty.has(r.key));visible.sort((a,b)=>a.name.localeCompare(b.name,'es'));const total=visible.length;visible=visible.slice(0,100);
 list.innerHTML=visible.map(r=>'<div class="ic-row" data-row="'+esc(r.key)+'">'+(root.SisVentasCompras.productThumbnail?.({productoKey:r.key,codigo:r.code,imagenUrl:r.image})||'<span aria-label="Sin foto">▧</span>')+'<div class="ic-copy"><small>'+esc(r.code)+'</small><strong>'+esc(r.name)+'</strong><small>Actual: '+esc(Number(r.base.general)||0)+' '+esc(r.unit)+'</small><details class="ic-detail"><summary>Historial</summary>'+history(r)+'</details></div><div class="ic-qty"><button type="button" class="btn btn-sm" data-minus aria-label="Restar '+esc(r.code)+'">−</button><input class="search-input" data-count aria-label="Stock contado '+esc(r.code)+'" type="text" inputmode="'+(r.whole?'numeric':'decimal')+'" value="'+esc(r.value)+'"><button type="button" class="btn btn-sm" data-plus aria-label="Sumar '+esc(r.code)+'">+</button></div><div class="ic-error" data-error>'+esc(errors.get(r.key)||'')+'</div></div>').join('')+(!total?'<p>No hay productos. Buscá por código o nombre para agregar existencias.</p>':total>100?'<p>Mostrando 100 de '+total+'. Afiná la búsqueda para ver el resto.</p>':'');
 for(const el of list.querySelectorAll('[data-row]')){const r=rows.get(el.dataset.row),input=el.querySelector('[data-count]');if(r.pending||busy){for(const c of el.querySelectorAll('input,button'))c.disabled=true;continue;}function change(){r.value=input.value;r.command=null;errors.delete(r.key);try{const v=quantity(r);if(v===Number(r.base.general||0))dirty.delete(r.key);else dirty.add(r.key);}catch(error){dirty.add(r.key);errors.set(r.key,error.message);}el.querySelector('[data-error]').textContent=errors.get(r.key)||'';refreshSummary();}root.SVInventoryBalance.limitInput(input,r.whole);input.oninput=change;for(const [selector,delta] of [['[data-minus]',-1],['[data-plus]',1]])el.querySelector(selector).onclick=()=>{try{input.value=String(model.step(quantity(r),delta));change();}catch(error){el.querySelector('[data-error]').textContent=error.message;}};}
 refreshSummary();}
 function close(){if(busy)return;if(dirty.size){status.textContent='Tenés cambios sin guardar.';if(dialog.querySelector('[data-discard]'))return;const b=document.createElement('button');b.type='button';b.className='btn btn-sm';b.dataset.discard='';b.textContent='Descartar y cerrar';b.onclick=()=>dialog.close();status.appendChild(b);return;}dialog.close();}
 const endSession=()=>dialog.close();document.addEventListener('sisventas:session-ended',endSession);dialog.querySelector('[data-close]').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.addEventListener('close',()=>{root.SVProductCodeSearch?.close?.();document.removeEventListener('sisventas:session-ended',endSession);document.body.style.overflow=overflow;dialog.remove();if(focus?.isConnected)focus.focus({preventScroll:true});});search.oninput=render;note.oninput=()=>{for(const r of rows.values())r.command=null;};
 save.onclick=async()=>{if(busy||!dirty.size||!allowed())return;const user=root.fbAuth?.currentUser,uid=root.currentUserUid;if(!user||user.uid!==uid||!root.crypto?.randomUUID||!root.SVOperationalWrites?.recountTracked){status.textContent='No está disponible el ajuste seguro. Actualizá SisVentas.';return;}for(const key of dirty)try{quantity(rows.get(key));}catch(error){status.textContent=error.message;return;}
 busy=true;for(const c of dialog.querySelectorAll('button,input'))c.disabled=true;refreshSummary();status.textContent='Guardando recuento…';let saved=0;
 try{for(const key of Array.from(dirty)){const r=rows.get(key);if(!session.current(actor)||!allowed()||root.fbAuth?.currentUser!==user||root.currentUserUid!==uid)throw Error('La sesión o los permisos cambiaron.');const reason='Recuento de oficina'+(note.value.trim()?': '+note.value.trim():'');r.command=r.command||{id:root.crypto.randomUUID(),uid,user:root.currentUser||'Administrador',ts:Date.now(),count:quantity(r),reason,expectedGeneral:r.base.general??0,expectedRevision:r.initial?null:r.base.stockFlowRevision,expectedReadRevision:r.initial?null:r.base._svReadRevision,expectedReadOperation:r.initial?null:r.base._svReadOperation,code:r.code,description:r.name,unitCount:r.whole};try{const result=await journal.save(key,r.initial?null:r.base,r.command);if(!result.committed||!result.value)throw Error('No se confirmó el ajuste.');if(!session.current(actor)||!allowed()||root.fbAuth?.currentUser!==user||root.currentUserUid!==uid)throw Error('La sesión cambió. Verificá el ajuste al volver a ingresar.');state.inventory[key]=result.value;r.initial=false;r.base=clone(state.inventory[key]);r.value=String(Number(r.base.general)||0);r.command=null;dirty.delete(key);errors.delete(key);saved++;}catch(error){
   try{r.pending=journal.pending(key);}catch{r.pending=true;}
   if(r.pending){dirty.delete(key);verify.hidden=false;errors.set(key,'Pendiente de verificar. No se reenviará.');throw Error('Usá Verificar recuentos antes de volver a contar.');}
   errors.set(key,error.message);throw error;}}
 status.textContent=saved+' producto'+(saved===1?'':'s')+' guardado'+(saved===1?'':'s')+'.';}
 catch(error){status.textContent=(saved?saved+' guardados. ':'')+error.message+' Los pendientes se conservan; verificá antes de reintentar.';}
 finally{busy=false;for(const c of dialog.querySelectorAll('button,input'))c.disabled=false;render();root.SisVentasCompras.renderAll?.();}}
 const verify=document.createElement('button');
 verify.type='button';verify.className='btn btn-sm';verify.textContent='Verificar recuentos';verify.hidden=true;
 save.parentNode.insertBefore(verify,save);
 verify.onclick=async()=>{
  if(busy||!valid())return;
  busy=true;verify.disabled=true;render();
  let confirmed=0,unresolved=0;
  status.textContent='Verificando recuentos…';
  try{
   for(const r of rows.values()){
    if(!r.pending)continue;
    try{
     const value=await journal.resolve(r.key);
     if(!valid())return;
     if(!value)throw Error();
     const latest=state.inventory[r.key];
     if(!latest||!(latest._svReadRevision>value._svReadRevision))state.inventory[r.key]=value;
     r.base=clone(state.inventory[r.key]);r.initial=false;r.value=String(r.base.general);
     r.command=null;r.pending=false;errors.delete(r.key);confirmed++;
    }catch{unresolved++;errors.set(r.key,'No se pudo verificar. Este producto queda bloqueado.');}
   }
   verify.hidden=!unresolved;
   status.textContent='Confirmados: '+confirmed+'. Pendientes de verificar: '+unresolved+'.';
  }finally{busy=false;verify.disabled=false;if(valid())render();}
 };
 try{
  for(const r of rows.values())if(journal.pending(r.key)){
   r.pending=true;verify.hidden=false;errors.set(r.key,'Pendiente de verificar.');
  }
 }catch{root.notify?.('No se puede verificar el almacenamiento del recuento. Revisá el acceso del navegador.');document.removeEventListener('sisventas:session-ended',endSession);return;}
 document.body.appendChild(dialog);document.body.style.overflow='hidden';render();dialog.showModal();root.SVProductCodeSearch?.attach?.(search);search.focus();if(!verify.hidden)void verify.onclick();
}
if(typeof module==='object'&&module.exports)module.exports=countJournal;else root.ocAuditarInventario=open;
})(typeof window==='object'?window:globalThis);
