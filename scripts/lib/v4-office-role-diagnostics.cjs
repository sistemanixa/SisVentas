'use strict';
const path=require('node:path'),{normalizeWithEditor}=require('./v4-role-editor-fixture.cjs');
// Aporte al informe de cobertura: no cambia el rol del navegador ni la base del fixture.
async function diagnose({sourceRoot,roles,read}){const Office=require(path.join(sourceRoot,'cotizador/office-stock')),identity={uid:'u',claims:{uid:'u'}},before=JSON.stringify(roles),results=[];
 const checks=checked=>[{dataset:{rol:'admin',mod:'productos'},checked:true},{dataset:{rol:'admin',mod:'stockoficina'},checked}];
 const variants=[['stored-fixture',roles],['editor-checked',await normalizeWithEditor(sourceRoot,roles,checks(true))],['editor-unchecked',await normalizeWithEditor(sourceRoot,roles,checks(false))]];
 for(const [name,cfg]of variants){const api=Office.create({enabled:true,guard:{},store:{read:p=>p==='sv_permisos/admin'?Promise.resolve(structuredClone(cfg.admin)):read(p)},authorize:async()=>identity});try{const output=await api.list(identity,{});results.push({name,status:200,rows:output.rows.length,stockModule:cfg.admin.indiceModulos?.stockoficina??null,revision:cfg.admin.indiceRevision});}catch(e){results.push({name,status:e.statusCode||500,message:e.message,stockModule:cfg.admin.indiceModulos?.stockoficina??null,revision:cfg.admin.indiceRevision});}}
 if(JSON.stringify(roles)!==before)throw Error('El diagnóstico mutó Roles');return {scope:'genuine editor proposal + service read; no Roles commit; browser unchanged',results};}
module.exports={diagnose};
