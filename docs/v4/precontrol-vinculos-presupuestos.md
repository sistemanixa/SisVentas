# Precontrol offline de vínculos entre presupuestos y ventas

## Uso y alcance

Ejecutar desde la raíz de V4 con Node 24.

```sh
node --test test/budget-sale-coverage-offline.test.cjs
```

El ensayo sólo usa objetos ficticios en memoria. El archivo de prueba genera índices sintéticos con el productor comercial. El comprobador recibe el índice separado y nunca lo reconstruye para decidir si está completo. No hay conexión, lectura de archivos de datos, migración ni modificación de permisos. Un resultado favorable sólo indica cobertura del corte sintético comprobado.

## Insumos de una revisión

Usar `review(input)` de `scripts/lib/budget-sale-coverage-offline.cjs`. El contrato requiere objetos planos con claves técnicas y los siguientes campos.

- `synthetic` debe ser verdadero. Este marcador identifica el ensayo y no acredita procedencia por sí solo.
- `ventas` y `presupuestos` contienen los originales exhaustivos del mismo corte. Incluir identificadores, números, aliases y vínculos recíprocos tal como están almacenados. No sustituirlos por resúmenes. Se exige al menos un presupuesto.
- `budgetSales` contiene los grupos observados en `sv_commercial_pages/v1/budgetSales`, con el hash de clave de presupuesto y las claves de venta cuyo valor es verdadero.
- `manifest` declara `complete`, `generation`, `indexGeneration`, `revision`, `indexRevision`, `sales`, `budgets` y `links`. Las generaciones y revisiones deben coincidir entre fuentes e índice. Las cantidades son independientes del resultado que se evalúa.
- Si el índice está vacío, exigir además `emptyVerified` verdadero y cero enlaces declarados. Sólo se admite si los originales tampoco indican relaciones. Nunca inferir esa marca del vacío observado. Un índice ausente o un grupo vacío dentro del índice bloquean la revisión.

## Decisión

1. Revisar `covered` y los totales de `totals`. No registrar objetos de entrada, errores del comparador, identificadores, hashes ni filas. Los recuentos de conflictos pueden superponerse.
2. El comprobador aplica `sale-delete-relations.resolve` a cada referencia de ambos sentidos. Exige una sola correspondencia, clave canónica exacta en la venta y coincidencia con el índice. Veta vínculos contradictorios o ambiguos, ventas múltiples por presupuesto, conversiones en curso, convertidos sin relación y entradas faltantes, sobrantes o inválidas.
3. En el mismo proceso, llamar una sola vez a `recheck(report, current)` con el informe original y una observación independiente completa. Debe coincidir todo el contenido, aun si una edición no cambia las claves. Se consume la revisión incluso si falla. Si se perdieron el proceso o el informe, iniciar otra revisión.
4. Ante datos incompletos, error, cambio o cualquier resultado negativo, mantener bloqueada la decisión. No considerar que el paso de las pruebas habilita bajas o migraciones.

La revisión compara instantáneas en memoria. No acredita que un origen externo sea exhaustivo, que no haya cambios intermedios revertidos sin actualizar la revisión ni que el estado se mantenga después de la segunda comprobación. El costo puede crecer como el producto de ventas y presupuestos. El alcance es un ensayo offline pequeño. No utilizar como control transaccional ni como lector del servicio.
