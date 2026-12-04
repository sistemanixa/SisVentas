(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVOTLinkedDirectLocal=api.create(root);
})(typeof window==='object'?window:null,function(){
'use strict';
const marker='sv_ot_direct_lab/current';
function pathsFor(ot){return {
 ot:'sisventas/ordenes_trabajo/'+ot,summary:'sisventas/listados_resumen/ordenes_trabajo/'+ot,
 stock:'sisventas/inventario_operativo/p',sale:'sisventas/ventas/sale',
 saleView:'sv_commercial_pages/v1/records/sales/sale',history:'sv_ot_direct_lab/'+ot+'/history'
};}
const line='materiales/0';

function connect({sdk,db,uid,permissionRevision,otKey='ot',check=()=>{}}){
 const paths=pathsFor(otKey);
 const ref=path=>path?sdk.ref(db,path):sdk.ref(db);
 const read=async path=>(await sdk.get(ref(path))).val();
 async function plan({id,kind,qty,revision,date,name='',notes=''}){
  const otherKey=otKey==='ot'?'ot2':'ot';
  const [ot,stock,sale]=await Promise.all([read(paths.ot),read(paths.stock),read(paths.sale)]);check();
  if(revision!==undefined&&ot._svListRevision!==revision)throw Error('La OT cambió. Volvé a abrirla.');
  const nextRevision=ot._svListRevision+1;
  const closedDate=date||new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const receipt={id,kind,qty,uid,permissionRevision,revision:nextRevision,at:sdk.serverTimestamp(),...(kind==='close'?{date:closedDate,name,notes}:{})};
  const patch={[paths.history+'/'+id]:receipt,[marker]:otKey+':'+id};
  function order(field,value){
   patch[paths.ot+'/'+field]=value;
   patch[paths.summary+'/'+field]=value;
  }
  order('_svListRevision',nextRevision);
  order('_svListOperation',id);
  if(kind==='delivery'){
   order(line+'/entregada',ot.materiales[0].entregada+qty);
   order(line+'/custodiaActiva',true);
   order('custodiaIniciada',true);
   order('custodiaRendida',false);
   const item=ot.materiales[0];
   patch[paths.ot+'/remitosEntrega/'+id]={id,numero:'RE-'+ot.id+'-'+id,otId:ot.id,tecnico:ot.tecnico||'',cliente:ot.cliente||'',entregadoPorUid:uid,fecha:sdk.serverTimestamp(),
    items:[{cantidad:qty,index:0,productoKey:'p',ventaFbKey:'sale',codigo:item.cod||'',descripcion:item.desc||'',unidad:'unidades'}]};
  }else if(kind==='installation'){
   order(line+'/instalada',ot.materiales[0].instalada+qty);
   order(line+'/custodiaClasificada',true);
   order('custodiaRendida',ot.materiales[0].instalada+qty===ot.materiales[0].vendida);
   Object.assign(patch,Object.fromEntries(Object.entries({
    reservado:stock.reservado-qty,
    consumido:stock.consumido+qty,
    'asignaciones/sale/reservado':stock.asignaciones.sale.reservado-qty,
    'asignaciones/sale/consumido':stock.asignaciones.sale.consumido+qty,
    _svReadRevision:stock._svReadRevision+1,
    _svReadOperation:id
   }).map(([field,value])=>[paths.stock+'/'+field,value])));
  }else if(kind==='close'){
   order('estado','completada');
   order('conformidadCliente','conforme');
   order('progreso',100);
   order('fechaCierre',closedDate);order('fechaCompletada',closedDate);
   order('nombreConformidad',name);order('observacionesCierre',notes);
   const other=sale.otDirecCompartida===true?await read(pathsFor(otherKey).ot):null;check();
   const status=other&&other.estado!=='completada'?'en_instalacion':'instalado';
   patch[paths.sale+'/estadoInst']=status;
   patch[paths.saleView+'/installation']=status;
  }else throw Error('Operación de OT desconocida.');
  return patch;
 }
 async function execute(command){
  if(!command||typeof command.id!=='string'||!/^[A-Za-z0-9_-]{8,120}$/.test(command.id)||!Number.isSafeInteger(command.qty)||command.qty<0)
   throw Error('Operación de OT no válida.');
  const path=paths.history+'/'+command.id;
  const matches=event=>event?.id===command.id&&event.uid===uid&&event.kind===command.kind&&event.qty===command.qty&&(!command.date||event.date===command.date)&&(event.name||'')===(command.name||'')&&(event.notes||'')===(command.notes||'');
  const prior=await read(path);
  if(prior){
   if(!matches(prior))throw Error('La operación ya tiene otro resultado.');
   return {confirmed:true,replayed:true};
  }
  const patch=await plan(command);
  try{check();await sdk.update(ref(),patch);check();}
  catch(error){
   if(!matches(await read(path)))throw error;
   return {confirmed:true,replayed:true};
  }
  return {confirmed:true,replayed:false};
 }
 return {execute,plan};
}
function isEmulator(sdk,db){
 try{
  const url=new URL(sdk.ref(db).toString());
  return url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)&&String(db.app.options.projectId||url.searchParams.get('ns')||'').startsWith('demo-');
 }catch(_){return false;}
}
function create(root){
 let port=null;
 function active(ot){return !!port&&port.db===root.fbDB&&['ot','ot2'].includes(ot?.fbKey)&&ot.ventaFbKey==='sale'&&ot.materiales?.length===1&&ot.materiales[0].productoKey==='p';}
 return Object.freeze({
  install(sdk,db){if(isEmulator(sdk,db))port={sdk,db};},active,
  async save(ot,draft,kind,check){
   if(!active(ot))throw Error('La OT no pertenece a la prueba local.');
   const row=ot.materiales[0],client=connect({...port,uid:root.currentUserUid,permissionRevision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision,otKey:ot.fbKey,check});
   let operation;
   if(kind==='delivery'&&draft.entregas?.length===1&&draft.entregas[0].index===0)operation={kind:'delivery',qty:draft.entregas[0].cantidad};
   if(kind==='custody'&&draft.materiales?.length===1&&draft.materiales[0].productoKey===row.productoKey&&draft.materiales[0].entregada===row.entregada&&['devuelta','devueltaPendiente','enTecnico','danada','faltante'].every(field=>!draft.materiales[0][field]))operation={kind:'installation',qty:draft.materiales[0].instalada-row.instalada};
   if(kind==='close'&&draft.conformidadCliente==='conforme')operation={kind:'close',qty:0,date:draft.fechaCierre,name:draft.nombreConformidad||'',notes:draft.observacionesCierre||''};
   if(!operation)throw Error('La operación no pertenece a la prueba de Repuestos.');
   const id=root.crypto.randomUUID();
   await client.execute({...operation,id,revision:ot._svListRevision});check();
   const db=port.db,sdk=port.sdk,paths=pathsFor(ot.fbKey);
   const committed=(await sdk.get(sdk.ref(db,paths.ot))).val();check();
   const sale=kind==='close'?(await sdk.get(sdk.ref(db,paths.sale))).val():null;check();
   return {confirmed:true,ot:{...committed,fbKey:ot.fbKey},saleStatus:sale?{saleKey:'sale',estadoInst:sale.estadoInst}:null};
  }
 });
}
return {connect,create,isEmulator,pathsFor,marker};
});
