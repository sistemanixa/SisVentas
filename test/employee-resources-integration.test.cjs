'use strict';
const fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test'),assert=require('node:assert/strict'),Client=require('../js/modules/employee-resources-host');
function fixture(){const handlers=new Map(),opened=[],calls=[],c={location:{hash:'#/empleados'},navigator:{onLine:true},fbDB:{fixture:true},fbAuth:{currentUser:{uid:'fixture',getIdToken:async()=> 'fixture-token'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},tienePermiso:()=>true,permisoModulo:()=>true,SVEmployeeResourcesClient:Client,SVEmployeeClothing:{open:o=>{opened.push(o);return true;},close:()=>calls.push('close')},document:{body:{},getElementById:()=>null,addEventListener:(n,fn,capture)=>{const list=handlers.get(n)||[];list.push({fn,capture});handlers.set(n,list);},removeEventListener(){}},MutationObserver:class{observe(){}disconnect(){}},URLSearchParams,AbortSignal,AbortController,CustomEvent:class{},fetch:()=>{throw Error('Unexpected request');}};c.window=c;vm.createContext(c);vm.runInContext("let currentUserUid='fixture';let currentRole='admin';let empData={e:{fbKey:'e',nombre:'Persona ficticia',activo:true}};let gastosData=[{fbKey:'expense',descripcion:'Indumentaria ficticia'}];",c);vm.runInContext(fs.readFileSync('js/modules/employee-resources-integration.js','utf8'),c);return{c,handlers,opened,calls};}

test('resource integration reads lexical app identity and records instead of assuming window properties',()=>{const f=fixture();assert.equal(f.c.currentUserUid,undefined);assert.equal(f.c.empData,undefined);assert.equal(f.c.SVEmployeeResourcesIntegration.open('e'),true);const options=f.opened[0];assert.equal(options.employee.id,'e');assert.equal(options.context().uid,'fixture');assert.equal(options.context().role,'admin');assert.equal(options.manageStock,false);assert.equal(options.expenses[0].id,'expense');assert.equal(f.handlers.get('click')[0].capture,true);});
test('permission change retires an open view without a data mutation',()=>{const f=fixture();f.c.SVEmployeeResourcesIntegration.open('e');f.c.tienePermiso=()=>false;for(const h of f.handlers.get('sisventas:data-state-changed'))h.fn();assert.ok(f.calls.includes('close'));assert.equal(f.c.SVEmployeeResourcesIntegration.open('e'),false);assert.equal(f.opened.length,1);});
for(const event of ['permissions-changed','database-changed','session-changed']){
 test('Retira recursos de empleado al recibir '+event+' sin esperar datos',()=>{
  const f=fixture();assert.equal(f.c.SVEmployeeResourcesIntegration.open('e'),true);
  f.c.tienePermiso=()=>false;
  for(const h of f.handlers.get('sisventas:'+event)||[])h.fn();
  assert.deepEqual(f.calls,['close']);assert.equal(f.c.SVEmployeeResourcesIntegration.open('e'),false);
 });
}
