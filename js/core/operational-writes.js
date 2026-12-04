(function(root,factory){'use strict';const create=factory();if(typeof module==='object'&&module.exports)module.exports={create};else {root.SVOperationalWritesFactory=create;root.SVOperationalWrites=create(root);}})(typeof window==='object'?window:null,function(){
 'use strict';return function create(root,model){
  const M=model||root.SVOperationalReadModel;let sdk,installed=false;
  const conflict=()=>Object.assign(Error('La compra o el stock cambió. Actualizá el detalle antes de reintentar.'),{code:'SV_OPERATIONAL_CONFLICT'});
  function phaseError(error,phase,outcome,cause){
   const value=error&&typeof error==='object'&&Object.isExtensible(error)?error:Object.assign(Error('No se pudo completar el guardado.'),{cause:error,code:error?.code});
   Object.assign(value,{svOperationalPhase:phase,svOperationalOutcome:outcome});if(cause&&cause!==value&&value.cause===undefined)value.cause=cause;
   const code=typeof value.code==='string'&&/^[A-Za-z0-9_/-]{1,80}$/.test(value.code)?value.code:'UNKNOWN';
   root.console?.warn?.('[Compras]',{phase,outcome,code});return value;
  }
  function capture(){const user=root.fbAuth?.currentUser,uid=root.currentUserUid,role=root.currentRole;return ()=>{if(!user||uid!==user.uid||root.fbAuth?.currentUser!==user||root.currentUserUid!==uid||root.currentRole!==role||root._impersonacionOriginal)throw Error('La sesión cambió. Volvé a abrir la operación.');};}
  function child(value,parts){for(const key of parts)value=value?.[key];return value??null;}
  function put(value,parts,next){if(!parts.length)return M.clone(next);const out=M.clone(value)||{};let target=out;for(const key of parts.slice(0,-1)){if(!M.key(key))throw Error('Ruta inválida.');target=target[key]||(target[key]={});}const key=parts.at(-1);if(!M.key(key))throw Error('Ruta inválida.');if(next===null)delete target[key];else target[key]=M.clone(next);return out;}
  function snapshot(reference,value){const saved=M.clone(value);return {ref:reference,key:reference.key||M.path(reference).split('/').at(-1),val:()=>M.clone(saved),exists:()=>saved!==null};}
  async function records(paths,transform,extra={},options={}){
   const check=capture();check();const operation=root.crypto.randomUUID();paths=[...new Set(paths)];if(paths.some(path=>M.recordPath(path)!==path))throw Error('Seleccioná registros concretos para guardar.');
   const routingPaths=paths.concat(Object.keys(extra||{}));
   if(routingPaths.some(path=>path==='sisventas/ordenes_trabajo'||path.startsWith('sisventas/ordenes_trabajo/'))&&await root.SVLaborWrites?.prepareOT?.(routingPaths)){
    // The installed SDK was captured before LaborWrites. Use its one atomic
    // transport instead of that stale SDK; the server owns summary revisions.
    check();let before,next,cancelled=false,unchanged=false;
    const selected=[...new Set(routingPaths)].filter((path,_,all)=>!all.some(parent=>parent!==path&&path.startsWith(parent+'/')));
    const result=await root.SVLaborWrites.atomic({paths:selected,build:values=>{
     check();before=Object.fromEntries(paths.map(path=>[path,M.clone(values[path])]));next=transform(M.clone(before));cancelled=next===undefined;unchanged=false;
     if(cancelled)return undefined;
     if(!next||typeof next!=='object'||Array.isArray(next)||typeof next.then==='function'){if(next?.then)Promise.resolve(next).catch(()=>{});throw Error('La operación debe devolver los registros seleccionados.');}
     if(paths.some(path=>!Object.hasOwn(next,path))||Object.keys(next).some(path=>!paths.includes(path)))throw Error('Falta un registro seleccionado o se intentó guardar uno no seleccionado.');
     const patch={...extra};for(const path of paths){if(JSON.stringify(before[path])===JSON.stringify(next[path]))continue;M.plan(path,before[path],next[path],operation);patch[path]=M.clone(next[path]);}
     unchanged=!Object.keys(patch).length;return unchanged?undefined:patch;
    }});check();
    if(cancelled||unchanged)return {committed:!cancelled,values:before};
    const confirmed={};for(const path of paths)confirmed[path]=Object.hasOwn(result.value,path)?M.plan(path,before[path],next[path],result.operationId)[path]:before[path];
    return {committed:result.committed,values:confirmed};
   }
   for(let attempt=0;attempt<3;attempt++){
    let values;try{values=await Promise.all(paths.map(async path=>{const snap=await sdk.get(sdk.ref(root.fbDB,path));return [path,snap.val()];}));}catch(error){check();throw phaseError(error,'read','not-started');}check();
    const before=Object.fromEntries(values),next=transform(M.clone(before));if(next===undefined)return {committed:false,values:before};
    if(!next||typeof next!=='object'||Array.isArray(next)||typeof next.then==='function')throw Error('La operación debe devolver los registros seleccionados.');
    const patch={...extra},confirmed={};for(const path of paths){if(!Object.hasOwn(next,path))throw Error('Falta un registro en el guardado.');if(JSON.stringify(before[path])===JSON.stringify(next[path])){confirmed[path]=before[path];continue;}const delta=M.plan(path,before[path],next[path],operation);Object.assign(patch,delta);confirmed[path]=delta[path];}
    if(Object.keys(next).some(path=>!paths.includes(path)))throw Error('La operación intentó guardar un registro no seleccionado.');
    if(!Object.keys(patch).length)return {committed:true,values:before};
    if(options.purchaseChange){
     const change=options.purchaseChange,joint='sisventas/listas_materiales/'+change.jointKey,sources=paths.filter(path=>path!==joint);
     if(model||change.kind!=='joint-create'||!M.key(change.jointKey)||!paths.includes(joint)||sources.length<2||sources.length>20||paths.some(path=>!path.startsWith('sisventas/listas_materiales/'))||before[joint]!==null||confirmed[joint]?.origen!=='conjunta')throw Error('La selección de la compra conjunta cambió. Volvé a abrirla.');
     const entries={};for(const path of paths){if(!Object.hasOwn(patch,path))throw Error('Falta confirmar una preparación de la compra conjunta.');entries[path.split('/').at(-1)]={beforeRevision:before[path]?.[M.revision]??0,afterRevision:confirmed[path][M.revision],...(path===joint?{}:{sourceIndex:String(sources.indexOf(path))})};}
     patch[joint].purchaseOperationId=operation;confirmed[joint].purchaseOperationId=operation;
     patch['sv_purchase_changes/'+operation]={schema:1,kind:'joint-create',operationId:operation,actorUid:root.currentUserUid,at:{'.sv':'timestamp'},jointKey:change.jointKey,records:entries};
     patch['sv_purchase_pending/'+operation]=true;
     patch.sv_purchase_head=operation;
     patch['sv_sale_delete_relations/config/ready']=false;
     for(const path of sources){
      const expected={...M.clone(before[path]),compraConjuntaId:change.jointKey};
      const actual=M.clone(confirmed[path]);delete actual[M.revision];delete actual[M.operation];delete expected[M.revision];delete expected[M.operation];
      if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Reunir compras no puede modificar los productos de las preparaciones.');
      delete patch[path];for(const field of ['compraConjuntaId',M.revision,M.operation])patch[path+'/'+field]=confirmed[path][field];
     }
    }
    try{check();await sdk.update(sdk.ref(root.fbDB),patch);check();return {committed:true,values:confirmed};}
    catch(error){check();let fresh;try{fresh=await Promise.all(paths.map(async path=>(await sdk.get(sdk.ref(root.fbDB,path))).val()));}catch(verification){check();throw phaseError(verification,'verification','unknown',error);}check();
     const changed=paths.filter(path=>Object.keys(patch).some(key=>key===path||key.startsWith(path+'/')));
     if(changed.length&&changed.every(path=>{const value=fresh[paths.indexOf(path)];return patch[path]===null?value===null:value?.[M.operation]===operation;}))return {committed:true,values:Object.fromEntries(paths.map((path,i)=>[path,fresh[i]]))};
     if(attempt===2||!/permission.?denied/i.test(String(error.code||''))||!fresh.some((v,i)=>(v?.[M.revision]??0)!==(before[paths[i]]?.[M.revision]??0)))throw phaseError(error,'write',/permission.?denied/i.test(String(error.code||''))?'rejected':'unknown');
    }
   }throw conflict();
  }
  async function transaction(reference,fn){
   const path=M.path(reference),record=M.recordPath(path);if(!record)throw Error('La operación requiere registros concretos.');const relative=path.slice(record.length).split('/').filter(Boolean);
   const result=await records([record],values=>{const next=fn(M.clone(child(values[record],relative)));if(next===undefined)return undefined;if(next&&typeof next.then==='function')throw Error('La operación debe ser síncrona.');values[record]=put(values[record],relative,next);return values;});
   const value=child(result.values[record],relative);return {committed:result.committed,value,snapshot:snapshot(reference,value)};
  }
  function isCollection(path){return M.domains.some(domain=>path==='sisventas/'+domain);}
  function set(reference,value){const path=M.path(reference);if(isCollection(path))throw Error('No se reemplaza un historial completo.');return M.recordPath(path)?transaction(reference,()=>value).then(()=>{}):sdk.set(reference,value);}
  function update(reference,value){
   const base=M.path(reference),flat=Object.fromEntries(Object.entries(value).map(([key,v])=>[[base,key].filter(Boolean).join('/'),v])),operational=Object.keys(flat).filter(path=>M.recordPath(path)||isCollection(path));
   if(!operational.length)return sdk.update(reference,value);
   if(!model&&operational.length!==Object.keys(flat).length)throw Error('Este guardado combinado necesita su circuito protegido.');
   const extra=Object.fromEntries(Object.entries(flat).filter(([path])=>!operational.includes(path)));
   if(operational.some(isCollection))throw Error('No se reemplaza un historial completo.');
   const paths=[...new Set(operational.map(M.recordPath))];return records(paths,records=>{for(const [path,value]of Object.entries(flat)){const record=M.recordPath(path);if(!record)continue;if(path!==record&&records[record]===null)throw Error('El registro ya no existe. Volvé a abrir la lista.');records[record]=put(records[record],path.slice(record.length).split('/').filter(Boolean),value);}return records;},extra).then(()=>{});
  }
  function push(reference,value){if(arguments.length<2)return sdk.push(reference);const base=M.path(reference);if(!isCollection(base))return sdk.push(reference,value);const child=sdk.push(reference),plain=sdk.ref(root.fbDB,base+'/'+child.key),pending=set(plain,value).then(()=>plain);child.then=pending.then.bind(pending);child.catch=pending.catch.bind(pending);child.finally=pending.finally.bind(pending);return child;}
  async function multi(domain,ids,fn,options={}){if(!M.domains.includes(domain)||new Set(ids).size!==ids.length||ids.some(id=>!M.key(id)))throw Error('Selección inválida.');const paths=ids.map(id=>'sisventas/'+domain+'/'+id),result=await records(paths,records=>{const map=Object.fromEntries(ids.map((id,i)=>[id,records[paths[i]]]));const next=fn(map);if(next===undefined)return undefined;if(!next||typeof next!=='object'||Array.isArray(next)||ids.some(id=>!Object.hasOwn(next,id)||next[id]===undefined))throw Error('Falta un registro seleccionado; no se guardaron cambios.');return Object.fromEntries(ids.map((id,i)=>[paths[i],next[id]]));},{},options);const value=Object.fromEntries(ids.map((id,i)=>[id,result.values[paths[i]]]));return {committed:result.committed,snapshot:{val:()=>M.clone(value)}};}
  function install(options){if(installed)return;sdk=options.sdk;Object.assign(root,{fbSet:set,fbUpdate:update,fbPush:push,fbRemove:reference=>set(reference,null),fbRunTransaction:(reference,fn,options)=>{const path=M.path(reference);return M.recordPath(path)||isCollection(path)?transaction(reference,fn):sdk.runTransaction(reference,fn,options);}});installed=true;}
  return Object.freeze({install,transaction,multi,records,intersects:reference=>!!M.recordPath(reference)});
 };
});
