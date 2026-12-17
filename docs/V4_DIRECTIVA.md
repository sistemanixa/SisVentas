# Directiva de arquitectura de SisVentas V4

[Retiro de código y criterio de cierre obligatorio para las ocho fases](V4_LIMPIEZA.md)

[Volver al plan y a las mediciones](V4_ARQUITECTURA_OBJETIVO.md)

Quiero incorporar una directiva general de arquitectura al
desarrollo actual de SisVentas V4.

Esta instrucción complementa y amplía el plan que estamos
ejecutando. Conservar todo el trabajo realizado, los avances,
las pruebas y las decisiones comerciales ya acordadas.

No comenzar otra versión desde cero.

Trabajar sobre el estado vigente de codex/v4, respetando
los cambios locales existentes.

Mantener V3.24.3 de producción completamente independiente.
No publicar, modificar producción ni utilizar datos comerciales
reales. Continuar trabajando en local con datos ficticios.

## 1. OBJETIVO GENERAL

Quiero convertir SisVentas V4 en un sistema profesional,
robusto, rápido, simple de utilizar, fácil de mantener,
escalable y con la menor dependencia razonable del
servidor propio.

SisVentas comenzó como un sistema pequeño y fue creciendo
mediante funcionalidades, modificaciones, soluciones
puntuales y parches sucesivos.

Durante ese crecimiento se incorporaron mecanismos que
posiblemente hoy resulten innecesarios, redundantes o
demasiado complejos para las necesidades reales del negocio.

Quiero aprovechar V4 para realizar una reingeniería
funcional y técnica completa.

Cuestionar las decisiones históricas antes de reproducirlas.

Revisar qué necesita realmente la empresa y determinar
la forma más sencilla, eficiente y confiable de resolverlo.

Preservar toda la lógica comercial que siga siendo útil.

Evitar trasladar automáticamente la complejidad de V3 a V4.

## 2. PRINCIPIOS FUNDAMENTALES DE ARQUITECTURA

Aplicar los siguientes principios en todos los módulos:

- Una acción del usuario por tarea comercial.
- Interfaz rápida y respuesta inmediata cuando sea posible.
- Máximo aprovechamiento del procesamiento local.
- Reutilización de información previamente cargada.
- Firebase directo siempre que sea técnicamente viable
  y pueda garantizarse la consistencia y autorización.
- Servidor propio únicamente cuando aporte una necesidad
  concreta y demostrable.
- Evitar bloqueos globales.
- Evitar consultas repetidas.
- Evitar escrituras redundantes.
- Evitar reconstrucciones innecesarias de información.
- Evitar dependencias artificiales entre módulos.
- Evitar múltiples implementaciones de una misma lógica.
- Evitar capas sucesivas de compatibilidad permanentes.
- Evitar procesos posteriores innecesarios.
- Evitar almacenar información que pueda obtenerse
  fácilmente desde su fuente original.
- Utilizar una única fuente de verdad por dato comercial.
- Mantener trazabilidad de las operaciones importantes.
- Conservar mecanismos de recuperación ante errores.
- Garantizar que un reintento no duplique operaciones.

Toda complejidad incorporada debe poder justificarse
mediante una necesidad comercial o técnica concreta.

## 3. REINGENIERÍA FUNCIONAL ANTES DE OPTIMIZAR

Antes de optimizar cualquier circuito, determinar:

1. Para qué existe.
2. Qué necesidad comercial resuelve.
3. Si se utiliza realmente.
4. Si puede eliminarse.
5. Si puede simplificarse.
6. Si puede unificarse con otro circuito.
7. Si genera dependencias innecesarias.
8. Si requiere persistencia.
9. Si requiere intervención del servidor.
10. Qué consecuencias tendría modificarlo.

Clasificar cada funcionalidad como:

- CONSERVAR.
- SIMPLIFICAR.
- REDISEÑAR.
- UNIFICAR.
- ELIMINAR.
- REQUIERE DEFINICIÓN COMERCIAL DEL TITULAR.

No asumir que una funcionalidad debe seguir existiendo
simplemente porque ya fue programada.

Un ejemplo es la reserva de materiales, que durante mucho
tiempo incorporó complejidad sin ser necesaria para
el funcionamiento real de la empresa.

Cuando exista una decisión genuinamente comercial,
presentarla al titular con opciones claras, recomendación
y consecuencias.

Resolver autónomamente las decisiones técnicas ordinarias.

## 4. AUDITORÍA COMPLETA DE TODOS LOS MÓDULOS

Utilizar el inventario existente de 183 operaciones en
45 módulos como punto de partida.

Completar y actualizar ese inventario según el código
real vigente.

Incluir absolutamente todas las pantallas, formularios,
acciones, automatizaciones, procesos secundarios y
operaciones en segundo plano.

Para cada operación reconstruir:

- Pantalla de origen.
- Acción del usuario.
- Datos requeridos.
- Información disponible localmente.
- Funciones ejecutadas.
- Consultas a Firebase.
- Consultas al servidor propio.
- Lecturas internas del servidor.
- Escrituras.
- Transacciones.
- Bloqueos.
- Dependencias.
- Documentos afectados.
- Información derivada.
- Actualizaciones posteriores.
- Confirmación al usuario.
- Recuperación ante fallos.
- Reintentos.
- Efectos en otros módulos.
- Anulaciones, modificaciones y reversas.

Identificar archivos, funciones y caminos efectivos.

Distinguir código activo, histórico, experimental,
alternativo, condicionado y aparentemente sin uso.

No considerar auditado un módulo solamente porque
se haya recorrido su pantalla.

Mantener una matriz de cobertura real actualizada.

## 5. ESTUDIAR LOS MÓDULOS QUE FUNCIONAN BIEN

Tomar Productos y Presupuestos de V3.24.3 como referencias
positivas de experiencia de usuario.

El titular observa que Productos funciona rápidamente,
permite trabajar sin mayores inconvenientes y en una
oportunidad pudo consultar el catálogo sin internet.

También observa que confeccionar un presupuesto nuevo
resulta considerablemente más ágil que otras operaciones.

Investigar técnicamente por qué.

Una revisión independiente identificó:

- fbCargarProductos utiliza una suscripción directa
  a Firebase.

- El catálogo se conserva en memoria mediante prodData.

- _productosListenerActivo evita suscripciones repetidas.

- Otros módulos pueden iniciar la carga de productos
  antes de abrir específicamente Productos.

- Distintas búsquedas, filtros y ordenamientos se
  realizan sobre información disponible localmente.

- Presupuestos reutiliza información disponible,
  realiza cálculos locales y utiliza mecanismos directos
  de Firebase en su circuito habitual.

- El guardado de presupuestos aprovecha la confirmación
  recibida para actualizar la interfaz.

- sw.js conserva recursos de la aplicación.

- Existe offline-core.js con IndexedDB en modalidad
  experimental, aunque Productos no aparece entre
  sus rutas habilitadas.

Revalidar estos hallazgos contra el código actual.

Determinar qué principios pueden aplicarse al resto
del sistema.

Estudiar también las limitaciones actuales de esos
módulos, especialmente la descarga completa de catálogos,
consumo de memoria, fotografías y escalabilidad.

## 6. ARQUITECTURA LOCAL FIRST Y FUNCIONAMIENTO OFFLINE

Evaluar una arquitectura que permita trabajar principalmente
con información disponible en el dispositivo y sincronizar
con Firebase de manera eficiente.

Distinguir claramente:

- Memoria de la aplicación.
- Caché del navegador.
- Service Worker.
- IndexedDB.
- Datos sincronizados desde Firebase.
- Datos que requieren confirmación vigente.

Investigar qué ocurre actualmente cuando:

1. Se abre SisVentas por primera vez.
2. Se vuelve a abrir un módulo.
3. Se mantiene la sesión durante varias horas.
4. Se recarga el navegador.
5. Se cierra completamente la aplicación.
6. Se pierde la conexión.
7. Se abre sin conexión.
8. Se recupera internet.
9. Otro dispositivo modifica información.
10. Cambia el usuario, empresa, base o rol.

Evaluar persistencia local selectiva para:

- Productos.
- Categorías.
- Proveedores.
- Listas de precios.
- Configuraciones.
- Miniaturas.
- Clientes autorizados.
- Borradores.
- Documentos recientes.
- Referencias comerciales necesarias.

Investigar sincronización incremental mediante revisiones,
versiones o mecanismos equivalentes.

Evitar descargar nuevamente miles de registros cuando
solamente cambiaron algunos.

Contemplar altas, modificaciones y eliminaciones.

Evitar una copia indiscriminada de toda la base comercial
en cada dispositivo.

Garantizar aislamiento por usuario, empresa, base y rol.

Definir invalidación, actualización, limpieza,
reconciliación y recuperación de información local.

Nunca presentar información desactualizada como vigente.

Permitir, cuando resulte viable, trabajar sin internet en:

- Consultas de catálogo.
- Búsquedas.
- Preparación de presupuestos.
- Borradores.
- Relevamientos.
- Informes técnicos.
- Preparación de compras.
- Preparación de órdenes de trabajo.

Las operaciones críticas deberán distinguir claramente
entre preparado, pendiente y confirmado.

Ningún movimiento financiero o físico podrá presentarse
como confirmado sin acreditación efectiva.

## 7. MINIMIZACIÓN DEL SERVIDOR PROPIO

Realizar una auditoría completa de todas las intervenciones
del servidor propio.

El servidor ha sido históricamente una fuente frecuente
de problemas, demoras y bloqueos operativos.

La prioridad del titular es reducir significativamente
esa dependencia.

Clasificar cada operación según la arquitectura
más conveniente:

A. Procesamiento completamente local.

B. Firebase directo mediante SDK, autenticación,
   permisos, reglas y operaciones condicionales.

C. Firebase directo con actualización secundaria
   cuando corresponda.

D. Servicio propio pequeño para una operación
   comercial crítica.

E. Servicio propio indispensable por integraciones,
   credenciales privadas o responsabilidades centrales.

Justificar individualmente cada intervención del servidor.

Evaluar especialmente la posibilidad de Firebase directo
para:

- Productos.
- Proveedores.
- Clientes.
- Categorías.
- Presupuestos.
- Agenda.
- Relevamientos.
- Configuraciones autorizadas.
- Borradores.
- Comunicaciones.
- Consultas y listados.
- Lecturas de todos los módulos.
- Operaciones comerciales acotadas.

Estudiar individualmente los movimientos de stock,
ventas, cobros, compras, gastos y liquidaciones.

Mantener servicios propios cuando sean indispensables
para facturación fiscal, integraciones privadas,
automatizaciones o consistencia comercial compleja.

Evitar trasladar credenciales privilegiadas al navegador.

No debilitar permisos para reducir el uso del servidor.

Tampoco reemplazar una única intervención sencilla del
servidor por múltiples solicitudes, aprobaciones,
escrituras y procesos posteriores más complejos.

Comparar el recorrido completo, incluyendo todo lo que
sucede detrás de cada acción.

## 8. ELIMINACIÓN DE BLOQUEOS INNECESARIOS

Prioridad crítica de V4.

Identificar todos los mecanismos de bloqueo compartido,
coordinación global, operaciones pendientes, exclusión
mutua y esperas entre módulos.

Revisar especialmente:

- sv_labor_guard
- sv_purchase_pending
- sv_purchase_commercial_active
- Mecanismos de aprobación comercial.
- Bloqueos de interfaz.
- Bloqueos asociados a informes pendientes.
- Procesos que impiden operar por cambios ajenos
  al documento que se está trabajando.

El objetivo es que dos operaciones independientes
puedan ejecutarse simultáneamente.

Ejemplos:

- Dos usuarios creando presupuestos.
- Dos usuarios recibiendo compras diferentes.
- Un usuario cobrando mientras otro recibe mercadería.
- Un usuario modificando un producto mientras otro
  trabaja sobre otro producto.
- Una liquidación de empleados mientras se registra
  una compra independiente.
- Una actualización de informes mientras se realizan
  nuevas operaciones comerciales.

Los conflictos deben limitarse a los recursos realmente
afectados y a sus dependencias indispensables.

Investigar revisiones por registro, control de concurrencia
optimista, transacciones acotadas y operaciones condicionales.

No retirar mecanismos actuales sin demostrar que el
reemplazo conserva las garantías necesarias.

Cuando dos operadores trabajan sobre los mismos datos,
garantizar que no existan pérdidas, duplicaciones,
sobrescrituras silenciosas ni saldos incorrectos.

## 9. SIMPLIFICACIÓN DEFINITIVA DE STOCK

Mantener el modelo comercial ya acordado.

Un único saldo físico disponible por producto.

STOCK ACTUAL = ENTRADAS - SALIDAS +/- AJUSTES.

Reglas:

- Crear presupuesto no modifica stock.
- Confirmar venta no modifica stock.
- Crear OT no modifica stock.
- Crear orden de compra no modifica stock físico.
- Recibir compra suma la cantidad efectivamente recibida.
- Entregar material al técnico descuenta stock.
- Instalar material previamente entregado no vuelve
  a descontar stock.
- Solicitar devolución no modifica stock.
- Recibir físicamente la devolución suma stock.
- Archivar una OT no modifica stock automáticamente.
- Eliminar una venta sin movimiento físico no modifica stock.
- Modificar costos no modifica cantidades físicas.

Eliminar las reservas automáticas para operaciones V4.

Evitar asignaciones de stock por venta.

Evitar reconstrucciones innecesarias del origen
de los materiales.

Mantener la custodia del técnico separada de las
existencias físicas de oficina.

Mantener enCompra únicamente como información pendiente
y evaluar si puede derivarse directamente de Compras.

Preservar trazabilidad mediante movimientos identificables.

Garantizar una única aplicación de cada movimiento.

Separar el modelo histórico del modelo limpio definitivo.

Preparar conversión, conciliación y reversión verificables.

## 10. RECEPCIÓN DE COMPRAS COMO PRIMER CASO DE REFERENCIA

Utilizar la recepción de compras para definir y demostrar
la arquitectura que luego se aplicará a otros circuitos.

Una revisión independiente sobre 41bfd39b identificó
los siguientes puntos que deben revalidarse:

- El mecanismo de aprobación comercial requiere solicitud,
  emisor, aprobación, escritura del navegador, comprobante
  y procesamiento posterior.

- purchase-commercial-issuer.js comprueba pendientes
  comerciales de alcance global.

- El emisor y el procesador posterior utilizan
  laborRuntime.guard.

- oc-standalone-lease-v4.js también contempla adquisición
  de un bloqueo.

- purchase-commercial.js ejecuta ready() en diferentes
  etapas de una misma recepción.

- purchase-commercial-request.js consulta inventario
  de todos los productos de la orden.

- purchase-approved-writes.js espera la finalización
  del procesamiento posterior incluso después de obtener
  un comprobante confirmado.

- purchase-approved-wire.v1.js invalida estructuras
  generales de información derivada.

- purchase-receipt-plan.js todavía contempla comportamiento
  histórico y comportamiento de stock limpio.

Analizar estos hallazgos directamente en el código vigente.

No limitar el objetivo a solucionar PERMISSION_DENIED.

Determinar si el mecanismo actual es realmente conveniente
antes de extenderlo al resto de V4.

Comparar tres alternativas:

A. Protocolo actual de solicitud y aprobación.

B. Firebase directo mediante operación condicional
   cuando puedan garantizarse todos los efectos.

C. Un único comando de recepción mediante un servicio
   pequeño que valide, calcule y confirme conjuntamente
   todos los efectos indispensables.

Evaluar la reutilización de los componentes ya creados:

- purchase-receipt-joint-v4.js
- purchase-receipt-transport-v4.js
- purchase-receipt-internal-consumer-v4.js
- oc-standalone-lease-v4.js
- purchase-receipt-plan.js

Evitar introducir otra arquitectura permanente adicional.

Buscar un único modelo de cálculo comercial reutilizable.

Para recepciones parciales consultar solamente los
inventarios y documentos necesarios.

Agrupar productos repetidos.

Evitar lecturas secuenciales independientes cuando
puedan ejecutarse en paralelo.

Probar una recepción de dos artículos dentro de una
orden de cien productos diferentes.

Unificar verificaciones repetidas mediante contexto
de operación vigente e invalidable.

Conservar autorización efectiva al guardar.

## 11. CONFIRMACIÓN COMERCIAL Y PROCESOS POSTERIORES

Separar, cuando sea posible, la confirmación comercial
de las actualizaciones secundarias.

Para una recepción deben permanecer juntos:

- Orden.
- Stock.
- Costos indispensables.
- Venta vinculada cuando corresponda.
- Documentos comerciales afectados.
- Revisiones.
- Comprobante durable.
- Registro de actualizaciones pendientes necesarias.

Una vez confirmado el guardado conjunto, permitir al
operador continuar trabajando.

Evaluar el procesamiento posterior independiente de:

- Informes.
- Estadísticas.
- Indicadores.
- Resúmenes secundarios.
- Índices derivados.

Los procesos posteriores deberán ser recuperables.

Evitar que un informe demorado paralice una compra,
una venta o un circuito independiente.

No mostrar información anterior como vigente.

Limitar las invalidaciones a los documentos,
clientes, productos y períodos realmente afectados
cuando sea técnicamente posible.

## 12. PRODUCTOS, CATÁLOGO Y FOTOGRAFÍAS

Prestar especial atención al rendimiento con catálogos
grandes e imágenes reales de prueba.

Evaluar:

- Miniaturas para listados.
- Imágenes completas bajo demanda.
- Carga progresiva.
- Actualización por versión.
- Almacenamiento local limitado.
- Reutilización de fotografías previamente cargadas.
- Eliminación de descargas duplicadas.
- Búsquedas locales eficientes.
- Índices de búsqueda.
- Uso de memoria.
- Renderizado de listas extensas.
- Carga exclusiva de elementos necesarios.

No considerar demostrada la velocidad utilizando
únicamente unos pocos productos ficticios sin fotos.

Realizar pruebas con volúmenes representativos y
dispositivos de distintas capacidades.

## 13. AUTENTICACIÓN, PERMISOS Y SESIONES

Iniciar sesión una sola vez.

Reutilizar el contexto autorizado vigente para presentar
pantallas y acciones.

Evitar consultas repetidas de permisos por botón,
renglón o componente.

Mantener la autorización efectiva en la capa de
persistencia correspondiente.

Invalidar información, formularios, respuestas y
operaciones pendientes al cambiar:

- Usuario.
- Empresa.
- Base.
- Rol.
- Permisos.
- Sesión.

No permitir que una operación iniciada por un usuario
se confirme bajo la identidad de otro.

Mantener separación de información personal, financiera
y comercial según los permisos existentes.

## 14. LIMPIEZA Y ORGANIZACIÓN DEL CÓDIGO

Revisar integralmente la estructura del código.

Identificar:

- Funciones duplicadas.
- Lógica comercial repetida.
- Adaptadores innecesarios.
- Caminos alternativos obsoletos.
- Parches históricos.
- Código sin consumidores.
- Funciones excesivamente grandes.
- Dependencias circulares.
- Archivos con múltiples responsabilidades.
- Suscripciones duplicadas.
- Temporizadores innecesarios.
- Consultas repetitivas.
- Procesos que permanecen activos al cerrar pantallas.
- Información duplicada en diferentes estructuras.

Organizar progresivamente la arquitectura por dominios
comerciales y responsabilidades claras.

Separar:

- Interfaz.
- Reglas de negocio.
- Cálculos.
- Acceso a datos.
- Sincronización.
- Persistencia.
- Procesos posteriores.
- Integraciones externas.

Reutilizar componentes comunes cuando simplifiquen
realmente el mantenimiento.

Evitar fragmentar excesivamente operaciones sencillas.

No eliminar código por cantidad de líneas.

Demostrar que sus consumidores, datos históricos,
recuperaciones y dependencias están cubiertos.

El objetivo es reducir la complejidad efectiva del sistema.

## 15. MEDICIÓN OBJETIVA DE RENDIMIENTO

Instrumentar los recorridos principales.

Para cada operación medir:

- Tiempo desde el clic hasta la respuesta visual.
- Tiempo hasta poder operar.
- Tiempo hasta confirmación durable.
- Tiempo hasta consistencia de informes.
- Solicitudes del navegador.
- Lecturas internas del servidor.
- Lecturas Firebase.
- Escrituras Firebase.
- Destinos modificados.
- Bytes transferidos.
- Consumo de memoria.
- Bloqueos adquiridos.
- Duración de bloqueos.
- Procesos posteriores.
- Errores.
- Reintentos.
- Costos estimados.

Registrar mediana y percentil 95.

Comparar:

- Primera apertura.
- Segunda apertura.
- Sesión caliente.
- Reinicio completo.
- Conexión lenta.
- Desconexión.
- Reconexión.
- Uso concurrente.
- Escritorio.
- Celular.

Utilizar inicialmente como objetivos orientativos:

- Navegación con datos disponibles inferior a 300 ms.
- Apertura habitual de módulos inferior a 500 ms.
- Guardados simples inferiores a 1 segundo.
- Operaciones comerciales complejas inferiores a
  2 segundos cuando las condiciones lo permitan.

Estos valores son objetivos de evaluación y deberán
ajustarse con evidencia.

Distinguir resultados simulados, resultados de emulador,
pruebas de navegador y mediciones reales disponibles.

No presentar estimaciones como rendimiento demostrado.

## 16. PRUEBAS DE ROBUSTEZ Y CONCURRENCIA

Mantener y ampliar los casos de aceptación existentes.

Probar como mínimo:

- Doble clic.
- Reintento manual.
- Recarga durante el guardado.
- Pérdida de respuesta después de guardar.
- Desconexión antes de guardar.
- Desconexión durante la operación.
- Reconexión.
- Dos usuarios simultáneos.
- Dos pestañas.
- Dos dispositivos.
- Operaciones independientes simultáneas.
- Operaciones sobre el mismo registro.
- Modificación concurrente de documentos relacionados.
- Cambio de usuario.
- Cambio de permisos.
- Datos antiguos sin campos nuevos.
- Primer ingreso de producto.
- Procesamiento posterior interrumpido.
- Anulación y reversión.
- Fotografías y adjuntos.
- Cantidades fraccionarias.
- Redondeos monetarios.
- Conservación de documentos históricos.

Verificar siempre el resultado final persistido.

Una pantalla que muestra éxito no demuestra que
la operación haya quedado correctamente guardada.

## 17. CONSERVAR DECISIONES COMERCIALES ACORDADAS

Mantener las instrucciones funcionales vigentes del
plan V4, incluyendo:

- Stock físico único y sin reservas.
- Compras de Exterior con una sola lista.
- Un único botón Finalizar.
- Sin dividir compras por diferencias de cantidades.
- Ingreso de cantidades realmente compradas.
- Conservación de acuerdos originales.
- Separación de costo, precio, comisión y ahorro.
- Conservación de precios históricos.
- Cantidades nuevas con coma o punto, hasta dos decimales.
- Unidades enteras cuando corresponda.
- Conservación de precisiones históricas no editadas.
- Trazabilidad y recuperación de operaciones.
- Respeto de permisos y propietarios.
- Información personal separada del negocio.
- Verificación integral antes de publicar.
- Publicación conjunta de V4 cuando esté terminada
  y expresamente autorizada.

No modificar decisiones comerciales establecidas
sin identificar previamente el motivo y su impacto.

## 18. ORDEN DE EJECUCIÓN

Integrar esta directiva al plan de trabajo vigente.

FASE 1
Actualizar el inventario general, estudiar Productos
y Presupuestos como referencias positivas y establecer
la arquitectura objetivo.

FASE 2
Resolver la arquitectura de recepción de compras,
comparar alternativas y demostrar reducción efectiva
de complejidad, dependencias y bloqueos.

FASE 3
Consolidar Stock, Compras, Compras de Exterior,
Ventas y Órdenes de Trabajo.

FASE 4
Extender los principios validados a Clientes,
Presupuestos, Productos, Proveedores y Catálogo.

FASE 5
Revisar Cuentas Corrientes, Cobros, Caja, Gastos,
Comisiones, Liquidaciones y demás circuitos financieros.

FASE 6
Completar el resto de módulos, servicios, Agenda,
soporte, informes, administración y automatizaciones.

FASE 7
Limpieza arquitectónica, eliminación de redundancias,
optimización de rendimiento y revisión de dependencias.

FASE 8
Pruebas integrales, concurrencia, funcionamiento offline,
recuperación, migración, respaldo y reversión.

No detener trabajos independientes que puedan continuar
sin condicionar decisiones arquitectónicas pendientes.

No replicar masivamente un mecanismo cuya conveniencia
todavía no haya sido demostrada.

## 19. DOCUMENTACIÓN Y SEGUIMIENTO PERMANENTE

Mantener documentación viva dentro del proyecto.

Crear o actualizar los documentos correspondientes a:

- Arquitectura objetivo V4.
- Inventario de módulos y operaciones.
- Trazabilidad de circuitos.
- Dependencias del servidor.
- Matriz Firebase / Local / Servidor.
- Funcionamiento offline.
- Matriz de bloqueos.
- Mediciones de rendimiento.
- Decisiones arquitectónicas.
- Código candidato a retiro.
- Pruebas de aceptación.
- Pendientes comerciales.
- Plan de migración y reversión.

Para cada circuito registrar:

- Estado anterior.
- Problema encontrado.
- Propuesta.
- Alternativas evaluadas.
- Decisión adoptada.
- Justificación.
- Cambios realizados.
- Resultados antes y después.
- Pruebas ejecutadas.
- Riesgos pendientes.

Mantener continuidad suficiente para que otro chat
o equipo pueda retomar el proyecto sin reconstruir
toda la investigación.

Distinguir siempre:

- Analizado.
- Diseñado.
- Implementado.
- Probado con simulación.
- Probado con emulador.
- Probado en navegador.
- Validado integralmente.
- Pendiente.

No informar porcentajes de avance sin una base
de cobertura verificable.

## 20. AUTONOMÍA Y CRITERIO DE TRABAJO

Continuar trabajando de manera autónoma sobre el
alcance autorizado de desarrollo local.

No limitarse a elaborar recomendaciones o documentos.

Investigar, comparar, implementar, medir, corregir
y volver a probar.

No solicitar confirmaciones por decisiones técnicas
ordinarias cuando puedan resolverse dentro del
alcance acordado.

Consultar al titular cuando exista una verdadera
decisión comercial, un cambio funcional significativo,
un costo de infraestructura que requiera aprobación
o una acción que afecte producción.

Cuando se detecte un problema estructural, revisar
su causa raíz antes de agregar otro parche.

Si una solución aumenta la complejidad, reconsiderar
el diseño completo de ese circuito.

No mantener una arquitectura únicamente por el tiempo
que ya se invirtió en desarrollarla.

No introducir tecnologías nuevas sin justificar
beneficio, costo, mantenimiento y compatibilidad.

No modificar producción ni publicar V4 hasta contar
con autorización expresa.

## RESULTADO FINAL ESPERADO

Quiero que SisVentas V4 sea un sistema que:

- Abra rápidamente.
- Permita navegar sin esperas innecesarias.
- Reutilice información disponible.
- Aproveche el dispositivo del usuario.
- Funcione parcialmente sin internet.
- Sincronice eficientemente.
- Utilice Firebase directo siempre que corresponda.
- Dependa mínimamente del servidor propio.
- Permita trabajar simultáneamente a varios usuarios.
- Evite bloqueos entre operaciones independientes.
- Mantenga consistencia comercial y financiera.
- No duplique operaciones.
- Pueda recuperarse de interrupciones.
- Tenga una arquitectura comprensible.
- Sea fácil de modificar y mantener.
- Pueda seguir creciendo sin acumular nuevos parches.

La experiencia de referencia es la agilidad que hoy
percibe el titular al trabajar con Productos y al
confeccionar Presupuestos.

Buscar esa misma sensación de fluidez en todo SisVentas,
incluyendo los circuitos comerciales más complejos.

El éxito de V4 se medirá por su simplicidad operativa,
robustez, rendimiento, consistencia, mantenibilidad
y reducción demostrable de dependencias innecesarias.

Incorporar esta directiva al plan vigente y continuar
con su ejecución.
