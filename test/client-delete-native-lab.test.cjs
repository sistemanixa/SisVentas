'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {state,prepare}=require('./helpers/client-delete-native-lab.cjs');
function dir(t){
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'demo-native-client-'));
 t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;
}
test('lote exacto, respaldo y conservación de tercero',t=>{
 const before=state(),plan=prepare(before,dir(t),'demo-ot-fields-ui');
 a.equal(Object.keys(plan.patch).length,7);
 a.deepEqual(JSON.parse(fs.readFileSync(plan.file)).source,before);
 a.deepEqual(plan.after.sisventas.credencialesPorCliente.otro,before.sisventas.credencialesPorCliente.otro);
 a.equal(plan.after.sisventas.clientes.principal,undefined);
 a.equal(plan.after.sisventas.clientes.segunda,undefined);
});
for(const path of ['credenciales','credencialesPorCliente'])test('rechaza titular ajeno '+path,t=>{
 const before=state(),d=dir(t);
 if(path==='credenciales')before.sisventas.credenciales['102'].demoB.owner='principal';
 else before.sisventas.credencialesPorCliente.principal.demoA.owner='segunda';
 a.throws(()=>prepare(before,d,'demo-ot-fields-ui'));
 a.deepEqual(fs.readdirSync(d),[]);
});
