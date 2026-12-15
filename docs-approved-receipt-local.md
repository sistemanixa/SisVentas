# Paquete local de recepción aprobada

Base ef52f5fe. Aplicar approved-receipt-ef52.patch. El fixture Node ejecuta productor limpio, aprobación, escritor existente y proyector en memoria. El mensaje coordinado de resolución se simula en el fixture local. No usar con datos reales.

Después del arranque local de prueba y de montar SVPurchaseCommercial con transporte ficticio y sesión autenticada de prueba, ejecutar:

    await SVReceiptBootstrapV4.bind(window).enableLocalApproved()

La opción se admite en HTTP loopback y se vuelve a verificar al cambiar de sesión. El host retira el montaje al cerrar sesión. Tras recargar es necesario habilitarlo de nuevo. Conservar sessionStorage permite verificar el pendiente de la misma base y cuenta. El montaje aprobado no se superpone al proveedor condicional y puede retirarse mediante disableLocalApproved().

Focal Node: node --test test/v4-receipt-bootstrap.test.cjs test/approved-receipt-ui.test.cjs

Chrome preparado, no ejecutado: node --test test/approved-receipt-local.chrome.cjs (Playwright instalado). Verifica la carga del bootstrap y el opt-in/retirada en loopback con puertos ficticios. El recorrido comercial está acreditado por el focal Node, no por esta prueba de navegador. No acredita admisión Firebase.
Una denegación explícita del parche conserva el ID y habilita Verificar sin esperar el recibo. Sólo el resultado terminal de la verificación limpia el pendiente. El ensayo niega el parche en el transporte ficticio antes de modificar negocio.
Base de integración: ef52f5fe. Cambiar de base o cuenta y cerrar sesión revocan el opt-in; una autenticación tardía de la instalación retirada no instala un escritor. La prueba independiente usa el emisor, Guard y el recuperador reales con transporte ficticio: node --test test/oc-approved-resolve-real.test.cjs.

Los códigos de verificación comercial se clasifican en recepción sólo cuando está instalado el escritor aprobado. Los permisos y avisos del camino condicional conservan su comportamiento. Recontrol adicional: test/purchase-action-permissions-ui.test.cjs y test/v4-approved-receipt-operator-transport.test.cjs.
