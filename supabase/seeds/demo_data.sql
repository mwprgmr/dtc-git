-- ============================================================================
-- DTC Calibration Management System — Optional Idempotent Demo Data Seed
-- Dorar Tammam Contracting EST — Riyadh, Saudi Arabia
-- File: supabase/seeds/demo_data.sql
--
-- Usage:
--   Paste and run once in Supabase SQL Editor (after migrations 20261222000001
--   through 20261223000002). Re-running is safe (ON CONFLICT DO NOTHING).
--
--   All sample records use deterministic UUIDs prefixed with d7c00000-
--   so you can delete all demo rows later with the cleanup block at the bottom.
--
-- Note:
--   - Sample tolerances, uncertainties, and certificate references below are
--     illustrative training data ONLY and do not represent accredited results.
--   - No fake auth users, PDF blobs, or forged QA review approvals are inserted.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CUSTOMERS (3 Saudi industrial client organizations)
-- ----------------------------------------------------------------------------
INSERT INTO public.customers (id, name, contact_person, email, phone, address, city, country, is_active)
VALUES
  (
    'd7c00000-0001-4000-8000-000000000001',
    'Al-Faisal Petrochemical Services',
    'Eng. Khalid Al-Harbi',
    'khalid.harbi@alfaisal-petro.example',
    '+966 11 450 2180',
    'Second Industrial City, Street 42, Plot 118',
    'Riyadh',
    'Saudi Arabia',
    TRUE
  ),
  (
    'd7c00000-0001-4000-8000-000000000002',
    'Najd Precision Manufacturing Co.',
    'Sara Al-Qahtani',
    'qa@najd-precision.example',
    '+966 13 812 4490',
    'King Fahd Industrial Support Zone, Gate 4',
    'Dammam',
    'Saudi Arabia',
    TRUE
  ),
  (
    'd7c00000-0001-4000-8000-000000000003',
    'Red Sea Utilities & Power Ltd.',
    'Eng. Omar Al-Ghamdi',
    'metrology@redseautilities.example',
    '+966 12 643 9012',
    'Al-Khurma Maintenance Yard, Bldg B',
    'Jeddah',
    'Saudi Arabia',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. REFERENCE STANDARDS (3 traceable laboratory standards)
-- ----------------------------------------------------------------------------
INSERT INTO public.reference_standards (
  id, asset_tag, name, manufacturer, model, serial_number, category,
  certificate_number, traceability_source, calibration_date, next_due_date,
  measurement_range, accuracy_spec, uncertainty_statement, status, notes
)
VALUES
  (
    'd7c00000-0002-4000-8000-000000000001',
    'DTC-STD-P01',
    'Digital Reference Pressure Calibrator',
    'Fluke Calibration',
    '719Pro-300G',
    'FC-719-88412',
    'Pressure',
    'REF-CAL-2026-104',
    'DEMO — Traceable Reference Standard',
    CURRENT_DATE - INTERVAL '150 days',
    CURRENT_DATE + INTERVAL '215 days',
    '0 to 20 bar',
    '±0.025% FS',
    'Demo expanded uncertainty U = ±0.005 bar (k = 2)',
    'active',
    'Demo master pressure standard for pneumatic/hydraulic gauge checks.'
  ),
  (
    'd7c00000-0002-4000-8000-000000000002',
    'DTC-STD-E01',
    '6.5-Digit Reference Multimeter',
    'Keysight',
    '34465A',
    'MY59041207',
    'Electrical',
    'REF-CAL-2026-219',
    'DEMO — Traceable Reference Standard',
    CURRENT_DATE - INTERVAL '340 days',
    CURRENT_DATE + INTERVAL '25 days',
    '0 to 1000 V DC / 10 A',
    '±0.0035% of reading',
    'Demo expanded uncertainty U = ±0.002 V at 10 V DC (k = 2)',
    'active',
    'Due soon — schedule external recalibration.'
  ),
  (
    'd7c00000-0002-4000-8000-000000000003',
    'DTC-STD-T01',
    'Precision Dry-Well Temperature Calibrator',
    'Beamex',
    'FB350',
    'BMX-350-4419',
    'Temperature',
    'REF-CAL-2025-887',
    'DEMO — Traceable Reference Standard',
    CURRENT_DATE - INTERVAL '100 days',
    CURRENT_DATE + INTERVAL '265 days',
    '33 °C to 350 °C',
    '±0.2 °C',
    'Demo expanded uncertainty U = ±0.12 °C (k = 2)',
    'active',
    'Demo reference block for RTD/thermocouple sensor checks.'
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. INSTRUMENTS (6 assets spanning active, due soon, overdue, out_of_service)
-- ----------------------------------------------------------------------------
INSERT INTO public.instruments (
  id, customer_id, asset_tag, name, manufacturer, model, serial_number,
  category, measurement_range, accuracy_class, resolution, unit_of_measure,
  procedure_reference, department, location, calibration_interval_months,
  last_calibration_date, next_due_date, status, recall_status, notes
)
VALUES
  (
    'd7c00000-0003-4000-8000-000000000001',
    'd7c00000-0001-4000-8000-000000000001',
    'AFP-PG-101',
    'Process Pressure Gauge',
    'WIKA',
    '232.50',
    'WK-232-90144',
    'Pressure',
    '0 to 16 bar',
    'Class 1.0 (±1.0% FS)',
    '0.1 bar',
    'bar',
    'DTC-SOP-PRESS-01',
    'Compressor Bay',
    'Plant A — Line 2',
    12,
    CURRENT_DATE - INTERVAL '375 days',
    CURRENT_DATE - INTERVAL '10 days',
    'active',
    'overdue',
    'Demo overdue pressure gauge awaiting recalibration.'
  ),
  (
    'd7c00000-0003-4000-8000-000000000002',
    'd7c00000-0001-4000-8000-000000000001',
    'AFP-DMM-204',
    'Industrial Digital Multimeter',
    'Fluke',
    '87V',
    'FLK-87V-55210',
    'Electrical',
    '0 to 1000 V DC',
    '±0.05% + 1 digit',
    '0.001 V',
    'V',
    'DTC-SOP-ELEC-02',
    'Electrical Maintenance',
    'Workshop 1',
    12,
    CURRENT_DATE - INTERVAL '345 days',
    CURRENT_DATE + INTERVAL '20 days',
    'in_calibration',
    'due_soon',
    'Demo instrument currently in calibration workbench.'
  ),
  (
    'd7c00000-0003-4000-8000-000000000003',
    'd7c00000-0001-4000-8000-000000000002',
    'NPM-TW-012',
    'Adjustable Torque Wrench',
    'Norbar',
    'TTi100',
    'NRB-100-7741',
    'Torque',
    '20 to 100 N·m',
    '±3%',
    '0.5 N·m',
    'N·m',
    'DTC-SOP-TORQ-01',
    'Assembly Cell 3',
    'Hall B',
    12,
    CURRENT_DATE - INTERVAL '350 days',
    CURRENT_DATE + INTERVAL '15 days',
    'in_calibration',
    'due_soon',
    'Demo torque wrench pending QA review.'
  ),
  (
    'd7c00000-0003-4000-8000-000000000004',
    'd7c00000-0001-4000-8000-000000000002',
    'NPM-MC-007',
    'Outside Micrometer',
    'Mitutoyo',
    '293-240-30',
    'MTY-293-11820',
    'Dimensional',
    '0 to 25 mm',
    '±0.001 mm',
    '0.001 mm',
    'mm',
    'DTC-SOP-DIM-03',
    'Final Inspection',
    'QC Room',
    12,
    CURRENT_DATE - INTERVAL '30 days',
    CURRENT_DATE + INTERVAL '335 days',
    'active',
    'in_service',
    'Demo recently calibrated micrometer.'
  ),
  (
    'd7c00000-0003-4000-8000-000000000005',
    'd7c00000-0001-4000-8000-000000000003',
    'RSU-RTD-031',
    'RTD Temperature Transmitter',
    'Endress+Hauser',
    'iTEMP TMT82',
    'EH-T82-66201',
    'Temperature',
    '0 to 200 °C',
    '±0.2 °C',
    '0.01 °C',
    '°C',
    'DTC-SOP-TEMP-01',
    'Boiler Control',
    'Unit 2 — Header',
    6,
    CURRENT_DATE - INTERVAL '190 days',
    CURRENT_DATE - INTERVAL '8 days',
    'out_of_service',
    'overdue',
    'Demo unit flagged out-of-tolerance during as-found check.'
  ),
  (
    'd7c00000-0003-4000-8000-000000000006',
    'd7c00000-0001-4000-8000-000000000003',
    'RSU-PG-088',
    'Feedwater Pressure Transmitter',
    'Emerson Rosemount',
    '3051CD',
    'RM-3051-33418',
    'Pressure',
    '0 to 10 bar',
    '±0.075% span',
    '0.001 bar',
    'bar',
    'DTC-SOP-PRESS-02',
    'Feedwater Pump Skid',
    'Unit 1',
    12,
    CURRENT_DATE - INTERVAL '120 days',
    CURRENT_DATE + INTERVAL '245 days',
    'active',
    'in_service',
    'Demo active pressure transmitter in service.'
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. WORK ORDERS (4 orders covering scheduled, in_progress, pending_qa, completed)
--    Assigns first active internal staff profile (if one exists) as technician.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_tech_id UUID;
BEGIN
  SELECT id INTO v_tech_id
  FROM public.profiles
  WHERE is_active = TRUE
    AND role IN ('Technician', 'Admin', 'Manager')
  ORDER BY CASE role WHEN 'Technician' THEN 1 WHEN 'Manager' THEN 2 ELSE 3 END, created_at ASC
  LIMIT 1;

  INSERT INTO public.work_orders (
    id, reference_code, customer_id, instrument_id, assigned_technician_id,
    status, priority, scheduled_date, calibration_date, due_date, completed_at,
    received_at, received_condition, procedure_reference,
    environmental_temp_c, environmental_rh_pct, environmental_pressure_hpa,
    environmental_notes, as_found_status, as_left_status,
    adjustment_performed, adjustment_notes, technician_notes,
    coverage_factor_k, scope_notes
  )
  VALUES
    -- Scheduled (ready to open in workbench)
    (
      'd7c00000-0004-4000-8000-000000000001',
      'WO-DEMO-2026-001',
      'd7c00000-0001-4000-8000-000000000001',
      'd7c00000-0003-4000-8000-000000000001',
      v_tech_id,
      'scheduled',
      'high',
      CURRENT_DATE + INTERVAL '1 day',
      NULL,
      CURRENT_DATE + INTERVAL '5 days',
      NULL,
      NOW() - INTERVAL '1 day',
      'Glass intact, minor surface wear, zero offset visible.',
      'DTC-SOP-PRESS-01',
      NULL, NULL, NULL, NULL,
      'unrated', 'unrated',
      FALSE, NULL,
      'Demo scheduled pressure gauge calibration.',
      2.000,
      '5-point ascending calibration across 0–16 bar.'
    ),
    -- In progress (with multi-point readings, reference standard & GUM budget)
    (
      'd7c00000-0004-4000-8000-000000000002',
      'WO-DEMO-2026-002',
      'd7c00000-0001-4000-8000-000000000001',
      'd7c00000-0003-4000-8000-000000000002',
      v_tech_id,
      'in_progress',
      'normal',
      CURRENT_DATE - INTERVAL '1 day',
      CURRENT_DATE,
      CURRENT_DATE + INTERVAL '3 days',
      NULL,
      NOW() - INTERVAL '2 days',
      'Received with test leads in carrying case; clean condition.',
      'DTC-SOP-ELEC-02',
      21.4, 46.2, 948.5,
      'Stabilized for 4 hours inside lab bench zone.',
      'pass', 'pass',
      FALSE, NULL,
      'Demo in-progress electrical calibration. Ready to edit or submit for QA.',
      2.000,
      'DC Voltage verification at 0, 5, 10, 50, 100 V.'
    ),
    -- Pending QA (ready for QA review/approval)
    (
      'd7c00000-0004-4000-8000-000000000003',
      'WO-DEMO-2026-003',
      'd7c00000-0001-4000-8000-000000000002',
      'd7c00000-0003-4000-8000-000000000003',
      v_tech_id,
      'pending_qa',
      'normal',
      CURRENT_DATE - INTERVAL '3 days',
      CURRENT_DATE - INTERVAL '1 day',
      CURRENT_DATE + INTERVAL '2 days',
      NULL,
      NOW() - INTERVAL '4 days',
      'Good mechanical condition, ratchet smooth.',
      'DTC-SOP-TORQ-01',
      20.8, 44.0, 949.1,
      'Ambient recorded before and after test run.',
      'fail', 'pass',
      TRUE, 'Span adjusted clockwise by 1.2 N·m and re-verified as-left.',
      'Demo work order waiting in QA queue — approve to enable PDF certificate issuance.',
      2.000,
      'Clockwise torque verification at 20, 60, and 100 N·m.'
    ),
    -- Completed (ready to generate PDF certificate & QR code right away!)
    (
      'd7c00000-0004-4000-8000-000000000004',
      'WO-DEMO-2026-004',
      'd7c00000-0001-4000-8000-000000000002',
      'd7c00000-0003-4000-8000-000000000004',
      v_tech_id,
      'completed',
      'normal',
      CURRENT_DATE - INTERVAL '32 days',
      CURRENT_DATE - INTERVAL '30 days',
      CURRENT_DATE - INTERVAL '25 days',
      NOW() - INTERVAL '30 days',
      NOW() - INTERVAL '33 days',
      'Spindle and anvil faces cleaned; battery replaced prior to test.',
      'DTC-SOP-DIM-03',
      20.1, 45.5, 950.0,
      'Temperature-controlled dimensional room.',
      'pass', 'pass',
      FALSE, NULL,
      'Demo completed work order — open Certificate Designer to issue a real PDF + QR.',
      2.000,
      'Outside micrometer check against gauge blocks.'
    )
  ON CONFLICT (id) DO NOTHING;
END $$;

-- ----------------------------------------------------------------------------
-- 5. LINKED REFERENCE STANDARDS
-- ----------------------------------------------------------------------------
INSERT INTO public.work_order_reference_standards (
  id, work_order_id, reference_standard_id,
  certificate_number_snapshot, due_date_snapshot, traceability_snapshot
)
VALUES
  (
    'd7c00000-0005-4000-8000-000000000001',
    'd7c00000-0004-4000-8000-000000000002',
    'd7c00000-0002-4000-8000-000000000002',
    'REF-CAL-2026-219',
    CURRENT_DATE + INTERVAL '25 days',
    'DEMO — Traceable Reference Standard'
  ),
  (
    'd7c00000-0005-4000-8000-000000000002',
    'd7c00000-0004-4000-8000-000000000001',
    'd7c00000-0002-4000-8000-000000000001',
    'REF-CAL-2026-104',
    CURRENT_DATE + INTERVAL '215 days',
    'DEMO — Traceable Reference Standard'
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 6. CALIBRATION FUNCTIONS
-- ----------------------------------------------------------------------------
INSERT INTO public.calibration_functions (
  id, work_order_id, name, unit, range_min, range_max, full_scale_value,
  tolerance_mode, tolerance_value, tolerance_percent, guardband_percent, sort_order
)
VALUES
  (
    'd7c00000-0006-4000-8000-000000000001',
    'd7c00000-0004-4000-8000-000000000002',
    'DC Voltage',
    'V',
    0, 100, 100,
    'absolute',
    0.05,
    NULL,
    0,
    0
  ),
  (
    'd7c00000-0006-4000-8000-000000000002',
    'd7c00000-0004-4000-8000-000000000003',
    'Clockwise Torque',
    'N·m',
    20, 100, 100,
    'percent_reading',
    NULL,
    3.0,
    0,
    0
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 7. CALIBRATION MEASUREMENTS (As-Found & As-Left points)
-- ----------------------------------------------------------------------------
INSERT INTO public.calibration_measurements (
  id, work_order_id, function_id, reference_standard_id,
  point_index, direction, parameter_name, unit,
  nominal_value, reference_value, indicated_value,
  as_found_indicated, as_left_indicated,
  error_as_found, correction_as_found, deviation_as_found,
  error_as_left, correction_as_left, deviation_as_left,
  lower_limit, upper_limit, pass_fail_as_found, pass_fail_as_left,
  expanded_uncertainty, coverage_factor, notes
)
VALUES
  -- WO-DEMO-2026-002 (DC Voltage — all pass)
  (
    'd7c00000-0007-4000-8000-000000000001',
    'd7c00000-0004-4000-8000-000000000002',
    'd7c00000-0006-4000-8000-000000000001',
    'd7c00000-0002-4000-8000-000000000002',
    0, 'single', 'DC Voltage #1', 'V',
    '0.000', '0.000', '0.001',
    '0.001', '0.001',
    0.001, -0.001, 0.001,
    0.001, -0.001, 0.001,
    -0.05, 0.05, 'pass', 'pass',
    0.004, 2.000, 'Zero offset check'
  ),
  (
    'd7c00000-0007-4000-8000-000000000002',
    'd7c00000-0004-4000-8000-000000000002',
    'd7c00000-0006-4000-8000-000000000001',
    'd7c00000-0002-4000-8000-000000000002',
    1, 'single', 'DC Voltage #2', 'V',
    '10.000', '10.000', '10.004',
    '10.004', '10.004',
    0.004, -0.004, 0.004,
    0.004, -0.004, 0.004,
    9.95, 10.05, 'pass', 'pass',
    0.004, 2.000, 'Mid-low check'
  ),
  (
    'd7c00000-0007-4000-8000-000000000003',
    'd7c00000-0004-4000-8000-000000000002',
    'd7c00000-0006-4000-8000-000000000001',
    'd7c00000-0002-4000-8000-000000000002',
    2, 'single', 'DC Voltage #3', 'V',
    '50.000', '50.000', '50.012',
    '50.012', '50.012',
    0.012, -0.012, 0.012,
    0.012, -0.012, 0.012,
    49.95, 50.05, 'pass', 'pass',
    0.006, 2.000, 'Nominal working range'
  ),
  (
    'd7c00000-0007-4000-8000-000000000004',
    'd7c00000-0004-4000-8000-000000000002',
    'd7c00000-0006-4000-8000-000000000001',
    'd7c00000-0002-4000-8000-000000000002',
    3, 'single', 'DC Voltage #4', 'V',
    '100.000', '100.000', '100.019',
    '100.019', '100.019',
    0.019, -0.019, 0.019,
    0.019, -0.019, 0.019,
    99.95, 100.05, 'pass', 'pass',
    0.008, 2.000, 'Full-scale point'
  ),
  -- WO-DEMO-2026-003 (Torque Wrench — as-found fail adjusted to as-left pass)
  (
    'd7c00000-0007-4000-8000-000000000005',
    'd7c00000-0004-4000-8000-000000000003',
    'd7c00000-0006-4000-8000-000000000002',
    NULL,
    0, 'up', 'Torque 20%', 'N·m',
    '20.0', '20.0', '20.2',
    '20.3', '20.2',
    0.3, -0.3, 0.3,
    0.2, -0.2, 0.2,
    19.4, 20.6, 'pass', 'pass',
    0.18, 2.000, 'Low point'
  ),
  (
    'd7c00000-0007-4000-8000-000000000006',
    'd7c00000-0004-4000-8000-000000000003',
    'd7c00000-0006-4000-8000-000000000002',
    NULL,
    1, 'up', 'Torque 60%', 'N·m',
    '60.0', '60.0', '60.5',
    '62.4', '60.5',
    2.4, -2.4, 2.4,
    0.5, -0.5, 0.5,
    58.2, 61.8, 'fail', 'pass',
    0.28, 2.000, 'Adjusted spring preload and re-checked'
  ),
  (
    'd7c00000-0007-4000-8000-000000000007',
    'd7c00000-0004-4000-8000-000000000003',
    'd7c00000-0006-4000-8000-000000000002',
    NULL,
    2, 'up', 'Torque 100%', 'N·m',
    '100.0', '100.0', '100.8',
    '103.5', '100.8',
    3.5, -3.5, 3.5,
    0.8, -0.8, 0.8,
    97.0, 103.0, 'fail', 'pass',
    0.42, 2.000, 'Returned inside ±3% limit after adjustment'
  ),
  -- WO-DEMO-2026-004 (Completed micrometer)
  (
    'd7c00000-0007-4000-8000-000000000008',
    'd7c00000-0004-4000-8000-000000000004',
    NULL,
    NULL,
    0, 'single', 'Gauge Block 10.000 mm', 'mm',
    '10.000', '10.000', '10.000',
    '10.000', '10.000',
    0.000, 0.000, 0.000,
    0.000, 0.000, 0.000,
    9.999, 10.001, 'pass', 'pass',
    0.0008, 2.000, 'Zero deviation recorded'
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 8. GUM UNCERTAINTY BUDGET (for WO-DEMO-2026-002 DC Voltage)
-- ----------------------------------------------------------------------------
INSERT INTO public.calibration_uncertainty_budgets (
  id, work_order_id, function_id, source_name, uncertainty_type,
  distribution, half_width_value, divisor, sensitivity_coeff,
  degrees_of_freedom, unit, standard_uncertainty, contribution_sq, notes
)
VALUES
  (
    'd7c00000-0008-4000-8000-000000000001',
    'd7c00000-0004-4000-8000-000000000002',
    'd7c00000-0006-4000-8000-000000000001',
    'Reference standard certificate U (k=2)',
    'B',
    'normal',
    0.002,
    2.0,
    1.0,
    NULL,
    'V',
    0.001,
    0.000001,
    'Demo certificate uncertainty contribution.'
  ),
  (
    'd7c00000-0008-4000-8000-000000000002',
    'd7c00000-0004-4000-8000-000000000002',
    'd7c00000-0006-4000-8000-000000000001',
    'UUT display resolution (0.001 V)',
    'B',
    'rectangular',
    0.0005,
    1.7320508,
    1.0,
    NULL,
    'V',
    0.000288675,
    0.000000083333,
    'Half of least significant digit.'
  ),
  (
    'd7c00000-0008-4000-8000-000000000003',
    'd7c00000-0004-4000-8000-000000000002',
    'd7c00000-0006-4000-8000-000000000001',
    'Repeatability (demo 5-reading spread)',
    'A',
    'normal',
    0.0012,
    1.0,
    1.0,
    4,
    'V',
    0.0012,
    0.00000144,
    'Type A standard uncertainty of mean.'
  )
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 9. OOT / CAPA EVENTS (2 realistic records)
-- ----------------------------------------------------------------------------
INSERT INTO public.oot_events (
  id, work_order_id, instrument_id, severity, status, description,
  as_found_summary, root_cause, corrective_action, preventive_action, due_date
)
VALUES
  (
    'd7c00000-0009-4000-8000-000000000001',
    'd7c00000-0004-4000-8000-000000000003',
    'd7c00000-0003-4000-8000-000000000003',
    'major',
    'under_review',
    'Torque wrench exceeded ±3% tolerance at 60% and 100% as-found test points (+4.0% / +3.5%).',
    'As-found FAIL at 60 N·m (62.4) and 100 N·m (103.5); adjusted to PASS as-left.',
    'Spring fatigue after high-cycle production use.',
    'Adjusted calibration spring and verified full as-left sweep within ±3%.',
    'Shorten recall interval from 12 months to 6 months if drift repeats.',
    CURRENT_DATE + INTERVAL '14 days'
  ),
  (
    'd7c00000-0009-4000-8000-000000000002',
    NULL,
    'd7c00000-0003-4000-8000-000000000005',
    'critical',
    'open',
    'Boiler RTD transmitter showed +1.4 °C drift during routine verification check.',
    'Out of service pending customer impact assessment.',
    'Pending sensor insulation inspection.',
    'Quarantine unit and schedule replacement sensor calibration.',
    NULL,
    CURRENT_DATE + INTERVAL '7 days'
  )
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- CLEANUP (Uncomment and run ONLY if you want to remove all demo data later)
-- ============================================================================
-- DELETE FROM public.oot_events WHERE id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.calibration_uncertainty_budgets WHERE id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.calibration_measurements WHERE id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.calibration_functions WHERE id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.work_order_reference_standards WHERE id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.certificates WHERE work_order_id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.work_orders WHERE id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.instruments WHERE id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.reference_standards WHERE id::TEXT LIKE 'd7c00000-%';
-- DELETE FROM public.customers WHERE id::TEXT LIKE 'd7c00000-%';
