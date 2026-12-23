'use strict';
// Offline only. Generate a separate candidate, never overwrite a rules file.
const fs=require('node:fs');
function build(input){
 const doc=JSON.parse(input),r=doc.rules;
 if(r.sv_product_ean||r['.write']||r['.read']||Object.keys(r).some(k=>k.startsWith('$')))throw Error('Revisar permisos de raíz');
 const actor="root.child('sv_chat_roles').child(auth.uid)",role=actor+".child('rol').val()",p="root.child('sv_permisos').child("+role+")",reset="root.child('sv_access_resets').child(auth.uid)";
 const access=["auth!=null",actor+".child('activo').val()===true","("+role+"==='admin'||"+role+"==='administrativo')",
 "auth.token.svPasswordChangeRequired!==true",reset+".child('required').val()!==true","(!"+reset+".child('version').exists()||auth.token.svAccessVersion==="+reset+".child('version').val())",
 p+".child('indiceVersion').val()===2",...['stockoficina','productos'].map(m=>p+".child('indiceModulos/"+m+"').val()===true"),
 ...['ajustar','lector'].map(m=>p+".child('acciones/stock/"+m+"').val()!==false"),
 "$ean.matches(/^([0-9]{8}|[0-9]{13})$/)"].join('&&');
 const paused="root.child('sv_labor_config/sdkAdmissionPaused')";
 // Compact only static, contiguous path segments of existing RTDB expressions.
 const compact=JSON.stringify(doc).replace(/\.child\('([a-zA-Z_]+)'\)\.child\('([a-zA-Z_]+)'\)/g,".child('$1/$2')");
 const out=JSON.parse(compact);
 out.rules.sv_product_ean={$ean:{'.read':access,'.write':access+"&&(!"+paused+".exists()||"+paused+".val()===false)&&!data.exists()&&newData.isString()&&newData.val().matches(/^[a-zA-Z0-9_-]{1,120}$/)&&root.child('sisventas/productos').child(newData.val()).exists()&&root.child('sisventas/productos').child(newData.val()).child('eliminado').val()!==true"}};
 const json=JSON.stringify(out);
 if(Buffer.byteLength(json)>10485760)throw Error('Excede el límite');
 return json;
}
module.exports=build;
if(require.main===module)fs.writeFileSync(process.argv[3],build(fs.readFileSync(process.argv[2],'utf8')),{flag:'wx'});
