'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
for(const existing of [true,false])test('Aviso sin datos ni destino heredado, ventana existente '+existing,async()=>{
 let receive,click,pending;const out=[],data={entityId:'private',type:'ot',notificationId:'private',body:'private'};
 const client={url:'https://demo.invalid/index.html',focus:async()=>{},postMessage:m=>out.push(m)};
 const self={location:{origin:'https://demo.invalid'},registration:{showNotification:(title,opts)=>out.push([title,opts])},
 clients:{matchAll:async()=>existing?[client]:[],openWindow:url=>out.push(url)},addEventListener:(key,fn)=>{if(key==='notificationclick')click=fn}};
 vm.runInNewContext(fs.readFileSync('push-sw.js','utf8'),{self,URL,importScripts(){},firebase:{initializeApp(){},messaging:()=>({onBackgroundMessage:fn=>receive=fn})}});
 await receive({data});click({notification:{close(){},data},waitUntil:p=>pending=p});await pending;
 assert.equal(out.length,2);assert.doesNotMatch(JSON.stringify(out),/private|pushType|pushId/);
});
