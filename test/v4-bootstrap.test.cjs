'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {readActiveApp}=require('./helpers/active-app');
test('La aplicación inicia la sesión, Agenda y formularios financieros en el orden del HTML sin leer datos',()=>{
 const {index,filename}=readActiveApp();
 const scripts=[...index.matchAll(/<script src="\.\/(js\/[^"]+)"/g)].map(m=>m[1]);
 const sw=fs.readFileSync(path.resolve(__dirname,'../sw.js'),'utf8');
 const host={document:new EventTarget(),AbortController,URL,structuredClone,
   fetch:()=>assert.fail('Sin consultas al montar'),fbGet:()=>assert.fail('Sin lectura SDK')};
 host.window=host;
 const ctx=vm.createContext(host);
 const ids=['core/labor-writes','core/bonus-payment.v1','core/financial-commands','modules/agenda-time-layout.v1','core/v4/session','core/v4/operation-registry','core/v4/financial-confirmation','core/v4/agenda-controller','core/v4/agenda-bootstrap','core/v4/financial-forms-host','core/v4/bootstrap'];
 let count=0,before;
 for(const url of scripts){
   const file=url.split('?')[0];
   if(!ids.includes(file.slice(3,-3)))continue;
   if(file.endsWith('/bootstrap.js')){
     assert.ok(scripts.indexOf('js/'+filename)<scripts.indexOf(url));
     before=host.SVFinancialCommands;
   }
   if(file.includes('/v4/'))assert.ok(sw.includes("'./"+url+"'"),file);
   vm.runInContext(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8'),ctx,{filename:file});
   count++;
 }
 assert.equal(count,ids.length);
 assert.notEqual(host.SVFinancialCommands.register,before.register);
 assert.equal(host.SVFinancialCommands.deleteSale,before.deleteSale);
 assert.equal(vm.runInContext('SVV4FinancialFormsHost.install(window)',ctx),host.SVV4Forms);
});
