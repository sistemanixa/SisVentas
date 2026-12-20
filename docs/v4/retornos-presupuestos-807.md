# V4 · Retorno de Presupuestos a Notificaciones

**Cierre técnico de Frontend · 20/12/2026 · 807f3f8390c9e22ce2ea6f5703ebe889f6bd164b**

QA aprobó los tres recorridos locales con datos sintéticos y capa A67F7CE5. El control exige foco en la acción de origen y el filtro, desplazamiento final de hasta 1 px y cero escrituras registradas. El máximo final observado fue 0,676 px. Esta acta consolida resultados existentes y no acredita aceptación comercial.

## Control posterior de privacidad

En `807f3f83` el aviso de edición podía mantener el número del presupuesto al perder permisos. La corrección `0f0cfdb5` retira sólo el aviso del editor vigente y vacía el texto, tanto en la salida como en la revocación. Conserva cualquier aviso posterior. En Chrome aislado con la capa A67F7CE5 pasaron los siete controles de `dash6/epoch/notice0f.tap`, SHA256 `CBAA9C3B438DA368BE20E66FF733C2D8B9468619C6427D43452FCE96CBF5B311`. Se comprobó el cambio de administrador a técnico en 390 y 1280 px y ambos retornos en 390, 820 y 1280 px. La desviación final máxima fue de 0,02 px. El contraste independiente de descarte pendiente y avisos registró 16/16 en VM.

## Evolución del desvío vertical

Cada par expresa el desvío absoluto en píxeles del **botón de detalle / filtro de Notificaciones** respecto de su propia posición de partida. Se redondea a tres decimales para informar. La primera serie midió al aparecer la vista. Las siguientes distinguen la posición inmediata de la estabilizada al terminar las animaciones finitas.

| Versión y evidencia | 390 × 900 | 820 × 1180 | 1280 × 900 |
|---|---:|---:|---:|
| e63a0515 + 002DFC1C, antes de anchor63, inmediato, anchorsE63.tap | 307,558 / 74,126 | 0,442 / 3,180 | 0,066 / 2,800 |
| 85eea3b3 + A67F7CE5, con anchor63, estabilizado, next.tap | 307,852 / 71,729 | Sin medición | 0,066 / 0,271 |
| 807f3f83 + A67F7CE5, con return85, inmediato, 807.tap | 0,066 / 3,178 | 0,444 / 3,688 | 0,147 / 2,568 |
| 807f3f83 + A67F7CE5, estabilizado, 807.tap | 0,066 / 0,066 | 0,444 / 0,066 | 0,147 / 0,676 |

La primera y segunda serie cambiaron también la capa y el momento de medición. La comparación directa con la misma capa y método corresponde a las dos versiones finales en 390 y 1280. El filtro supera 1 px durante la transición en los tres anchos. La aprobación se limita a la posición estabilizada.

## Qué corrigió cada entrega

1. **anchor63** capturó la posición antes de la carga diferida del editor y añadió corrección de geometría en ambos retornos. El ajuste respeta el foco elegido por el operador y se cancela ante interacción o cambio de contexto. En 390 persistió el fallo. En ident85.tap, la ficha repintada produjo dos funciones de vigencia distintas aunque ambas validaban el mismo origen. La posición elegida pasó de Y 527,396 a 835,125. En branch85.tap, el aviso de edición ocupaba 72 px en una página de 900 px dentro de una pantalla de 900 px, sin desplazamiento posible para compensarlo.
2. **return85** conserva la posición inicial si coinciden clave y selector y siguen vigentes ambos contextos del botón validado. Al salir retira exclusivamente el aviso propio de edición. Una notificación posterior permanece. En before.tap los dos casos de repintado fallaron antes del ajuste. En after.tap pasan ambos, casos 86 y 87, dentro de 105/105 pruebas VM. La aplicación, el módulo del detalle y la prueba de posición coinciden byte a byte con 807f3f83.

## Teclado, foco y selección

- **Chrome de QA, tres anchos.** Se enfocó el filtro, se abrió el presupuesto desde Notificaciones y se pulsó Enter en la acción de edición sin ítems. El foco pasó a pp-titulo-solucion. Los dos botones Volver se accionaron mediante clic. El primero devolvió el foco a editarPptoParaMigrar y el segundo a notif-filtro en #/notificaciones. La clave del editor quedó vacía y el registro de escrituras fue []. El primer foco ya era correcto al medir la posición inmediata. En el filtro se mantuvo durante la estabilización.
- **VM local.** Cabecera y acción sin ítems con apertura diferida, foco provisional del Volver saliente, otro control enfocado, pulsación posterior, descarte, doble retorno, POP y hashchange. Se cubrieron cambios de revisión, vínculo, selección, sesión, rol, base y dataEpoch. También desplazamiento del usuario, rueda, cambio de foco y reemplazo del aviso. El ajuste de posición no autoriza operaciones sobre otra ficha.
- **Límites.** El TAP final contiene únicamente tres casos volver. El arnés incluye retirar, pero su presencia no acredita ejecución. No se verificaron en ese TAP la salida completa sólo por teclado, Escape, Tab o Shift+Tab, lector de pantalla, dispositivo táctil físico, sustitución de aviso durante el retorno ni revocación concurrente en navegador. Los resultados VM no demuestran geometría nativa. Sin actividad comercial, fiscal, pruebas reales ni despliegue.

## Huellas de evidencia

SHA-256 de los artefactos locales al consolidar. Los identificadores de carpeta son relativos al paquete de evidencia de cada responsable. QA corresponde a qa685/dash6/epoch, Front a frontAlta095/ade. El arnés se identifica por su copia disponible al cierre. El TAP determina qué casos corrieron.

| Artefacto | SHA-256 |
|---|---|
| QA/anchorsE63.tap | 9D11F3A22D0168D9ABD6FEEC55AD6948204D3EBDD98486B3077232974E2C2B91 |
| QA/next.tap | 0A8234108359AB050377F4F2D3F9215F3856064011C39CB550EA341DDC756D4F |
| QA/ident85.tap | 4B20682BF1437735845A62024C562E86864BC0D5E9F1B356B4B109487397CC1C |
| QA/branch85.tap | BA30F89A0A814E7C45006AFDA35E7A0371C1F3672765A5517DEA433131C0F59E |
| QA/807.tap | 4EF3C7D0D6741F8A77C3C2CCD42F0D6C0F3B1F604E90339304EB9E511CBE121E |
| QA/test/qa-807.cjs | AD8135886D30F8CB131C1DFD4296BCF5AADCB2D3E12708CEB052F11CAC3EC68C |
| QA/app807.js | E653EA712B4954DC0B3702ED053016DB0877A003A7BCF7C5F50B53605B7AEAA3 |
| QA/pin85e/sv-next.js | A67F7CE5C09770DCA8CB3AE5FBE1BB46C7E249CF40B5787649ECA5870E62EE74 |
| QA/pin85e/js/core/dashboard-budget-notice-detail-proposal.js | F809AC10B9FBC99BFE7F008BC611E08A339680000AB2978E439D2A70492C7E8B |
| Front/pos63/anchor63.patch | 63E51A3F3748A6191DE9E156EA86EDBDB267F2B812D4748A2C619B131B86B3B2 |
| Front/anchor85/return85.patch | 539D53F14B667272ED6C55E6A2AC29AC1C93789E92ED8F6D41CB1E69DC23E5E7 |
| Front/anchor85/before.tap | 64B492EAA022C8B9AB18250C40D899364148821ADAD40677ABA19D2B0C9A8F07 |
| Front/anchor85/after.tap | CC02C5F58B902DB8DDEE6669665939C4F56D09768D54A04167F71C0EDC77586C |
