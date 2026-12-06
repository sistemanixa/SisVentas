'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('node:vm');
const baseFile=process.env.SV_PURCHASE_RULES_BASE;
test('V3 target-map checks live in every mandatory proof and preserve source path binding',{skip:!baseFile},async()=>{
const source=path.resolve(__dirname,'..');
const V3=require(path.join(source,'scripts/lib/purchase-approved-direct-v3-rules.cjs')),Service=require(path.join(source,'scripts/lib/purchase-approved-service-rules.cjs'));
const R=Service.build(V3.build(JSON.parse(fs.readFileSync(baseFile)))).rules;
const fixture=require(path.join(source,'test/helpers/purchase-approved-v3-receipt-fixture.cjs')),Financial=require(path.join(source,'cotizador/sale-financial-dependencies-model'));
const and=x=>'('+x.join(' && ')+')',at=n=>'newData'+'.parent()'.repeat(n),approval=op=>"root.child('sv_purchase_approvals').child("+op+')';
class S{constructor(tree,p=[]){this.tree=tree;this.p=p;}get x(){return this.p.reduce((x,k)=>x?.[k],this.tree)}val(){return this.x??null}exists(){return this.x!=null}isNumber(){return typeof this.x==='number'&&Number.isFinite(this.x)}isString(){return typeof this.x==='string'}isBoolean(){return typeof this.x==='boolean'}hasChildren(ks){return ks?ks.every(k=>this.child(k).exists()):this.x&&typeof this.x==='object'&&Object.keys(this.x).length>0}child(p){return new S(this.tree,this.p.concat(String(p).split('/')))}parent(){return new S(this.tree,this.p.slice(0,-1))}}
function resolve(x){if(x&&typeof x==='object'){if(x['.sv']==='timestamp')return 1000;return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,resolve(v)]));}return x;}
function apply(x,patch){for(const[p,v]of Object.entries(patch)){const ps=p.split('/');let n=x;for(const k of ps.slice(0,-1))n=n[k]??={};if(v===null)delete n[ps.at(-1)];else n[ps.at(-1)]=resolve(v);}return Financial.normalizeRtdb(x);}
function run(e,f,p,bindings={}){return vm.runInNewContext('String.prototype.matches=function(r){return r.test(String(this));};'+e,{root:new S(f.before),data:new S(f.before,p),newData:new S(f.after,p),now:1000,auth:f.auth,$op:f.op,...bindings});}
function closed(){for(const n of [R,R.sv_purchase_receipts])a.ok(n['.write']===undefined||n['.write']===false||n['.write']==='false');function walk(n){for(const[k,v]of Object.entries(n)){if(k==='.write')throw Error('Descendant grant bypass');if(!k.startsWith('.')&&v&&typeof v==='object')walk(v);}}for(const[k,v]of Object.entries(R.sv_purchase_receipts.$op))if(!k.startsWith('.')&&v&&typeof v==='object')walk(v);}

const product=fs.readFileSync(path.join(source,'scripts/lib/purchase-approved-direct-v3-rules.cjs'),'utf8'),start=product.indexOf(' function approvedLeafBody(parts)'),end=product.indexOf('\n const approvedLeaf=',start);a.ok(start>=0&&end>start,'Expected current product source compiler');
const newLeaf=new Function('and','at','approval','eq','return ('+product.slice(start,end).trim()+');')(and,at,approval,(a,b)=>a+'.val() === '+b+'.val()');
closed();
const f=await fixture({stamp:1000}),op=f.approval.operationId,uid=f.approval.actorUid;const initial={...f.state,sv_labor_config:{schema:1,ready:true},sv_chat_roles:{[uid]:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{balancecompra:true,ordenes:true,detalle:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_approvals:{[op]:f.approval}};
const changed=f.approval.targets.find(t=>t.present),physical=changed.path.split('/');function make(){const b=structuredClone(initial);return {before:b,after:apply(structuredClone(b),f.patch),op,auth:{uid,token:new Proxy({},{get:(x,k)=>x[k]??null})}};}
const entry="root.child('sv_purchase_approvals').child($op).child('targets').child($slot)",lookup="root.child('sv_purchase_approvals').child($op).child('targetsByPath').child("+entry+".child('path').val())";
const invariant=and([lookup+".child('present').val() === "+entry+".child('present').val()",lookup+".child('value').val() === "+entry+".child('value').val()",lookup+".child('slot').val() === $slot"]),metadata=R.sv_purchase_receipts.$op.proofs.targets.$slot['.validate'];
function all(x){if(!run(R.sv_purchase_receipts.$op['.write'],x,['sv_purchase_receipts',op])||!run(newLeaf(physical),x,physical))return false;for(let i=0;i<f.approval.targets.length;i++)if(!run(metadata,x,['sv_purchase_receipts',op,'proofs','targets',String(i)],{$slot:String(i)}))return false;return true;}
a.equal(all(make()),true);const lookupAt=x=>changed.path.split('/').reduce((v,k)=>v[k],x.before.sv_purchase_approvals[op].targetsByPath);
for(const mutate of [x=>lookupAt(x).present=!changed.present,x=>lookupAt(x).value='forged',x=>lookupAt(x).slot='1',x=>{x.after.sisventas.ventas.sale.items[0].punit=1;const t=x.before.sv_purchase_approvals[op].targets[0];t.path='sisventas/ventas/sale/items/0/punit';t.value=1;t.present=true;}]){const x=make();mutate(x);a.equal(all(x),false);}
const x=make();lookupAt(x).value='forged';a.equal(run(newLeaf(physical),x,physical),true);a.equal(all(x),false);
console.log(JSON.stringify({targetProofAddedBytes:invariant.length,leafNew:newLeaf(physical).length}));
});
