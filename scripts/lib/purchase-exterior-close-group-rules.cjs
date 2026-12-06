'use strict';
// Trusted offline compilers. These expressions grant no source authority alone.
const N=require('./purchase-exterior-close-number-rules.cjs');
const B=require('./purchase-exterior-close-baseline-rules.cjs');
const c=(s,k)=>s+".child('"+k+"')",v=(s,k)=>c(s,k)+'.val()';
const and=xs=>'('+xs.map(x=>'('+x+')').join(' && ')+')';
const or=xs=>'('+xs.map(x=>'('+x+')').join(' || ')+')';
function inventory({group,record,sourceOld,sourceNew}){
 const names=['beforeGeneralMicro','beforeReservedMicro','afterGeneralMicro','afterReservedMicro','existingMicro','saleReceivedMicro','extraReceivedMicro'];
 const a=v(group,'beforeGeneralMicro'),b=v(group,'beforeReservedMicro'),e=v(group,'existingMicro'),r=v(group,'saleReceivedMicro'),x=v(group,'extraReceivedMicro');
 return and([
  ...names.map(name=>N.integer(c(group,name))),
  v(record,'domain')+" === 'inventario_operativo'",v(group,'recordSlot')+' === '+v(record,'slot'),v(group,'slot')+' === '+v(record,'inventorySlot'),
  v(group,'path')+' === '+v(record,'path'),v(group,'productKey')+' === '+v(record,'key'),
  N.microFromSource(c(group,'beforeGeneralMicro'),c(sourceOld,'general'),{optional:true}),
  N.microFromSource(c(group,'beforeReservedMicro'),c(sourceOld,'reservado'),{optional:true}),
  N.microFromSource(c(group,'afterGeneralMicro'),c(sourceNew,'general')),
  N.microFromSource(c(group,'afterReservedMicro'),c(sourceNew,'reservado')),
  e+' <= '+a,x+' <= '+N.MAX+' - ('+a+' - '+e+')',
  e+' <= '+N.MAX+' - '+r,'('+e+' + '+r+') <= '+N.MAX+' - '+b,
  v(group,'afterGeneralMicro')+' === ('+a+' - '+e+') + '+x,
  v(group,'afterReservedMicro')+' === '+b+' + '+e+' + '+r,
  // No economic permission for changing these counters, including missing->0.
  or([and([sourceOld+'.exists()',c(sourceNew,'enCompra')+'.exists() === '+c(sourceOld,'enCompra')+'.exists()',v(sourceNew,'enCompra')+' === '+v(sourceOld,'enCompra')]),and(['!'+sourceOld+'.exists()',v(sourceNew,'enCompra')+' === 0'])]),
  or([and([sourceOld+'.exists()',c(sourceNew,'consumido')+'.exists() === '+c(sourceOld,'consumido')+'.exists()',v(sourceNew,'consumido')+' === '+v(sourceOld,'consumido')]),and(['!'+sourceOld+'.exists()',v(sourceNew,'consumido')+' === 0'])])
 ]);
}
function saleDelta({group,record,graph,shape,sourceNew}){
 const newMicro=c(group,'newMicro'),header=c(group,'headerCents');
 return and([
  v(group,'recordSlot')+' === '+v(record,'slot'),v(group,'slot')+' === '+v(record,'saleSlot'),
  v(group,'saleKey')+' === '+v(record,'key'),v(group,'path')+' === '+v(record,'path'),
  v(group,'sourceHash')+' === '+v(record,'beforeSourceHash'),v(group,'graphKey')+' === '+v(record,'graphKey'),
  v(group,'costPolicy')+" === 'sale-cost-micro-v1'",v(group,'costChanged')+' === true',
  B.baseline({shape,graph,record,count:c(group,'itemsCount'),micro:c(group,'baselineMicro')}),
  N.deltaTotal(c(group,'baselineMicro'),c(group,'oldTouchedMicro'),c(group,'newTouchedCents'),newMicro,c(sourceNew,'costoTotal')),
  N.integer(header),header+'.val() / 100 === '+v(sourceNew,'costoTotal')
 ]);
}
function baseMargin({group,sourceOld,sourceNew}){
 const base=c(group,'base'),sub=c(base,'subtotalMicro'),gross=c(base,'grossMicro'),tax=c(base,'taxMicro'),effective=c(group,'baseMicro');
 const grossSource='('+c(sourceOld,'total')+'.exists() ? '+c(sourceOld,'total')+' : '+c(sourceOld,'totalVenta')+')';
 const net='('+gross+'.val() - '+tax+'.val())',rem='('+net+' % 10000)',rounded='(('+net+' - '+rem+') / 10000 + ('+rem+' >= 5000 ? 1 : 0)) * 10000';
 const b='('+effective+'.val() / 1000000)',cost=v(sourceNew,'costoTotal');
 return and([
  N.microFromSource(sub,c(sourceOld,'subtotal'),{optional:true}),N.microFromSource(gross,grossSource,{optional:true}),
  or([and([v(sourceOld,'conIva')+' === false',N.integer(tax,0,0)]),and([v(sourceOld,'conIva')+' !== false',N.microFromSource(tax,c(sourceOld,'iva'),{optional:true})])]),
  N.integer(effective),gross+'.val() >= '+tax+'.val()',
  or([and([sub+'.val() > 0',effective+'.val() === '+sub+'.val()']),and([sub+'.val() === 0',effective+'.val() === '+rounded])]),
  c(sourceNew,'margenPct')+'.isNumber()',c(group,'marginPct')+'.isNumber()',v(group,'marginPct')+' === '+v(sourceNew,'margenPct'),
  v(sourceNew,'margenPct')+' === ('+effective+'.val() === 0 ? 0 : ('+b+' - '+cost+') / '+b+' * 100)'
 ]);
}
function saleIdentity({group,record,sourceOld,sourceNew}){
 const list="root.child('sisventas/listas_materiales').child("+v(group,'sourceListId')+')';
 return and([v(record,'domain')+" === 'ventas'",v(record,'key')+' === '+v(group,'saleKey'),v(record,'slot')+' === '+v(group,'recordSlot'),v(record,'saleSlot')+' === '+v(group,'slot'),v(group,'path')+' === '+v(record,'path'),v(list,'ventaFbKey')+' === '+v(group,'saleKey'),
  ...['ordenesCompraIds','recepcionesAplicadas','aplicacionExteriorId','conciliacionCompraActualizadaEn','conciliacionCompraActualizadaPor'].map(name=>'!'+c(sourceOld,name)+'.exists()'),
  ...['eliminado','anulada','anulado'].map(name=>or(['!'+c(sourceOld,name)+'.exists()',v(sourceOld,name)+' === false'])),
  or(['!'+c(sourceOld,'compraEstado')+'.exists()',v(sourceOld,'compraEstado')+" === ''",v(sourceOld,'compraEstado')+" === 'preparacion'"]),
  or(['!'+c(sourceOld,'listaMaterialesId')+'.exists()',v(sourceOld,'listaMaterialesId')+" === ''",v(sourceOld,'listaMaterialesId')+' === '+v(group,'sourceListId')]),
  v(sourceNew,'listaMaterialesId')+' === '+v(group,'sourceListId'),v(sourceNew,'compraEstado')+" === 'cerrada'"]);
}
// A terminal binds a claimed aggregate to the final validated prefix. Each
// entry still needs closed schema, reciprocal price links and its own validator.
function terminal({entries,last,total,prefixName}){
 if(!/^[A-Za-z][A-Za-z0-9]*$/.test(prefixName))throw new TypeError('Invalid compiler field');
 const tail=entries+'.child('+last+'.val() + '+JSON.stringify('')+')';
 return and([N.integer(last,-1,4095),N.integer(total),
  or([and([last+'.val() === -1','!'+entries+'.exists()',total+'.val() === 0']),
   and([last+'.val() >= 0',tail+'.exists()',v(tail,'slot')+' === '+last+'.val()',v(tail,prefixName)+' === '+total+'.val()',
    '!'+entries+'.child(('+last+'.val() + 1) + '+JSON.stringify('')+').exists()'])])]);
}
module.exports=Object.freeze({inventory,saleDelta,baseMargin,saleIdentity,terminal});
