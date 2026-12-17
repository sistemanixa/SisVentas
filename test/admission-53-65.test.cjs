'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const routes=["/ot/ciclo","/ot/ciclo/disponible","/presupuestos/presentacion-proyecto","/privado/finanzas","/privado/finanzas/acceso","/privado/finanzas/documentos","/privado/finanzas/documentos/:hash","/privado/finanzas/guardar","/proyectos","/proyectos/detalle","/proyectos/fotos","/proyectos/fotos/recuperar","/proyectos/guardar"];
for(const [j,path] of routes.entries())for(const reason of ['revoked','reset','inactive']){
 const n=j+53;
 test(n+' '+path+' '+reason,async()=>{
 const reads=[],uid='fiction',db={ref:p=>({get:async()=>{
 reads.push(p);
 const state={'sv_access_resets/fiction':reason==='reset'?{required:true}:null,'sv_chat_roles/fiction':{activo:false,rol:'admin'},'sv_chat_roles/fiction/activo':false,'sv_permisos/admin':{}};
 a.ok(Object.hasOwn(state,p));return {val:()=>state[p]};
 }})};
 let calls=0,checked;
 const auth=require('../cotizador/user-access').createBusinessAuth({verifyIdToken:async(t,r)=>{calls++;checked=[t,r];a.equal(t,'fiction');a.equal(r,true);if(reason==='revoked')throw Error('revoked');return {uid}}},db);
 const opts={auth,db,enabled:true,ownerUid:uid};
 const req={url:path,method:[56,57,59,61,62,63].includes(n)?'GET':'POST',headers:{authorization:'Bearer fiction'}};
 const run=()=>n<55?require('../cotizador/labor-write-gateway').createLaborWriteGateway(opts).authorize(req):
 n===55?require('../cotizador/budget-presentation-trial').create(opts).handle(req,{budgetKey:'fixture',exchangeRate:100,exchangeLabel:'fixture',includeImages:false}):
 n<=60?require('../cotizador/private-finance').createPrivateFinance(opts).authorize(req):
 require('../cotizador/projects').createProjects(opts).authorize(req,path);
 await a.rejects(run(),{statusCode:reason==='inactive'?403:401});
 a.equal(calls,1);a.deepEqual(checked,[uid,true]);
 a.deepEqual(reads,reason==='revoked'?[]:reason==='reset'?['sv_access_resets/fiction']:n===55?['sv_access_resets/fiction','sv_chat_roles/fiction','sv_permisos/admin','sv_access_resets/fiction']:['sv_access_resets/fiction','sv_chat_roles/fiction'+(n>=56&&n<=60?'/activo':'')]);
 });
}
