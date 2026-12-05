'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{protect,protectLegacy,DOMAINS}=require('../scripts/lib/purchase-commercial-source-pause-rules.cjs');
test('pausa estrecha todos los grants ancestros y descendientes sin conceder otros',()=>{
 const input={rules:{'.write':'ancestor',sisventas:{'.write':'parent'},metadata:{'.write':'worker'}}};
 for(const domain of DOMAINS)input.rules.sisventas[domain]={'.write':'source',$key:{'.write':'record',leaf:{'.write':'leaf'}}};
 const original=structuredClone(input),out=protect(input),gate="!root.child('sv_purchase_commercial_active').exists()";
 assert.deepEqual(input,original);assert.equal(out.rules['.write'],'(ancestor) && '+gate);assert.equal(out.rules.sisventas['.write'],'(parent) && '+gate);
 for(const domain of DOMAINS){const node=out.rules.sisventas[domain];assert.equal(node['.write'],'(source) && '+gate);assert.equal(node.$key['.write'],'(record) && '+gate);assert.equal(node.$key.leaf['.write'],'(leaf) && '+gate);}
 assert.deepEqual(out.rules.metadata,input.rules.metadata);
});
test('no crea permisos ausentes y rechaza una fuente faltante',()=>{
 const input={rules:{sisventas:Object.fromEntries(DOMAINS.map(k=>[k,{$key:{'.validate':'existing'}}]))}};
 const out=protect(input);assert.deepEqual(out,input);delete input.rules.sisventas.ventas;assert.throws(()=>protect(input),/Falta la fuente ventas/);
});
test('la capa previa considera el marcador nuevo en cada profundidad y también resúmenes',()=>{
 const input={rules:{'.write':'true',sisventas:{'.write':'true',...Object.fromEntries(DOMAINS.map(k=>[k,{'.write':'true',$record:{leaf:{'.write':'true'}}}]))}}};
 const out=protectLegacy(input);assert(out.rules['.write'].includes("!newData.child('sv_purchase_commercial_active').exists()"));assert(out.rules.sisventas['.write'].includes("!newData.parent().child('sv_purchase_commercial_active').exists()"));
 for(const domain of DOMAINS){assert(out.rules.sisventas[domain].$record.leaf['.write'].includes("!newData.parent().parent().parent().parent().child('sv_purchase_commercial_active').exists()"));assert(out.rules.sisventas[domain]['.write'].includes("!root.child('sv_purchase_commercial_active').exists()"));}
 assert(DOMAINS.includes('compras_resumen'));
});
test('false literal conserva falta de autoridad y un grant agregado vuelve a recibir el filtro final',()=>{
 const input={rules:{'.write':false,sisventas:{'.write':'false',...Object.fromEntries(DOMAINS.map(k=>[k,{'.write':false,$record:{'.write':'false',leaf:{'.write':false}}}]))}}};
 for(const apply of [protectLegacy,protect])assert.deepEqual(apply(input),input);
 const next=protectLegacy(input);next.rules.sisventas.ventas.$record.leaf['.write']='false || approved';const final=protect(next);assert(final.rules.sisventas.ventas.$record.leaf['.write'].includes('approved'));assert(final.rules.sisventas.ventas.$record.leaf['.write'].includes("!root.child('sv_purchase_commercial_active').exists()"));assert.equal(final.rules.sisventas['.write'],'false');
});
