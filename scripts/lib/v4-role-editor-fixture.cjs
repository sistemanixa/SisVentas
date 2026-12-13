'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
// Ejecuta el editor REAL hasta obtener su propuesta; nunca confirma una transacción.
async function normalizeWithEditor(sourceRoot,original,checkboxes){const {readActiveApp}=require(path.join(sourceRoot,'test/helpers/active-app.js')),source=readActiveApp().source;
 const start=source.indexOf('function guardarPermisosRoles()'),end=source.indexOf('async function restaurarPermisosDefault()',start);if(start<0||end<=start)throw Error('No se encontró editor real');
 const loaded=structuredClone(original),before=JSON.stringify(original);let proposal,calls=0;
 const ctx={structuredClone,_svRolesGuardando:false,_svRolesListos:true,_svRolesLoadedRaw:loaded,PERMISOS_ROLES:structuredClone(original),PERMISOS_VERSION_ACTUAL:original._version??1,currentRole:'admin',currentUserUid:'u',esModuloNuevoSinRegistro:()=>false,document:{querySelectorAll:()=>checkboxes},notify(){},_svRolesFingerprint:JSON.stringify,
 svTransaccionConEstadoActual:async(_ref,transform,current)=>{calls++;if(!current())throw Error('Contexto ficticio retirado');proposal=transform(structuredClone(loaded));return {committed:false};}};
 ctx.window=ctx;ctx.fbDB={fixture:true};ctx.fbAuth={currentUser:{uid:'u'}};ctx.fbRef=(_db,p)=>p;ctx.svRutaPermisos=()=> 'sv_permisos';ctx.fbRunTransaction=()=>{throw Error('Prohibido persistir Roles en este test');};ctx.SVPermissionIndex=require(path.join(sourceRoot,'js/core/permission-index.js'));
 vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);await ctx.guardarPermisosRoles();if(calls!==1||!proposal)throw Error('El editor no produjo una propuesta');if(JSON.stringify(original)!==before)throw Error('Se mutaron permisos de entrada');return structuredClone(proposal);}
module.exports={normalizeWithEditor};
