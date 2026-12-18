'use strict';
const fs=require('node:fs'),path=require('node:path');
const registry=require('../js/core/v4/operation-registry'),permissions=require('../js/core/permission-index');
const root=path.resolve(__dirname,'..'),cache=new Map();
function read(file){
 if(!cache.has(file))cache.set(file,fs.readFileSync(path.join(root,file),'utf8').split(/\r?\n/));
 return cache.get(file);
}
function locate(op,name){
 if(!name)return '—';
 const declaration=new RegExp('(?:function\\s+|\\b(?:const|var|let)\\s+|window\\.)'+name+'\\s*[(=]|(?:^|[,{])\\s*(?:async\\s+)?'+name+'\\s*\\([^)]*\\)\\s*\\{');
 const matches=[];
 for(const file of op.sources){
  const arrow=new RegExp('\\b'+name+'\\s*:\\s*(?:async\\s+)?(?:\\w+|\\([^)]*\\))\\s*=>');
  const n=read(file).findIndex(line=>line.includes(name)&&(declaration.test(line)||arrow.test(line)));
  if(n>=0)matches.push('['+name+'](../'+file+'#L'+(n+1)+')');
 }
 if(matches.length)return matches.join(' · ');
 throw Error('Sin declaración de '+name+' en '+op.id);
}
function build(){
 const rows=registry.list(),modules=[...new Set([...permissions.modules,...rows.map(o=>o.module)])].sort();
 const out=['# Registro de operaciones de SisVentas v4','','Versión de desarrollo v4.0.0. Generado con `node scripts/v4-operation-map.cjs`. La tabla deriva del único registro UMD.','',
 'El lector indica el punto de consulta, preparación o presentación. El escritor indica la función de entrada que solicita un cambio. Las referencias apuntan a declaraciones y no demuestran ejecución ni autorización. Las dependencias son dominios, servicios o puertos relevantes. No forman una lista de permisos.','',
 'Local describe la presentación con datos en memoria. Firebase y server identifican el canal observado o previsto para un adaptador pendiente. External conserva la integración externa. Mixed incluye rutas alternativas y flujos cuyo canal final falta resolver. Un guion indica que no se catalogó ese extremo.','',
 'Mapped identifica una ruta localizada. Pending requiere verificar el enlace, el transporte o la recuperación. Ningún estado habilita escrituras. Mantener operaciones privilegiadas y proveedores externos en sus servicios. El motor resuelve los enlaces explícitamente y conserva la confirmación de cada operación.','',
 'La [revisión por operación](V4_OPERATION_REVIEWS.md) distingue la vía observada del canal previsto para los casos pendientes. Consultá allí las condiciones de uso y el equipo responsable antes de decidir una activación.','',
 '## Cobertura','','Se relevaron '+rows.length+' entradas en '+modules.length+' grupos, incluidos los '+permissions.modules.length+' módulos de permisos y sesión. El conteo mide entradas inventariadas. La cobertura funcional completa sigue pendiente.','',
 '|Módulo|Entradas|Con escritor|Pendientes|','|---|---:|---:|---:|'];
 for(const m of modules){
  const ops=registry.list(m);
  if(!ops.length)throw Error('Falta módulo '+m);
  out.push('|'+[m,ops.length,ops.filter(o=>o.writer).length,ops.filter(o=>o.status==='pending').map(o=>o.id.split('.')[1]).join(', ')||'—'].join('|')+'|');
 }
 out.push('','## Dependencias por módulo','','Los nombres de las acciones coinciden con el registro. Las columnas muestran el transporte identificado en el código. Una ruta mixta puede usar el servidor según el caso. La clasificación por sí sola no demuestra tráfico real. Las acciones locales pueden usar datos cargados antes.','','|Módulo|Servidor propio|Mixto o pendiente de distinguir|Servicio externo|Firebase|Local|','|---|---|---|---|---|---|');
 const channels=['server','mixed','external','firebase','local'];
 for(const m of modules){
  const ops=registry.list(m);
  const cells=channels.map(t=>ops.filter(o=>o.transport===t).map(o=>o.id.split('.')[1]).sort().join(', ')||'—');
  out.push('|'+[m,...cells].join('|')+'|');
 }
 out.push('|**Total**|'+channels.map(t=>rows.filter(o=>o.transport===t).length).join('|')+'|');
 out.push('','## Operaciones','','|ID|Lector o vista|Escritor|Canal|Dependencias|Estado|','|---|---|---|---|---|---|');
 for(const o of [...rows].sort((a,b)=>a.id<b.id?-1:1)){
  o.sources.forEach(read);
  out.push('|'+[o.id,locate(o,o.reader),locate(o,o.writer),o.transport,o.dependencies.join(', '),o.status].join('|')+'|');
 }
 out.push('','## Integración pendiente','',
 '- Registrar controles y modales de la matriz de QA que todavía no tengan ID. Procesos y tareas sólo tienen evidencia de dominio. La agrupación de Oficina en productos no concede el permiso stockoficina, ausente del índice de módulos. El recuento y el filtro de Oficina aún requieren revisión del esquema de reservas heredado.',
 '- Vincular el motor a SVGuardedWrites.save y conditionalUpdate cuando el contrato de cada acción lo admita. No deducir permiso, idempotencia, transporte ni reintento de un nombre de función.',
 '- Verificar OT con entrega por SKU, archivo sin reintegro, devolución física única, cierre y documentos. En OC y Exterior verificar concurrencia, cobertura, proyecciones y recuperación del mismo ID. En Reclamos faltan lecturas inversas, venta y OT derivadas, cobros y cascadas.',
 '- Mantener la sesión, los roles y los proveedores fuera del registro. Invalidar enlaces ante cambios de identidad o base. Revisar integración fiscal, distribución, IA, nómina, comunicaciones y funciones privilegiadas con sus responsables.',
 '','## Puntos de acceso a revisar','',
 'Recuento estático por archivo del app declarado en HTML y de js/core y js/modules. Incluye código opcional. Una coincidencia puede ser una llamada auxiliar o una declaración. No atribuye una acción a un módulo por proximidad ni detecta alias dinámicos. Los archivos sin referencia en el registro requieren clasificación.','',
 '|Archivo|Lecturas SDK|Escrituras SDK|Guard|Fetch|Fuente en registro|','|---|---:|---:|---:|---:|---|');
 const files=[read('index.html').join('\n').match(/js\/app\.v[\d.]+\.js/)[0]];
 for(const dir of ['js/core','js/modules'])for(const f of fs.readdirSync(path.join(root,dir),{recursive:true}))if(f.endsWith('.js'))files.push(dir+'/'+f.replaceAll('\\','/'));
 const linked=new Set(rows.flatMap(o=>o.sources));
 for(const file of files.sort()){
  const s=read(file).join('\n');
  const counts=[/\bfb(?:Get|OnValue)\s*\(/g,/\bfb(?:Set|Update|Remove|Push|RunTransaction)\s*\(/g,/\bSVGuardedWrites\.(?:save|conditionalUpdate)\s*\(/g,/\bfetch\s*\(/g].map(re=>(s.match(re)||[]).length);
  if(counts.some(Boolean))out.push('|'+[file,...counts,linked.has(file)?'sí':'revisar'].join('|')+'|');
 }
 return out.join('\n')+'\n';
}
if(require.main===module)fs.writeFileSync(path.join(root,'docs/V4_OPERATION_MAP.md'),build());
module.exports={build,locate};
