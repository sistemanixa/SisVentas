'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite');
const {actor,scope,seed,snapshot}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const {functionSource}=require('./helpers/app-functions.cjs');
const code=['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','_svTxtClave','_svTxtNombre','_svVentaClaves','_svRegistroPerteneceVenta','_svVariantesClaveCliente','_svClienteClaves','_svRegistroPerteneceCliente','obtenerEstructuraClientePorLegacy','svActualizarVerificacionCliente','eliminarCliente'].map(n=>functionSource(n)).join('\n');
for(const width of [390,1280])test('ficha eliminada sin acuse, recarga y verificación '+width,async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());await seed(db);
 const live={databaseId:scope.databaseId,cutId:scope.cutId,actor:{...actor},epoch:1};
 const start=()=>bridge({db,current:()=>live,checkpoint(point){if(point==='ack')throw Error('lost');}});
 let port=start(),first=true;const calls=[];
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_TEST_CHROME||undefined,args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:820},hasTouch:width===390,serviceWorkers:'block'});
 const url='http://127.0.0.1/client-test';
 await page.route('**/*',route=>route.request().url()===url?route.fulfill({contentType:'text/html',body:'<button id="del" data-cid="old">Eliminar</button><table><tbody id="cli-tbody"></tbody></table><output></output>'}):route.abort());
 await page.exposeFunction('requestLocal',async(k,x)=>{
  calls.push(k);if(!['prepare','confirm','resolve'].includes(k))throw Error();
  if(first&&k==='resolve')return {status:'unknown'};
  return port[k](x);
 });
 async function setup(){
  await page.evaluate(({uid,clients})=>Object.assign(window,{currentRole:'admin',currentUserUid:uid,currentUser:'Operador',PERMISOS_ROLES:{admin:{indiceRevision:4}},fbAuth:{currentUser:{uid}},fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},clientesData:clients,clientesUnificadosIndice:{},clientesUnificadosData:{},ventasList:[],pptoData:[],otData:[],_pagosListaActual:[],tienePermiso:k=>k==='clientes.eliminar',svConfirm:async m=>m.includes('Ventas: 1'),notify:m=>document.querySelector('output').textContent=m,SVLegacyClientDeleteV4:Object.fromEntries(['prepare','confirm','resolve'].map(k=>[k,x=>window.requestLocal(k,x)]))})&&true,{uid:actor.uid,clients:Object.entries(snapshot(db).snapshot.originals['sisventas/clientes']).map(([fbKey,x])=>({...x,fbKey}))});
  await page.addScriptTag({content:code});
  await page.evaluate(()=>{document.querySelector('#del').onclick=e=>eliminarCliente(e.target);svActualizarVerificacionCliente();});
 }
 await page.goto(url);await setup();await page.locator('#del').click();
 const verify=page.getByRole('button',{name:'Verificar eliminación pendiente'});
 await verify.waitFor({timeout:4000});a.deepEqual(calls,['prepare','confirm','resolve']);
 first=false;port=start();await page.reload();await setup();
 a.equal(await page.evaluate(()=>clientesData.some(c=>c.fbKey==='old')),false);
 if(width===390)await verify.tap();else await verify.press('Enter');
 await verify.waitFor({state:'detached',timeout:4000});
 a.match(await page.locator('output').innerText(),/confirmada/);a.deepEqual(calls,['prepare','confirm','resolve','resolve']);
 a.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,1);
});
