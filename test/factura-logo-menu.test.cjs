const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(fs.readFileSync('index.html','utf8').match(/js\/app\.v[\d.]+js/)[0],'utf8');
const start=code.indexOf('  var esFactura = !!facturaVenta.cae;',code.indexOf('function imprimirVentaActual('));
const src=['logoActualUrl','logoFallbackUrl','logoImpresionActualUrl'].map(n=>{
 const i=code.indexOf('function '+n+'(');return code.slice(i,code.indexOf('\n}',i)+2)
}).join('\n')+'\n'+code.slice(start,code.indexOf('</div>',code.indexOf('class="empresa-logo',start))+8)+'\nlogoHTML';
function render(same,custom){
 return vm.runInNewContext(src,{window:{logoImpresionUsarEmpresa:same,logoImpresionUrl:custom,logoEmpresaUrl:'menu.png'},facturaVenta:{cae:'TEST'},empresa:{nombre:'Nixa'},escapeHTML:String});
}
test('Factura con logo del menú y contraste para papel blanco',()=>assert.match(render(true,''),/menu.png.*logo-menu-fiscal/));
test('Logo personalizado vacío recupera el del menú',()=>assert.match(render(false,''),/menu.png.*logo-menu-fiscal/));
test('Respeta el logo elegido para impresión',()=>assert.match(render(false,'otro.png'),/otro.png.*class="empresa-logo"/));
