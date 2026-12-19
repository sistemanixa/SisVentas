'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const {index,source}=require('./helpers/active-app.js').readActiveApp();
const policy=require('../js/core/domain-read-policy');
const service=require('../cotizador/commercial-models/domain-read-policy');
const client=require('../js/core/permission-index');
const server=require('../cotizador/commercial-models/permission-index');
const session=require('../js/core/v4/session');
const registry=require('../js/core/v4/operation-registry');
const domains=['procesos','tareas'];
const defaults=vm.runInNewContext(source.match(/var PERMISOS_DEFAULT = \{[\s\S]*?\n\};[\s\S]*?(?=var PERMISOS_ROLES = JSON.parse)/)[0]+'\nPERMISOS_DEFAULT');
const catalog=vm.runInNewContext(source.match(/var TODOS_MODULOS = \[[\s\S]*?\];/)[0]+'\nTODOS_MODULOS');
function setup(role){
 const app={options:{databaseURL:'https://demo.invalid'}};
 const root={document:new EventTarget(),isAuthenticated:true,currentUserUid:'u',currentRole:role,
  currentUser:'Demo',fbApp:app,fbAuth:{app,currentUser:{uid:'u'}},fbDB:{app},
  PERMISOS_DEFAULT:defaults,TODOS_MODULOS:catalog,SVDomainReads:policy,AbortController};
 root.window=root;
 load(root,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','esModuloNuevoSinRegistro','permisoModulo','svPuedeLeerDominio']);
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/access-control'),'utf8'),root);
 return {root,s:session.bind(root)};
}
test('Registered policy and actual embedded consumers stay distinct',()=>{
 const backend=fs.readFileSync(require.resolve('../cotizador/index.js'),'utf8');
 for(const d of domains){
  assert.deepEqual(policy.domains[d].modules,[d,'ordentrabajo']);
  assert.deepEqual(service.domains[d],policy.domains[d]);
  assert.equal(client.base.includes(d),false);
  assert.equal(catalog.some(x=>x.id===d),false);
  const row=registry.get(d+'.consultar');
  assert.equal(row.reader,null);assert.equal(row.writer,null);
  assert.doesNotMatch(index,new RegExp('page-'+d+'\\b|showPage\\([\'"]'+d+'[\'"]'));
 }
 assert.match(index,/id="ag-mios"[^>]*onchange="agFiltrar\(\)">Solo mis tareas/);
 assert.match(source,/norm\(e.tecnico\)===norm\(currentUser\)/);
 assert.doesNotMatch(source,/sisventas\/tareas\b/);
 for(const body of [source,backend])assert.match(body,/sisventas\/procesos\/cotizador\/'\s*\+\s*jobId/);
});
test('630 module checks keep the two known admin catalog differences explicit',()=>{
 const differences=[];let count=0;
 for(const role of Object.keys(defaults)){
  const {root,s}=setup(role);
  try{
   for(const m of client.modules.filter(k=>!['facturas','creditofiscal'].includes(k))){
    for(const mode of ['default','allowed','blocked']){
     const cfg=mode==='default'?defaults:{[role]:{permitidos:[m],bloqueados:mode==='blocked'?[m]:[]}};
     root.PERMISOS_ROLES=client.build(cfg);
     const indexed=server.build(cfg)[role].indiceModulos[m];
     assert.equal(root.PERMISOS_ROLES[role].indiceModulos[m],indexed);
     const actor=s.capture(),open=s.canOpen(actor,m);
     if(open!==indexed)differences.push([m,role,mode,open,indexed]);
     if(mode==='blocked')assert.equal(open,false);
     root.PERMISOS_ROLES[role].indiceRevision++;
     assert.equal(s.current(actor),false);count++;
    }
   }
  }finally{s.dispose()}
 }
 assert.equal(count,630);
 assert.deepEqual(differences,domains.map(d=>[d,'admin','default',true,false]));
});
test('OT independently contributes domain access, stale sessions lose it',()=>{
 for(const d of domains)for(const role of Object.keys(defaults)){
  const {root,s}=setup(role);
  try{
   for(const [blocked,allowed] of [[[],[]],[['ordentrabajo'],[]],[['ordentrabajo'],[d]],[[d],[]],[[d,'ordentrabajo'],[d]]]){
    const cfg={[role]:{bloqueados:blocked,permitidos:allowed}};
    root.PERMISOS_ROLES=client.build(cfg);
    const actor=s.capture(),modules=server.build(cfg)[role].indiceModulos;
    const indexed=service.allows(d,role,m=>modules[m]===true);
    assert.equal(indexed,!blocked.includes('ordentrabajo')||allowed.includes(d)&&!blocked.includes(d));
    const adminFallback=role==='admin'&&!blocked.includes(d);
    assert.equal(s.canRead(actor,d),indexed||adminFallback);
    root.PERMISOS_ROLES[role].indiceRevision++;
    assert.equal(s.canRead(actor,d),false);
   }
  }finally{s.dispose()}
 }
});
