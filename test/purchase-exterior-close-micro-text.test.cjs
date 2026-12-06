'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const N=require('../scripts/lib/purchase-exterior-close-number-rules.cjs'),P=require('../scripts/lib/purchase-exterior-close-price-rules.cjs');
const snap=x=>({val:()=>x??null,exists:()=>x!=null,isNumber:()=>typeof x==='number'&&Number.isFinite(x),isString:()=>typeof x==='string',child:p=>snap(String(p).split('/').reduce((v,k)=>v?.[k],x))});
const context=vm.createContext({});new vm.Script("String.prototype.matches=function(r){return r.test(String(this));};String.prototype.beginsWith=function(s){return String(this).startsWith(s);};String.prototype.replace=function(s,t){return String(this).split(s).join(t);};").runInContext(context);
const pairText="(pair.child('n').val() / pair.child('d').val() + '')",microText="((micro.val() / 1000000) + '')";
const pairGate=new vm.Script(N.fromSource('pair','raw').split(pairText).join("'1e-6'")),microGate=new vm.Script(N.microFromSource('micro','raw').split(microText).join("'1e-6'"));
test('micro fractions bind rationally despite simulated scientific native concatenation',()=>{
 for(const micro of [...Array.from({length:999},(_,i)=>i+1),1000,10000,100000,123456,999999]){
  let n=micro,d=1000000;while(n%10===0){n/=10;d/=10;}context.pair=snap({n,d});context.micro=snap(micro);
  const fixed='0.'+String(micro).padStart(6,'0'),canonical=fixed.replace(/0+$/,'');
  for(const raw of [canonical,fixed,micro/1000000]){context.raw=snap(raw);assert.equal(pairGate.runInContext(context),true,JSON.stringify({micro,raw}));assert.equal(microGate.runInContext(context),true);}
 }
});
test('no exponent, excess precision, whitespace, leading zeros or different amount is accepted',()=>{
 context.pair=snap({n:1,d:1000000});context.micro=snap(1);
 for(const raw of ['1e-6','0.0000001','0.0000010',' 0.000001','0.000001 ','00.000001','+0.000001','0.000002',{},null]){context.raw=snap(raw);assert.equal(pairGate.runInContext(context),false,JSON.stringify(raw));assert.equal(microGate.runInContext(context),false);}
 for(const pair of [{n:10,d:10000000},{n:10,d:1000000},{n:-1,d:1000000}]){context.pair=snap(pair);context.raw=snap(0.000001);assert.equal(pairGate.runInContext(context),false);}
});
test('zero raw six-place strings remain valid under the unchanged zero branch',()=>{
 context.pair=snap({n:0,d:1});context.micro=snap(0);context.raw=snap('0.000000');
 assert.equal(new vm.Script(N.fromSource('pair','raw')).runInContext(context),true);assert.equal(new vm.Script(N.microFromSource('micro','raw')).runInContext(context),true);
});
test('real quantity compiler applies sourceValue only alongside complete decimal validation',()=>{
 const price={lineIndex:0,sourceListId:'L',productKey:'P',neededDecimal:{n:2,d:1000000},existingDecimal:{n:1,d:1000000},receivedDecimal:{n:1,d:1000000},existing:0.000001,received:0.000001};
 const values={price,before:{qty:'0.000002',codigo:'P',productoKey:'P'},material:{cantidadNecesaria:'0.000002',codigo:'P',productoKey:'P',linea:0},row:{needed:'0.000002',existing:'0.000001',qty:'0.000001',code:'P',productKey:'P',sourceLine:0,method:'exterior'}};
 const expr=P.quantities({price:'price',sourceLine:'before',material:'material',row:'row'});let native=expr;
 for(const field of ['neededDecimal','existingDecimal','receivedDecimal'])native=native.split("(price.child('"+field+"').child('n').val() / price.child('"+field+"').child('d').val() + '')").join("'scientific-format-not-canonical'");
 const script=new vm.Script(native);for(const[k,v]of Object.entries(values))context[k]=snap(v);assert.equal(script.runInContext(context),true);
 price.receivedDecimal={n:10,d:10000000};context.price=snap(price);assert.equal(script.runInContext(context),false);
});
