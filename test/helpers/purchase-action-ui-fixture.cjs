'use strict';
const vm=require('node:vm'),Policy=require('../../js/core/purchase-action-policy.v1.js');
function configure(window,profile){
 window.SVPurchaseActionPolicy=Policy;
 if(profile!==undefined){
  window.currentRole='administrativo';
  window.PERMISOS_ROLES={administrativo:structuredClone(profile)};
  return window;
 }
 window.currentRole??='admin';window.PERMISOS_ROLES??={};window.PERMISOS_ROLES[window.currentRole]??={indiceRevision:1};Object.assign(window.PERMISOS_ROLES[window.currentRole],{indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true},bloqueados:[],acciones:{ventas:{corregirCosto:true}}});return window;}
function install(context,source,profile){configure(context.window,profile);const start=source.indexOf('  function purchaseActionAllowed('),end=source.indexOf('  async function commercialRun(',start);if(start<0||end<start)throw Error('Actual purchase action guards missing');vm.runInContext(source.slice(start,end),context);}
module.exports={configure,install};
