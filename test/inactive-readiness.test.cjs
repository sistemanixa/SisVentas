const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('inactive invalidation starts no deadline, actual pending reads and explicit failures still report',()=>{
 let clock=1;const window={navigator:{onLine:true},addEventListener(){},setTimeout(){return 1},clearTimeout(){}};
 const document={addEventListener(){},dispatchEvent(){},getElementById(){return null}};
 vm.runInNewContext(fs.readFileSync('js/core/data-readiness.js','utf8'),{window,document,URL,requestAnimationFrame(fn){fn()},CustomEvent:class{},Date:{now:()=>clock}});
 const api=window.SVDataReadiness;api.invalidate(['ventas','pagos']);clock+=60000;api.render();
 assert.equal(api.status(['ventas','pagos']).errors.length,0);
 const token=api.beginSource('ventas');clock+=15001;api.render();
 assert.equal(api.status(['ventas']).errors.length,1);assert.equal(api.status(['pagos']).errors.length,0);
 token.ready();api.beginSource('pagos').error('Conexión interrumpida');assert.equal(api.status(['pagos']).errors.length,1);
});
