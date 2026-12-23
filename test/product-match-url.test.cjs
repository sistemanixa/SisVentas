const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('vm'),fs=require('fs');
const src=fs.readFileSync('js/modules/product-url-import.js','utf8'),app=fs.readFileSync(fs.readFileSync('index.html','utf8').match(/js\/app\.v[\d.]+\.js/)[0],'utf8').replaceAll('\r','');
const sites=['free-electron.com.ar','biosegur.com.ar','tecnoprices.com','mercadolibre.com.ar','clientes.ciardi.com.ar','flytec.com.py','nissei.com','comprasparaguai.com.br'];
function setup(){
 const input={value:''},select={value:''},c={URL,document:{getElementById:id=>id==='pf-cod-web'?input:id==='pf-importar-proveedor'?select:null},proveedoresData:sites.map(web=>({web,nombre:web,fbKey:web})),prodProveedoresActuales:[{}],notify(){},renderTablaProveedoresProducto(){},completarReferenciaProveedorProducto:x=>x,calcMargen(){},recalcularCompraDesdeProveedores(){}};
 c.window=c;vm.createContext(c);vm.runInContext(src,c);vm.runInContext(app.slice(app.indexOf('function actualizarProveedorProducto('),app.indexOf('function sincronizarUrlGeneralProveedorProducto(')),c);return {input,select,c};
}
for(const [id,h] of [...sites.map((s,i)=>[i,s]),[3,'articulo.mercadolibre.com.ar'],[3,'meli.la'],[4,'www.ciardi.com.ar'],[7,'mobile.comprasparaguay.com.ar']])test('Ficha y tabla '+h,()=>{
 const {input,select,c}=setup(),link='https://'+h+'/producto/1';input.value=link;c.sugerirProveedorFicha(false);assert.equal(select.value,sites[id]);input.value='';c.actualizarProveedorProducto(0,'url',link);assert.equal(c.prodProveedoresActuales[0].proveedorKey,sites[id]);assert.equal(select.value,sites[id]);
});
test('no adivina ante duplicados, dominios ajenos o inactivos',()=>{
 const {c}=setup();c.proveedoresData.push({...c.proveedoresData[0],fbKey:'x'});c.proveedoresData[1].activo=false;
 for(const h of [sites[0],sites[1],'no'+sites[2],sites[3]+'.example.org'])assert.equal(c.proveedorProductoPorUrl('https://'+h+'/producto'),null);
});
