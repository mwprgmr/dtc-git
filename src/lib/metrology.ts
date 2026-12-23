/**
 * Shared pure metrology calculation & GUM uncertainty utilities.
 * Zero invented tolerances, zero hardcoded accuracy specifications, zero compliance claims.
 * Every limit and uncertainty contributor must be explicitly entered by laboratory staff.
 */

export type ToleranceMode =
  | 'none'
  | 'absolute'
  | 'percent_reading'
  | 'percent_fs'
  | 'explicit_range';

export type AcceptanceResult = 'unrated' | 'pass' | 'fail' | 'marginal';

export type UncertaintyDistribution =
  | 'normal'
  | 'rectangular'
  | 'triangular'
  | 'u_shaped'
  | 'custom';

export interface ToleranceSpec {
  mode: ToleranceMode;
  toleranceValue?: number | null;
  tolerancePercent?: number | null;
  fullScaleValue?: number | null;
  explicitLower?: number | null;
  explicitUpper?: number | null;
  guardbandPercent?: number | null;
}

export interface PointCalculationInput {
  nominal?: string | number | null;
  reference?: string | number | null;
  asFound?: string | number | null;
  asLeft?: string | number | null;
  tolerance?: ToleranceSpec;
}

export interface PointCalculationOutput {
  errorAsFound: number | null;
  correctionAsFound: number | null;
  deviationAsFound: number | null;
  errorAsLeft: number | null;
  correctionAsLeft: number | null;
  deviationAsLeft: number | null;
  lowerLimit: number | null;
  upperLimit: number | null;
  passFailAsFound: AcceptanceResult;
  passFailAsLeft: AcceptanceResult;
}

export interface UncertaintyContributorInput {
  id?: string;
  source_name: string;
  uncertainty_type: 'A' | 'B';
  distribution: UncertaintyDistribution;
  half_width_value: number;
  divisor?: number | null;
  sensitivity_coeff?: number | null;
  degrees_of_freedom?: number | null;
}

export interface UncertaintyContributorResult extends UncertaintyContributorInput {
  divisor: number;
  sensitivity_coeff: number;
  standard_uncertainty: number;
  contribution_sq: number;
  percent_contribution: number;
}

export interface UncertaintyBudgetSummary {
  contributors: UncertaintyContributorResult[];
  combinedStandardUncertainty: number;
  coverageFactorK: number;
  effectiveDegreesOfFreedom: number | null;
  expandedUncertainty: number;
}

export function parseNumeric(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const trimmed = value.trim().replace(/,/g, '');
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function roundTo(value: number, decimals = 6): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function distributionDivisor(
  distribution: UncertaintyDistribution,
  customDivisor?: number | null
): number {
  switch (distribution) {
    case 'normal':
      return customDivisor && customDivisor > 0 ? customDivisor : 1;
    case 'rectangular':
      return Math.sqrt(3);
    case 'triangular':
      return Math.sqrt(6);
    case 'u_shaped':
      return Math.sqrt(2);
    case 'custom':
    default:
      return customDivisor && customDivisor > 0 ? customDivisor : 1;
  }
}

export function computeToleranceLimits(
  reference: number | null,
  nominal: number | null,
  spec?: ToleranceSpec
): { lower: number | null; upper: number | null } {
  if (!spec || spec.mode === 'none') {
    return { lower: null, upper: null };
  }

  if (spec.mode === 'explicit_range') {
    const lo = parseNumeric(spec.explicitLower);
    const hi = parseNumeric(spec.explicitUpper);
    return {
      lower: lo !== null ? roundTo(lo) : null,
      upper: hi !== null ? roundTo(hi) : null,
    };
  }

  const base = reference ?? nominal;
  if (base === null) return { lower: null, upper: null };

  let halfBand: number | null = null;
  if (spec.mode === 'absolute') {
    const val = parseNumeric(spec.toleranceValue);
    halfBand = val !== null ? Math.abs(val) : null;
  } else if (spec.mode === 'percent_reading') {
    const pct = parseNumeric(spec.tolerancePercent);
    halfBand = pct !== null ? Math.abs(base * (pct / 100)) : null;
  } else if (spec.mode === 'percent_fs') {
    const pct = parseNumeric(spec.tolerancePercent);
    const fs = parseNumeric(spec.fullScaleValue);
    halfBand = pct !== null && fs !== null ? Math.abs(fs * (pct / 100)) : null;
  }

  if (halfBand === null) return { lower: null, upper: null };

  return {
    lower: roundTo(base - halfBand),
    upper: roundTo(base + halfBand),
  };
}

export function evaluateAcceptance(
  indicated: number | null,
  lowerLimit: number | null,
  upperLimit: number | null,
  guardbandPercent = 0
): AcceptanceResult {
  if (indicated === null || lowerLimit === null || upperLimit === null) {
    return 'unrated';
  }
  if (upperLimit < lowerLimit) return 'unrated';

  if (indicated < lowerLimit || indicated > upperLimit) {
    return 'fail';
  }

  const gb = Math.max(0, Math.min(99, guardbandPercent || 0));
  if (gb > 0) {
    const halfWidth = (upperLimit - lowerLimit) / 2;
    const margin = halfWidth * (gb / 100);
    if (indicated < lowerLimit + margin || indicated > upperLimit - margin) {
      return 'marginal';
    }
  }

  return 'pass';
}

export function calculatePointMetrics(input: PointCalculationInput): PointCalculationOutput {
  const nominal = parseNumeric(input.nominal);
  const reference = parseNumeric(input.reference);
  const asFound = parseNumeric(input.asFound);
  const asLeft = parseNumeric(input.asLeft);

  const errorAsFound = asFound !== null && reference !== null ? roundTo(asFound - reference) : null;
  const correctionAsFound = errorAsFound !== null ? roundTo(-errorAsFound) : null;
  const deviationAsFound = asFound !== null && nominal !== null ? roundTo(asFound - nominal) : null;

  const errorAsLeft = asLeft !== null && reference !== null ? roundTo(asLeft - reference) : null;
  const correctionAsLeft = errorAsLeft !== null ? roundTo(-errorAsLeft) : null;
  const deviationAsLeft = asLeft !== null && nominal !== null ? roundTo(asLeft - nominal) : null;

  const limits = computeToleranceLimits(reference, nominal, input.tolerance);
  const gb = parseNumeric(input.tolerance?.guardbandPercent) ?? 0;

  return {
    errorAsFound,
    correctionAsFound,
    deviationAsFound,
    errorAsLeft,
    correctionAsLeft,
    deviationAsLeft,
    lowerLimit: limits.lower,
    upperLimit: limits.upper,
    passFailAsFound: evaluateAcceptance(asFound, limits.lower, limits.upper, gb),
    passFailAsLeft: evaluateAcceptance(asLeft, limits.lower, limits.upper, gb),
  };
}

export function summarizeAcceptance(results: AcceptanceResult[]): AcceptanceResult {
  const rated = results.filter((r) => r !== 'unrated');
  if (rated.length === 0) return 'unrated';
  if (rated.includes('fail')) return 'fail';
  if (rated.includes('marginal')) return 'marginal';
  return 'pass';
}

/**
 * GUM (JCGM 100) root-sum-square combined uncertainty calculator with optional
 * Welch-Satterthwaite effective degrees of freedom.
 */
export function calculateUncertaintyBudget(
  items: UncertaintyContributorInput[],
  coverageFactorK = 2
): UncertaintyBudgetSummary {
  const safeK = Number.isFinite(coverageFactorK) && coverageFactorK > 0 ? coverageFactorK : 2;

  const provisional = items.map((item) => {
    const a = Number.isFinite(item.half_width_value) ? Math.abs(item.half_width_value) : 0;
    const d = distributionDivisor(item.distribution, item.divisor);
    const c =
      item.sensitivity_coeff !== null &&
      item.sensitivity_coeff !== undefined &&
      Number.isFinite(item.sensitivity_coeff)
        ? item.sensitivity_coeff
        : 1;
    const ui = (a / d) * Math.abs(c);
    const sq = ui * ui;
    return {
      ...item,
      divisor: roundTo(d, 5),
      sensitivity_coeff: roundTo(c, 5),
      standard_uncertainty: roundTo(ui, 6),
      contribution_sq: roundTo(sq, 10),
      _rawUi: ui,
      _rawSq: sq,
    };
  });

  const sumSq = provisional.reduce((acc, row) => acc + row._rawSq, 0);
  const uc = Math.sqrt(sumSq);

  // Welch-Satterthwaite denominator: sum(u_i^4 / nu_i) only if at least one finite DoF exists
  let wsDenom = 0;
  let hasFiniteDof = false;
  for (const row of provisional) {
    const dof = parseNumeric(row.degrees_of_freedom);
    if (dof !== null && dof > 0 && row._rawUi > 0) {
      hasFiniteDof = true;
      wsDenom += Math.pow(row._rawUi, 4) / dof;
    }
  }

  const vEff = hasFiniteDof && wsDenom > 0 ? Math.floor(Math.pow(uc, 4) / wsDenom) : null;
  const expanded = roundTo(uc * safeK, 6);

  const contributors: UncertaintyContributorResult[] = provisional.map((row) => ({
    id: row.id,
    source_name: row.source_name,
    uncertainty_type: row.uncertainty_type,
    distribution: row.distribution,
    half_width_value: row.half_width_value,
    divisor: row.divisor,
    sensitivity_coeff: row.sensitivity_coeff,
    degrees_of_freedom: row.degrees_of_freedom ?? null,
    standard_uncertainty: row.standard_uncertainty,
    contribution_sq: row.contribution_sq,
    percent_contribution: sumSq > 0 ? roundTo((row._rawSq / sumSq) * 100, 1) : 0,
  }));

  return {
    contributors,
    combinedStandardUncertainty: roundTo(uc, 6),
    coverageFactorK: roundTo(safeK, 3),
    effectiveDegreesOfFreedom: vEff,
    expandedUncertainty: expanded,
  };
}

/**
 * Deterministic UTC calendar addition with month-end clamping
 * (e.g., 2026-01-31 + 1 month => 2026-02-28).
 */
export function calculateNextDueDate(
  calibrationDateIso: string | null | undefined,
  intervalMonths: number | null | undefined
): string | null {
  if (!calibrationDateIso || !intervalMonths || intervalMonths <= 0) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(calibrationDateIso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);

  const targetTotalMonths = year * 12 + monthIdx + Math.round(intervalMonths);
  const targetYear = Math.floor(targetTotalMonths / 12);
  const targetMonthIdx = targetTotalMonths % 12;
  const lastDayOfTarget = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTarget);

  const mm = String(targetMonthIdx + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

export function formatMetrologyNumber(value: number | null | undefined, decimals = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = roundTo(value, decimals);
  return String(rounded);
}
