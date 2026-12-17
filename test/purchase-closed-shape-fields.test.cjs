'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const C=require('../scripts/lib/purchase-closed-shape-fields.cjs'),Material=require('../cotizador/commercial-models/purchase-material-item-shape.v1.js'),Sim=require('../cotizador/commercial-models/purchase-simulator-dto.v1.js');
function accepts(spec,value){const newData={isString:()=>typeof value==='string',isNumber:()=>typeof value==='number'&&Number.isFinite(value),isBoolean:()=>typeof value==='boolean',exists:()=>value!==null&&value!==undefined,val:()=>value};const ctx=vm.createContext({newData});return vm.runInContext('String.prototype.matches=function(pattern){return pattern.test(String(this));};'+C.scalarType(spec),ctx);}
test('los esquemas reales generan sólo hojas y arrays de proveedores acotados',()=>{
 const materials=C.collect({type:'object',fields:Material.fields},['items','$line']),sim=C.collect(Sim.shape,['simuladorParaguay']);
 const metadata=['imagenUrl','descripcionPersonalizada','orden','precioActualizadoEn','precioVigencia','porcentajeVentaCompra','monedaOriginal','cotizacionTipo','precioUsdOriginal','cotizacionUsada'];
 assert.equal(materials.length,136+metadata.length);
 for(const key of metadata){
  const matches=materials.filter(m=>m.parts.join('/')==='items/$line/origenVentaItem/'+key);
  assert.equal(matches.length,1,key);
  assert.equal(accepts(Material.snapshot[key],{}),false,key);
 }
 assert.equal(sim.length,216);for(const name of ['busOutbound','busReturn','airportOutbound','airportReturn','parking','foodTotal'])assert.equal(sim.filter(f=>f.parts.join('/')==='simuladorParaguay/parameters/'+name).length,1);
 for(const field of [...materials,...sim]){assert(!['items','simuladorParaguay'].includes(field.parts.at(-1)));assert(!field.type.includes('(?:'));assert(!field.parts.includes('$any'));assert(Object.isFrozen(field));}
 const expectedOffers={offerKey:{max:160,nullable:false},offerLink:{max:2048,nullable:true},offerCode:{max:160,nullable:true}};
 const offerLeaves=sim.filter(field=>Object.hasOwn(expectedOffers,field.parts.at(-1)));assert.equal(offerLeaves.length,6);
 for(const bucket of ['rows','extras'])for(const [name,{max,nullable}]of Object.entries(expectedOffers)){
  const field=offerLeaves.find(candidate=>candidate.parts.length===4&&candidate.parts[1]===bucket&&candidate.parts[3]===name);assert.ok(field,bucket+'/'+name);
  const route=new RegExp('^'+field.tokens.join('/')+'$');assert(route.test('simuladorParaguay/'+bucket+'/0/'+name));assert(!route.test('simuladorParaguay/'+bucket+'/0/'+name+'/extra'));
  const fieldSpec=Sim.shape.fields[bucket].items.fields[name];assert.equal(accepts(fieldSpec,'x'.repeat(max)),true);assert.equal(accepts(fieldSpec,'x'.repeat(max+1)),false);assert.equal(accepts(fieldSpec,{}),false);assert.equal(accepts(fieldSpec,null),nullable);
 }
 const supplier=materials.find(f=>f.parts.at(-1)==='codigoProveedor');assert.equal(supplier.tokens.at(-2),'(0|[1-9]|[12][0-9])');assert(new RegExp('^'+supplier.tokens.join('/')+'$').test('items/0/proveedores/29/codigoProveedor'));assert(!new RegExp('^'+supplier.tokens.join('/')+'$').test('items/0/proveedores/30/codigoProveedor'));
 const paths=sim.map(f=>f.parts.join('/'));assert(!paths.includes('simuladorParaguay/rows'));assert(!paths.includes('simuladorParaguay/parameters'));assert(paths.some(p=>p.endsWith('/source/note')));
});
test('los tipos cerrados rechazan árboles, strings numéricos en números y nombres reservados',()=>{
 for(const [spec,yes,no]of [[{type:'boolean'},[true,false],[0,'true',{},[]]],[{type:'number',min:0},[0,1.235],[-1,'1',{},NaN]],[{type:'integer',minimum:2},[2,99],[1,2.5,'2']],[{type:'key',max:160},['','provider_1'],['__proto__','constructor','prototype','path/child']],[{type:'mfix'},['mfix_'+'a'.repeat(32)],['mfix_x',{}]],[{type:'numeric',min:0},[0,'0','001.235'],['1e3','x',{},true]]]){for(const value of yes)assert.equal(accepts(spec,value),true);for(const value of no)assert.equal(accepts(spec,value),false);}
});
test('la gramática decimal conocida conserva exponentes y vacío sin generar grupos no soportados',()=>{
 const decimal=Sim.shape.fields.parameters.fields.usd.options.find(s=>s.type==='decimal-string');for(const value of ['','0','-1.25','+1','1e3','.25','1.'])assert.equal(accepts(decimal,value),true,value);for(const value of ['--1',' 1 ','x','1e'])assert.equal(accepts(decimal,value),false,value);
 // Rules checks lexical type; the trusted issuer still enforces the DTO's
 // finite conversion, just as it enforces Money and cross-field semantics.
 assert.equal(accepts(decimal,'1e999'),true);assert.throws(()=>Sim.validate({version:6,parameters:{usd:'1e999'},complete:false}),e=>e.code==='SV_PURCHASE_SIMULATOR_DTO');
});
test('esquemas abiertos o padres que también pretenden ser hojas se rechazan',()=>{
 for(const schema of [{type:'object',fields:{'path/child':{type:'string'}}},{type:'array',max:31,items:{type:'number'}},{type:'union',options:[{type:'object',fields:{x:{type:'number'}}},{type:'string'}]},{type:'arbitrary'}])assert.throws(()=>C.collect(schema));assert.throws(()=>C.scalarType({type:'pattern-string',pattern:'.*'}));
});
