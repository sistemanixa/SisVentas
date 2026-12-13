FROM mcr.microsoft.com/playwright:v1.61.1-noble

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY index.js ./
COPY purchase-relations-projector.js purchase-projection-event.js ./
COPY purchase-exterior-source-shape-authority.js purchase-exterior-close-before.js purchase-exterior-close-event-contract.js purchase-exterior-close-projections.js purchase-exterior-source-shape.js ./
COPY commercial-models/purchase-exterior-close-money.v1.js ./commercial-models/
COPY purchase-approval-contract.js purchase-approval-materializer.js purchase-business-planner.js purchase-discarded-preparation-plan.js purchase-catalog-policy.js purchase-material-decisions-plan.js purchase-change-dispatcher.js purchase-manual-order-plan.js purchase-local-order-generation-plan.js purchase-preparation-cancel-plan.js purchase-preparation-cancel-input.js purchase-preparation-close-plan.js purchase-sale-preparation-input.js purchase-commercial-authority.js purchase-commercial-delta.js purchase-commercial-issuer.js purchase-commercial-projections.js purchase-commercial-projector.js purchase-commercial-request.js purchase-commercial-event-contract.js purchase-confirmation-plan.js purchase-order-generation-plan.js purchase-order-status-plan.js purchase-preparation-cost-plan.js purchase-receipt-plan.js purchase-receipt-projection-recovery-v4.js purchase-reconciliation-plan.js purchase-scalar-manifest.js ./
COPY commercial-models/purchase-approved-wire.v1.js commercial-models/purchase-local-quote.v1.js commercial-models/purchase-snapshot-costs.v1.js commercial-models/purchase-sale-preparation-model.v1.js commercial-models/purchase-sale-material-item.v1.js ./commercial-models/
COPY purchase-manual-row-identity.js purchase-split-recovery-input.js purchase-split-reference-guard.js purchase-split-write-guard.js purchase-preparation-split-plan.js purchase-legacy-journal-recovery-plan.js purchase-legacy-partial-recovery-plan.js ./

COPY commercial-admission.js ./
COPY commercial-response.js ./
COPY commercial-pages-model.js commercial-pages-projections.js commercial-creator-latest.js native-payment-summary.js ot-installation-display-delta.js ./
COPY dashboard-authority-policy-proposal.js dashboard-budget-projection-proposal.js dashboard-budget-incremental-plan-proposal.js ./
COPY dashboard-budget-activity-codec-proposal.js dashboard-budget-reader-proposal.js dashboard-budget-activity-reader-proposal.js dashboard-budget-notice-candidates-proposal.js ./
COPY dashboard-budget-writer-proposal.js dashboard-budget-read-view-augment-proposal.js dashboard-budget-sdk-dto-proposal.js ./
COPY dashboard-commercial-activity-proposal.js dashboard-commercial-activity-reader-proposal.js ./
COPY dashboard-rtdb-read-db.js ./
COPY client-history-model.js client-history-delta.js client-history-projections.js ./
COPY client-account-directory.js client-account-projection.js client-account-projections.js client-account-ledger.js client-account-statement.js ./
COPY client-account-embedded.js client-account-documents.js client-account-owner-evidence.js client-account-scope.js client-account-scope-plan.js ./
COPY commercial-collection-reader.js ./
COPY commission-event.js ./
COPY labor-commission-participant.js sale-commission-assignment.js commission-assignment-event.js commission-detail-projection.js commission-write-proof.js ./
COPY distributor-documents.js ./
COPY projects.js projects-model.js projects-list-store.js ./
COPY user-directory.js ./
COPY chat-operations.js ./
COPY chat-header-store.js ./
COPY user-access.js password-email.js password-policy.js ./
COPY tecnoprices-login.js budget-presentation-trial.js budget-presentation-trial-model.js ./
COPY oauth-authorization.js ./
COPY labor-calculations.js labor-operations.js labor-submissions.js labor-transaction.js ./
COPY sale-cost-correction.js sale-cost-correction-model.js ./
COPY labor-guard.js labor-index.js labor-rtdb-store.js labor-scoped-transaction.js labor-db.js labor-runtime.js labor-write-gateway.js purchase-legacy-stock-gateway.js labor-fence-policy.js labor-commission-limit.js ./
COPY ot-delivery-commit-protocol.js ot-delivery-attestation.js ot-material-state.js ot-physical-confirmation-model.js ot-general-consumption-exception.js ./
COPY ot-custody-held-authority.js client-account-operational-state.js ./
COPY operational-projections.js operational-read-model.js record-list-projections.js record-list-model.js ./
COPY labor-bonus-batch.js bonus-quantity-model.js ./
COPY labor-sac-batch.js payroll-legacy-sac-model.js ./
COPY labor-advance-discount.js ./
COPY employee-availability.js ./
COPY employee-directory.js ./
COPY personal-hours-reader.js ./
COPY personal-expenses.js ./
COPY bonus-payment.js bonus-payment-model.js expense-payment-adjustment.js ./
COPY admin-expense-create.js admin-expense-edit.js payment-membership-matcher.js payment-membership-index.js payment-snapshot.js payment-commands.js ./
COPY expense-clothing-link.js expense-clothing-model.js employee-resources.js employee-resources-policy.js employee-clothing-model.js expense-categories-model.js ./
COPY expense-removal-policy.js expense-removal-guard.js ./
COPY supplier-directory.js ./
COPY commission-calculations.js commission-operations.js commission-public-response.js ./
COPY commercial-sale-payments.js ./
COPY sale-payment-read-server.js ./
COPY commission-generation.js commission-generation-model.js commission-collection-proof.js commercial-ownership.js domain-read-policy.js ./
COPY commercial-models/ ./commercial-models/
COPY private-finance.js private-finance-model.js private-finance-storage.js ./
COPY catalog-request.js catalog-promotions.js ./
COPY ficha-producto.js ./
COPY proveedor-automatico.js ./
COPY nissei.js ./
COPY compras-paraguay.js ./
COPY conversion-proveedor.js ./
COPY consulta-cache.js navegador-compartido.js ./
COPY mercado-libre-omkar.js ./

ENV NODE_ENV=production
CMD ["npm", "start"]

COPY ot-office-count.js ot-office-count-model.js ot-stock-consumption-model.js ./
COPY ot-installed-product-command.js ot-installed-product-policy.js ot-material-correction-stock-model.js ./
COPY ot-summary-digest.js ot-closed-products.js ot-closed-commercial-extras.js ot-lifecycle.js ot-delivery.js ot-delivery-model.js ot-lifecycle-model.js ot-lifecycle-policy.js ot-material-rows-model.js ot-personal-scope.js ./
COPY ot-checklist-model.js ./

COPY sale-return-to-budget.js ./

COPY sale-delete-http-adapter.js sale-delete-command.js sale-delete-delivery-reversal.js sale-delete-relations.js sale-delete-fence.js sale-delete-activity.js sale-delete-preparation-link.js sale-delete-live-financial-evidence.js sale-delete-source-reader.js ./
COPY sale-delete-target-index.js sale-delete-target-index-delta.js sale-delete-targeted-evidence.js sale-delete-target-projections.js sale-delete-target-preparation.js sale-delete-target-preparation-http.js ./
COPY ot-fields-model.js ./
COPY sale-delete-target-commit.js ./
COPY sale-delete-target-financial.js ./
COPY sale-delete-authorization.js ./
COPY sale-delete-preparation-reader.js ./

COPY purchase-order-delete.js purchase-order-delete-model.js purchase-order-delete-review.js purchase-manual-delete-review.js purchase-draft-delete-policy.js ./

COPY ot-delete-command.js ot-delete-policy.js ot-delete-http-adapter.js ./
COPY ot-sale-create-command.js ot-duplicate-relink.js ./
COPY office-stock.js office-stock-read-model.js office-stock-policy.js office-stock-model.js office-stock-money.js ot-delete-authority.js ot-delete-operational-contract.js ot-delete-linked-plan.js ot-delete-operational-runtime.js ./

COPY client-history-access.js client-history-query.js client-history-http-adapter.js client-history-complete-page.js client-history-client.js ./

COPY sale-economics-validation.js sale-financial-dependencies-model.js sale-financial-dependencies-delta.js sale-financial-dependencies-projections.js sale-financial-dependencies-provider.js sale-financial-dependencies-protocol.js client-account-writer-protocol.js ./

COPY ot-additional-products-policy.js ./
COPY claim-delete-links.js claim-delete-command.js claim-delete-http-adapter.js claim-delete-policy.js claim-child-documentary-removal.js ./

COPY ot-delete-compound-projection.js ot-delete-compound-runtime.js ot-delete-stock-wire.js ot-delete-stock-transport.js ot-delete-stock-reversal-model.js ot-delete-stock-readiness.js ot-delete-stock-commit-protocol.js ot-delete-stock-sdk-transport.js ot-delete-stock-sdk-worker.js ot-delete-compound-command.js ot-delete-compound-plan.js ot-delete-prepare.js ot-delete-product-coverage.js ot-delete-stock-bindings.js ./

COPY product-picker-authority.js product-picker-facts.js product-picker-http.js product-picker-identity.js product-picker-ot-reference.js product-picker-rtdb-reader.js product-picker-runtime.js product-picker-search-model.js product-picker-source.js purchase-gather-draft-view.js purchase-gather-plan.js purchase-gather-reader.js purchase-gather-runtime.js purchase-gather-source.js ./
