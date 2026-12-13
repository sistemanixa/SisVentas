'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {compact}=require('../scripts/lib/rtdb-wildcard-format.cjs');
test('nested RTDB wildcards follow their own binding and leave literal paths alone',()=>{
 const rule="auth.uid === $record && $a !== $record && data.child('$record').val() === '$a' && $a.matches(/^abc$/)";
 const doc={rules:{orders:{$record:{'.indexOn':['sku'],lines:{$a:{'.validate':rule}}}},sales:{$record:{'.read':'auth.uid === $record'}}}};
 const original=JSON.stringify(doc);
 const {result,bindings,references,saved}=compact(doc);
 assert.equal(result.rules.orders.$a.lines.$b['.validate'],"auth.uid === $a && $b !== $a && data.child('$record').val() === '$a' && $b.matches(/^abc$/)");
 assert.equal(result.rules.sales.$a['.read'],'auth.uid === $a');
 assert.deepEqual(result.rules.orders.$a['.indexOn'],['sku']);
 assert.equal(bindings,3);assert.equal(references,5);assert.ok(saved>0);assert.equal(JSON.stringify(doc),original);
});
test('unbound references, shadowing and sibling collisions stop formatting',()=>{
 for(const rules of [{'.read':'$record === auth.uid'},{$foo:{$foo:{}}},{$x:{},$y:{}}])assert.throws(()=>compact({rules}));
});
