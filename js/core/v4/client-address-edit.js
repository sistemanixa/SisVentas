(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVV4ClientAddressEdit=api;
})(globalThis,function(){
 'use strict';
 const key=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[.#$\[\]/\u0000-\u001f\u007f]/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
 const conflict=()=>Object.assign(Error('El cliente, su domicilio o una OT vinculada cambió. Volvé a abrir la ficha.'),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});
 const address=record=>String((record?.dir||record?.direccion)||'').trim();
 const norm=value=>String(value||'').trim().toUpperCase();
 const safeAddress=(row,expected)=>['dir','direccion','domicilio','direccionInstalacion'].every(field=>!row[field]||norm(row[field])===norm(expected));
 const otFields=['domicilioFbKey','sedeFbKey','clienteSedeFbKey','domicilioId','sedeId'];
 const clientFields=['clienteFbKey','clienteKey','clienteId','idCliente','id_cli'];
 const terminal=/^(COMPLETAD[AO]|FINALIZAD[AO]|CANCELAD[AO]|ANULAD[AO]|CERRAD[AO]|TERMINAD[AO]|CON_OBSERVACIONES)$/;
 function boundOT(ot,id,prior){
  const offices=otFields.map(field=>ot[field]).filter(Boolean);
  const refs=clientFields.map(field=>ot[field]).filter(Boolean);
  const clientIdentities=new Set([id,prior.id].filter(Boolean).map(String));
  return ot.eliminado!==true&&ot.direccionPersonalizada!==true&&!terminal.test(norm(ot.estado))&&safeAddress(ot,address(prior))&&
   (offices.length?offices.every(value=>value===id):refs.includes(id)&&refs.every(value=>clientIdentities.has(String(value))));
 }
 // Plan puro del contrato de campos. No escribe ni encola una segunda operación.
 function planAddress(root,otKey,ot,prior,next){
  const model=root.SVOTFieldsModel,uid=root.currentUserUid;
  if(!model||!key(otKey)||!model.key(otKey)||!key(uid)||root.fbAuth?.currentUser?.uid!==uid||
     root._impersonacionOriginal||!key(prior?.fbKey)||prior.fbKey!==next?.fbKey||
     !ot||ot.fbKey&&ot.fbKey!==otKey||!boundOT(ot,prior.fbKey,prior)||ot.cerrada||ot.finalizada||
     !address(next)||!safeAddress(next,address(next))||norm(address(next))===norm(address(prior))||
     ot.domicilio||ot.direccionInstalacion||ot._svListSummary||ot._svPagedSummary||
     root.permisoModulo?.('ordentrabajo')!==true||root.SVOTFields?.allowed?.(ot,'direccion')!==true||
     typeof root.crypto?.randomUUID!=='function')throw conflict();
  const operation=root.crypto.randomUUID(),dir=address(next);
  const plan=model.plan(ot,'direccion',{dir,direccion:dir,direccionPersonalizada:false},
   {id:operation,uid,at:Date.now()});
  const patch=model.wire(otKey,plan);
  patch['sv_ot_fields_audit/'+otKey+'/'+operation].at={'.sv':'timestamp'};
  return patch;
 }
 const attempts=new WeakMap();
 const clean=row=>{const value={...row};delete value.fbKey;return value;};
 function projection(row){
  return {nombreOriginal:row.nombre||'',direccion:address(row),telefono:row.telefono||row.tel||'',
   email:row.mail||row.email||'',categoria:row.sedeCategoria||row.categoriaSede||row.empresa||''};
 }
 // RTDB omite mapas y listas vacíos. Comparar el resultado persistible, no volver a emitir.
 function persisted(value){
  if(value===null||typeof value!=='object')return value;
  const entries=Object.entries(value).map(([k,v])=>[k,persisted(v)]).filter(([,v])=>v!=null);
  return entries.length?Object.fromEntries(entries):null;
 }
 // Guardar el snapshot del SDK, no la ficha editable del formulario.
 const snapshots=new WeakMap();
 function observe(root,kind,snap){
  const user=root.fbAuth?.currentUser,role=root.currentRole;
  const stop=kind==='clientes'?root._svClientesStop:root._svModuleListeners?.[kind];
  if(typeof stop!=='function')return;
  if(!user||typeof snap?.child!=='function'||root._impersonacionOriginal||user.uid!==root.currentUserUid){
   snapshots.delete(stop);return;
  }
  snapshots.set(stop,{snap,user,kind,url:root.fbDB?.app?.options?.databaseURL,db:root.fbDB,role,revision:root.PERMISOS_ROLES?.[role]?.indiceRevision,
   epoch:root._svOperacionesSesionEpoch,token:root._clientesSnapshotToken});
 }
 function create(root){
  const writer=root.SVLaborWrites,guard=root.SVGuardedWrites,host=root.SVClientAccountHost;
  if(typeof writer?.atomic!=='function'||typeof guard?.equal!=='function'||typeof host?.coordinated!=='function')throw conflict();
  async function save({baseline,record,orders,connection,context,category,groupKey,destination,structure,attempt=baseline,canBuild}){
   const next=structuredClone(record),prior=structuredClone(baseline),id=next.fbKey,editing=!!prior;
   const moving=editing&&norm(address(prior))!==norm(address(next));
   const linked=!!connection,group=groupKey||connection?.clienteKey;
   const site=linked?connection.sedeKey:'sede_'+String(id).replace(/[^A-Za-z0-9_-]/g,'_');
   if(!attempt||!key(id)||!key(site)||!key(group)||!safeAddress(next,address(next))||
      (linked&&connection.clienteKey!==group)||(moving&&(!linked||!address(next)))||
      (editing&&(prior.fbKey!==id||prior.id!==next.id||destination||!safeAddress(prior,address(prior)))))throw conflict();
   if(editing){delete next.activo;delete next.activoRevision;}
   const db=root.fbDB,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
   const user=root.fbAuth?.currentUser,uid=root.currentUserUid;
   const mayEdit=editing?(root.SVV4Session?.bind(root).editGuard('clientes.guardar',{cliente:prior})??
    (()=>root.tienePermiso?.('clientes.editar')===true)):context;
   function check(ready=true){
    if(root.fbDB!==db||root.currentRole!==role||root.PERMISOS_ROLES?.[role]?.indiceRevision!==revision||!uid||user?.uid!==uid||root.currentUserUid!==uid||root.fbAuth?.currentUser!==user||
       root._impersonacionOriginal||root.navigator?.onLine===false||!context()||!mayEdit()||
       host!==root.SVClientAccountHost||writer!==root.SVLaborWrites||guard!==root.SVGuardedWrites||
       (host.coordinated()!==true&&(ready||typeof host.start!=='function'||typeof host.prepareWrite!=='function')))throw conflict();
   }
   check(false);
   const client='sisventas/clientes/'+id,index='sisventas/clientes_unificados_indice/'+id;
   const structurePath='sisventas/clientes_unificados/'+group,office=structurePath+'/sedes/'+site;
   const identity={uid,group,site,next,prior,destination:destination||''};
   const old=attempts.get(attempt);
   if(old){
    if(old.db!==db||old.role!==role||old.revision!==revision||old.user!==user||!old.context()||!guard.equal(old.identity,identity))throw conflict();
    if(old.running)return old.running;
   }
   const ids=moving?[...new Set(orders.filter(ot=>boundOT(ot,id,prior)).map(ot=>ot.fbKey))]:[];
   if(ids.length>125||!ids.every(key))throw conflict();
   const paths=old?.paths||[client,index,structurePath,...ids.map(k=>'sisventas/ordenes_trabajo/'+k)];
   const state=old||{identity,paths,user,context,db,role,revision};
   const before=clean(prior),intended=clean(next),at=Date.now(),expected=structuredClone(structure);
   const done={cliente:next,cantidadOT:paths.length-3,pendientes:[]};
   const retry=!!state.after;
   let matched=false;
   function build(values){
    check();
    if(canBuild&&!canBuild())throw conflict();
    if(retry){
     if(!guard.equal(persisted(values),state.after))throw conflict();
     matched=true;
     return undefined;
    }
    const current=values[client],map=values[index],tree=values[structurePath],row=tree?.sedes?.[site];
    if(editing?(!current||!guard.equal(clean(current),before)):!!current)throw conflict();
    if(expected&&!guard.equal(tree,expected))throw conflict();
    if(tree?.legacyFbKeys&&(!Array.isArray(tree.legacyFbKeys)||!tree.legacyFbKeys.includes(tree.principalLegacyFbKey)||
       (linked&&!tree.legacyFbKeys.includes(id))))throw conflict();
    if(linked){
     if(!editing||!tree||map?.clienteKey!==group||map.sedeKey!==site||row?.legacyFbKey!==id||
        (row.legacyId&&row.legacyId!==prior.id)||(moving&&norm(row.direccion)!==norm(address(prior))))throw conflict();
    }else if(map||row||(destination?!tree:!!tree))throw conflict();
    const patch={};
    if(!editing)patch[client]=intended;
    else for(const [field,value]of Object.entries(intended)){
     if(!key(field)||value===undefined)throw conflict();
     if(!guard.equal(value,before[field]))patch[client+'/'+field]=value;
    }
    const projected=projection(next),previous=projection(prior||{}),sameCategory=projected.categoria===previous.categoria;
    if(typeof category==='string')projected.categoria=category;
    if(!linked){
     const keys=tree?.legacyFbKeys||[];
     if(tree&&(tree.esquema!==1||!Array.isArray(keys)||!keys.every(key)||keys.includes(id)||
       new Set(keys).size!==keys.length||!keys.includes(tree.principalLegacyFbKey)||
       tree.cantidadSedes!==keys.length||Object.keys(tree.sedes||{}).length!==keys.length||
       !keys.every(k=>Object.values(tree.sedes).some(o=>o.legacyFbKey===k))))throw conflict();
     if(!tree)Object.assign(patch,{[structurePath+'/esquema']:1,[structurePath+'/nombre']:next.nombre||'',[structurePath+'/principalLegacyFbKey']:id});
     patch[structurePath+'/legacyFbKeys']=[...keys,id];
     patch[structurePath+'/cantidadSedes']=keys.length+1;
     patch[index]={clienteKey:group,sedeKey:site,actualizadoEn:at};
     patch[office]={...projected,legacyFbKey:id,legacyId:next.id||'',...(!editing?{activo:next.activo!==false}:{})};
    }else for(const [field,value]of Object.entries(projected)){
     if(guard.equal(previous[field],value)||guard.equal(row[field],value))continue;
     if(field==='categoria'&&row.categoria!=null&&sameCategory)continue;
     if(row[field]!=null&&!guard.equal(row[field],previous[field]))throw conflict();
     patch[office+'/'+field]=value;
    }
    if(Object.keys(patch).some(p=>p===office||p.startsWith(office+'/')))patch[structurePath+'/actualizadoEn']=at;
    for(const path of paths.slice(3)){
     const ot=values[path];
     if(!ot||!boundOT(ot,id,prior))throw conflict();
     Object.assign(patch,planAddress(root,path.split('/').pop(),ot,prior,next));
    }
    // El contrato vigente sólo admite crear el evento OT como usuario sin
    // bloqueo. El lote de Clientes exige servicio con bloqueo activo. Nunca
    // enviar una mitad, escribir por SDK aparte ni devolver un acuse ficticio.
    if(paths.length>3)throw Object.assign(Error('El domicilio tiene OT abiertas. No se puede confirmar el cambio junto con su auditoría. No se guardaron cambios.'),
     {code:'SV_V4_CLIENT_OT_AUDIT_REQUIRED',statusCode:422,svLaborAttempted:false});
    if(!Object.keys(patch).length){matched=true;return undefined;}
    const after=structuredClone(values);
    for(const [path,value]of Object.entries(patch)){
     const base=paths.find(p=>path===p||path.startsWith(p+'/'));
     if(path===base){after[base]=value;continue;}
     const parts=path.slice(base.length+1).split('/'),last=parts.pop();
     let obj=after[base]??={};
     for(const part of parts)obj=obj[part]??={};
     obj[last]=value;
    }
    state.after=persisted(after);
    return patch;
   }
   // Puerto exclusivo: el escritor genérico nunca recibe eventos de auditoría de OT.
   const port=root.SVClientAddressCoordinator;
   async function coordinated(){
    const validate=()=>{
     check();
     if(root.SVClientAddressCoordinator!==port||!port||canBuild&&!canBuild()||
        root.permisoModulo?.('ordentrabajo')!==true||
        orders.some(o=>ids.includes(o.fbKey)&&root.SVOTFields?.allowed?.(o,'direccion')!==true))throw conflict();
    };
    if(host.coordinated()!==true)await host.prepareWrite();
    validate();
    if(!state.ticket){
     if(typeof port.prepareAddress!=='function'||typeof port.confirm!=='function'||typeof port.resolve!=='function'||
        Object.keys(intended).some(k=>!['dir','direccion'].includes(k)&&!guard.equal(before[k],intended[k]))||
        typeof category==='string'&&category!==projection(prior).categoria)throw conflict();
     const ticket=await port.prepareAddress({clientKey:id,address:address(next),baseline:before,structure:expected,
      group,office:site,orders:ids,uid,role,revision});
     validate();
     const scope=ticket?.scope;
     if(!key(ticket?.id)||typeof ticket.hash!=='string'||!ticket.hash||scope?.clientKey!==id||scope.group!==group||scope.office!==site||
        scope.from!==address(prior)||scope.address!==address(next)||!guard.equal(scope.orders,[...ids].sort()))throw conflict();
     state.ticket=structuredClone(ticket);
     state.port=port;
     await port.confirm(ticket,validate);
    }
    validate();
    if(state.port!==port)throw conflict();
    const proof=await port.resolve(structuredClone(state.ticket));
    validate();
    if(proof?.status!=='committed'||proof.id!==state.ticket.id||proof.record?.uid!==uid||
       !guard.equal(proof.record.scope,state.ticket.scope))throw conflict();
    return {...done,cliente:{...prior,dir:address(next),direccion:address(next)}};
   }
   attempts.set(attempt,state);
   state.running=Promise.resolve().then(async()=>{
    try{
     if(state.ticket||(!retry&&port&&moving))return await coordinated();
     // Sólo propuestas con cambios reales. Un no-op o una recuperación
     // deben comprobar el estado persistido antes de comunicar el resultado.
     function clientSnapshot(){
      if(old||moving||paths.length!==3||!root._clientesListenerActivo||!root._clientesSnapshotToken||
       root._clientesSnapshotProcesadoToken!==root._clientesSnapshotToken||
       !root.SVDataReadiness?.status?.(['clientes','clientes_unificados','clientes_unificados_indice'])?.ready||
       editing&&!Object.keys(intended).some(field=>!guard.equal(intended[field],before[field])))return null;
      check();
      const values={};
      for(const [kind,path,k]of [['clientes',client,id],['clientesUnificadosIndice',index,id],['clientesUnificados',structurePath,group]]){
       const r=snapshots.get(kind==='clientes'?root._svClientesStop:root._svModuleListeners?.[kind]);
       if(!r||r.kind!==kind||r.user!==user||r.db!==db||r.url!==db?.app?.options?.databaseURL||r.role!==role||r.revision!==revision||r.epoch!==root._svOperacionesSesionEpoch||
        (kind==='clientes'&&r.token!==root._clientesSnapshotToken))return null;
       values[path]=r.snap.child(k).val();
      }
      if(editing?!values[client]||!guard.equal(clean(values[client]),before):values[client]!==null)return null;
      if(!guard.equal(values[index],connection??null)||!guard.equal(values[structurePath],expected??null))return null;
      return values;
     }
     const result=await writer.atomic({paths,build,clientSnapshot});
     check();
     if(!matched&&(!state.after||result?.committed!==true))throw conflict();
     if(!state.after)attempts.delete(attempt);
     return done;
    }catch(error){
     const refused=error?.svLaborAttempted===false||error?.code==='SV_CAS_CONFLICT'||[400,401,403,422].includes(error?.statusCode);
     if(!state.ticket&&(!state.after||(!retry&&refused)))attempts.delete(attempt);
     throw error;
    }finally{state.running=null;}
   });
   return state.running;
  }
  return Object.freeze({save});
 }
 return Object.freeze({create,boundOT,address,planAddress,observe});
});
