'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const registry=require('../js/core/v4/operation-registry'),permissions=require('../js/core/permission-index');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n');
test('índice completo por módulo sin alterar permisos ni crear otra sesión',()=>{
 const modules=new Set(registry.list().map(o=>o.module));
 assert.deepEqual(modules,new Set([...permissions.modules,'sesion']));
 for(const module of modules)for(const op of registry.list(module)){
  assert.equal(op.module,module);assert.equal(registry.requireOperation(op.id),op);
 }
 assert.equal(registry.list().length,new Set(registry.list().map(x=>x.id)).size);
});
test('las búsquedas no resuelven nombres heredados ni aproximaciones',()=>{
 for(const id of ['constructor','__proto__','toString','venta','venta.guardar ',null,{},undefined]){
  assert.equal(registry.get(id),null);assert.throws(()=>registry.requireOperation(id),RangeError);
 }
 assert.deepEqual(registry.list('nada'),[]);
});
test('inmutable y sin compartir datos con la contribución original',()=>{
 const sample=structuredClone(registry.get('ordenes.receipt')),copy=registry.create([sample]);
 sample.dependencies.length=0;sample.sources.length=0;sample.writer='otro';
 assert.deepEqual(copy.list(),[registry.get('ordenes.receipt')]);
 assert.throws(()=>copy.list().pop(),TypeError);
 assert.throws(()=>copy.list('ordenes')[0].sources.push('x'),TypeError);
 assert.throws(()=>copy.list()[0].writer='otro',TypeError);
});
test('rechaza colisiones y descriptores ambiguos',()=>{
 const op=registry.get('soporte.note');
 assert.throws(()=>registry.create([op,op]),/duplicada/);
 for(const fields of [{id:'a.b.c'},{id:'soporte.-x'},{module:'otro'},{transport:'automatic'},{sources:[]},
  {status:'enabled'},{writer:()=>true},{reader:null,writer:null,status:'mapped'},{dependencies:['a','a']}]){
   assert.throws(()=>registry.create([{...op,...fields}]),TypeError);
 }
});
test('el navegador obtiene los mismos datos sin red, DOM ni código dinámico',()=>{
 const context=vm.createContext({fetch:assert.fail,fbGet:assert.fail,fbUpdate:assert.fail},{codeGeneration:{strings:false,wasm:false}});
 vm.runInContext(read('js/core/v4/operation-registry.js'),context);
 assert.deepEqual(JSON.parse(JSON.stringify(context.SVOperationRegistryV4.list())),registry.list());
 assert.equal(context.SVOperationRegistryV4.execute,undefined);
});
test('mantiene servicios privilegiados y proveedores externos diferenciados',()=>{
 for(const id of ['cobranzas.registrar','cobranzas.anular','gastos.crear-administrativo','distribuidora.emitir-comprobante','usuarios.administrar-acceso','proyectos.modificar'])
  assert.equal(registry.requireOperation(id).transport,'server');
 for(const id of ['facturas.emitir','facturas.probar-arca'])assert.equal(registry.requireOperation(id).transport,'external');
 assert.equal(registry.get('facturas.probar-tfapp'),null);
 assert.throws(()=>registry.requireOperation('facturas.probar-tfapp'),RangeError);
 assert.equal(registry.requireOperation('facturas.probar-arca').writer,'svConexionEmisor');
});
test('el registro no convierte planes incompletos en comandos activos',()=>{
 for(const id of ['procesos.consultar','tareas.consultar','balancecompra.cancelar-preparacion']){
  const op=registry.requireOperation(id);assert.equal(op.writer,null);assert.equal(op.status,'pending');
 }
 assert.ok(registry.requireOperation('soporte.close-unresolved').dependencies.includes('compareWithCoverage'));
 assert.ok(registry.requireOperation('ordenes.receipt').dependencies.includes('compareAndUpdate'));
 for(const kind of ['delivery','custody','return'])assert.equal(registry.requireOperation('ordentrabajo.'+kind).writer,'save');
 assert.equal(registry.requireOperation('ordentrabajo.close').transport,'server');
});
test('todas las declaraciones existen y el mapa reproduce la base',()=>{
 const {build}=require('../scripts/v4-operation-map.cjs');
 const actual=build(),expected=read('docs/V4_OPERATION_MAP.md');
 const table=s=>s.split('## Operaciones')[1].split('## Integración pendiente')[0].replace(/#L[0-9]+/g,'');
 assert.ok(table(actual)===table(expected),'Regenerar el mapa si cambian contratos o archivos de origen');
});

test('el mapa conserva las dos vías de recepción sin depender del orden de fuentes',()=>{
 const {locate}=require('../scripts/v4-operation-map.cjs'),op=registry.get('ordenes.receipt');
 for(const name of [op.reader,op.writer])for(const sources of [op.sources,[...op.sources].reverse()]){
  const links=locate({...op,sources},name);
  for(const file of [op.sources[0],op.sources[2]])assert.ok(links.includes('../'+file+'#L'));
 }
});

test('la eliminación de Clientes declara vínculos y control de recuperación sin ampliar la consulta',()=>{
 const op=registry.requireOperation('clientes.eliminar');
 for(const domain of ['clientes','ventas','presupuestos','pagos','ordenes_trabajo','relaciones','cuentas','paginas','comprobante'])assert.ok(op.dependencies.includes(domain),domain);
 assert.equal(op.status,'pending');
 assert.deepEqual(registry.requireOperation('clientes.consultar').dependencies,['clientes']);
});
