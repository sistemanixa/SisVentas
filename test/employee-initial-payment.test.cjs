const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
test('Primer pago, mes siguiente y edición sin doble descuento',async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
 for(const width of [390,1280]){
 const p=await b.newPage({viewport:{width,height:850}});p.setDefaultTimeout(3500);
 await p.setContent('<!doctype html><body></body>');
 await p.evaluate(()=>{
  const cuenta={};
  Object.assign(window,{currentUserUid:'u',fbDB:{},svCapturarContextoOperacion:()=>()=>true,
   esAdmin:()=>true,tienePermiso:()=>true,empData:{e:{nombre:'Prueba',fbKey:'e'}},escapeHTML:String,
   fbGet:async()=>({val:()=>cuenta}),fbRef:(_,x)=>x,fbPush:()=>({key:'p'}),confirm:()=>true,
   _habMesActualLocal:()=>'2026-12',cuenta,SVLaborWrites:{canonical:JSON.stringify,atomic:async op=>{
    cuenta.p=Object.values(op.build({[op.paths[0]]:cuenta,[op.paths[1]]:{nombre:'Prueba'}}))[0];return {committed:true};
   }}});
 });
 await p.addScriptTag({path:require.resolve('../js/modules/employee-purchases.js')});
 await p.evaluate(()=>SVComprasPersonal.abrir());
 await p.locator('[data-options] button').click();
 const field=k=>p.locator('input[name="'+k+'"]');
 assert.equal(await field('inicio').inputValue(),'2027-01');
 for(const [k,v] of Object.entries({producto:'Moto',precio:'4875575',entrega:'1300000',cuotas:'11',inicio:'2027-02'}))await field(k).fill(v);
 assert.match(await p.locator('[data-saldo]').innerText(),/3.575.575,00.*325.052,27/);
 assert.ok(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth));
 await p.locator('form .btn-primary').click();
 await p.locator('[data-edit]').click();
 assert.equal(await field('entrega').inputValue(),'1300000.00');
 assert.equal(await field('inicio').inputValue(),'2027-02');
 assert.equal(await p.evaluate(()=>SVComprasPersonal.planes(cuenta)[0].saldo),357557500);
 await p.close();
 }
 }finally{await b.close()}
});
