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
  return ot.eliminado!==true&&!terminal.test(norm(ot.estado))&&safeAddress(ot,address(prior))&&
   (offices.length?offices.every(value=>value===id):refs.includes(id)&&refs.every(value=>clientIdentities.has(String(value))));
 }
 function create(root){
  const writer=root.SVLaborWrites,guard=root.SVGuardedWrites;
  if(typeof writer?.atomic!=='function'||typeof guard?.equal!=='function')throw conflict();
  async function save({baseline,record,orders,connection,context,actorName,category}){
   const prior=structuredClone(baseline),next=structuredClone(record),id=prior?.fbKey;
   delete next.activo;
   delete next.activoRevision;
   const orderKeys=[...new Set(orders.filter(ot=>boundOT(ot,prior?.fbKey,prior)).map(ot=>ot.fbKey))];
   const binding={...connection};
   if(!key(id)||next?.fbKey!==id||!address(next)||norm(address(prior))===norm(address(next))||
      !key(binding.clienteKey)||!key(binding.sedeKey)||orderKeys.length>125||!orderKeys.every(key))throw conflict();
   const mayEdit=root.SVV4Session?.bind(root).editGuard('clientes.guardar',{cliente:prior})??
    (()=>root.tienePermiso?.('clientes.editar')===true);
   const host=root.SVClientAccountHost;
   const check=()=>{if(!context()||host!==root.SVClientAccountHost||host?.coordinated?.()!==true||
     !mayEdit())throw conflict();};
   // LaborWrites.atomic prepara el modo del cliente antes de invocar build.
   // No repetir esa lectura ni escribir si la preparación no acredita coordinación.
   if(!context()||!mayEdit()||typeof host?.coordinated!=='function'||
      (host.coordinated()!==true&&(typeof host.start!=='function'||typeof host.prepareWrite!=='function')))throw conflict();
   const client='sisventas/clientes/'+id,index='sisventas/clientes_unificados_indice/'+id;
   const structure='sisventas/clientes_unificados/'+binding.clienteKey;
   const paths=[client,index,structure,...orderKeys.map(ot=>'sisventas/ordenes_trabajo/'+ot)];
   const clean=row=>{const value={...row};delete value.fbKey;return value;};
   const intended=clean(next),before=clean(prior),at=Date.now();
   const result=await writer.atomic({paths,build(values){
    check();
    const mapped=values[index],group=values[structure],office=group?.sedes?.[binding.sedeKey];
    if(!values[client]||!guard.equal(clean(values[client]),before)||mapped?.clienteKey!==binding.clienteKey||
       mapped?.sedeKey!==binding.sedeKey||office?.legacyFbKey!==id||
       norm(office.direccion)!==norm(address(prior)))throw conflict();
    const patch={};
    for(const [field,value] of Object.entries(intended)){
     if(!key(field)||value===undefined)throw conflict();
     if(!guard.equal(value,before[field]))patch[client+'/'+field]=value;
    }
    const officePath=structure+'/sedes/'+binding.sedeKey;
    const project=row=>({nombreOriginal:row.nombre||'',direccion:address(row),
     telefono:row.telefono||row.tel||'',email:row.mail||row.email||''});
    const officeChanges=project(next),previous=project(prior);
    if(typeof category==='string'&&office.categoria==null)officeChanges.categoria=category;
    for(const [field,value] of Object.entries(officeChanges)){
     if(guard.equal(previous[field],value))continue;
     if(field!=='direccion'&&office[field]!=null&&!guard.equal(office[field],previous[field])&&!guard.equal(office[field],value))throw conflict();
     if(!guard.equal(office[field],value))patch[officePath+'/'+field]=value;
    }
    patch[structure+'/actualizadoEn']=at;
    for(const path of paths.slice(3)){
     const ot=values[path];
     if(!ot||!boundOT(ot,id,prior))throw conflict();
     for(const alias of ['domicilio','direccionInstalacion']){
      if(ot[alias])patch[path+'/'+alias]=address(next);
     }
     Object.assign(patch,{[path+'/dir']:address(next),[path+'/direccion']:address(next),
      [path+'/tsUltimaEdicion']:at,[path+'/usuarioUltimaEdicion']:actorName||'Sistema'});
    }
    return patch;
   }});
   if(result?.committed!==true)throw Error('Verificá el estado del guardado antes de reintentar.');
   return {cliente:next,cantidadOT:orderKeys.length,pendientes:[]};
  }
  return Object.freeze({save});
 }
 return Object.freeze({create,boundOT,address});
});
