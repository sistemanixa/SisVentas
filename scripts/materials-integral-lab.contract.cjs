'use strict';
// Offline contract. Evaluates only the generated typed predicates, not authorization.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {build,patterns,fields}=require('../scripts/materials-integral-lab.cjs');
const shape=require('../cotizador/commercial-models/purchase-material-item-shape.v1');
const original=fs.readFileSync(process.env.SV_MATERIAL_RULES_BASE);
const {data,report,origins}=build(original);
const rules=JSON.parse(data).rules,before=JSON.parse(original).rules;
const values=['x'.repeat(1048576),'x'.repeat(12),'x'.repeat(64),0,0,'x'.repeat(4096),1,0,'x'.repeat(96),'0.00'];
const invalid=[values[0]+'x',values[1]+'x',values[2]+'x','0',-1,values[5]+'x',0,0.5,values[8]+'x','-1'];
const proofs=['targets','preconditions'].map(key=>patterns(rules.sv_purchase_receipts.$a.proofs[key].$b['.validate']).map(x=>new RegExp(x)));
const prefixes=['items/0',...['cancelacionExteriorPendiente','recuperacionesCompra/id-1/journal'].flatMap(x=>['baseline','changes'].map(y=>x+'/steps/0/'+y+'/items/0'))];
function locate(root,p){
 let node=root,vars={};
 for(const part of p.split('/')){
  if(!node)return {};
  if(Object.hasOwn(node,part))node=node[part];
  else {const wild=Object.keys(node).find(x=>x.startsWith('$'));if(!wild)return {};vars[wild]=part;node=node[wild];}
 }
 return {node,vars};
}
function probe(p){
 const {node,vars}=locate(rules,p),w=node['.write'];
 const typed=w.slice(12,w.indexOf('&&(!data.hasChildren()'));
 const context=vm.createContext(vars);
 vm.runInContext('String.prototype.matches=function(re){return re.test(String(this))};const data={exists:()=>present},newData={exists:()=>val!==null,isString:()=>typeof val==="string",isNumber:()=>typeof val==="number",isBoolean:()=>typeof val==="boolean",val:()=>val}',context);
 const script=new vm.Script(typed);
 return (present,val)=>{Object.assign(context,{present,val});return script.runInContext(context);};
}
test('pin, bytes and unchanged gates',()=>{
 console.log(JSON.stringify(report));
 assert(report.margin>0);
 const restored=JSON.parse(data).rules;
 assert.throws(()=>build(Buffer.from('different')));
 for(const key of report.changes){
  const parts=key.split('/'),last=parts.pop(),at=r=>parts.reduce((a,k)=>a[k],r);
  const a=at(before)[last],b=at(rules)[last];
  if(key.startsWith('sisventas/')){
   const strip=s=>s.slice(0,s.indexOf('(((("sisventas"'))+s.slice(s.indexOf('&&(!data.hasChildren()'));
   assert.equal(strip(a),strip(b));
  }else {
   const strip=s=>patterns(s).reduce((v,re)=>v.replace(re,'MASK'),s);
   assert.equal(strip(a),strip(b));
  }
  at(restored)[last]=a;
 }
 assert.deepEqual(restored,before);
});
for(const [i,prefix] of prefixes.entries())test(prefix+' original and summary',()=>{
 const start='sisventas/listas_materiales/list/'+prefix+'/origenVentaItem/';
 const summary=start.replace('sisventas/','sisventas/compras_resumen/');
 const rows=origins.filter(s=>s.parts.map(x=>x==='$legacyId'?'id-1':x.startsWith('$')?'0':x).join('/').startsWith(prefix+'/origenVentaItem/'));
 assert.equal(rows.length,103);
 for(const row of rows){
  const tail=row.parts.slice(row.parts.indexOf('origenVentaItem')+1).join('/');
  for(const [root,expected] of [[start,true],[summary,i===0&&tail!=='imagenUrl']]){
   const p=root+tail;
   for(const proof of proofs)assert.equal(proof.filter(re=>re.test(p)).length,+expected,p);
   const node=locate(rules,p).node;
   for(const gate of ['.write','.validate']){
    if(gate==='.validate'&&!node?.[gate])continue;
    assert.equal(patterns(node?.[gate]||'').some(x=>new RegExp(x).test(p)),expected,p);
   }
  }
 }
 for(const [j,field] of fields.entries()){
  for(const root of i||!j?[start]:[start,summary]){
   const check=probe(root+field);
   assert.equal(check(false,values[j]),i===0||i>=3,field);
   assert.equal(check(true,null),i<3,field);
   assert.equal(check(true,values[j]),i===0,field);
   assert.equal(check(false,invalid[j]),false,field);
   if(field==='porcentajeVentaCompra')assert.equal(check(false,0),i===0||i>=3);
   if(field==='orden')assert.equal(check(false,10000),false);
  }
 }
 for(const re of proofs.flat())assert(!re.test(start+'campoAjeno'));
});
test('original exacto, cero, nulo, omisión y cambios concurrentes',()=>{
 const item={linea:0,productoKey:'p',codigo:'P',descripcion:'Ficticio',unidad:'u',cantidadNecesaria:1,usarExistente:0,cantidadComprar:1,incluir:true,esManoDeObra:false,proveedor:'Proveedor',proveedorKey:'a',proveedorUrl:'',costoUnitario:1,proveedores:[]};
 const snapshot=Object.fromEntries(fields.map((f,i)=>[f,values[i]]));
 for(const v of [0,null,undefined,'0.00']){
  if(v===undefined)delete snapshot.porcentajeVentaCompra;else snapshot.porcentajeVentaCompra=v;
  item.origenVentaItem={...snapshot};
  shape.validateMaterial(item,{originalSaleItem:snapshot});
  for(const field of fields){const changed={...snapshot,[field]:field==='orden'?2:typeof snapshot[field]==='string'?'1':1};
   assert.throws(()=>shape.validateMaterial(item,{originalSaleItem:changed}),{code:'SV_PURCHASE_MATERIAL_REVIEW'});}
 }
});
