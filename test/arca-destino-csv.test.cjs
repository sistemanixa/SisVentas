const test=require('node:test'),assert=require('node:assert/strict'),{create}=require('./helpers/arca-period-fixture.cjs');
const csv=side=>'\uFEFF"Fecha de Emisión";"Tipo de Comprobante";"Punto de Venta";"Número Desde";"Nro. Doc. Emisor";"Nro. Doc. Receptor";"Denominación '+side+'";"Imp. Total"\r\n2026-12-01;1;1;99;123;456;"Ejemplo";121,00\r\n';
for(const [side,good,bad] of [['Emisor','cf','fv'],['Receptor','fv','cf']])test('ARCA '+side+' protege selección, arrastre y lectura directa',()=>{
 const {ctx}=create(),writes=[],errors=[];
 ctx.FileReader=class{readAsText(text){this.onload({target:{result:text}})}};
 ctx.notify=m=>errors.push(m);
 for(const id of ['cf','fv'])ctx[id+'SubirAFirebase']=rows=>writes.push([id,rows.length]);
 ctx[bad+'CargarCSV']({files:[csv(side)]});ctx[bad+'ProcesarArchivo'](csv(side));
 assert.throws(()=>ctx[bad+'ParsearCSV'](csv(side)),/corresponde/);
 assert.equal(errors.length,2);assert.equal(writes.length,0);
 ctx[good+'CargarCSV']({files:[csv(side)]});ctx[good+'ProcesarArchivo'](csv(side));assert.deepEqual(writes,[[good,1],[good,1]]);
});
test('dos documentos sin denominación no alcanzan para clasificar',()=>{
 const {ctx}=create();for(const parse of [ctx.fvParsearCSV,ctx.cfParsearCSV])assert.throws(()=>parse(csv('Otro')),/determinar/);
});
