'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {start}=require('./fixtures/commercial-full-app.cjs'),{createOfficeFixture}=require('./helpers/operator-office-transport.fixture.cjs');
for(const office of [false,true])test('Office genuine service transport with real editor '+office+' returns JSON and preserves business',async()=>{
 const local=await start({count:2});
 try{
  if(!office){const missing=await fetch(local.url+'/stock-oficina/listar',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(missing.status,405);await assert.rejects(()=>missing.json(),SyntaxError);}
  const business=structuredClone(local.backend.state.sisventas),stored=structuredClone(local.backend.get('sv_permisos')),f=await createOfficeFixture(local,{office});
  const result=await f.handle({method:'POST',path:'/stock-oficina/listar',headers:{authorization:'Bearer fixture-token'},body:{compact:true}});
  assert.equal(result.status,office?200:403);assert.equal(result.body.ok,office);assert.doesNotThrow(()=>JSON.parse(JSON.stringify(result.body)));
  if(office){assert.deepEqual(result.body.rows,[]);assert(f.reads.includes('sisventas/compras_resumen/inventario_operativo'));}else assert(f.reads.every(p=>!p.startsWith('sisventas/')));
  assert.deepEqual(f.original,stored);assert.equal(f.proposal.admin.indiceModulos.stockoficina,office);assert.deepEqual(local.backend.state.sisventas,business);assert.equal(local.backend.commits.length,0);assert.equal(local.backend.commands.length,0);
  const source=await(await fetch(local.url+'/fixture-start.js')).text(),rewritten=f.startup(source);assert(rewritten.includes('aplicarPermisosRolesGuardados('+JSON.stringify(f.proposal)+')'));
  const denied=await f.handle({method:'POST',path:'/stock-oficina/ajustar',headers:{authorization:'Bearer fixture-token'},body:{quantity:100}});assert.equal(denied.status,405);assert.equal(local.backend.commits.length,0);
 }finally{local.server.closeAllConnections();await new Promise(r=>local.server.close(r));}
});
