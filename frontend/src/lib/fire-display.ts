import type { FireResult, FireScenario } from '@/types/fire'

export function fireNeedsFX(s: FireScenario) {
  const firstMarket = s.assets.find(a => !['PF', 'NPS', 'EMPLOYER'].includes(a.kind))
  return s.rsu_unvested_usd > 0 || s.rsu_annual_usd > 0 ||
    s.assets.some(a => a.currency === 'USD' && (a.balance > 0 || a.monthly > 0 || a.monthly_increase > 0)) ||
    (s.invest_surplus && firstMarket?.currency === 'USD')
}

export function fireInputNeeds(s: FireScenario) {
  const needs: string[] = []
  if (s.age < 18) needs.push('your age')
  if (!(s.monthly_expense > 0)) needs.push('current living costs')
  if (!(s.retirement_expense > 0)) needs.push('retirement living costs')
  if (fireNeedsFX(s) && !(s.usd_inr > 0)) needs.push('an INR per USD rate')
  return needs
}

export function parseFireNumber(text: string): number | null {
  const trimmed = text.trim()
  if (!trimmed) return 0
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

export function fireDraftNeeds(s: FireScenario) {
  const needs = fireInputNeeds(s)
  const names: Record<string, string> = {
    age: 'Current age', horizon: 'Plan through age', monthly_expense: 'Current monthly living spend',
    retirement_expense: 'Retirement monthly spend', expense_change_years: 'Years until lifestyle cost changes',
    inflation_percent: 'Indian inflation', withdrawal_percent: 'Initial withdrawal target',
    monthly_income: 'Net monthly salary received', income_growth_percent: 'Annual salary growth',
    contribution_growth_percent: 'Annual contribution step-up', usd_inr: 'INR per USD',
    fx_growth_percent: 'Annual INR depreciation (Employer & USD)', rsu_unvested_usd: 'Existing unvested RSUs (Employer & USD)',
    rsu_annual_usd: 'New annual RSU grant (Employer & USD)', rsu_vest_years: 'RSU vesting period (Employer & USD)',
    rsu_grant_growth_percent: 'Annual new-grant growth (Employer & USD)', rsu_net_percent: 'RSU value retained after taxes (Employer & USD)',
  }
  for (const [key, value] of Object.entries(s)) {
    if (typeof value === 'number' && !Number.isFinite(value)) needs.push('a valid number for ' + (names[key] ?? key))
  }
  const assetNames: Record<string, string> = {balance: 'balance', monthly: 'monthly contribution', monthly_increase: 'monthly increase', return_percent: 'expected net return', access_age: 'planning access age', accessible_percent: 'accessible portion'}
  for (const asset of s.assets) for (const [key, value] of Object.entries(asset)) {
    if (typeof value === 'number' && !Number.isFinite(value)) needs.push(`a valid ${assetNames[key] ?? key} for ${asset.name} (Investments)`)
  }
  return needs
}

export function fireStartingValues(s: FireScenario) {
  if (fireNeedsFX(s) && !(s.usd_inr > 0)) return null
  let total = 0, accessible = 0
  for (const a of s.assets) {
    const value = a.balance * (a.currency === 'USD' ? s.usd_inr : 1)
    if (!Number.isFinite(value)) return null
    total += value
    if (a.access_age <= s.age) accessible += value * a.accessible_percent / 100
  }
  return { total, accessible }
}

// Compose a single engine point in one money basis. Do not combine current
// assets, future assets and today's spending to imply a readiness probability.
export function fireAssetBreakdown(result: FireResult, real: boolean) {
  const point = result.at_retirement ?? result.points[0]
  if (!point) return null
  const factor = real && point.portfolio > 0 ? point.today_value / point.portfolio : 1
  const total = real ? point.today_value : point.portfolio
  const accessible = point.accessible * factor
  return { total, accessible, locked: total - accessible, atRetirement: !!result.at_retirement }
}

export function fireTargetProgress(accessible: number, target: number) {
  if (!Number.isFinite(accessible) || !Number.isFinite(target) || target <= 0) return {meter: 0, label: 'Unavailable'}
  const ratio = Math.max(0, accessible / target * 100)
  return {meter: Math.min(100, ratio), label: Number.isFinite(ratio) ? `${Math.floor(ratio).toLocaleString('en-IN')}%` : '100%+'}
}
