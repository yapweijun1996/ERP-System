-- PostgreSQL production-only tenant isolation.
-- Apply after Drizzle migrations and run the API as a non-superuser,
-- non-BYPASSRLS role. The API sets app.master_fn/app.company_fn with
-- SET LOCAL (via set_config(..., true)) inside every business transaction.
-- PGlite does not apply this file.

BEGIN;

DO $$
DECLARE
  table_name text;
  company_tables text[] := ARRAY[
    'tax_rule',
    'product', 'stock_level', 'stock_movement', 'stock_valuation_layer', 'stock_valuation_consumption', 'inventory_reorder_rule', 'warehouse',
    'warehouse_bin', 'inventory_lot', 'inventory_serial', 'stock_location_balance',
    'inventory_adjustment', 'inventory_adjustment_line',
    'stock_transfer', 'stock_transfer_line',
    'warehouse_pick', 'warehouse_pick_line', 'stock_reservation',
    'work_center', 'manufacturing_bom', 'bom_version', 'bom_component',
    'manufacturing_routing', 'routing_operation',
    'work_order', 'work_order_material', 'work_order_operation',
    'mrp_run', 'mrp_suggestion',
    'quality_inspection_plan', 'quality_inspection_plan_item',
    'quality_inspection', 'quality_inspection_result',
    'quality_ncr', 'quality_corrective_action',
    'customer', 'invoice', 'sales_order', 'sales_order_approval', 'sales_order_line',
    'sales_enquiry', 'sales_enquiry_line', 'sales_quotation', 'sales_quotation_line',
    'sales_delivery', 'sales_delivery_line',
    'sales_return', 'sales_return_line', 'sales_credit_note', 'sales_credit_note_line',
    'customer_receipt', 'receivable_settlement',
    'sales_debit_note',
    'sales_price_list', 'sales_price_list_line', 'sales_discount_rule',
    'sales_credit_profile',
    'sales_commission_plan', 'sales_commission_run', 'sales_commission_line',
    'sales_commission_source',
    'account', 'gl_entry', 'journal_header', 'journal_line',
    'bank_statement', 'bank_statement_line',
    'goods_receipt', 'purchase_order', 'purchase_order_approval', 'purchase_order_line',
    'purchase_requisition', 'purchase_requisition_line',
    'purchase_rfq', 'purchase_rfq_line', 'purchase_rfq_supplier',
    'purchase_return', 'purchase_return_line',
    'supplier', 'supplier_invoice', 'supplier_quotation', 'supplier_quotation_line',
    'supplier_credit_note', 'supplier_credit_note_line', 'supplier_debit_note',
    'supplier_price_list', 'supplier_price_list_line',
    'landed_cost', 'landed_cost_line',
    'bank_receipt', 'payment_voucher', 'payment_voucher_line',
    'activity', 'opportunity', 'contact',
    'asset', 'depreciation_run', 'depreciation_run_line',
    'employee', 'hr_business_unit', 'hr_position', 'employee_activation_secret', 'employee_account_handoff',
    'staff_appointment', 'staff_appointment_reminder', 'staff_appointment_outbound_event',
    'employee_hierarchy_scope', 'working_calendar', 'working_calendar_version',
    'calendar_holiday', 'leave_type', 'leave_policy_version', 'leave_balance_entry',
    'leave_request', 'leave_request_revision', 'leave_request_event', 'leave_evidence',
    'leave_cancellation_request',
    'approval_policy', 'approval_policy_version', 'approval_policy_step',
    'approval_instance', 'approval_instance_step', 'approval_decision',
    'approval_instance_event', 'approval_delegation', 'approval_capacity_snapshot',
    'leave_capacity_rule',
    'calendar_outbound_connection', 'calendar_outbound_event',
    'managed_document', 'document_version', 'document_blob', 'document_file_location',
    'document_processing_policy', 'document_scan_job', 'document_extraction',
    'document_extraction_field', 'receipt_upload_authorization', 'receipt_inbox_item',
    'document_governance_event', 'document_correction',
    'document_purge_request', 'document_tombstone', 'document_access_event',
    'company_receipt',
    'company_receipt_pack', 'company_receipt_pack_governance_event',
    'company_receipt_pack_purge_request', 'company_receipt_pack_tombstone',
    'expense_category', 'expense_policy', 'expense_policy_version',
    'expense_line_policy_snapshot', 'expense_bank_charge_override',
    'expense_claim', 'expense_claim_line', 'expense_allocation',
    'expense_claim_submission_authorization', 'expense_claim_revision',
    'expense_claim_event', 'expense_control_policy_version',
    'expense_line_control_assessment', 'expense_duplicate_signal',
    'expense_duplicate_override', 'expense_line_approval',
    'corporate_card_import', 'corporate_card_transaction',
    'corporate_card_match_candidate', 'corporate_card_follow_up',
    'corporate_card_event',
    'expense_allowance_policy_version', 'expense_allowance_calculation',
    'cash_advance', 'cash_advance_application', 'cash_advance_posting',
    'cash_advance_event',
    'expense_posting', 'expense_posting_leg',
    'employee_payout_profile', 'employee_payout_profile_event',
    'reimbursement_payment_batch', 'reimbursement_payment_batch_line',
    'reimbursement_payment_batch_event',
    'reimbursement_bank_template_version', 'reimbursement_bank_export',
    'reimbursement_bank_export_line', 'reimbursement_bank_export_access_event',
    'reimbursement_bank_result_import', 'reimbursement_bank_line_result',
    'reimbursement_settlement',
    'tax_evidence_snapshot', 'tax_evidence_snapshot_line',
    'tax_evidence_snapshot_document', 'tax_evidence_report_job',
    'tax_evidence_artifact', 'tax_evidence_access_event',
    'tax_evidence_retention_policy', 'tax_evidence_pack',
    'tax_evidence_pack_legal_hold_event',
    'project', 'progress_claim', 'project_time_entry',
    'service_contract', 'service_ticket',
    'product_case', 'product_case_evidence', 'product_case_event', 'feedback_reference',
    'payroll_run', 'payroll_run_line', 'payroll_leave_source', 'payroll_run_leave_source',
    'app_notification',
    'integration_connector',
    'company_policy', 'company_profile',
    'role_resource_scope', 'user_permission_override', 'company_module',
    'staff_onboarding_draft', 'company_onboarding',
    'onboarding_import_job', 'onboarding_import_row',
    'document_sequence',
    'accounting_period',
    'financial_statement_account_map',
    'budget_version', 'budget_line',
    'consolidation_rate',
    'report_job', 'report_artifact',
    'api_idempotency',
    'import_job', 'import_job_row', 'import_row_error',
    'agent_principal', 'agent_grant', 'agent_credential', 'agent_execution_intent',
    'agent_knowledge_document', 'agent_provider_config',
    'agent_workflow_run', 'agent_workflow_step'
  ];
BEGIN
  FOREACH table_name IN ARRAY company_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_scope ON %I', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_scope ON %I
       USING (
         (
           master_fn = current_setting(''app.master_fn'', true)
           AND company_fn = current_setting(''app.company_fn'', true)
         )
         OR (
           (%L AND current_setting(''app.reporting_worker'', true) = ''on'')
           OR (%L AND current_setting(''app.document_worker'', true) = ''on'')
           OR (%L AND current_setting(''app.calendar_worker'', true) = ''on'')
           OR (%L AND current_setting(''app.agent_worker'', true) = ''on'')
           OR (%L AND current_setting(''app.agent_issuer'', true) = ''on'')
         )
       )
       WITH CHECK (
         (
           master_fn = current_setting(''app.master_fn'', true)
           AND company_fn = current_setting(''app.company_fn'', true)
         )
         OR (
           (%L AND current_setting(''app.reporting_worker'', true) = ''on'')
           OR (%L AND current_setting(''app.document_worker'', true) = ''on'')
           OR (%L AND current_setting(''app.calendar_worker'', true) = ''on'')
           OR (%L AND current_setting(''app.agent_worker'', true) = ''on'')
           OR (%L AND current_setting(''app.agent_issuer'', true) = ''on'')
         )
       )',
      table_name,
      table_name IN ('report_job', 'report_artifact', 'tax_evidence_report_job'),
      table_name IN ('document_scan_job', 'document_extraction'),
      table_name IN (
        'employee', 'leave_request', 'staff_appointment', 'staff_appointment_reminder',
        'staff_appointment_outbound_event', 'calendar_outbound_connection',
        'calendar_outbound_event', 'app_notification'
      ),
      table_name IN ('agent_principal', 'agent_grant', 'agent_execution_intent', 'agent_workflow_run', 'agent_workflow_step'),
      table_name IN ('agent_principal', 'agent_credential', 'agent_provider_config'),
      table_name IN ('report_job', 'report_artifact', 'tax_evidence_report_job'),
      table_name IN ('document_scan_job', 'document_extraction'),
      table_name IN (
        'employee', 'leave_request', 'staff_appointment', 'staff_appointment_reminder',
        'staff_appointment_outbound_event', 'calendar_outbound_connection',
        'calendar_outbound_event', 'app_notification'
      ),
      table_name IN ('agent_principal', 'agent_grant', 'agent_execution_intent', 'agent_workflow_run', 'agent_workflow_step'),
      table_name IN ('agent_principal', 'agent_credential', 'agent_provider_config')
    );
  END LOOP;
END $$;

-- Case history is append-only even if a runtime role has generic table DML.
-- Reapplying this overlay after migrations preserves the guard.
CREATE OR REPLACE FUNCTION reject_product_case_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'product_case_event is append-only' USING ERRCODE = '55000';
END;
$$;
DROP TRIGGER IF EXISTS product_case_event_immutable ON product_case_event;
CREATE TRIGGER product_case_event_immutable
BEFORE UPDATE OR DELETE ON product_case_event
FOR EACH ROW EXECUTE FUNCTION reject_product_case_event_mutation();

CREATE OR REPLACE FUNCTION reject_product_case_evidence_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'product_case_evidence is append-only' USING ERRCODE = '55000';
END;
$$;
DROP TRIGGER IF EXISTS product_case_evidence_immutable ON product_case_evidence;
CREATE TRIGGER product_case_evidence_immutable
BEFORE UPDATE OR DELETE ON product_case_evidence
FOR EACH ROW EXECUTE FUNCTION reject_product_case_evidence_mutation();

-- The generic tenant_scope policy intentionally excludes these tenant-keyed
-- security/configuration/control-plane tables. Keep every exemption explicit;
-- the local coverage check fails if another tenant-keyed table is omitted.
-- RLS_EXEMPT_TABLES: company role audit_log outbox_event user_invitation
-- RLS_EXEMPT_TABLES: support_access_grant user_company_role_scope platform_simulation_session
-- RLS_EXEMPT_TABLES: platform_break_glass_window platform_tenant_access_session
-- The excluded tables are not exposed through generic business resources and
-- require separately restricted grants on the API database role. audit_log
-- remains insert/select only to that role.

COMMIT;
