(function(root,factory){'use strict';const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1'):root.SVCommercialMoney);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVOTCreateModel=api;})(typeof window==='object'?window:globalThis,function(Money){
'use strict';
const fail=message=>Object.assign(Error(message||'La nueva OT requiere revisar sus datos originales.'),{code:'SV_OT_CREATE_REVIEW'});
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=v=>v==null?'':String(v).trim();
const itemFields=Object.freeze(['cod','codigo','sku','desc','nombre','descripcion','producto','productoKey','productoFbKey','productKey','pid','fbKey','unidad','vendida','qty','cantidad','cant','punit','precioUnitario','precio','disc','descuento','sub','subtotal','orden','esManoDeObra','imagenUrl','imagen','precioActualizadoEn','precioVigencia','monedaOriginal','precioUsdOriginal','cotizacionUsada','cotizacionTipo','costoUnitarioCompra','costoTotalCompra','costoUnitario','costoCompra','compra','precioCompra','precio_compra','costoTotal','costo','costoUnitarioPresupuestado','costoTotalPresupuestado','costoUnitarioAntesPreparacion','comisionCostoHistoricoPendiente','costoCapturadoEn','costoOrigen','costoVersion','proveedorCompraReal','proveedorCompraRealKey','origenCompra','cantidadCompraReal','costoRealAcumulado','costoUnitarioReal','costoTotalReal','precioPublicoAcordado','precioUnitarioUSD','observacion','observaciones','adicionalOT','origen','destinoVenta','ventaDestinoFbKey','ventaDestinoId','correccionMaterialId','correccionMaterialOTKey']);
const physical=/^(?:instalada|cantidadInstalada|entregada|entregadaEn|entregado|devuelta|devuelto|custodia|enTecnico|danada|faltante|stockRegistro|stockRevision|stockPendiente|stockBaseInstalada|historialCustodia|rendiciones)/;
function cleanMaterials(items){
 if(!Array.isArray(items)||items.length>100||Object.keys(items).length!==items.length||Array.from({length:items.length},(_,i)=>i).some(i=>!Object.hasOwn(items,i)))throw fail('Los materiales de la OT requieren revisión.');
 return items.map(item=>{
  if(!plain(item))throw fail('Hay un material inválido.');
  const row={};for(const field of Object.keys(item)){
   if(physical.test(field))continue;
   if(!itemFields.includes(field)||item[field]!==null&&!['string','number','boolean'].includes(typeof item[field])||typeof item[field]==='number'&&!Number.isFinite(item[field]))throw fail('El campo '+field+' del material requiere revisión; no se descartó su información.');
   row[field]=item[field];
  }
  const aliases=['productoKey','productoFbKey','productKey','pid'].map(k=>item[k]).filter(v=>v!=null&&v!=='');if(aliases.some(v=>!key(v)||v!==aliases[0]))throw fail('Las referencias de producto no coinciden.');
  const quantities=['vendida','qty','cantidad','cant'].filter(k=>item[k]!=null&&item[k]!=='');if(!quantities.length)throw fail('Falta la cantidad vendida.');
  let original;try{original=Money.decimal(item[quantities[0]]);}catch(_){throw fail('La cantidad del material no es válida.');}
  const vendida=Number(item[quantities[0]]);if(!Number.isFinite(vendida)||vendida<=0)throw fail('La cantidad debe ser mayor que cero.');
  const actual=Money.decimal(vendida);if(original.n*actual.d!==actual.n*original.d)throw fail('La cantidad no se puede conservar exactamente.');
  for(const field of quantities){const value=Money.decimal(item[field]);if(value.n*original.d!==original.n*value.d)throw fail('Las cantidades del material no coinciden.');}
  const rawDesc=item.desc||item.nombre||item.descripcion||item.producto,rawCode=item.cod||item.codigo||item.sku||'',desc=text(rawDesc);if(rawDesc!==desc||rawCode!==text(rawCode))throw fail('La descripción o código con espacios ambiguos requiere revisión.');if(!desc)throw fail('Falta la descripción del material.');
  return {...row,cod:text(item.cod||item.codigo||item.sku),desc,vendida,instalada:0,custodiaActiva:false,entregada:0,devueltaPendiente:0,devuelta:0,enTecnico:0,danada:0,faltante:0,custodiaClasificada:false};
 });
}
const address=o=>['direccion','domicilio','dir','direccionInstalacion','direccion_instalacion','direccionObra','direccion_obra','ubicacion','localidadDireccion','address'].map(k=>text(o?.[k])).find(Boolean)||'';
function stamp(number,at,user){if(typeof number!=='string'||!/^OT-[0-9]+$/.test(number)||!Number.isSafeInteger(Number(number.slice(3)))||Number(number.slice(3))<=0||!Number.isSafeInteger(at)||at<=0||at>8640000000000000||typeof user!=='string'||!user.trim())throw fail('Falta verificar número, fecha o usuario de la OT.');return {day:new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(at),auditDate:new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'}).format(at)};}
function buildSale(options){
 if(!plain(options)||Object.keys(options).some(k=>!['sale','saleKey','customer','customerKey','number','at','user','visits'].includes(k)))throw fail();
 const {sale,saleKey,customer,customerKey,number,at,user,visits=0}=options;
 if(!plain(sale)||!plain(customer)||!key(saleKey)||!key(customerKey)||!Number.isSafeInteger(visits)||visits<0||visits>=Number.MAX_SAFE_INTEGER||sale._svListSummary||sale._svPagedSummary||['anulada','anulado','cancelada','cancelado'].includes(text(sale.estado).toLowerCase()))throw fail();
 const refs=[sale.clienteFbKey,sale.clienteKey].filter(v=>v!=null&&v!=='');if(!refs.length||refs.some(v=>v!==customerKey))throw fail('El cliente de la venta no coincide con su ficha.');
 const date=stamp(number,at,user),name=text(customer.nombre||customer.razonSocial),dir=address(sale)||address(customer);if(!name)throw fail('La ficha del cliente necesita un nombre.');if((customer.nombre||customer.razonSocial)!==name)throw fail('El nombre del cliente requiere normalización explícita.');
 return {id:number,ventaId:sale.id||sale.numero||'',ventaFbKey:saleKey,ventaKey:saleKey,cliente:name,clienteId:text(customer.id||customer.clienteId||sale.clienteId),clienteFbKey:customerKey,clienteKey:customerKey,origen:'venta',estado:'pendiente',tecnico:'',fecha:date.day,hora:'09:00',duracion:'4 horas',dir,direccion:dir,descripcion:'OT generada desde venta '+text(sale.id||sale.numero),progreso:0,tipoVisita:visits?'Mantenimiento':'Instalación nueva',esRepetida:visits>0,visitaNro:visits+1,checks:{preparacion:Array(5).fill(false),instalacion:Array(3).fill(false),verificacion:Array(6).fill(false)},materiales:cleanMaterials(sale.items),audit:[{fecha:date.auditDate,usuario:user,accion:'OT creada y asociada desde la venta'}],ts:at};
}
function buildStandalone(options){
 if(!plain(options)||Object.keys(options).some(k=>!['input','number','at','user'].includes(k)))throw fail();const {input,number,at,user}=options;
 const fields=['customer','customerKey','dir','description','technician','technicianKey','date','time','duration','visitType','items'];if(!plain(input)||Object.keys(input).some(k=>!fields.includes(k))||!plain(input.customer)||!key(input.customerKey))throw fail();
 const customer=input.customer,name=text(customer.nombre||customer.razonSocial),date=stamp(number,at,user);
 if((customer.fbKey!=null&&customer.fbKey!==input.customerKey)||(customer.key!=null&&customer.key!==input.customerKey)||customer._svListSummary||customer._svPagedSummary||(customer.nombre||customer.razonSocial)!==name)throw fail('La ficha de cliente necesita su original inequívoco.');if(!name||input.technicianKey!=null&&input.technicianKey!==''&&!key(input.technicianKey))throw fail();
 for(const k of ['dir','description','technician','date','time','duration','visitType'])if(input[k]!=null&&typeof input[k]!=='string')throw fail();
 if(input.date&&!/^\d{4}-\d{2}-\d{2}$/.test(input.date)||input.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))throw fail('La fecha u hora de la visita requiere revisión.');
 if(input.date){const [year,month,day]=input.date.split('-').map(Number),lastDay=new Date(Date.UTC(year,month,0)).getUTCDate();if(year<1000||month<1||month>12||day<1||day>lastDay)throw fail('La fecha de la visita no existe.');}
 const dir=text(input.dir)||address(customer),record={id:number,cliente:name,clienteId:text(customer.id||customer.clienteId),clienteFbKey:input.customerKey,clienteKey:input.customerKey,origen:'manual',estado:'pendiente',tecnico:text(input.technician),fecha:input.date||date.day,hora:input.time||'09:00',duracion:input.duration||'4 horas',dir,direccion:dir,descripcion:text(input.description),progreso:0,tipoVisita:input.visitType||'Instalación nueva',esRepetida:false,visitaNro:1,checks:{preparacion:Array(5).fill(false),instalacion:Array(3).fill(false),verificacion:Array(6).fill(false)},materiales:cleanMaterials(input.items||[]),audit:[{fecha:date.auditDate,usuario:user,accion:'OT creada'}],ts:at};if(input.technicianKey)record.tecnicoFbKey=input.technicianKey;return record;
}
return Object.freeze({buildSale,buildStandalone,cleanMaterials,itemFields});
});
