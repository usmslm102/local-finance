import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { MutationCache, QueryClient, QueryObserver } from '@tanstack/react-query'
import ts from 'typescript'

function moduleUrl(source) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  })
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
}

const apiUrl = moduleUrl(await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8'))
const source = await readFile(new URL('../src/lib/fire-projection.ts', import.meta.url), 'utf8')
const { fireProjectionOptions } = await import(moduleUrl(source.replace("'./api'", JSON.stringify(apiUrl))))
const { fetchFireBaseline } = await import(apiUrl)

test('read-only FIRE updates keep the last valid plan and finish while source data is pending', { timeout: 5000 }, async t => {
  for (const key of ['sessionStorage', 'localStorage']) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value: { getItem: () => null } })
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key])
  }
  const client = new QueryClient({ mutationCache: new MutationCache({
    onSuccess: () => assert.fail('Calculating a projection triggered a ledger-write refresh'),
  }) })
  const baselineResponse = Promise.withResolvers()
  let baselineReads = 0
  const submitted = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/api/planning/fire/baseline') {
      baselineReads++
      return baselineResponse.promise
    }
    assert.equal(url, '/api/planning/fire/project')
    assert.equal(options.method, 'POST')
    const candidate = JSON.parse(options.body)
    submitted.push(candidate)
    if (!candidate.withdrawal_percent) return Response.json({ error: 'Invalid withdrawal target' }, { status: 400 })
    return Response.json({ retirement_age: candidate.monthly_income === 5000 ? 60 : 55 })
  })
  const baseline = new QueryObserver(client, { queryKey: ['fire-baseline'], queryFn: fetchFireBaseline })
  const stopBaseline = baseline.subscribe(() => {})
  t.after(() => {
    baselineResponse.resolve(Response.json({}))
    stopBaseline()
    client.clear()
  })

  const previous = { monthly_income: 5000, withdrawal_percent: 3 }
  const rejected = { ...previous, withdrawal_percent: 0 }
  const corrected = { ...previous, monthly_income: 6000 }
  const originalPlan = await client.fetchQuery(fireProjectionOptions(previous))
  await assert.rejects(client.fetchQuery(fireProjectionOptions(rejected)), /Invalid withdrawal target/)
  assert.equal(client.getQueryData(fireProjectionOptions(previous).queryKey), originalPlan)
  assert.equal(client.getQueryData(fireProjectionOptions(rejected).queryKey), undefined)

  const updatedPlan = await client.fetchQuery(fireProjectionOptions(corrected))
  const display = new QueryObserver(client, fireProjectionOptions({ ...corrected }))
  const stopDisplay = display.subscribe(() => {})
  t.after(stopDisplay)
  assert.deepEqual(updatedPlan, { retirement_age: 55 })
  assert.equal(display.getCurrentResult().data, updatedPlan)
  assert.equal(display.getCurrentResult().fetchStatus, 'idle')
  assert.equal(client.getQueryData(fireProjectionOptions(previous).queryKey), originalPlan)
  assert.deepEqual(submitted, [previous, rejected, corrected])
  assert.equal(baselineReads, 1)
  assert.equal(baseline.getCurrentResult().fetchStatus, 'fetching')
})
