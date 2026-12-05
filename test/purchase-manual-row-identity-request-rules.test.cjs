'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),R=require('../scripts/lib/purchase-manual-row-identity-request-rules.cjs');
function snapshot(tree,parts=[]){const value=()=>parts.reduce((v,k)=>v?.[k],tree);return{child:p=>snapshot(tree,[...parts,...p.split('/')]),parent:()=>snapshot(tree,parts.slice(0,-1)),exists:()=>value()!=null,val:()=>value()??null,isString:()=>typeof value()==='string',isNumber:()=>typeof value()==='number',hasChildren:()=>value()!=null&&typeof value()==='object'&&Object.keys(value()).length>0};}
const make=()=>R.install({'.validate':'newData.hasChildren()',productKey:{'.validate':'true'},quantity:{'.validate':'true'},unitCost:{'.validate':'true'},$other:{'.validate':false}});
function allows(kind,entry){const rule=make(),tree={kind,input:{items:[entry]}},parts=['input','items','0'],run=(expression,path)=>vm.runInNewContext('String.prototype.matches=function(re){return re.test(String(this));};'+expression,{newData:snapshot(tree,path)});if(!run(rule['.validate'],parts))return false;for(const key of Object.keys(entry)){const field=rule[key]||rule.$other;if(!run(field['.validate'],[...parts,key]))return false;}return true;}
const original={productKey:'P',quantity:1,unitCost:10};
test('edit-order distingue fila capturada de fila nueva y no abre el resto de DTO',()=>{
 assert(allows('edit-order',{...original,sourceIndex:1,sourceHash:'a'.repeat(64)}));assert(allows('edit-order',{...original,newRow:true}));assert(allows('manual-order',original));assert(!allows('edit-order',original));assert(!allows('edit-order',{...original,newRow:true,unknown:1}));
});
test('selectores parciales, mixtos, tipos incorrectos y otros kinds se rechazan',()=>{
 const pair={sourceIndex:0,sourceHash:'a'.repeat(64)};for(const entry of [{sourceIndex:0},{sourceHash:'a'.repeat(64)},{...pair,newRow:true},{newRow:false},{newRow:'true'},{...pair,sourceIndex:-1},{...pair,sourceIndex:0.5},{...pair,sourceIndex:Number.MAX_SAFE_INTEGER+1},{...pair,sourceIndex:true},{...pair,sourceHash:'A'.repeat(64)},{...pair,sourceHash:'a'.repeat(63)}])assert(!allows('edit-order',{...original,...entry}),JSON.stringify(entry));
 for(const kind of ['manual-order','receipt','confirm','resolve'])for(const markers of [pair,{newRow:true}])assert(!allows(kind,{...original,...markers}));
});
test('instalación modifica sólo validación y los tres campos de propuesta',()=>{
 const before={'.validate':'original',productKey:{'.validate':'kept'},$other:{'.validate':false}},out=R.install(structuredClone(before));assert.deepEqual(out.productKey,before.productKey);assert.deepEqual(out.$other,before.$other);assert.equal(out['.write'],undefined);assert.equal(out['.read'],undefined);assert.throws(()=>R.install({$other:{'.validate':true}}));assert.throws(()=>R.install(out));
});
