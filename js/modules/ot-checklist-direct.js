(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports={create:factory};else {root.SVOTChecklistFactory=factory;root.SVOTChecklist=factory(root,root.SVOTChecklistModel);}})(typeof window==='object'?window:null,function(root,M){
 'use strict';let sdk,stopWatch=null,watchedRow=null,listObserver=null,listRows=[];const listStops=new Map(),states=new Map(),contexts=new Map(),busy=new Set(),originals=new WeakMap(),retained=new WeakSet();
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v),copy=v=>JSON.parse(JSON.stringify(v));
 function capture(){const user=root.fbAuth?.currentUser,uid=root.currentUserUid,db=root.fbDB,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0;return()=>{if(!user||user.uid!==uid||root.fbAuth?.currentUser!==user||root.currentUserUid!==uid||root.fbDB!==db||root.currentRole!==role||root.PERMISOS_ROLES?.[role]?.indiceRevision!==revision||(root._svOperacionesSesionEpoch||0)!==epoch||root._impersonacionOriginal||root.permisoModulo?.('ordentrabajo')!==true)throw Error('La sesión o los permisos cambiaron. Volvé a abrir la OT.');};}
 function original(row){const base=originals.get(row),out={...row};if(!base)return out;for(const field of ['checks','progreso']){if(Object.hasOwn(base,field))out[field]=copy(base[field]);else delete out[field];}return out;}
 function decorate(row,state){const base=original(row),out=M.effective(base,state),fields={};for(const field of ['checks','progreso'])if(Object.hasOwn(base,field))fields[field]=copy(base[field]);if(retained.has(row)){if(Object.getOwnPropertyDescriptor(row,"checklistHistoryPending")?.configurable)delete row.checklistHistoryPending;for(const field of ['checks','progreso']){if(Object.hasOwn(out,field))row[field]=out[field];else delete row[field];}originals.set(row,fields);return row;}originals.set(out,fields);return out;}
 function stop(){const previous=stopWatch;stopWatch=null;previous?.();}
 function signal(key,error=false){try{root.document?.dispatchEvent?.(new root.CustomEvent('sisventas:ot-checklist-changed',{detail:{key,error}}));}catch(_){}}
 function stopList(){listObserver?.disconnect();listObserver=null;for(const stop of listStops.values())stop();listStops.clear();}
 function watchRows(rows){
  stopList();listRows=rows;if(!sdk?.onValue||!root.IntersectionObserver||root.document?.hidden)return;
  const selected=new Map(rows.filter(row=>key(row.fbKey)).map(row=>[row.fbKey,row]));
  listObserver=new root.IntersectionObserver(entries=>{for(const entry of entries){const id=entry.target.getAttribute('data-ot-checklist-key');if(!selected.has(id))continue;if(!entry.isIntersecting){listStops.get(id)?.();listStops.delete(id);continue;}if(listStops.has(id))continue;
   const check=capture();try{check();}catch(_){continue;}let live=true;const unsubscribe=sdk.onValue(sdk.ref(root.fbDB,M.path+'/'+id),snapshot=>{if(!live||busy.has(id))return;try{check();const value=snapshot.val();M.validate(value);if(JSON.stringify(states.get(id))===JSON.stringify(value))return;states.set(id,value);contexts.set(id,check);signal(id);}catch(_){states.delete(id);contexts.delete(id);signal(id,true);}},()=>{if(!live)return;states.delete(id);contexts.delete(id);signal(id,true);});listStops.set(id,()=>{live=false;unsubscribe?.();});
  }},{rootMargin:'100px 0px'});
  for(const node of root.document.querySelectorAll('[data-ot-checklist-key]'))if(selected.has(node.getAttribute('data-ot-checklist-key')))listObserver.observe(node);
 }
 function watch(row){
  stop();watchedRow=row;if(typeof sdk.onValue!=='function'||root.document?.hidden)return;
  const check=capture();let live=true;
  const unsubscribe=sdk.onValue(sdk.ref(root.fbDB,M.path+'/'+row.fbKey),snapshot=>{if(!live||busy.has(row.fbKey))return;try{check();const value=snapshot.val();M.validate(value);if(JSON.stringify(states.get(row.fbKey))===JSON.stringify(value))return;states.set(row.fbKey,value);contexts.set(row.fbKey,check);signal(row.fbKey);}catch(_){states.delete(row.fbKey);contexts.delete(row.fbKey);signal(row.fbKey,true);}},()=>{if(!live)return;states.delete(row.fbKey);contexts.delete(row.fbKey);signal(row.fbKey,true);});
  stopWatch=()=>{live=false;unsubscribe?.();};
 }
 async function load(row,{retainIdentity=false}={}){const check=capture();check();if(!sdk||!key(row?.fbKey))throw Error('No está listo el checklist.');stopList();listRows=[];const snapshot=await sdk.get(sdk.ref(root.fbDB,M.path+'/'+row.fbKey));check();const value=snapshot.val();M.validate(value);states.set(row.fbKey,value);contexts.set(row.fbKey,check);if(retainIdentity)retained.add(row);return decorate(row,value);}
 async function save(row,{phase,index=null,value}){
  const check=capture();check();if(!sdk||!key(row?.fbKey)||busy.has(row.fbKey))throw Error('Esperá a que termine de guardarse el checklist.');
  if(root.tienePermiso?.('ot.editar')!==true)throw Error('No tenés permiso para modificar el checklist.');
  if(row.eliminado===true||root.otEstaCerrada?.(row))throw Error('La OT ya está finalizada.');
  const base=original(row),id=root.crypto.randomUUID();busy.add(row.fbKey);
  try{
   if(!states.has(row.fbKey))throw Error('Volvé a abrir el checklist antes de guardarlo.');
   contexts.get(row.fbKey)?.();
   const reference=sdk.ref(root.fbDB,M.path+'/'+row.fbKey);
   let previous=states.get(row.fbKey),next;
   const prepare=()=>M.plan(previous,base,{phase,index,value,id,uid:root.currentUserUid,at:sdk.serverTimestamp()});
   const patch=next=>({schema:1,checks:next.checks,revision:next.revision,lastChange:next.lastChange,['audit/'+id]:next.lastChange});
   next=prepare();
   try{await sdk.update(reference,patch(next));}catch(error){
    check();const latest=(await sdk.get(reference)).val();check();M.validate(latest);
    if(latest?.audit?.[id]){const existing=latest.audit[id];if(existing.uid!==next.lastChange.uid||existing.phase!==phase||JSON.stringify(existing.values)!==JSON.stringify(next.lastChange.values))throw error;states.set(row.fbKey,latest);return decorate(row,latest);}
    if((latest?.revision||0)<=(previous?.revision||0))throw error;
    previous=latest;next=prepare();await sdk.update(reference,patch(next));
   }
   check();
   try{const saved=(await sdk.get(reference)).val();check();M.validate(saved);states.set(row.fbKey,saved);return decorate(row,saved);}
   catch(error){check();states.delete(row.fbKey);contexts.delete(row.fbKey);const confirmed=decorate(row,next);Object.defineProperty(confirmed,'checklistHistoryPending',{value:true,configurable:true});return confirmed;}
  }finally{busy.delete(row.fbKey);}
 }
 function cached(row){try{contexts.get(row.fbKey)?.();return states.has(row.fbKey)?decorate(row,states.get(row.fbKey)):row;}catch(_){states.delete(row.fbKey);contexts.delete(row.fbKey);return row;}}
 function clear(){stop();stopList();listRows=[];watchedRow=null;states.clear();contexts.clear();}
 for(const event of ['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'])root.document?.addEventListener?.(event,clear);
 root.document?.addEventListener?.('sisventas:ot-closed',()=>{stop();watchedRow=null;});
 root.document?.addEventListener?.('page-changed',()=>{if(root._svPaginaDesdeRuta?.()!=='ordentrabajo'){stop();stopList();listRows=[];watchedRow=null;}});
 root.document?.addEventListener?.('visibilitychange',()=>{if(root.document.hidden){stop();stopList();}else if(watchedRow){try{contexts.get(watchedRow.fbKey)?.();watch(watchedRow);}catch(_){clear();}}else if(listRows.length)watchRows(listRows);});
 function history(row){const value=states.get(row.fbKey);return Object.values(value?.audit||{}).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id)).map(e=>({fecha:new Date(e.at).toLocaleString('es-AR'),usuario:'Checklist',actorUid:e.uid,accion:(Object.values(e.values).every(Boolean)?'✓ ':'✗ ')+(Object.keys(e.values).length===1?'Control actualizado: ':'Etapa actualizada: ')+e.phase}));}
 return Object.freeze({install:value=>{if(sdk)throw Error('Checklist ya instalado.');sdk=value;},load,save,original,cached,history,watchRows,activate:row=>{capture()();watch(row);}});
});
