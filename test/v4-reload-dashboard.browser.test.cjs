'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {functionSource}=require('./helpers/app-functions.cjs');
const code=functionSource('svPrepararRecargaInicio');
test('navegador distingue recarga de apertura, historial y cambio de permisos',async t=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({serviceWorkers:'block'});
 const base='http://127.0.0.1:19863/prueba';
 await page.route('**/*',r=>{
  if(!r.request().url().startsWith(base+'?'))return r.abort();
  return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Ensayo local</title><script>'+code+
   ';svPrepararRecargaInicio();function permisoModulo(id){return id==="dashboard"&&location.search==="?admin"}window._svInicioTrasRecarga?.();</script>'});
 });
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'?admin#/detalle');
 assert.equal(page.url(),base+'?admin#/detalle');
 await page.evaluate(()=>{sessionStorage.setItem('pending-test','original');history.pushState({sisventasPage:'agenda'},'', '#/agenda');});
 const count=await page.evaluate(()=>history.length);
 await page.reload();
 assert.equal(page.url(),base+'?admin#/dashboard');
 assert.equal(await page.evaluate(()=>history.length),count);
 await page.goBack();
 assert.equal(page.url(),base+'?admin#/detalle');
 await page.goForward();
 assert.equal(page.url(),base+'?admin#/dashboard');
 await page.goto(base+'?restricted#/detalle');
 await page.reload();
 assert.equal(page.url(),base+'?restricted#/detalle');
 assert.equal(await page.evaluate(()=>sessionStorage.getItem('pending-test')),'original');
 assert.deepEqual(errors,[]);
});
