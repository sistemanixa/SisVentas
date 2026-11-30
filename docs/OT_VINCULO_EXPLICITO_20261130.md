# Vínculo explícito entre venta y OT

Alcance local, sin consultas ni modificaciones de datos reales. Base eb55138543c421826b97ea842736ed303ef02e70, aplicación activa 3.22.11 conservada íntegra.

El resolvedor anterior mezclaba en un mismo `find` la referencia guardada en la venta y cualquier OT cuyo origen apuntara a esa venta. Por eso una OT anterior podía ganar por orden del array aunque la venta guardara otra. La reproducción con dos originales ficticios demuestra ese resultado anterior; el resolvedor nuevo prioriza la referencia explícita y señala la contradicción.

## Contrato

`SVSaleOTLink.inspect(venta, ots, {belongs, owner})` es puro y no realiza lecturas ni escrituras. `belongs` y `owner` deben ser los resolvedores canónicos de la aplicación. Retorna `status`, `ot`, `source`, `hasExplicit`, `candidates`, `issues`.

- Una referencia explícita inequívoca identifica la OT guardada. Si hay otra OT primaria que apunta a la misma venta, retorna esa principal y `conflict`; no elige cuál conservar.
- Referencias guardadas contradictorias, desconocidas, repetidas o una OT perteneciente a otra venta no se resuelven por nombre, productos, fecha ni posición.
- Sin referencia explícita, un único vínculo canónico primario puede mostrarse; varios requieren revisión.
- OT de reclamo/postventa/garantía declaradas se excluyen del conteo de duplicados primarios. No se elimina ni desvincula ninguna visita.
- Este análisis usa únicamente los registros que recibe. No prueba que una colección parcial sea completa ni autoriza una escritura o eliminación.

## Integración en la próxima aplicación inmutable

El transformador puro `scripts/lib/sale-ot-link-app-patch.cjs` exporta `apply(source)`. Rechaza anclas no únicas o una aplicación ya integrada. Devuelve texto; no escribe archivos. Root puede aplicarlo al crear la nueva versión, junto con sus otros cambios.

1. Cargar `./js/core/sale-ot-link.js` antes de la aplicación activa e incluirlo en los activos públicos/SHELL según el empaquetado actual.
2. Aplicar el transformador al texto de la próxima aplicación, nunca sobre 3.22.11.
3. `ventaDetalleVinculoOT` devuelve el diagnóstico; `ventaDetalleResolverOT` devuelve sólo su principal explícita/inequívoca. Se retira el fallback automático por material/fecha.
4. `ventaDetalleRepararVinculoOT` sólo admite diagnóstico `linked` y rechaza un `otForzada` distinto. Esto ocurre antes de mutar objetos o iniciar escrituras. La inspección `soloLectura` retorna antes de calcular cambios.
5. El KPI muestra la referencia guardada y «Hay 2 OT para esta venta · Revisar vínculo» cuando corresponde. Sin principal inequívoca muestra «Revisar vínculo» y no ofrece crear otra OT. No repara los datos por abrir el detalle.
6. `_guardarVinculoReclamoExistente` conserva reclamo→OT/venta, OT→reclamo/venta y venta→reclamo, pero no escribe `venta.otId`, `otNumero` ni `otGenerada`: una visita no sustituye la OT principal existente ni fabrica una cuando falta.
7. El circuito de creación debe consultar el mismo diagnóstico antes de intentar crear y validar unicidad también en servidor; ese trabajo pertenece al otro bloque. Este helper no sustituye esa garantía.

La API de reparación sigue existiendo para un vínculo inequívoco; no se invoca para corregir automáticamente un conflicto. La OT que conservará el titular se decide en el circuito explícito de corrección, con originales frescos y sin cambiar stock.

## Validación y límites

25/25 pruebas focales aprobadas: 18 del helper puro y 7 sobre funciones reales extraídas de la aplicación activa transformada en memoria. Incluyen elección explícita independiente del orden, aliases contradictorios, referencia ausente, duplicado, visitas legítimas, claves técnicas de venta contradictorias y reparación sin mutaciones/escrituras ante conflicto incluso con `otForzada`/`persistir`. El handler real de reclamos conserva sus vínculos sin reemplazar ni fabricar una principal. Compilación completa del texto candidato, `node --check` y `git diff --check` aprobados. No se ejecutó navegador, puerta global, servidor ni publicación en este bloque. Los dos fallos iniciales de armado del test (extensión `.cjs` y dependencia de estado) se corrigieron sin relajar expectativas; ejecución final 25/25.

Inventario adicional, no modificado: `_repararVentasAdicionalesOTSinNumero` todavía busca referencias en ventas adicionales históricas. No se cambiaron registros históricos. El handler de reclamos se transforma únicamente en la próxima aplicación; la versión anterior conserva sus bytes.
