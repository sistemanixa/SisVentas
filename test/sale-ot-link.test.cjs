'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Link=require('../js/core/sale-ot-link');
const sale={fbKey:'sale',id:'V-1'};
const ot=(id,fields={})=>({fbKey:'key-'+id,id:'OT-'+id,ventaFbKey:'sale',...fields});
const options={belongs:(row,venta)=>row.ventaFbKey===venta.fbKey,owner:row=>row.ventaFbKey==='sale'?sale:row.ventaFbKey?{fbKey:row.ventaFbKey}:null};
const inspect=(venta,rows)=>Link.inspect(venta,rows,{...options,owner:row=>row.ventaFbKey===venta.fbKey?venta:options.owner(row)});
test('explicit OT wins over an earlier backlink and exposes the duplicate in either order',()=>{
  const a=ot(208),b=ot(209),venta={...sale,otId:b.fbKey,otNumero:b.id};
  for(const rows of [[a,b],[b,a]]){
    const result=inspect(venta,rows);assert.equal(result.ot,b);assert.equal(result.status,'conflict');assert.deepEqual(result.issues,['duplicate-backlink']);
    assert.equal(result.candidates.length,2);
  }
});
test('a single coherent explicit link is linked without changing originals',()=>{
  const a=ot(208),venta={...sale,otId:a.fbKey,otNumero:a.id},before=JSON.stringify([venta,a]);
  const result=inspect(venta,[a]);assert.equal(result.ot,a);assert.equal(result.status,'linked');assert.equal(JSON.stringify([venta,a]),before);
  assert.ok(Object.isFrozen(result));assert.ok(Object.isFrozen(result.candidates));assert.equal(Object.isFrozen(a),false);
});
test('without an explicit pointer, multiple backlinks never pick the first',()=>{
  const a=ot(208),b=ot(209);for(const rows of [[a,b],[b,a]]){const result=inspect(sale,rows);assert.equal(result.status,'ambiguous');assert.equal(result.ot,null);}
});
test('a missing explicit target cannot fall back to another backlink',()=>{
  const result=inspect({...sale,otId:'missing'},[ot(208)]);assert.equal(result.status,'missing');assert.equal(result.ot,null);assert.equal(result.hasExplicit,true);assert.deepEqual(result.issues,['explicit-reference-missing']);
});
test('disagreeing saved aliases cannot select either OT',()=>{
  const a=ot(208),b=ot(209),result=inspect({...sale,otId:a.fbKey,otNumero:b.id},[a,b]);assert.equal(result.status,'conflict');assert.equal(result.ot,null);assert.ok(result.issues.includes('explicit-references-disagree'));
});
test('an alias whose target is absent makes the whole link unresolved',()=>{
  const a=ot(208),result=inspect({...sale,otId:a.fbKey,otNumero:'OT-999'},[a]);assert.equal(result.status,'conflict');assert.equal(result.ot,null);assert.ok(result.issues.includes('explicit-reference-missing'));
});
test('a repeated visible number is ambiguous even with a backlink',()=>{
  const a=ot(208),b=ot(209,{id:'OT-208'}),result=inspect({...sale,otId:'OT-208'},[a,b]);assert.equal(result.status,'conflict');assert.equal(result.ot,null);assert.ok(result.issues.includes('explicit-reference-ambiguous'));
});
test('an explicit OT belonging to another sale cannot be adopted',()=>{
  const a=ot(208,{ventaFbKey:'other'}),result=inspect({...sale,otId:a.fbKey},[a]);assert.equal(result.status,'conflict');assert.equal(result.ot,null);assert.ok(result.issues.includes('foreign-owner'));
});
test('a direct reference to a genuinely unowned OT remains resolvable without repairing it',()=>{
  const a=ot(208,{ventaFbKey:''}),result=inspect({...sale,otId:a.fbKey},[a]);assert.equal(result.status,'linked');assert.equal(result.ot,a);assert.equal(a.ventaFbKey,'');
});
test('one canonical backlink is usable without a saved pointer',()=>{const a=ot(208),result=inspect(sale,[a]);assert.equal(result.status,'linked');assert.equal(result.source,'backlink');assert.equal(result.ot,a);});
test('names, client, products and timestamps never invent a relation',()=>{
  const a=ot(208,{ventaFbKey:'',cliente:'Same',ts:1,materiales:[{cod:'A'}]}),result=inspect({...sale,cliente:'Same',ts:1,items:[{cod:'A'}]},[a]);assert.equal(result.status,'missing');assert.equal(result.ot,null);
});
test('technical explicit fields and numeric legacy IDs are supported',()=>{
  for(const field of ['otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey','ordenTrabajoId','ot']){const a=ot(208),result=inspect({...sale,[field]:a.fbKey},[a]);assert.equal(result.ot,a);assert.equal(result.status,'linked');}
  const a=ot(208,{id:208});assert.equal(inspect({...sale,otId:208},[a]).ot,a);
});
test('invalid explicit values never become an absent link eligible for creation',()=>{
  for(const value of [false,{},[],NaN]){const result=inspect({...sale,otId:value},[ot(208)]);assert.equal(result.status,'conflict');assert.equal(result.ot,null);assert.equal(result.hasExplicit,true);}
});
test('missing canonical resolver is an integration error rather than a heuristic fallback',()=>{assert.throws(()=>Link.inspect(sale,[],{}),TypeError);});
test('the same object repeated in a cache does not fabricate a duplicate',()=>{const a=ot(208);assert.equal(inspect(sale,[a,a]).status,'linked');});
test('claim and after-sales visits are not mistaken for duplicate primary orders',()=>{
  const a=ot(208);
  for(const fields of [{origen:'reclamo'},{reclamoKey:'claim'},{reclamoFbKey:'claim'},{reclamoId:'R-1'},{tipoVisita:'Reclamo postventa'},{tipoVisita:'Garantía'}]){
    const visit=ot(209,fields),result=inspect({...sale,otId:a.fbKey},[visit,a]);assert.equal(result.status,'linked');assert.equal(result.ot,a);
    assert.equal(inspect(sale,[visit,a]).ot,a);
  }
});
test('a primary explicit reference may still open a claim, without adopting a different sale',()=>{
  const visit=ot(209,{origen:'reclamo'}),result=inspect({...sale,otId:visit.fbKey},[visit]);assert.equal(result.status,'linked');assert.equal(result.ot,visit);
});
test('contradictory technical sale keys are not hidden by a positive legacy matcher',()=>{
  const a=ot(208,{ventaKey:'another'}),result=inspect({...sale,otId:a.fbKey},[a]);assert.equal(result.status,'conflict');assert.equal(result.ot,null);assert.ok(result.issues.includes('foreign-owner'));
});
