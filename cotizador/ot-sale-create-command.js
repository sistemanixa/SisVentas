'use strict';
const {digest}=require('./labor-guard'),Index=require('./record-list-model'),Rows=require('./ot-material-rows-model'),{summaryDigest}=require('./ot-summary-digest');
const fail=(statusCode,message,code='SV_OT_SALE_CREATE_REVIEW')=>Object.assign(Error(message),{statusCode,code});
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>v==null?'':String(v).trim();
const INDEX=Index.index+'/ordenes_trabajo';
const creations=new WeakMap();
const technical=o=>[o?.ventaFbKey,o?.ventaKey].map(text).filter(Boolean);
const address=o=>['direccion','domicilio','dir','direccionInstalacion','direccion_instalacion','direccionObra','direccion_obra','ubicacion','localidadDireccion','address'].map(k=>text(o?.[k])).find(Boolean)||'';
async function pool(values,work){const out=[];for(let i=0;i<values.length;i+=6){const batch=await Promise.allSettled(values.slice(i,i+6).map(work)),failed=batch.find(r=>r.status==='rejected');if(failed)throw failed.reason;out.push(...batch.map(r=>r.value));}return out;}
async function validateWrites({actor,patch,raw,get}){
 const paths=new Set();for(const path of Object.keys(patch)){
  if(path==='sisventas'||path==='sisventas/ordenes_trabajo')throw fail(400,'Las OT se guardan individualmente.');
  if(path.startsWith('sisventas/ordenes_trabajo/')){const parts=path.split('/');if(!Index.key(parts[2]))throw fail(400,'La identidad de la OT es inválida.');paths.add(parts.slice(0,3).join('/'));}
 }
 await pool([...paths],async path=>{
  const [before,after]=await Promise.all([raw(path),get(path)]);
  if(before===undefined)throw fail(409,'No se pudo comprobar el original de la OT.');
  if(before!==null||!after||text(after.origen).toLowerCase()!=='venta')return;
  const proof=creations.get(actor?.otSaleCreation),otKey=path.split('/')[2];
  if(!proof||actor.operation!=='ot-sale-create'||actor.mode!=='user'||proof.uid!==actor.uid||proof.id!==actor.opId||proof.saleKey!==actor.input?.saleKey||proof.key!==otKey||proof.recordHash!==digest(after))throw fail(409,'Actualizá la aplicación y creá la OT desde la venta; no se guardó otra orden.','SV_OT_SALE_CREATE_REQUIRED');
  const salePath='sisventas/ventas/'+proof.saleKey,sale=await get(salePath);
  if(!Object.hasOwn(patch,salePath)||sale?.otId!==otKey||sale?.otNumero!==after.id||sale?.otGenerada!==true||technical(after).some(k=>k!==proof.saleKey)||!technical(after).length)throw fail(409,'La OT y su venta deben confirmarse juntas.','SV_OT_SALE_CREATE_REQUIRED');
 });
}
function newMaterials(sale){
 if(!Array.isArray(sale.items)||sale.items.length>1000)throw fail(409,'Los materiales de la venta requieren revisión.');
 return sale.items.map(item=>{
  if(!plain(item))throw fail(409,'Hay un material de venta inválido.');
  const vendida=Rows.quantity(item),desc=text(item.desc||item.nombre||item.descripcion||item.producto);
  if(!desc||!Number.isFinite(vendida)||vendida<=0)throw fail(409,'Revisá la descripción y cantidad de los materiales de la venta.');
  const row=structuredClone(item);
  // Only the two matching sale references can supply a missing delivery key.
  const refs=['productoKey','productoId','pid','fbKeyProducto','productoFbKey','productKey']
   .map(field=>item[field]).filter(value=>value!=null&&value!=='');
  if(refs.length>1&&refs.some(value=>!key(value)||value!==refs[0]))throw fail(409,'Revisá las referencias de producto de la venta antes de crear la OT.');
  if((row.productoKey==null||row.productoKey==='')&&key(item.pid)&&item.pid===item.productoFbKey)row.productoKey=item.pid;
  // This is a new visit. Commercial/product snapshots survive; physical events
  // from a reused sale item cannot become a delivery or installation here.
  for(const k of Object.keys(row))if(/^(?:instalada|cantidadInstalada|entregada|entregadaEn|entregado|devuelta|devuelto|custodia|enTecnico|danada|faltante|stockRegistro|stockRevision|stockPendiente|stockBaseInstalada|historialCustodia|rendiciones)/.test(k))delete row[k];
  return {...row,cod:text(item.cod||item.codigo||item.sku),desc,vendida,instalada:0,custodiaActiva:false,entregada:0,devueltaPendiente:0,devuelta:0,enTecnico:0,danada:0,faltante:0,custodiaClasificada:false};
 });
}
function build(input){
 return buildRecord(input,newMaterials(input.sale));
}
function buildRecord({sale,saleKey,customer,customerKey,number,at,user,visits=0},materials){
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
 const name=text(customer.nombre||customer.razonSocial),dir=address(sale)||address(customer);
 if(!name)throw fail(409,'La ficha del cliente necesita un nombre antes de crear la OT.');
 return {id:number,ventaId:sale.id||sale.numero||'',ventaFbKey:saleKey,ventaKey:saleKey,cliente:name,clienteId:text(customer.id||customer.clienteId||sale.clienteId),clienteFbKey:customerKey,clienteKey:customerKey,origen:'venta',estado:'pendiente',tecnico:'',fecha:day,hora:'09:00',duracion:'4 horas',dir,direccion:dir,descripcion:'OT generada desde venta '+text(sale.id||sale.numero),progreso:0,tipoVisita:visits?'Mantenimiento':'Instalación nueva',esRepetida:visits>0,visitaNro:visits+1,checks:{preparacion:Array(5).fill(false),instalacion:Array(3).fill(false),verificacion:Array(6).fill(false)},materiales:materials,audit:[{fecha:new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'}).format(at),usuario:user,accion:'OT creada y asociada desde la venta'}],ts:at};
}
function create({store,guard,verifyActor,reserveNumber,enabled=false,now=Date.now}={}){
 if(typeof store?.read!=='function'||typeof store.readAsUser!=='function'||typeof guard?.run!=='function'||typeof reserveNumber!=='function'||typeof verifyActor!=='function')throw TypeError('Falta el circuito de creación de OT.');
 async function access(actor,read){
  await verifyActor(actor);
  if(!key(actor?.uid)||actor.claims?.uid!==actor.uid||actor.viewing||actor.realUid&&actor.realUid!==actor.uid||actor.claims.svPasswordChangeRequired)throw fail(403,'Volvé a tu cuenta para crear la OT.','SV_OT_SALE_CREATE_AUTH');
  const profile=await read('sv_chat_roles/'+actor.uid),role=profile?.rol;
  if(!key(role))throw fail(403,'La sesión no está habilitada.','SV_OT_SALE_CREATE_AUTH');
  const [permissions,reset]=await pool(['sv_permisos/'+role,'sv_access_resets/'+actor.uid],read),override=permissions?.acciones?.ot?.crear;
  if(profile.activo!==true||permissions?.indiceVersion!==2||permissions.indiceModulos?.ordentrabajo!==true||permissions.indiceModulos?.venta!==true||Object.values(permissions.bloqueados||{}).some(k=>['ordentrabajo','venta'].includes(k))||(typeof override==='boolean'?!override:!['admin','administrativo'].includes(role))||reset?.required===true||reset?.version!=null&&reset.version!==actor.claims.svAccessVersion)throw fail(403,'No tenés permiso para crear una OT desde esta venta.','SV_OT_SALE_CREATE_AUTH');
  return {role,permissions,profile,reset};
 }
 async function execute(actor,body){
  if(!enabled)throw fail(503,'La creación coordinada de OT todavía no está habilitada.','SV_OT_SALE_CREATE_DISABLED');
  if(!plain(body)||Object.keys(body).some(k=>!['id','saleKey'].includes(k))||!key(body.id)||body.id.length<8||!key(body.saleKey))throw fail(400,'Solicitud de creación de OT inválida.');
  const initialAccess=await access(actor,p=>store.read(p)),salePath='sisventas/ventas/'+body.saleKey,otSaleCreation=Object.freeze({});
  creations.set(otSaleCreation,{uid:actor.uid,id:body.id,saleKey:body.saleKey,key:null,recordHash:null});
  const result=await guard.run({uid:actor.uid,claims:actor.claims,mode:'user',role:initialAccess.role,permissionRevision:initialAccess.permissions.indiceRevision,permissionDigest:digest(initialAccess.permissions),opId:body.id,transportDigest:digest(body),operation:'ot-sale-create',input:body,otSaleCreation},async scope=>{
   const observed=new Map(),userPaths=new Set(),read=async path=>{const value=await scope.get(path);observed.set(path,digest(value));return value;},userRead=async path=>{const value=await scope.getAsUser(path);observed.set(path,digest(value));userPaths.add(path);return value;};
   if(digest(await access(actor,read))!==digest(initialAccess))throw fail(409,'Los permisos cambiaron. Volvé a intentar.','SV_LABOR_AUTH_CHANGED');
   const [sale,index,config]=await pool([salePath,INDEX,'sv_record_list_config'],p=>p===salePath?userRead(p):read(p));
   if(!plain(sale)||sale._svPagedSummary||sale._svListSummary||['anulada','anulado','cancelada','cancelado'].includes(text(sale.estado).toLowerCase()))throw fail(409,'La venta original no permite crear una OT.');
   if(config?.schema!==1||config.ready!==true||Buffer.byteLength(JSON.stringify(index))>8*1024*1024)throw fail(503,'El listado de OT necesita actualizarse antes de crear otra.');
   let summaries;try{summaries=Index.parseIndex('ordenes_trabajo',index);}catch(_){throw fail(503,'El listado de OT todavía no está completo.');}
   if(Object.keys(summaries).length>5000)throw fail(503,'El listado de OT supera el alcance de esta operación.');
   const aliases=new Set([sale.id,sale.numero].map(text).filter(Boolean)),pointers=['otId','ordenTrabajoId','ot','otNumero','otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey'].map(k=>text(sale[k])).filter(Boolean),candidates=[];let max=0;
   for(const [id,row]of Object.entries(summaries)){
    const n=/^OT-(\d+)$/.exec(text(row.id));if(n){if(!Number.isSafeInteger(Number(n[1])))throw fail(409,'Hay un número de OT inválido en el listado.');max=Math.max(max,Number(n[1]));}
    const refs=technical(row),direct=pointers.some(pointer=>[id,row.id,row.numero,row.otId].map(text).includes(pointer)),legacy=['ventaId','idVenta','venta'].some(k=>aliases.has(text(row[k])));
    if(refs.includes(body.saleKey)||direct||legacy&&!refs.length)candidates.push([id,row]);
   }
   const originals=await pool(candidates,async([id,summary])=>{const row=await userRead('sisventas/ordenes_trabajo/'+id);if(!row||summaryDigest(Index.summary('ordenes_trabajo',row))!==summaryDigest(summary))throw fail(409,'El original y el resumen de una OT no coinciden.');return [id,row];});
   // A payment does not start a new visit. An order belonging to this sale
   // remains its order after completion, including orders born from a claim.
   // All candidates still require the exact technical sale reference below.
   const primary=originals;
   if(primary.some(([,row])=>{const refs=technical(row);return !refs.length||refs.some(k=>k!==body.saleKey);})||primary.length>1)throw fail(409,'La venta tiene más de una OT o un vínculo ambiguo. Revisá las órdenes existentes; no se creó otra.');
   if(pointers.some(pointer=>!primary.some(([id,row])=>[id,row.id,row.numero,row.otId].map(text).includes(pointer))))throw fail(409,'La referencia principal de la venta requiere revisión. No se creó otra OT.');
   const stamp=now();if(!Number.isSafeInteger(stamp))throw fail(503,'No se pudo fechar la nueva OT.');
   let otKey,record,created=false;
   if(primary.length){[otKey,record]=primary[0];}
   else{
    const refs=[sale.clienteFbKey,sale.clienteKey].map(text).filter(Boolean);if(!refs.length||refs.some(v=>v!==refs[0])||!key(refs[0]))throw fail(409,'La venta necesita una ficha de cliente inequívoca.');
    const customer=await userRead('sisventas/clientes/'+refs[0]);if(!plain(customer))throw fail(409,'La ficha de cliente de la venta no existe.');
    const materials=newMaterials(sale);
    const number=await reserveNumber(max);if(!Number.isSafeInteger(number)||number<=max)throw fail(409,'No se pudo reservar un número único de OT.');
    otKey='ot_'+digest([actor.uid,body.saleKey,body.id]).slice(0,40);
    const [existing,directory]=await pool(['sisventas/ordenes_trabajo/'+otKey,'sv_chat_directorio/'+actor.uid],read);
    if(existing!==null)throw fail(409,'La identidad de la nueva OT ya está ocupada.');
    const dir=address(sale)||address(customer),visits=Object.values(summaries).filter(row=>(row.clienteFbKey===refs[0]||row.clienteKey===refs[0])&&address(row)===dir&&dir).length;
    record=buildRecord({sale,saleKey:body.saleKey,customer,customerKey:refs[0],visits,number:'OT-'+String(number).padStart(3,'0'),at:stamp,user:text(directory?.nombre)||'Usuario'},materials);created=true;
    creations.set(otSaleCreation,{uid:actor.uid,id:body.id,saleKey:body.saleKey,key:otKey,recordHash:digest(record)});
   }
   const patch={};if(created)patch['sisventas/ordenes_trabajo/'+otKey]=record;
   if(sale.otId!==otKey||sale.otNumero!==record.id||sale.otGenerada!==true){const next={...sale,otId:otKey,otNumero:record.id,otGenerada:true};if(created)Object.assign(next,{estadoInst:'pendiente_inst',actualizado:record.fecha,actualizadoEn:stamp});patch[salePath]=next;}
   scope.beforeCommit(async({readFresh,readFreshAsUser})=>{
    if(digest(await access(actor,readFresh))!==digest(initialAccess))throw fail(409,'Los permisos cambiaron antes de confirmar.','SV_LABOR_AUTH_CHANGED');
    await pool([...observed],async([path,hash])=>{if(digest(await (userPaths.has(path)?readFreshAsUser(path):readFresh(path)))!==hash)throw fail(409,'La venta o sus órdenes cambiaron. No se creó otra OT.');});
   });
   if(Object.keys(patch).length)await scope.update(patch);
   // Receipt contains identities only, never a copy of historical photos,
   // credentials, materials or the sale. Hydrate after the confirmed receipt.
   return {ok:true,key:otKey,id:record.id,created};
  });
  const record=await store.readAsUser('sisventas/ordenes_trabajo/'+result.key,actor);
  if(!plain(record)||record.id!==result.id||!technical(record).includes(body.saleKey))throw fail(409,'La operación fue confirmada; actualizá la OT para verla.');
  return {...result,record:{...record,fbKey:result.key}};
 }
 return Object.freeze({execute});
}
module.exports={create,build,validateWrites};
