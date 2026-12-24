(function(root){
'use strict';
const validKey=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const check=(b,msg='La OT o el stock cambiaron. Volvé a abrir el detalle.')=>{if(!b)throw Error(msg)};
const sum=(...v)=>root.SVCommercialMoney.quantitySum(v);
const num=x=>{check(x==null||Number.isFinite(x)&&x>=0);return x??0};
const otPath='sisventas/ordenes_trabajo/',stockPath='sisventas/inventario_operativo/';
const paths=[otPath,'sisventas/listados_resumen/ordenes_trabajo/'],stores=[stockPath,'sisventas/compras_resumen/inventario_operativo/'];
let api;
function install(sdk){if(!api)api=sdk}
function active(){return !!api&&((root.location?.hostname==='127.0.0.1'&&root.location?.port==='8765')||root.location?.origin==='https://ventas.sistemanixa.com')}
function history(ot){
 const ops=Object.entries(ot.movimientosSDK||{}).sort((a,b)=>a[1].rev-b[1].rev),issued=[],voided=new Set(),cancelled=new Set(),groups=new Map();
 let pending=[];
 for(const [id,r] of Object.entries(ot.remitosEntrega||{})){
  groups.set(id,Object.entries(r.items||{}).filter(([,m])=>!m.anulada).map(([j,m])=>[id+':'+j,{i:String(m.index),p:m.productoKey,codigo:m.codigo,desc:m.descripcion,qty:m.cantidad,unit:m.unidad,series:m.series,extra:m.adicional,tecnico:r.tecnico,name:r.entregadoPor}]));
 }
 for(const [id,e]of ops){
  if(e.kind==='delivery')pending.push([id,e]);
  if(e.kind==='undo'){
   const key=e.legacy?e.undo+':'+e.j:e.undo;
   cancelled.add(key);pending=pending.filter(([k])=>k!==key);
  }
  if(e.kind==='void'&&!voided.has(e.slip)){
   voided.add(e.slip);pending.push(...(groups.get(e.slip)||[]).filter(([k])=>!cancelled.has(k)));
  }
  if(e.kind!=='issue')continue;
  groups.set(id,pending);
  issued.push({id,numero:e.numero,fecha:e.at,otId:ot.id,tecnico:e.tecnico,cliente:e.cliente,entregadoPor:[...new Set(pending.map(([,m])=>m.name))].join(', ')});
  pending=[];
 }
 for(const slip of issued)slip.items=groups.get(slip.id).map(([move,d])=>({index:+d.i,productoKey:d.p,codigo:d.codigo,descripcion:d.desc,cantidad:d.qty,unidad:d.unit,series:d.series,adicional:d.extra,anulada:cancelled.has(move)}));
 return {issued:issued.filter(r=>!voided.has(r.id)),pending,voided,cancelled,sequence:issued.length};
}
function decorate(ot,slip){
 if(!slip||!ot.movimientosSDK)return slip;
 const h=history(ot);
 if(h.voided.has(slip.id))return null;
 return {...slip,items:slip.items.map((m,j)=>h.cancelled.has(slip.id+':'+j)?{...m,anulada:true}:m)};
}
function legacyTarget(ot,i){
 const m=ot.materiales?.[i];
 if(!m||!m.stockRegistro||!m.stockRevision||!m.entregada||m.instalada||m.devuelta||m.danada||m.devueltaPendiente||m.faltante||m.custodiaClasificada||ot.custodiaRendida||ot.eliminado)return;
 const h=history(ot);
 for(const [id,r]of Object.entries(ot.remitosEntrega||{})){
  if(!validKey(id)||r.id!==id||r.tecnico!==ot.tecnico||r.otId!==ot.id)continue;
  for(const [j,item] of Object.entries(r.items||{})){
   if(item.index!==i||item.anulada||item.cantidad!==m.entregada||item.productoKey!==m.productoKey||h.cancelled.has(id+':'+j))continue;
   return {id,op:{id},j,legacy:true,item:{...item,remitoId:!h.voided.has(id)}};
  }
 }
}

function target(ot,i){
 const m=ot.materiales?.[i],id=m?.ultimaEntregaSDK,e=ot.movimientosSDK?.[id];
 if(!id||id==='-')return legacyTarget(ot,i);
 if(!e||e.kind!=='delivery'||e.i!==String(i)||e.p!==m.productoKey||e.tecnico!==ot.tecnico||!m.entregada||m.devuelta||m.instalada||m.devueltaPendiente||m.danada||m.faltante||m.custodiaClasificada||ot.custodiaRendida||ot.eliminado)return;
 return {id,op:{id},item:{cantidad:e.qty,descripcion:e.desc,proof:{transfer:e.take,adjustment:e.add},remitoId:!history(ot).pending.some(([x])=>x===id)}};
}
async function receiptKey(k,i,p,s){
 const bytes=new TextEncoder().encode(JSON.stringify([k,String(i),p,s]));
 return Array.from(new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
async function plan({ot,k,id,uid,name,line,undo,issue,remove,inv,prod,now}){
 const rev=num(ot._svListRevision)+1;
 check([id,k].every(validKey)&&!ot.eliminado&&ot.tecnico&&!ot.movimientosSDK?.[id]);
 const patch={},event={rev,kind:remove?'void':issue?'issue':undo?'undo':'delivery',at:now,uid,tecnico:ot.tecnico,name},marker={id,k,rev,kind:event.kind};
 const change=(field,value)=>{for(const prefix of paths)patch[prefix+k+'/'+field]=value};
 change('_svListRevision',rev);change('_svListOperation',id);
 if(remove){
  check(validKey(remove)&&(ot.remitosEntrega?.[remove]||ot.movimientosSDK?.[remove]?.kind==='issue')&&!history(ot).voided.has(remove));event.slip=marker.slip=remove;
 }else if(issue){
  const {issued,pending}=history(ot);
  check(pending.length&&pending.every(([,e])=>e.tecnico===ot.tecnico),'Revisá las entregas pendientes y el técnico asignado.');
  event.numero='RE-'+ot.id+'-D'+(history(ot).sequence+1);event.cliente=ot.cliente||'';
 }else{
  const i=(line||undo).index,m=ot.materiales[i],p=m.productoKey||m.productoFbKey||m.pid,s=m.destinoVenta==='nueva'?m.ventaDestinoFbKey:ot.ventaFbKey;
  check(Number.isSafeInteger(i)&&i>=0&&validKey(p)&&validKey(s)&&!m.esManoDeObra&&!m.stockPendiente&&!m.instalada&&!m.devuelta&&!m.devueltaPendiente&&!m.danada&&!m.faltante&&!m.custodiaClasificada&&!ot.custodiaRendida);
  check(prod&&!prod.eliminado&&prod.activo!==false&&!prod.esManoDeObra,'Producto no disponible.');
  const r=m.stockRegistro||await receiptKey(k,i,p,s),entry=inv?.rendicionesOT?.[r];let prior=ot.movimientosSDK?.[m.ultimaEntregaSDK];
  const old=undo&&target(ot,i);
  if(old?.legacy){
   const a=inv?.confirmacionesOT?.[old.id]?.["r"+i];
   check(a&&old.id===undo.id&&a.kind==="delivery"&&a.revision===1&&a.ot===k&&a.producto===p&&a.venta===s&&a.receipt===r&&a.fila===String(i)&&!a.stockDiscrepancy?.corrected&&num(a.regularization)<=m.entregada,"No coincide el movimiento original de stock.");
   prior={qty:m.entregada,take:sum(m.entregada,-a.regularization),add:a.regularization,prev:"-"};event.legacy=marker.legacy=true;event.j=marker.j=old.j;
  }
  check(/^[a-f0-9]{64}$/.test(r)&&(!entry&&!m.stockRevision&&!m.entregada||entry&&entry.ot===k&&entry.venta===s&&String(entry.fila)===String(i)&&entry.revision===m.stockRevision&&!entry.instalada&&entry.enReserva===m.entregada),'Revisá el registro de stock de esta fila.');
  const qty=undo?prior?.qty:line.cantidad,delivered=sum(num(m.entregada),undo?-qty:qty);
  check(qty>0&&Number.isFinite(qty)&&delivered>=0&&delivered<=m.vendida,'Revisá la cantidad pendiente.');
  const general=num(inv?.general),reserved=num(inv?.reservado),own=num(inv?.asignaciones?.[s]?.reservado);
  const held=Object.values(inv?.rendicionesOT||{}).filter(a=>a.venta===s).reduce((v,a)=>sum(v,num(a.enReserva)),0);
  check(held<=own&&reserved>=own,'Las reservas de la venta requieren conciliación.');
  const need=undo?sum(prior.take,prior.add):Math.max(0,sum(qty,-own,held)),take=undo?prior.take:Math.min(general,need),add=sum(need,-take),direction=undo?-1:1;
  if(undo)check(target(ot,i)?.id===undo.id&&sum(own,-need)>=sum(held,-qty));
  const revision=num(m.stockRevision)+1,irev=num(inv?._svReadRevision)+1;
  Object.assign(marker,{p,s,r,i:String(i),qty,take,add,irev,prev:m.ultimaEntregaSDK||'-',undo:undo?.id||'-'});
  Object.assign(event,{i:String(i),p,s,r,qty,take,add,prev:marker.prev,undo:marker.undo,codigo:m.cod||m.codigo||p,desc:m.desc||m.descripcion||prod.nombre||p,unit:m.unidad||prod.unidad||'unidades',extra:m.adicionalOT===true});
  if(!undo&&(prod.requiereSerie||line.series)){
   const used=new Set([...Object.values(ot.remitosEntrega||{}).flatMap(e=>e.items?.filter((x,j)=>!x.anulada&&!history(ot).cancelled.has(e.id+":"+j))||[]),...Object.entries(ot.movimientosSDK||{}).filter(([key,e])=>e.kind==='delivery'&&!Object.values(ot.movimientosSDK).some(u=>u.undo===key)).map(([,e])=>e)].flatMap(e=>e.series||[]).map(x=>x.toUpperCase()));
   check(Array.isArray(line.series)&&line.series.length===qty&&qty<=1000,'Se requiere una serie por unidad.');
   for(const sn of line.series){check(typeof sn==='string'&&sn.trim()===sn&&sn.length&&sn.length<=100&&!used.has(sn.toUpperCase()),'Serie inválida o duplicada.');used.add(sn.toUpperCase())}
   event.series=line.series;
  }
  const data={productoKey:p,entregada:delivered,custodiaActiva:delivered>0,custodiaClasificada:false,stockPendiente:false,stockRegistro:r,stockRevision:revision,ultimaEntregaSDK:undo?prior.prev:id};
  if(!undo)Object.assign(data,{entregadoPor:name,entregadoEn:now,entregadoA:ot.tecnico});
  for(const [field,value] of Object.entries(data))change('materiales/'+i+'/'+field,value);
  change('custodiaIniciada',ot.materiales.some((row,j)=>j===i?delivered>0:row.entregada>0));change('custodiaTecnico',ot.tecnico);
  for(const prefix of stores)for(const [field,value]of Object.entries({_svReadRevision:irev,_svReadOperation:id,general:sum(general,-direction*take),reservado:sum(reserved,direction*need)}))patch[prefix+p+'/'+field]=value;
  patch[stockPath+p+'/asignaciones/'+s+'/reservado']=sum(own,direction*need);
  for(const [key,value] of Object.entries({revision,enReserva:delivered,...(!entry?{instalada:0,deReserva:0,deGeneral:0,ot:k,venta:s,fila:String(i)}:{})}))patch[stockPath+p+'/rendicionesOT/'+r+'/'+key]=value;
 }
 change('movimientosSDK/'+id,event);
 patch['sv_ot_direct/'+uid]=marker;
 return patch;
}
function session(){
 const uid=root.currentUserUid,db=root.fbDB,user=root.fbAuth?.currentUser,role=root.currentRole,epoch=root._svOperacionesSesionEpoch;
 const verify=()=>check(active()&&db&&db===root.fbDB&&uid&&uid===user?.uid&&uid===root.currentUserUid&&user===root.fbAuth.currentUser&&role===root.currentRole&&['admin','administrativo'].includes(role)&&root.tienePermiso('ot.entregarMateriales')&&!root._impersonacionOriginal&&epoch===root._svOperacionesSesionEpoch&&root.navigator.onLine!==false,'Revisá la conexión, la sesión y el permiso de entrega.');
 verify();return {uid,db,verify};
}
const busy=new Set();
async function save(context,draft){
 const {uid,db,verify}=session(),k=context.fbKey,rev=context._svListRevision||0;
 check(validKey(k)&&!busy.has(k),'La OT ya se está guardando.');
 const read=async path=>(await api.get(api.ref(db,path))).val();
 busy.add(k);let count=0,desc='';
 try{
  const lines=draft.entregas||[null];
  check(lines.length&&new Set(lines.map(x=>x?.index)).size===lines.length);
  let ot;
  for(const line of lines){
   const undo=draft.revertirFila,remove=draft.quitarRemito,issue=draft.emitirRemito===true||!!remove;
   check(line||undo||issue);
   const m=context.materiales?.[(line||undo)?.index],p=m?.productoKey||m?.productoFbKey||m?.pid;
   desc=m?.cod||p||'Remito';check(issue||validKey(p));
   const [data,inv,prod]=await Promise.all([ot||read(otPath+k),issue?null:read(stockPath+p),issue?null:read('sisventas/productos/'+p)]);
   verify();check(data&&(data._svListRevision||0)===rev+count);
   if(!issue){const row=data.materiales[(line||undo).index];check(p===(row.productoKey||row.productoFbKey||row.pid));if(line)check(line.cantidad===sum(row.vendida,-num(row.entregada)),"La cantidad pendiente cambió.")}
   const id=root.crypto.randomUUID(),patch=await plan({ot:data,k,id,uid,name:String(root.currentUser||uid),line,undo,issue,remove,inv,prod,now:api.serverTimestamp()});
   verify();await api.update(api.ref(db),patch);count++;verify();
   ot=await read(otPath+k);verify();check(ot?.movimientosSDK?.[id],'Volvé a abrir la OT para comprobar la entrega.');
  }
  return {confirmed:true,ot:{...ot,fbKey:k}};
 }catch(e){throw Error((count?count+' operación(es) confirmadas. ':'')+desc+' · '+(/permission.denied/i.test(e.message)?'Firebase rechazó el cambio. Revisá el stock y los permisos.':e.message))}
 finally{busy.delete(k)}
}
root.SVOTMovements=Object.freeze({active,install,save,target,history,decorate,plan});
})(typeof window==='undefined'?globalThis:window);
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports={create:api};else root.SVOTLifecycle=api(root);})(typeof window==='object'?window:null,function(){
'use strict';
const clone=v=>JSON.parse(JSON.stringify(v));
const fields={close:['conformidadCliente','nombreConformidad','observacionesCierre'],custody:['materiales','custodiaIniciada','custodiaRendida','custodiaRendidaEn','custodiaRendidaPor'],return:['materiales'],delivery:['entregas','manual','emitirRemito','revertirFila']};
return function create(root){
 const busy=new Set(),preparations=new WeakMap(),confirmed=new Map(),intents=new Map();
 function identity(){return{uid:root.currentUserUid,user:root.fbAuth?.currentUser,role:root.currentRole,db:root.fbDB,epoch:root._svOperacionesSesionEpoch||0,permissionRevision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision};}
 function same(c){const n=identity();return !root._impersonacionOriginal&&c.uid&&n.user?.uid===n.uid&&Object.keys(n).every(k=>n[k]===c[k]);}
 function signature(ot){return typeof root.otHuellaDetalle==='function'?root.otHuellaDetalle(ot):JSON.stringify(ot);}
 // Presentation acknowledgement only. It never authorizes a write or replaces
 // the original/hash checks on the server, and it does not expire by a clock.
 function rememberSnapshot(ot){if(!ot?.fbKey)return;confirmed.delete(ot.fbKey);confirmed.set(ot.fbKey,{...identity(),signature:signature(ot)});while(confirmed.size>4)confirmed.delete(confirmed.keys().next().value);refreshNotice(ot.fbKey);}
 function ownStockSnapshot(ot){
  const uid=root.currentUserUid,op=ot?._svListOperation,move=op&&ot.movimientosSDK?.[op];
  if(!move||!uid||root._impersonacionOriginal||uid!==root.fbAuth?.currentUser?.uid||move.uid!==uid||
    !Number.isSafeInteger(move.rev)||move.rev!==ot._svListRevision||!['delivery','issue','undo','void'].includes(move.kind))return false;
  try{
   const previous=JSON.parse(root._otDetalleHuella);
   if(!previous||previous.fbKey!==ot.fbKey||previous._svListOperation===op)return false;
   let rev=previous._svListRevision||0;
   if(rev>=move.rev)return false;
   const changes=Object.values(ot.movimientosSDK).filter(m=>m.rev>rev&&m.rev<=move.rev).sort((a,b)=>a.rev-b.rev);
   return changes.length===move.rev-rev&&changes.every(m=>m.uid===uid&&m.rev===++rev);
  }catch{return false;}
 }
 function snapshotStatus(ot){const id=ot?.fbKey,pending=intents.get(id),saved=confirmed.get(id);if(pending&&same(pending))return 'pending';if(ownStockSnapshot(ot))return 'confirmed';if(saved&&!same(saved)){confirmed.delete(id);return null;}return saved?(saved.signature===signature(ot)?'confirmed':'changed'):null;}
 function refreshNotice(id,showUnknown=false){if(!root.otHuellaDetalle||!root._otDetalleHuella||!root.document)return;const current=(root.otData||[]).find(o=>o.fbKey===id);if(!current||![current.fbKey,current.id].includes(root.otActualId))return;const detail=root.document.getElementById('ot-detalle-view'),notice=root.document.getElementById('ot-aviso-cambio-externo');if(!notice||detail?.style.display!=='block')return;const status=snapshotStatus(current),next=signature(current);if(status==='confirmed'){root._otDetalleHuella=next;notice.style.display='none';}else if((status==='changed'||showUnknown&&status===null)&&next!==root._otDetalleHuella)notice.style.display='flex';}
 async function prepare(context,{kind='custody',manual=false}={}){
  if(kind==="delivery"&&root.SVOTMovements?.active()&&manual)return Object.freeze({atomicStock:true,version:1,ready:true,sdk:true});
  const uid=root.currentUserUid,user=root.fbAuth?.currentUser,role=root.currentRole,db=root.fbDB,permissionRevision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0;
  const check=()=>{if(!uid||user?.uid!==uid||root.currentUserUid!==uid||root.fbAuth?.currentUser!==user||root.currentRole!==role||root.fbDB!==db||root.PERMISOS_ROLES?.[role]?.indiceRevision!==permissionRevision||root._impersonacionOriginal||(root._svOperacionesSesionEpoch||0)!==epoch)throw Error('La sesión cambió. Volvé a abrir la OT.');};check();
  const base=(root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'');
  if(!base||!context?.fbKey)throw Error('No está listo el registro de la OT.');
if(kind==='custody'&&arguments[1]?.additional===true&&root.SVOTMovements?.active()&&['admin','administrativo'].includes(role)&&root.tienePermiso?.('ot.rendirMateriales')&&root.SVLaborWrites?.hash){
   check();
   const original=(await root.fbGet(root.fbRef(db,'sisventas/ordenes_trabajo/'+context.fbKey))).val();check();
   const revision=context._svListRevision??0;
   if(!original||original.eliminado||original.id!==context.id||original.ventaFbKey!==context.ventaFbKey||(original._svListRevision??0)!==revision)throw Error('La OT cambió. Volvé a abrirla antes de instalar.');
   const hash=await root.SVLaborWrites.hash(original);check();
   const prepared=Object.freeze({ready:true,version:1,atomicStock:true,source:'firebase'});
   preparations.set(prepared,{uid,user,role,db,permissionRevision,epoch,otKey:context.fbKey,revision,kind,hash,used:false});
   return prepared;
  }

  if(manual&&kind==='delivery'&&root.fbGet&&root.fbRef&&root.SVLaborWrites?.hash){
   const original=(await root.fbGet(root.fbRef(db,'sisventas/ordenes_trabajo/'+context.fbKey))).val();check();
   const revision=context._svListRevision??0;
   if(!original||(original._svListRevision??0)!==revision)throw Error('La OT cambió. Volvé a abrirla antes de entregar.');
   const hash=await root.SVLaborWrites.hash(original);check();
   const capability=Object.freeze({version:1,atomicStock:true,source:'firebase'});
   preparations.set(capability,{uid,user,role,db,permissionRevision,epoch,otKey:context.fbKey,revision,kind,hash,used:false});
   return capability;
  }
  const headers=await root.SVServiceAuth.headers();check();
  const response=await root.fetch(base+'/ot/ciclo/disponible?otKey='+encodeURIComponent(context.fbKey)+'&kind='+encodeURIComponent(kind),{method:'GET',headers,cache:'no-store',signal:AbortSignal.timeout(20000)});
  const data=await response.json();check();
  if(!response.ok||data.ok!==true||data.ready!==true||data.version!==1)throw Error(data.mensaje||'El circuito de OT está pendiente de habilitar. No se movió stock.');
  const capability=Object.freeze({ready:true,version:data.version,atomicStock:data.atomicStock===true}),revision=context._svListRevision??0,hasSource=['expectedOTHash','otKey','otRevision'].some(key=>Object.hasOwn(data,key));
  if(hasSource&&(!/^[a-f0-9]{64}$/.test(data.expectedOTHash||'')||data.otKey!==context.fbKey||!Number.isSafeInteger(data.otRevision)||data.otRevision<0||data.otRevision!==revision))throw Error('La OT cambió. Volvé a abrirla antes de guardar.');
  preparations.set(capability,{uid,user,role,db,permissionRevision,epoch,otKey:context.fbKey,revision,kind,hash:hasSource?data.expectedOTHash:null,used:false});return capability;
 }
 async function save(context,draft,{kind='custody',action='',prepared}={}){
  if(kind==="delivery"&&root.SVOTMovements?.active()&&(draft.manual||draft.emitirRemito||draft.revertirFila||draft.quitarRemito)){const key=context.fbKey,actor=identity();if(intents.has(key))throw Error('La OT ya se está guardando.');intents.set(key,actor);try{const result=await root.SVOTMovements.save(context,draft);if(!same(actor))throw Error('La sesión cambió. Revisá la OT.');result.ot=root.SVOTChecklist?.cached?.(result.ot)||result.ot;rememberSnapshot(result.ot);return result;}finally{if(intents.get(key)===actor){intents.delete(key);if(same(actor))refreshNotice(key,true);}}}
  if(!context?.fbKey||!fields[kind])throw Error('Falta identificar la operación de la OT.');
  if(busy.has(context.fbKey))throw Error('La OT ya se está guardando.');
  const uid=root.currentUserUid,user=root.fbAuth?.currentUser,role=root.currentRole,db=root.fbDB,permissionRevision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0;
  const check=()=>{if(!uid||user?.uid!==uid||root.currentUserUid!==uid||root.fbAuth?.currentUser!==user||root.currentRole!==role||root.fbDB!==db||root.PERMISOS_ROLES?.[role]?.indiceRevision!==permissionRevision||root._impersonacionOriginal||(root._svOperacionesSesionEpoch||0)!==epoch)throw Error('La sesión cambió. Volvé a abrir la OT.');};
  check();busy.add(context.fbKey);intents.set(context.fbKey,identity());
  try{
   if(!root.SVLaborWrites?.hash||!root.SVLaborWriteRecovery?.execute||!root.SVServiceAuth?.headers)throw Error('No está listo el guardado del cierre. Recargá la aplicación.');
   root.SVLaborWriteRecovery.assertAvailable();
   const path='sisventas/ordenes_trabajo/'+context.fbKey;
   let expectedOTHash,preparation;
   if(prepared!==undefined){preparation=preparations.get(prepared);if(!preparation||preparation.used||preparation.uid!==uid||preparation.user!==user||preparation.role!==role||preparation.db!==db||preparation.permissionRevision!==permissionRevision||preparation.epoch!==epoch||preparation.otKey!==context.fbKey||preparation.revision!==(context._svListRevision??0)||preparation.kind!==kind)throw Error('La preparación de la OT cambió. Volvé a verificar antes de guardar.');preparation.used=true;expectedOTHash=preparation.hash;}
   if(!expectedOTHash){const original=(await root.fbGet(root.fbRef(root.fbDB,path))).val();check();if(!original||(original._svListRevision||0)!==(context._svListRevision||0))throw Error('La OT cambió. Volvé a abrirla antes de guardar.');expectedOTHash=await root.SVLaborWrites.hash(original);check();}
   const changes={};for(const key of fields[kind])if(Object.hasOwn(draft,key))changes[key]=clone(draft[key]);
   const command={id:root.crypto.randomUUID(),otKey:context.fbKey,expectedOTHash,kind,changes,action:String(action).slice(0,240)};check();
   const digest=await root.SVLaborWrites.hash(command);check();
   const send=async()=>{
    const base=(root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'');
    if(!base)throw Object.assign(Error('No está disponible el guardado del cierre.'),{svLaborAttempted:false});
    const headers=await root.SVServiceAuth.headers({'Content-Type':'application/json'});check();
    const response=await root.fetch(base+'/ot/ciclo',{method:'POST',headers,body:JSON.stringify(command),cache:'no-store',signal:AbortSignal.timeout(90000)});
    const data=await response.json();check();
    if(!response.ok||data.ok!==true||data.committed!==true||data.operationId!==command.id)throw Object.assign(Error(data.mensaje||data.message||'No se pudo confirmar el cierre. Consultá la operación antes de reintentar.'),{statusCode:response.status,code:data.code,...(data.svLaborAttempted===false?{svLaborAttempted:false}:{})});
    return data;
   };
   root._otGuardandoLocalHasta=Date.now()+15000;
   const result=await root.SVLaborWriteRecovery.execute({uid,id:command.id,digest},send,check);check();
   if(result.saleStatus)try{root.document?.dispatchEvent?.(new root.CustomEvent('sisventas:commercial-write-confirmed'));}catch(_){}
   // La confirmación puede venir del recibo de una respuesta perdida. Releer,
   // sin repetir cierre, recepción ni consumo, conserva la revisión de servidor.
   let current=result.ot;
   if(!current)try{current=(await root.fbGet(root.fbRef(root.fbDB,path))).val();check();}catch(error){check();throw Object.assign(Error('Guardado confirmado. Volvé a abrir la OT para ver los datos actualizados.'),{confirmed:true});}
   if(!current)throw Object.assign(Error('El guardado se confirmó, pero la OT ya no está disponible.'),{confirmed:true});
   const ot=Object.assign({},current,{fbKey:context.fbKey});
   rememberSnapshot(ot);
   const saleStatus=result.saleStatus;if(saleStatus){const cached=root.obtenerVentasSisVentas?.().find(v=>v.fbKey===saleStatus.saleKey);if(cached)cached.estadoInst=saleStatus.estadoInst;}
   return {confirmed:true,ot,saleStatus};
  }finally{busy.delete(context.fbKey);const validIntent=same(intents.get(context.fbKey)||{});intents.delete(context.fbKey);refreshNotice(context.fbKey,validIntent);root._otGuardandoLocalHasta=Date.now()+500;}
 }
 for(const event of ['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'])root.document?.addEventListener?.(event,()=>{confirmed.clear();intents.clear();});
 return Object.freeze({save,prepare,snapshotStatus,rememberSnapshot});
};
});
