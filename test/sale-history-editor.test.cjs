const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const script=fs.readFileSync(require.resolve('../js/modules/sale-history.v1.js'),'utf8');
const a={fbKey:'sale',id:'DEMO',total:95,descuentoGeneral:5,conIva:false,items:[{pid:'p',cod:'P',desc:'<Demo>',qty:1,punit:100,disc:0,costoUnitarioCompra:60}]};
const b={...a,total:150,descuentoGeneral:0,items:[{...a.items[0],punit:200,disc:25}]};
const c={...b,total:350,items:[...b.items,{pid:'q',cod:'Q',desc:'Otro',qty:2,punit:100}]};
function setup(){
 const ctx={puedeEditarVentaPermiso:()=>true};vm.runInNewContext(functionSource('ordenarItemsComerciales')+'\n'+script,ctx);
 return ctx.SVSaleHistory;
}
const entry=(api,x,y,fecha)=>({fecha,usuario:'Demo',accion:'Venta editada',saleDelta:api.diff(x,y)});
test('reconstruye diferencias y conserva el original vigente sin costos duplicados',()=>{
 const h=setup(),d=h.diff(a,b);
 assert.equal(d.from,95);assert.equal(d.to,150);assert.equal(d.changes[0].before.punit,100);
 assert.equal(JSON.stringify(d).includes('costoUnitarioCompra'),false);assert.equal(h.diff(a,a),null);
 assert.equal(h.diff(b,c).changes[0].add.cod,'Q');assert.equal(h.diff(c,b).changes[0].remove.cod,'Q');
});
test('restaurar desde detalle abre el editor real con la versión elegida y la base vigente',async()=>{
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_TEST_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
 const page=await browser.newPage({viewport:{width:390,height:850}});await page.route('**/*',r=>r.abort());
 await page.setContent('<main></main>');
 await page.addScriptTag({content:[functionSource('ordenarItemsComerciales'),functionSource('abrirEditorVenta'),script].join('\n')});
 const api=setup(),v={...c,totalPagado:11,audit:[entry(api,a,b,'2026-01-01T10:00:00Z'),entry(api,b,c,'2026-01-02T10:00:00Z')]};
 await page.evaluate(v=>{
 Object.assign(window,{ventasList:[v],_ventaDetalleActual:v,escapeHTML:s=>s.replaceAll('<','&lt;'),puedeEditarVentaPermiso:()=>true,ventaEstaAnulada:()=>false,svCapturarContextoOperacion:()=>()=>true,svNavegarDirecto:(_,go)=>go(),notify:m=>window.notice=m,cargarRegistroVentaEnEditor:sale=>window.editor=sale});
 const box=document.querySelector('main');box.innerHTML=SVSaleHistory.html(v);SVSaleHistory.bind(v,box,'');
 },v);
 await page.locator('summary').first().click({timeout:2500});
 const cards=page.locator('details details');
 await cards.nth(1).locator('summary').click({timeout:2500});
 assert.equal(await page.locator('demo').count(),0);
 await cards.nth(1).locator('button').click({timeout:2500});
 const {editor,base}=await page.evaluate(()=>({editor:window.editor,base:window._ventaEditandoOriginal}));
 assert.deepEqual(base,JSON.parse(JSON.stringify(v)));assert.equal(editor.total,95);assert.equal(editor.totalPagado,11);assert.equal(editor.items.length,1);assert.equal(editor.items[0].punit,100);assert.equal(editor.descuentoGeneral,5);
 await page.evaluate(()=>{window.editor=null;window.ventasList=[{...window.ventasList[0],total:351}]});
 await cards.nth(1).locator('button').click({timeout:2500});assert.equal(await page.evaluate(()=>window.editor),null);
 }finally{await browser.close()}
});
