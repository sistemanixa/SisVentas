'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),N=require('../scripts/lib/purchase-exterior-close-number-rules.cjs');
const snap=x=>({val:()=>x??null,exists:()=>x!=null,isNumber:()=>typeof x==='number'&&Number.isFinite(x),isString:()=>typeof x==='string',child:k=>snap(x?.[k])});
test('factored raw decimal strings agree with independent integer-rational parsing',()=>{
 const context=vm.createContext({}),setup=new vm.Script("String.prototype.matches=function(r){return r.test(String(this));};String.prototype.beginsWith=function(s){return String(this).startsWith(s);};String.prototype.replace=function(s,t){return String(this).split(s).join(t);};");setup.runInContext(context);const expr=new vm.Script(N.fromSource('pair','source'));
 const pairs=[{n:0,d:1},{n:1,d:1},{n:100,d:1},{n:1,d:10},{n:123456,d:1000000},{n:1000001,d:1000000},{n:4294967295999999,d:1000000}];let cases=0;
 for(const pair of pairs){const text=String(pair.n/pair.d),forms=[text,...Array.from({length:7},(_,i)=>text+(pair.d===1?'.':'')+'0'.repeat(i+1)),String((pair.n+1)/pair.d),'01','00',' 1','1 ','1e2','1.11.1','10.10.0','+1','-0','','.1','1.','0.0000001','4294967296'];for(const raw of forms){let expected=false;if(/^(0|[1-9][0-9]*)([.][0-9]{1,6})?$/.test(raw)){const [whole,fraction='']=raw.split('.'),den=10n**BigInt(fraction.length),num=BigInt(whole)*den+BigInt(fraction||'0');expected=num*BigInt(pair.d)===BigInt(pair.n)*den;}context.pair=snap(pair);context.source=snap(raw);a.equal(expr.runInContext(context),expected,JSON.stringify({pair,raw}));cases++;}}
 a.ok(cases>150);
});
