# Baja de Clientes en servicio local de ensayo

Sólo para datos ficticios completos en un directorio privado nuevo. El servicio es la única autoridad sobre su SQLite. La sesión la suministra el anfitrión de confianza y conserva la misma referencia mientras siga vigente. Nunca se toma del formulario. El ejemplo ejecutable está en test/v4-client-delete-coordinator.test.cjs.

```js
const host = open({mode:'v4-fictional',directory,session,seed:{kind:'v4-fictional',data}})
const api = create({...host,storage})
const review = await api.preview(api.request({scope:'grupo',groupKey}))
// Tras confirmación explícita del administrador
const result = await api.confirm(review)
```

Para un domicilio usar {scope:'domicilio',groupKey,clientKey}. Al reiniciar omitir seed y conservar el diario del controlador. Ante acuse incierto consultar api.resolve() y comprobar api.backup(receipt) con el mismo UID. El cliente recibe el comprobante y nunca el archivo. El servicio admite preview, cancel, confirm, resolve y backup. La inactividad de dos sedes por sí sola nunca dispara el borrado.

Cada solicitud toma BEGIN IMMEDIATE. La revisión, el permiso explícito de administrador, la identidad, el reinicio de acceso y la vigencia se controlan dentro de la transacción. Se consultan dominios separados, algunos completos, sin lectura de raíz. El plan se recalcula bajo exclusión y se verifica contra la vista previa. El guard genera los derivados de cuenta. Originales de negocio, marcadores ficticios actuales y heredados, revisión nueva, destinos y recibo se confirman juntos. Los índices se derivan de las fuentes. La copia interna protege la operación pero se pierde si se pierde la base. No se ensayó recuperación de desastre.

## Activación bloqueada

El servicio carece de transporte RTDB y de control sobre otros escritores externos. La prueba SDK anterior denegó la lectura del ancestro común y el update directo carece de comparación de revisión. No usar ese camino. Para habilitar una integración se requiere autoridad exclusiva efectiva sobre todos los escritores concurrentes, cobertura comprobada, sesión de servidor vigente, almacenamiento protegido y restauración verificada, confirmación condicional atómica y validación del Tester por versión y rol con limpieza inversa. Quedan fuera las cascadas de ventas y OT, facturación y cualquier cambio de permisos. No se conectó interfaz ni se habilitó el servicio.
