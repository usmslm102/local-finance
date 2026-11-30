import type { FireScenario } from '@/types/fire'
import { projectFire } from './api'

// Both the displayed plan and an explicit candidate update use the same
// read-only query. Keeping drafts out of this key prevents per-keystroke work.
export function fireProjectionOptions(scenario: FireScenario) {
  return {
    queryKey: ['fire-projection', scenario] as const,
    queryFn: ({signal}: {signal: AbortSignal}) => projectFire(scenario, signal),
    staleTime: Infinity,
    retry: false as const,
  }
}
