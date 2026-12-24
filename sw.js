/* SisVentas NIXA - Service Worker V4
   Estrategia: red primero con cache de respaldo. */
const CACHE = 'sisventas-v4.0.0';
const BUILD_CACHE = CACHE + '-0d52d3c1f2e9870a79aac8da548371815a4a7d1a32d2224c562c5070005fbcc3';
const SHELL = [
  './js/core/firebase-key-order.v1.js?v=3.23.17',
  './js/core/product-picker-quote.v1.js?v=3.23.17',
  './js/core/product-picker-firebase-rest.js?v=3.23.17',
  './js/core/product-picker-direct-facts.js?v=3.23.17',
  './js/core/product-picker-direct-source.js?v=3.25.3',
  './js/core/product-picker.js?v=3.24.2',
  './js/core/product-picker-bindings.js?v=3.24.2',
  './js/core/product-picker-remote.js?v=3.24.2',
  './js/modules/product-picker-host.js?v=3.24.1',
  './js/modules/product-picker-runtime.js?v=3.24.2',
  './js/core/purchase-gather-binding.js?v=3.24.3',
  './js/core/purchase-gather-draft-view.js?v=4.0.0-stock1',
  './js/core/purchase-gather-list-state.v1.js?v=3.24.1',
  './js/core/purchase-gather-direct-source.js?v=3.24.3',
  './js/modules/purchase-gather-sources.js?v=3.24.2',
  './js/modules/purchase-gather-runtime.js?v=3.24.3',
  './js/core/purchase-simulator-dto.v1.js?v=3.23.17',
  './js/core/purchase-exterior-close-money.v1.js?v=3.23.10',
  './js/core/purchase-exterior-close-plan.v1.js?v=3.24.9',
  './js/core/purchase-exterior-direct-wire.v1.js?v=4.0.0',
  './js/core/purchase-exterior-direct.js?v=4.0.0',
  './js/modules/maintenance-expenses.js?v=3.22.10',
  './js/modules/maintenance-sales.js?v=3.22.3',
  './js/modules/client-review-status.js?v=3.22.3',
  './css/maintenance-center.css?v=3.22.3',
  './css/operation-feedback.css?v=3.24.22',
  './js/core/action-feedback.js?v=3.21.15',
  './js/core/product-media-source.v1.js?v=3.21.15',
  './js/core/proposal-presentation-context.js?v=3.20.15',
  './js/vendor/qrcodegen.js?v=3.20.15',
  './css/expense-clothing-form.css?v=3.20.13',
  './js/core/expense-clothing-model.js?v=3.20.13',
  './js/modules/expense-clothing-form.js?v=3.20.13',
  './css/employee-clothing.css?v=3.20.12',
  './js/core/employee-clothing-model.js?v=3.20.12',
  './js/core/expense-categories-model.js?v=3.20.12',
  './js/modules/employee-clothing.js?v=3.25.3',
  './js/modules/expense-categories.js?v=3.20.12',
  './js/modules/employee-resources-host.js?v=3.20.12',
  './js/modules/employee-resources-integration.js?v=3.20.12',
  './css/office-stock.css?v=3.20.4',
  './js/core/v4/office-stock-read-model.js?v=4.0.0',
  './js/core/office-stock-adjustment.js?v=4.0.0',
  './js/modules/office-stock-host.js?v=3.19.19',
  './js/core/budget-presentation-model.v1.js?v=3.20.9',
  './js/modules/project-presentation-trial.js?v=3.20.9',
  './css/project-presentation-trial.css?v=3.20.9',
  './js/core/dashboard-activity-instant.v1.js?v=3.19.3',
  './js/core/dashboard-activity-model.v2.js?v=3.19.3',
  './js/core/dashboard-budget-notice-legacy-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-notice-model-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-transport-plan-proposal.js?v=3.19.3',
  './js/core/dashboard-host-context-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-fresh-rtdb-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-sdk-proposal.js?v=3.19.3',
  './js/core/dashboard-activity-aggregate-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-month-port-proposal.js?v=3.19.3',
  './js/core/dashboard-http-ports-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-source-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-notice-adapter-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-notice-consumer-proposal.js?v=3.19.3',
  './js/core/dashboard-budget-notice-detail-proposal.js?v=3.19.3',
  './js/modules/dashboard-budget-host.v1.js?v=3.19.3',
  './js/modules/dashboard-activity-host.v1.js?v=3.19.3',
  './js/core/purchase-order-links.v1.js?v=4.0.0',
  './js/core/ot-sale-origin.v1.js?v=3.24.9',
  './js/core/purchase-projection-availability.v1.js?v=4.0.0',
  './js/core/commercial-report-read.v1.js?v=3.19.0',
  './js/modules/commercial-report-host.v1.js?v=3.23.11',
  './js/core/chat-text.v1.js?v=3.18.4',
  './js/core/expense-filter-labels.v1.js?v=3.18.4',
  './js/core/smart-search.v1.js?v=3.25.3',
  './js/core/v4/admin-delete-controller.js?v=4.0.0-2e356a03fa',
  './js/core/v4/client-group-review.js?v=4.0.0-0981fb1926',
  './js/core/sales-search-model.v1.js?v=3.25.2',
  './js/core/collection-search-model.v1.js?v=3.18.13',
  './js/modules/collections-indexed-host.v1.js?v=4.0.0-88f6eb34dd',
  './js/core/client-account-mode.v1.js?v=3.18.20',
  './js/core/client-account-reader.v1.js?v=4.0.0-0aa588b955',
  './js/core/client-account-writer-proof.v1.js?v=3.20.12',
  './js/modules/client-account-host.v1.js?v=4.0.0-6f537b0f44',
  './js/modules/client-account-legacy-reconcile.v1.js?v=3.19.11',
  './js/core/payment-actor-names.v1.js?v=3.18.4',
  './js/modules/payment-actor-labels.v1.js?v=3.18.4',
  './js/core/sale-ot-link.js?v=3.25.0',
  './js/modules/ot-sale-create.js?v=3.22.15',
  './js/modules/ot-duplicate-deletion.js?v=3.23.12',
  './js/core/inventory-balance.v1.js?v=4.0.0',
  './js/core/inventory-balance-consumers.v1.js?v=4.0.0',
  './js/core/stock-clean.v1.js?v=3.24.9',
  './js/core/stock-clean-commit.v1.js?v=3.24.9',
  './js/core/stock-clean-ot-patch.v1.js?v=3.24.9',
  './js/core/stock-clean-ot-adapter.v1.js?v=4.0.0',
  './js/core/stock-clean-ot-lifecycle-bridge.v1.js?v=3.24.9',
  './js/core/stock-clean-ot-session.v1.js?v=3.24.9',
  './js/core/ot-create-model.v1.js?v=3.24.9',
  './js/core/purchase-order-models.v1.js?v=4.0.0',
  './js/core/purchase-order-receipt-adapter.v1.js?v=3.24.9',
  './js/core/stock-model-digest.js?v=3.24.9',
  './js/core/purchase-canonical-projections.v1.js?v=4.0.0',
  './js/core/purchase-order-sale-projection.v1.js?v=3.24.9',
  './js/core/purchase-order-receipt-session.v1.js?v=3.24.9',
  './js/core/ot-material-rows-model.js?v=3.24.9',
  './js/core/ot-close-domain-model.js?v=3.24.9',
  './js/core/claim-delete-policy.js?v=3.24.9',
  './js/core/claim-business-model.v1.js?v=3.24.9',
  './js/core/claim-derived-coverage.v1.js?v=3.24.9',
  './js/core/claim-derived-coverage-browser.v1.js?v=3.24.9',
  './js/core/claim-document-adapter.v1.js?v=4.0.0',
  './js/core/claim-link-repair-model.v1.js?v=3.24.9',
  './js/core/purchase-preparation-cancel-clean.v1.js?v=3.24.9',
  './js/core/stock-local-business.v1.js?v=3.24.9',
  './js/core/ot-firebase-read.v1.js?v=4.0.0',
  './js/core/purchase-exterior-prepare-inputs.v1.js?v=3.24.9',
  './js/core/purchase-exterior-local-preparation.v1.js?v=3.24.9',
  './js/core/purchase-exterior-order-coverage.v1.js?v=3.24.9',
  './js/core/purchase-exterior-cancel-projection.v1.js?v=3.24.9',
  './js/core/v4/exterior-preparation-models.js?v=4.0.0',
  './js/core/v4/exterior-preparation-host.js?v=4.0.0',
  './js/core/purchase-exterior-ports.v1.js?v=3.24.9',
  './js/core/purchase-exterior-review.v1.js?v=3.24.9',
  './js/modules/ot-lifecycle.js?v=4.0.0-ot3',
  './js/core/ot-direct-host.v1.js?v=4.0.0',
  './js/core/ot-direct-bootstrap.v1.js?v=3.24.9',
  './js/modules/ot-acta-correction.js?v=3.17.13',
  './js/core/commercial-money.v1.js?v=3.17.7',
  './js/core/stock-purchase-costs.v1.js?v=3.23.17',
  './js/core/chat-search.js?v=3.25.3',
  './js/core/purchase-receipt-costs.v1.js?v=3.17.7',
  './js/core/record-list-model.js?v=3.17.7',
  './js/core/record-lists.js?v=3.17.7',
  './js/core/operational-read-model.js?v=3.24.9',
  './js/core/purchase-source-snapshot.v1.js?v=3.23.9',
  './js/core/purchase-approved-wire.v1.js?v=3.23.9',
  './js/core/purchase-action-policy.v1.js?v=3.24.2',
  './js/core/purchase-approved-writes.js?v=4.0.0',
  './js/core/purchase-commercial.js?v=4.0.0',
  './js/core/operational-writes.js?v=4.0.0',
  './js/core/chat-header-model.js?v=3.17.7',
  './js/core/chat-read-model.js?v=3.17.7',
  './js/core/chat-history.js?v=3.17.7',
  './js/core/sale-cost-correction.v1.js?v=3.16.11',
  './js/modules/sale-cost-editor.v1.js?v=3.17.7',
  './js/core/sale-costs.v1.js?v=3.23.17',
  './js/core/budget-conversion-costs.v1.js?v=3.16.11',
  './js/core/expense-state.v1.js?v=3.20.4',
  './js/core/salary-coverage-model.v1.js?v=3.20.12',
  './js/core/salary-coverage-read.v1.js?v=3.19.0',
  './js/modules/salary-coverage.v1.js?v=3.23.11',
  './js/modules/document-pdf-preview.v1.mjs',
  './js/core/inventory-count-model.v1.js?v=4.0.0',
  './css/chat-directs.v1.css?v=3.15.13',
  './css/ot-search.v1.css?v=3.15.13',
  './js/core/dashboard-startup-demand.v1.js?v=3.15.1',
  './js/core/print-layout.v1.js?v=3.21.3',
  './js/modules/purchase-order-search.v1.js?v=3.25.3',
  './js/core/purchase-order-export.v1.js?v=3.23.17',
  './js/core/dashboard-personal-hours.v1.js',
  './js/core/commission-presentation.v1.js?v=3.14.20',
  './js/core/dashboard-personal-notices.v1.js?v=3.23.5',
  './js/modules/dashboard-personal-notices.js?v=3.23.5',
  './css/dashboard-personal-notices.css?v=3.14.11',
  './css/payroll.css?v=3.14.7',
  './js/modules/bonus-concepts.js?v=3.14.6',
  './js/modules/bonus-grant.js?v=3.14.6',
  './js/core/bonus-quantity-model.js?v=3.14.6',
  './css/bonus-grant.css?v=3.14.6',
  './css/budget-presentation.css?v=3.20.11',
  './js/core/proposal-deck-model.js?v=3.20.15',
  './js/core/presentation-files.js?v=3.21.0',
  './js/core/budget-presentation-model.js?v=3.20.11',
  './js/modules/budget-presentation.js?v=4.0.0-hold1',
  './css/dashboard-privacy.css?v=3.14.5',
  './js/modules/dashboard-privacy.js?v=3.21.5',
  './js/core/foreground-session.js?v=3.13.2',
  './js/core/session-recovery.js?v=3.12.8-local-server',
  './js/core/permission-index.js?v=3.11.11',
  './js/core/user-directory.js?v=3.13.2-single-flight',
  './js/core/chat-security.js?v=3.11.11',
  './css/projects.css?v=3.18.4',
  './css/product-code-search.css?v=3.12.16',
  './js/modules/product-code-search.js?v=3.12.3',
  './js/modules/catalog-product-picker.js?v=3.25.3',
  './css/catalog-product-picker.css?v=3.24.2',
  './js/core/projects-model.js?v=3.18.4',
  './js/modules/projects.js?v=3.25.3',
  './js/core/public-catalog-entry.js?v=3.11.8-catalog-entry',
  './css/user-access.css?v=3.11.9',
  './js/core/user-access.js?v=3.12.3',
  './js/core/distribuidora-money.js?v=3.11.1',
  './css/surface-scroll.css?v=3.22.12',
  './css/receipt-annul.v4.css?v=4.0.0',
  './css/responsive-forms.css?v=3.12.11',
  './css/cuenta-corriente.css?v=3.12.13',
  './js/modules/roles-help.js?v=3.24.2',
  './css/roles-help.css?v=3.10.35',
  './js/core/domain-read-policy.js?v=3.10.34',
  './js/core/service-auth.js?v=3.12.20',
  './js/modules/catalog-promotions-config.js?v=3.21.15',
  './js/modules/distribuidora-sales-balance.js?v=3.25.3-insurance',
  './js/modules/nfc-reader.js?v=3.23.8',
  './js/vendor/zxing/zxing-browser-0.1.5.min.js',
  './js/modules/distributor-documents.js?v=3.25.3',
  './js/modules/catalog-order-periods-config.js?v=1',
  './js/modules/public-catalog-requests.js?v=3.23.11',
  './js/modules/public-catalog-share.js?v=3.11.1-usd',
  './js/core/data-readiness.js?v=3.25.3',
  './js/modules/employee-cash-receipt.js?v=3.19.15',
  './js/modules/exterior-user-lists.js?v=3.23.11',
  './',
  './index.html',
  './js/modules/paraguay-budget-margin.js?v=3.23.11',
  './css/loading-status.css?v=3.23.11',
  './css/v3-preview.css?v=4.0.0',
  './js/modules/budget-proposals.js?v=perf-31010',
  './js/modules/partial-invoices.js?v=1',
  './js/core/survey-summaries.v1.js?v=3.17.7',
  './js/modules/surveys.js?v=3.24.2',
  './css/surveys.css?v=3.23.17',
  './js/modules/search-filter-notice.js?v=3.18.4',
  './js/modules/comparacion-comercial.js?v=1',
  './js/modules/commercial-approval.js?v=3.9.29',
  './js/core/provider-writes.js?v=3.17.7',
  './js/core/v4/session.js?v=4.0.0',
  './js/core/v4/operation-registry.js?v=4.0.0',
  './js/core/v4/financial-confirmation.js?v=4.0.0',
  './js/core/v4/sale-observation-edit.js?v=4.0.0',
  './js/core/v4/client-address-edit.js?v=4.0.0-8335baeee2',
  './js/core/v4/commercial-observation-controller.js?v=4.0.0',
  './js/core/ot-personal-scope.js?v=3.14.0',
  './js/core/sale-payment-history.v1.js?v=3.22.0',
  './js/core/ot-checklist-model.js?v=3.22.16',
  './js/modules/ot-checklist-direct.js?v=3.22.16',
  './js/core/ot-fields-model.js?v=3.23.5',
  './js/modules/ot-fields-direct.js?v=4.0.0-b05e2b5',
  './js/modules/agenda-time-layout.v1.js?v=3.23.5',
  './js/modules/ot-fields-form.js?v=3.23.12',
  './js/core/v4/equipment-create-session.js?v=4.0.0',
  './js/app.v4.0.0.js',
  './js/core/v4/agenda-controller.js?v=4.0.0',
  './js/core/v4/agenda-bootstrap.js?v=4.0.0',
  './js/core/v4/receipt-joint.js?v=4.0.0',
  './js/core/v4/receipt-transport.js?v=4.0.0',
  './js/core/v4/receipt-annul-session.js?v=4.0.0',
  './js/core/v4/receipt-annul-host.js?v=4.0.0',
  './js/core/v4/receipt-bootstrap.js?v=4.0.0',
  './js/core/v4/financial-forms-host.js?v=4.0.0',
  './js/core/v4/bootstrap.js?v=4.0.0',
  './js/core/activity-period.v1.js',
  './js/core/dashboard-account-source.v1.js?v=3.14.19',
  './js/modules/navigation-back.js?v=3.10.20-home',
  './js/modules/product-url-import.js?v=4.0.0',
  './js/modules/keyboard-actions.js?v=3.14.3-sale-keyboard',
  './js/modules/sidebar-search.js?v=3.25.3',
  './js/modules/provider-verification.js?v=3.9.3',
  './js/modules/paraguay-config.js?v=3.17.7',
  './js/core/version.js',
  './js/core/version.v4.0.0.js',
  './js/core/loading-indicator.js?v=3.24.21',
  './js/core/login.js?v=2.0.154',
  './js/core/access-control.js?v=3.10.32',
  './js/core/labor-write-recovery.js?v=4.0.0',
  './js/core/bonus-payment-model.v1.js?v=3.18.4',
  './js/core/bonus-payment.v1.js?v=3.18.4',
  './js/core/financial-commands.js?v=3.25.5',
  './js/modules/item-row-order.js?v=perf-3105',
  './js/core/data-query.js?v=3.14.18',
  './js/modules/notifications.js?v=4.0.0-bell2',
  './js/modules/push-notifications.js?v=4.0.0',
  './js/modules/offline-core.js?v=3.12.20',
  './js/modules/commercial-drafts.js?v=3.25.3',
  './js/modules/chat-access.js?v=3.17.7',
  './js/modules/chat-presence.v2.js?v=3.16.11',
  './js/modules/chat-direct-contacts.v1.js?v=3.25.3',
  './js/modules/security-storage.js?v=3.13.2-foreground',
  './js/modules/catalog-cart-review.js?v=1',
  './js/modules/ai-learning.js?v=4.0.0',
  './js/modules/budget-exterior.js?v=3.8.1',
  './js/modules/product-query-guard.js?v=3.6.17',
  './js/modules/business-break-even.js?v=3.18.4',
  './push-sw.js',
  './js/core/private-finance-model.js?v=3.22.6-cycle',
  './js/core/private-finance-pdf.js?v=3.23.8',
  './js/core/private-finance-import-queue.js?v=3.12.6',
  './css/private-finance.css?v=3.23.8',
  './js/core/product-ranking.js?v=3.12.17',
  './css/product-ranking.css?v=3.12.17',
  './js/modules/product-ranking-dialog.js?v=3.12.17',
  './js/core/connection-monitor.js?v=3.17.0',
  './js/core/commercial-ownership.js?v=4.0.0-f2bda7f0ae',
  './js/core/postventa-demand-proposal.js?v=3.22.15',
  './js/core/commission-generation.js?v=3.23.2',
  './js/core/error-monitor.js?v=3.12.0-text',
  './js/core/relation-compatibility.js?v=2.0.154',
  './js/modules/treasury.js?v=3.25.3',
  './js/modules/ot-data-sync.js?v=3.22.16',
  './js/modules/finance-details.js?v=3.14.20',
  './js/modules/ot-workflow.js?v=3.22.18',
  './js/modules/dashboard-permissions.js?v=3.22.15',
  './js/modules/sales-metrics.js?v=2.0.289',
  './js/modules/commissions.js?v=3.25.3',
  './js/modules/sale-commission-assignment.js?v=3.20.9',
  './js/modules/image-paste-drop.js?v=2',
  './js/modules/quantity-wheel.js?v=2',
  './js/core/metrics-cache.js?v=perf-31010',
  './js/modules/ot-admin.js?v=3.23.12',
  './js/modules/dashboard-filters.js?v=3.17.12',
  './js/modules/activity-history.js?v=3.3.17',
  './js/core/payroll-source-snapshot.js?v=3.23.5',
  './js/core/payroll-legacy-sac-model.js?v=3.14.7',
  './js/modules/payroll-selector.js?v=3.14.7',
  './js/modules/configuration-mobile.js?v=3.11.0-keyboard-v3.14.19',
  './js/modules/sales-dashboard.js?v=3.17.12',
  './js/modules/dashboard-ot-layout.js?v=2.0.154',
  './js/modules/executive-charts.js?v=3.18.4',
  './js/modules/dashboard-layout.js?v=2.0.154',
  './js/modules/dashboard-polish.js?v=3.3.17',
  './js/modules/pwa-install.js?v=3.12.19-acciones',
  './js/modules/payroll-legacy-migration.js?v=history-20261022',
  './js/modules/payroll.js?v=3.23.5',
  './js/modules/payroll-legacy-sac.js?v=3.14.7',
  './js/modules/payroll-pending-review.js?v=3.14.7',
  './js/modules/maintenance-center.js?v=3.22.10',
  './js/modules/refactor-health.js?v=3.18.4',
  './js/modules/resizable-tables.js?v=3.18.13',
  './js/modules/grid-default-order.js?v=rendimiento-1',
  './js/core/dollar-history-scope.v1.js?v=3.14.18',
  './js/modules/dolar-month-chart.js?v=3.14.18-period',
  './js/modules/dolar-historico.js?v=3.14.18-period',
  './js/core/dollar-refresh.v1.js?v=3.16.16',
  './js/modules/page-transition.js?v=2.0.226',
  './js/modules/resource-monitor.js?v=3.3.17',
  './js/modules/role-guard.js?v=3.3.17',
  './js/modules/ot-stock-consumption.v1.js?v=3.19.3',
  './js/modules/ot-office-count.js?v=3.16.17',
  './js/modules/ot-original-product-correction.v1.js?v=3.25.3',
  './js/modules/release-tour.js?v=2.0.161',
  './js/modules/v3-launch.js?v=4.0.0',
  './js/modules/v3-visual-preview.js?v=4.0.0',
  './manifest.webmanifest',
  './nixa-icon-192.png',
  './nixa-icon-512.png',
  './js/core/commercial-form-data.v1.js?v=3.23.18',
  './js/core/manual-delivery-writer.v1.js?v=1',
  './js/modules/release-permissions.js?v=1',
  './js/core/sale-budget-transition.v1.js?v=1',
  './js/core/sale-return-capability.v1.js?v=1',
  './js/modules/ai-dictation.js?v=1',
  './js/core/image-attachment-standard.js?v=3.21.15',
  './js/v3/identity-index.js?v=3.0.0-shadow-v279',
  './js/v3/data-lifecycle.js?v=3.0.0-shadow-v279',
  './js/v3/domain-store.js?v=3.0.0-shadow-v279',
  './js/v3/product-provider-read-model.js?v=3.0.0-shadow-v279',
  './js/v3/record-repository.js?v=3.0.0-shadow-v279',
  './js/v3/attachment-task.js?v=3.0.0-shadow-v279',
  './js/v3/budget-read-model.js?v=3.19.0',
  './js/v3/sales-read-model.js?v=3.19.18',
  './js/v3/ot-read-model.js?v=3.0.0-shadow-v279',
  './js/v3/journey-audit.js?v=3.0.0-shadow-v279',
  './js/v3/migration-audit.js?v=3.0.0-shadow-v279',
  './js/v3/legacy-snapshot.js?v=3.0.0-shadow-v279',
  './js/v3/shadow-comparison.js?v=3.0.0-shadow-v279',
  './js/v3/feature-gates.js?v=3.0.0-shadow-v279',
  './js/v3-shadow-runtime.js?v=3.0.0-shadow-v279',
  './js/v3/app-bridge.js?v=3.0.0-shadow-v279',
  './js/v3/firebase-record-adapter.js?v=3.17.7',
  './js/v3/budget-integration.js?v=3.0.0-shadow-v279',
  './js/v3/sales-integration.js?v=3.0.0-shadow-v279',
  './js/v3/ot-integration.js?v=3.0.0-shadow-v279',
  './js/v3/product-provider-integration.js?v=3.0.0-shadow-v279',
  './js/modules/garantia-circuito.js?v=3.19.18-ot',
  './js/modules/performance-diagnostics.js?v=1',
  './js/catalog-promotions.js?v=20261011-edit',
  './js/core/client-history-audience.v1.js',
  './js/core/client-history-service-reader.v1.js',
  './js/modules/client-history-host.v1.js',
  './js/core/client-history-timeline-reader.v1.js',
  './js/core/client-history-credentials-context.v1.js',
  './js/modules/client-history-credentials-host.v1.js',
  './js/modules/client-history-original-actions.v1.js',
  './js/modules/client-history-bootstrap.v1.js?v=3.19.1',
  './js/core/sale-economics-model.v1.js',
  './js/core/v4/client-group-commercial.js?v=4.0.0-99fca9d410',
  './css/app.css?v=4.0.0-emp6',
  './css/proposal-deck.css?v=3.25.12',
  './css/proposal-share.css?v=3.25.10',
  './js/modules/commercial-document-controls.js?v=people2',
  './js/modules/private-finance-portal.js?v=4.0.0-min',
  './js/core/proposal-slide.js?v=3.25.10',
  './js/modules/proposal-share.js?v=3.25.10',
  './js/modules/private-finance-ui.js?v=4.0.0-min',
  './personal-finance.html?v=4.0.0-min',
  './js/core/firebase.js?v=3.23.10-stock1',
  './js/modules/action-permissions.js?v=3.25.18',
  './js/core/session-assets.js?v=3.25.18',
  './js/modules/ot-delivery-selection.v1.js?v=serie1',
  './js/modules/employee-purchases.js?v=6',
  './js/core/commercial-pages-reader.v1.js?v=4.0.0-3f04f8cf18-resume1',
  './js/modules/sales-indexed-host.v1.js?v=4.0.0-dashboard1-resume1',
  './js/modules/ot-material-custody.js?v=serie1',
  './js/modules/count-reader.js?v=4.0.0-stock2',
  './js/modules/inventory-count.js?v=3.25.18',
  './js/modules/serial-camera-scanner.js?v=3.25.19-ean',
  './js/modules/budget-presentation-view.js?v=4.0.0-stock2',
  './js/modules/proposal-deck.js?v=4.0.0-stock2',
  './js/modules/office-stock.js?v=4.0.0-stock2',
  './js/modules/office-stock-adapter.js?v=3.23.17-stock1',
  './js/core/labor-writes.js?v=4.0.0-history1',
  './js/core/guarded-writes.js?v=4.0.0-history1',
  './js/core/sale-writer.v1.js?v=4.0.0-history1',
  './js/modules/sale-history.v1.js?v=1',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(BUILD_CACHE)
      .then((cache) => cache.addAll(SHELL.map(path =>
        new Request(new URL(path, self.registration.scope), { cache: 'reload' })
      )))
      // La caché offline es opcional: un almacenamiento lleno/bloqueado no
      // debe impedir que una reparación online sustituya el worker anterior.
      .catch((error) => {
        if (!['QuotaExceededError','SecurityError','InvalidStateError','UnknownError','NotAllowedError'].includes(error?.name)) throw error;
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => /^sisventas-v\d/.test(key) && key !== BUILD_CACHE).map((key) => caches.delete(key)),
      ))
      .catch(() => {})
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if(url.origin===self.location.origin&&url.pathname==='/manifest.webmanifest'&&url.searchParams.has('sv_connection_probe'))return;
  // Las consultas de versión con marca temporal deben ir sólo a la red.
  if (url.origin === self.location.origin && (
    (url.pathname.endsWith('/js/core/version.js') && url.searchParams.has('_v')) ||
    (url.pathname.endsWith('/index.html') && url.searchParams.has('_version_fallback'))
  )) return;
  // Datos/PDF privados nunca se escriben en Cache Storage ni usan fallback.
  if(event.request.headers?.has('Authorization') || url.pathname.startsWith('/privado/finanzas')) return;
  if (url.origin === 'https://www.gstatic.com' && url.pathname.indexOf('/firebasejs/') >= 0) {
    event.respondWith(
      (async () => {
        let cache;
        try { cache = await caches.open(BUILD_CACHE); } catch (_error) {}
        // El SDK usa una versión exacta en la ruta: nunca cambia su contenido.
        let cached;
        try { cached = await cache?.match(event.request); } catch (_error) {}
        if (cached) return cached;
        try {
          const response = await fetch(new Request(event.request, { cache: 'no-store' }));
          if (response.ok && cache) {
            try { await cache.put(event.request, response.clone()); } catch (_error) {}
          }
          return response;
        } catch (_error) {
          return Response.error();
        }
      })(),
    );
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Los PDF generados en el cliente se guardan unos minutos en Cache Storage
  // y se sirven por una URL normal del propio origen. Esto evita que Chromium
  // bloquee las descargas iniciadas desde una vista previa blob:.
  if (url.pathname.indexOf('/__sisventas_pdf__/') === 0) {
    event.respondWith(
      caches.match(event.request).catch(() => undefined).then((response) => (
        response || new Response('PDF temporal no disponible', { status: 404 })
      )),
    );
    return;
  }

  // Código y estilos se revalidan en red, con respaldo de la misma compilación.
  const esArchivoCritico = event.request.mode === 'navigate'
    || /\/(?:index\.html|sw\.js|js\/.*\.m?js|css\/.*\.css)$/.test(url.pathname);
  const solicitudRed = esArchivoCritico
    ? new Request(event.request, { cache: 'no-store' })
    : event.request;

  event.respondWith(
    fetch(solicitudRed)
      .then((response) => {
        const copy = response.clone();
        if(response.ok && !/no-store|private/i.test(response.headers.get('cache-control')||'')) {
          const saved = caches.open(BUILD_CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
          if(event.waitUntil) event.waitUntil(saved);
        }
        return response;
      })
      .catch(async () => {
        // Un módulo con ?v= nuevo nunca se reemplaza por otro con ?v= antiguo.
        const guardado = await caches.match(event.request, { cacheName: BUILD_CACHE, ignoreSearch: event.request.mode === 'navigate' }).catch(() => undefined);
        if (guardado) return guardado;
        // El HTML solo recupera páginas: devolverlo como JavaScript rompe el arranque.
        if (event.request.mode === 'navigate') {
          const pagina = await caches.match('./index.html', { cacheName: BUILD_CACHE }).catch(() => undefined);
          if (pagina) return pagina;
        }
        return Response.error();
      }),
  );
});
