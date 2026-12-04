'use strict';

// Emulator proof for a single certified order, sale, and inventory allocation.
// This builder intentionally emits a standalone lab ruleset, not a production
// overlay. Production still needs certification/invalidation by every writer.
const {counts}=require('../../js/core/ot-checklist-model');

const paths={
 ot:'sisventas/ordenes_trabajo/ot',
 summary:'sisventas/listados_resumen/ordenes_trabajo/ot',
 stock:'sisventas/inventario_operativo/p',
 sale:'sisventas/ventas/sale',
 saleView:'sv_commercial_pages/v1/records/sales/sale',
 history:'sv_ot_direct_lab/ot/history'
};
const row='materiales/0';
const child=(x,y)=>x+".child('"+y+"')";
const value=(x,y)=>child(x,y)+'.val()';
const and=(...parts)=>'('+parts.flat().join(' && ')+')';
const or=(...parts)=>'('+parts.flat().join(' || ')+')';

function build(){
 const rules={'.read':false,'.write':false};
 function leaf(path,definition){
  const keys=path.split('/');
  let node=rules;
  for(const key of keys)node=node[key]??={};
  Object.assign(node,definition);
 }
 const profile="root.child('sv_chat_roles').child(auth.uid)";
 const role=value(profile,'rol');
 const permission="root.child('sv_permisos').child("+role+")";
 const reset="root.child('sv_access_resets').child(auth.uid)";
 const access=and('auth != null',value(profile,'activo')+' === true',
  or(role+" === 'admin'",role+" === 'administrativo'"),
  value(permission,'indiceVersion')+' === 2',value(permission,'indiceModulos/ordentrabajo')+' === true',
  value(permission,'bloqueados/0')+" !== 'ordentrabajo'",
  ...Array.from({length:63},(_,i)=>value(permission,'bloqueados/'+(i+1))+" !== 'ordentrabajo'"),
  "auth.token.svPasswordChangeRequired !== true",value(reset,'required')+' !== true',
  or('!'+child(reset,'version')+'.exists()',value(reset,'version')+' === auth.token.svAccessVersion'),
  "auth.token.svLaborService !== true");
 const can=(kind)=>value(permission,'acciones/ot/'+kind)+' === true';
 const original=child('root',paths.ot),stockBefore=child('root',paths.stock),saleBefore=child('root',paths.sale);
 const old=(k)=>value(original,k),oldStock=(k)=>value(stockBefore,k);
 function transaction(newRoot){
  const current=child(newRoot,paths.ot),mirror=child(newRoot,paths.summary),stock=child(newRoot,paths.stock),sale=child(newRoot,paths.sale),saleView=child(newRoot,paths.saleView);
  const currentId=value(current,'_svListOperation');
  const entry=child(newRoot,paths.history)+'.child('+currentId+')';
  const e=(name)=>value(entry,name);
  const kind=e('kind'),qty=e('qty'),revision=e('revision');
  const delivery=kind+" === 'delivery'",install=kind+" === 'installation'",close=kind+" === 'close'";
  const delivered=old(row+'/entregada'),installed=old(row+'/instalada'),sold=old(row+'/vendida');
  const next=(k)=>value(current,k),nextStock=(k)=>value(stock,k);
  const delta=(field,difference)=>nextStock(field)+' === '+oldStock(field)+difference;
  const receipt=child(current,'remitosEntrega')+'.child('+currentId+')';
  const previousReceipt=child(original,'remitosEntrega')+'.child('+currentId+')';
  const checks=Object.entries(counts).flatMap(([phase,n])=>Array.from({length:n},(_,index)=>
   value('root','sv_ot_checklists/ot/checks/'+phase+'/'+index)+' === true'));
  return and(access,
   "root.child('sv_ot_direct_lab/ot/authorized').val() === true",
   "!root.child('sv_labor_guard').exists()",
   or(delivery,install,close),e('uid')+' === auth.uid',e('id')+' === '+currentId,
   "root.child('sv_permisos').child("+role+").child('indiceRevision').val() === "+e('permissionRevision'),
   e('at')+' === now',child(entry,'qty')+'.isNumber()',qty+' % 1 === 0',
   "root.child('"+paths.history+"').child("+currentId+").exists() === false",
   old('ventaFbKey')+" === 'sale'",value(saleBefore,'otId')+" === 'ot'",
   old(row+'/productoKey')+" === 'p'",old('estado')+" === 'en_progreso'",
   old(row+'/devuelta')+' === 0',sold+' === 3',installed+' >= 0',installed+' <= '+delivered,delivered+' <= '+sold,
   revision+' === '+old('_svListRevision')+' + 1',next('_svListRevision')+' === '+revision,
   ...['_svListRevision','_svListOperation','estado','progreso','conformidadCliente',row+'/entregada',row+'/instalada',row+'/custodiaActiva'].map(f=>value(mirror,f)+' === '+next(f)),
   "("+delivery+" ? "+and(can('entregarMateriales'),qty+' > 0',delivered+' + '+qty+' <= '+sold,
    installed+' + '+oldStock('asignaciones/sale/reservado')+' >= '+delivered+' + '+qty,
    next(row+'/entregada')+' === '+delivered+' + '+qty,next(row+'/instalada')+' === '+installed,
    next(row+'/custodiaActiva')+' === true','!'+previousReceipt+'.exists()',
    value(receipt,'id')+' === '+currentId,value(receipt,'entregadoPorUid')+' === auth.uid',value(receipt,'fecha')+' === now',
    value(receipt,'items/0/cantidad')+' === '+qty,value(receipt,'items/0/index')+' === 0',
    value(receipt,'items/0/productoKey')+" === 'p'",value(receipt,'items/0/ventaFbKey')+" === 'sale'")
    +" : "+and(next(row+'/entregada')+' === '+delivered,next(row+'/custodiaActiva')+' === '+old(row+'/custodiaActiva'),'!'+receipt+'.exists()')+')',
   "("+install+" ? "+and(can('rendirMateriales'),qty+' > 0',installed+' + '+qty+' <= '+delivered,
    oldStock('asignaciones/sale/reservado')+' >= '+qty,oldStock('reservado')+' >= '+qty,
    next(row+'/instalada')+' === '+installed+' + '+qty,delta('reservado',' - '+qty),delta('consumido',' + '+qty),
    delta('asignaciones/sale/reservado',' - '+qty),delta('asignaciones/sale/consumido',' + '+qty),
    nextStock('_svReadRevision')+' === '+oldStock('_svReadRevision')+' + 1',nextStock('_svReadOperation')+' === '+currentId)
    +" : "+and(next(row+'/instalada')+' === '+installed,delta('reservado',''),delta('consumido',''),
    delta('asignaciones/sale/reservado',''),delta('asignaciones/sale/consumido',''),
    delta('_svReadRevision',''),delta('_svReadOperation',''))+')',
   "("+close+" ? "+and(can('editar'),qty+' === 0',installed+' === '+sold,delivered+' === '+sold,checks,
    next('estado')+" === 'completada'",next('progreso')+' === 100',next('conformidadCliente')+" === 'conforme'",
    value(sale,'estadoInst')+" === 'instalado'",value(saleView,'installation')+" === 'instalado'")
    +" : "+and(next('estado')+' === '+old('estado'),next('progreso')+' === '+old('progreso'),
    next('conformidadCliente')+' === '+old('conformidadCliente'),value(sale,'estadoInst')+' === '+value(saleBefore,'estadoInst'),
    value(saleView,'installation')+' === '+value('root',paths.saleView+'/installation'))+')');
 }
 function grant(path,part=()=>null){
  const newRoot='newData'+'.parent()'.repeat(path.split('/').length);
  const extra=part(newRoot);
  const id=value(newRoot,paths.ot+'/_svListOperation'),receipt=child(newRoot,paths.history)+'.child('+id+')';
  leaf(path,{'.write':and('auth != null','newData.exists()',receipt+'.exists()',value(receipt,'uid')+' === auth.uid',
   '!'+child('root',paths.history)+'.child('+id+').exists()',...(extra?[extra]:[]))});
 }
 for(const f of ['_svListOperation','_svListRevision','estado','progreso','conformidadCliente',row+'/entregada',row+'/instalada',row+'/custodiaActiva']){
  grant(paths.ot+'/'+f);grant(paths.summary+'/'+f);
 }
 for(const f of ['reservado','consumido','asignaciones/sale/reservado','asignaciones/sale/consumido','_svReadRevision','_svReadOperation'])grant(paths.stock+'/'+f);
 grant(paths.sale+'/estadoInst');grant(paths.saleView+'/installation');
 grant(paths.ot+'/remitosEntrega/$receipt',root=>and('!data.exists()',"$receipt === "+value(root,paths.ot+'/_svListOperation')));
 leaf(paths.ot+'/remitosEntrega/$receipt',$receiptRules());
 grant(paths.history+'/$operation',root=>and('!data.exists()',"$operation === "+value(root,paths.ot+'/_svListOperation')));
 const operation=exact(['id','uid','kind','qty','revision','permissionRevision','at']);
 operation['.validate']=and(operation['.validate'],transaction('newData'+'.parent()'.repeat(paths.history.split('/').length+1)));
 leaf(paths.history+'/$operation',operation);
 for(const path of [paths.ot,paths.summary,paths.stock,paths.sale,paths.saleView,paths.history+'/$operation'])
  leaf(path,{'.read':access});
 return {rules};
}

function exact(fields){
 return {'.validate':'newData.hasChildren('+JSON.stringify(fields)+')',
  ...Object.fromEntries(fields.map(k=>[k,{}])),$other:{'.validate':false}};
}
function $receiptRules(){
 const receipt=exact(['id','entregadoPorUid','fecha','items']);
 receipt.items={'.validate':"newData.hasChild('0')",0:exact(['cantidad','index','productoKey','ventaFbKey']),$other:{'.validate':false}};
 return receipt;
}
module.exports={build,paths};
