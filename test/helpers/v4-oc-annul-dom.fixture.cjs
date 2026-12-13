'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createDocument}=require('./exterior-tabs-dom.cjs'),Policy=require('../../js/core/purchase-action-policy.v1'),Digest=require('../../cotizador/sale-financial-dependencies-model');
const source=fs.readFileSync(require.resolve('../../js/modules/purchase-orders.js'),'utf8');
function fn(name){const start=source.search(new RegExp('^  (?:async )?function '+name+'\\(','m')),ends=/^  }/gm;assert.ok(start>=0,name);ends.lastIndex=start;for(let m;m=ends.exec(source);){const text=source.slice(start,m.index+3);try{new vm.Script(text);return text;}catch{}}throw Error(name);}
function createUI(backend){
 const document=createDocument(),notes=[],order={...structuredClone(backend.tree.sisventas.ordenes.order),fbKey:'order'};
 const c={document,state:{activeOrder:order,orders:[order],epoch:1},currentUserUid:'actor',currentRole:'administrativo',fbAuth:{currentUser:{uid:'actor'}},fbDB:{},PERMISOS_ROLES:{administrativo:structuredClone(backend.tree.sv_permisos.administrativo)},commercialSnapshots:new Map([['sisventas/ordenes/order',{value:structuredClone(backend.tree.sisventas.ordenes.order),expectedHash:Digest.sourceDigest(backend.tree.sisventas.ordenes.order)}]]),PATH_ORDERS:'sisventas/ordenes',structuredClone,SVCommercialMoney:require('../../js/core/commercial-money.v1'),SVInventoryBalance:require('../../js/core/inventory-balance.v1'),SVPurchaseActionPolicy:Policy,notify:m=>notes.push(m),commercialRun:()=>assert.fail('No legacy writer'),orderDetailOrigin:null,orderDetailHistory:false,setTimeout(){},closes:0,closeOrderDetail(){c.closes++;}};
 c.window=c;vm.createContext(c);
 for(const name of ['purchaseActionAllowed','purchaseActionError','requirePurchaseAction','captureReadContext','sameReadContext','esc','attr','ensureModal','cancellationAvailable','installCancellation','uninstallCancellation','closeCancellationDeclaration','cancellationCurrent','cancellationResult','verifyOrderCancellation','collectCancellationDeclaration','submitCancellationDeclaration','openCancellationDeclaration','cancelReceivedOrder'])vm.runInContext(fn(name),c);
 vm.runInContext('var cancellationPort=null,cancellationContext=null,cancellationDialog=null;',c);
 const opener=document.createElement('button');document.body.append(opener);opener.focus();c.installCancellation(backend.createSession());
 async function open(){await c.cancelReceivedOrder();return c.cancellationDialog;}
 function fill(v,{reason='Ingreso incorrecto declarado expresamente',kind='incorrect-entry'}={}){const b=v.body;b.querySelector('[data-annul-kind]').value=kind;b.querySelector('[data-annul-reason]').value=reason;for(const el of b.querySelectorAll('[data-annul-receipt]'))el.checked=true;for(const el of b.querySelectorAll('[data-annul-quantity]')){el.value=String(order.items[Number(el.dataset.annulQuantity)].cantidadRecibida).replace('.',',');el.fire('input');}b.querySelector('[data-annul-custody]').checked=true;b.querySelector('[data-annul-prior]').checked=true;}
 return {c,document,notes,order,opener,open,fill};
}
module.exports={createUI};
