'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Link=require('../js/core/sale-ot-link');
const sale={fbKey:'sale',id:'#SP-12345',origen:'reclamo',reclamoKey:'claim'};
const claim={ventaKey:'sale',ventaFbKey:'sale',ventaId:sale.id,otKey:'ot',otId:'OT-7'};
const ot={id:'OT-7',ventaFbKey:'sale',ventaKey:'sale',ventaId:sale.id,reclamoFbKey:'claim'};
function read(c,o){return async path=>{
 const [base,key,field]=path.split('/');
 assert.ok(field);assert.ok(['reclamos/claim','ordenes_trabajo/ot'].includes(base+'/'+key));
 return (base==='reclamos'?c:o)[field]??null;
};}
test('claim sale with a cold OT list resolves by both technical keys',async()=>{
 assert.deepEqual(await Link.claimLink(sale,read(claim,ot)),{key:'ot',id:'OT-7'});
 assert.ok(Link.matchesClaim(sale,ot,'ot'));
});
for(const [i,c,o] of [[1,{ventaKey:'other'},{}],[2,{otKey:'../'},{}],[3,{},{ventaFbKey:'other'}],[4,{},{reclamoFbKey:'other'}],[5,{},{id:'OT-8'}],[6,{},{ventaId:'V-12345'}],[7,{},{ventaKey:null,ventaFbKey:null}]]){
 test('claim mismatch '+i+' fails closed',async()=>assert.rejects(Link.claimLink(sale,read({...claim,...c},{...ot,...o})),/confirmar/));
}
