'use strict';
// Fragmento exclusivo de laboratorio. Las lecturas heredadas corresponden al corte local indicado.
const {createHash}=require('node:crypto');
const pin='a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87';
function build(bytes){
 if(createHash('sha256').update(bytes).digest('hex')!==pin)throw Error('Referencia distinta');
 const base=JSON.parse(bytes).rules.sisventas;
 const sale="root.child('sisventas/ventas').child($saleKey)";
 const key="root.child('sv_sale_payment_history/v1/records').child($saleKey)";
 const marker=key.replace('/records','/current');
 const history=key+".child('paymentHistory')";
 const cfg="root.child('sv_permisos').child(root.child('sv_chat_roles').child(auth.uid).child('rol').val())";
 const field=(x,k)=>x+".child('"+k+"')",v=(x,k)=>field(x,k)+'.val()';
 const cov="root.child('sv_sale_payment_history/v1/coverage')",idx="root.child('sv_labor_indexes/paymentRefs_v1/coverage')";
 const conditions=[
 ...[cov,idx].flatMap(x=>[v(x,'schema')+'===1',v(x,'ready')+'===true']),
 ...['generation','sequence','matcherHash'].map(k=>v(cov,k)+'==='+v(idx,k)),
 v(cov,'generation')+'==='+v(key,'generation'),field(cov,'matcherHash')+'.isString()',v(cov,'matcherHash')+".length===64",
 ...['sequence','saleCount'].flatMap(k=>[field(cov,k)+'.isNumber()',v(cov,k)+'%1===0',v(cov,k)+'>=0']),
 v(cov,'saleCount')+'>0',v(cov,'revision')+'==='+v(key,'revision'),
 "auth!=null",v(cfg,'indiceVersion')+'===2',v(cfg,'indiceModulos/detalle')+'===true',
 '('+base.ventas.$a['.read'].replaceAll('data.',sale+'.')+')','('+base.pagos['.read']+')',
 field(sale,'id')+'.isString()',v(sale,'id')+"!==''",v(key,'schema')+'===1',v(key,'saleKey')+'===$saleKey',
 field(key,'generation')+'.isString()',v(key,'generation')+"!==''",
 field(key,'revision')+'.isNumber()',v(key,'revision')+'>0',v(key,'revision')+'<=9007199254740991',v(key,'revision')+'%1===0',
 ...[key,marker,history].map(x=>v(x,'complete')+'===true'),
 ...['saleId','conversionId','revision','generation'].map(k=>v(marker,k)+'==='+v(key,k)),
 v(key,'saleId')+'==='+v(sale,'id'),v(key,'conversionId')+'==='+v(sale,'conversionId'),
 '(!'+field(sale,'conversionId')+'.exists()||('+field(sale,'conversionId')+'.isString()&&'+v(sale,'conversionId')+"!==''))",
 v(history,'schema')+'===1',field(history,'paidAmount')+'.isNumber()',v(history,'paidAmount')+'>=0',
 field(history,'count')+'.isNumber()',v(history,'count')+'>=0',v(history,'count')+'%1===0',
 '('+['global','embedded','legacy'].map(s=>v(history,'source')+"==='"+s+"'").join('||')+')',
 '(('+v(history,'count')+'===0&&!'+field(history,'payments')+'.exists())||('+v(history,'count')+'>0&&'+v(history,'source')+"!=='legacy'&&"+field(history,'payments/0')+'.exists()))'
 ];
 const branch={$saleKey:{'.read':conditions.join('&&'),'.write':false}};
 return {rules:{sv_sale_payment_history:{v1:{records:branch,current:branch}}}};
}
function integrated(bytes){
 const leaf=build(bytes).rules.sv_sale_payment_history.v1;
 const tree=JSON.parse(bytes),root=tree.rules;
 if(Object.hasOwn(root,'sv_sale_payment_history')||root['.read']||root['.write']||
    Object.keys(root).some(k=>k.startsWith('$')))throw Error('Revisar permisos heredados');
 const rule=leaf.records.$saleKey['.read'];
 if(rule!==leaf.current.$saleKey['.read']||rule.includes('$branch'))throw Error('Contratos distintos');
 // Un único predicado para las dos rutas. Ninguna otra rama, incluida coverage.
 root.sv_sale_payment_history={v1:{$branch:{$saleKey:{
  '.read':"($branch==='records'||$branch==='current')&&("+rule+")",'.write':false
 }}}};
 if(Buffer.byteLength(JSON.stringify(tree))>10485760)throw Error('Supera límite de laboratorio');
 return tree;
}
module.exports={build,integrated,pin};
