import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import ts from 'typescript'

// Use the existing TypeScript compiler with Node's test runner; no browser is needed.
const source = await readFile(new URL('../src/lib/api.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
})
const { fetchTransactions, fetchAllTransactions } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
)

test('transaction requests and complete calendar datasets', async (t) => {
  t.mock.method(globalThis, 'fetch')
  for (const key of ['sessionStorage', 'localStorage']) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value: { getItem: () => null } })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else delete globalThis[key]
    })
  }

  await t.test('sends both amount bounds, including zero, with other filters', async () => {
    fetch.mock.mockImplementation(async (url) => {
      const params = new URL(url, 'http://localhost').searchParams
      assert.equal(params.get('min_amount'), '0')
      assert.equal(params.get('max_amount'), '200')
      assert.equal(params.get('account_id'), 'account-1')
      assert.equal(params.get('page'), '1')
      return Response.json({ items: [], total: 0, total_pages: 0, page_size: 50 })
    })
    await fetchTransactions({ min_amount: '0', max_amount: '200', account_id: 'account-1', page: 1 })
  })

  await t.test('fetches only the requested page and forwards cancellation', async () => {
    const controller = new AbortController()
    let calls = 0
    fetch.mock.mockImplementation(async (url, options) => {
      calls += 1
      const params = new URL(url, 'http://localhost').searchParams
      assert.equal(params.get('page'), '3')
      assert.equal(params.get('page_size'), '25')
      assert.equal(options.signal, controller.signal)
      return Response.json({ items: [{ id: 'only-this-page' }], total: 125, total_pages: 5, page: 3, page_size: 25 })
    })
    const result = await fetchTransactions({ page: 3, page_size: 25 }, controller.signal)
    assert.equal(calls, 1)
    assert.deepEqual(result.items, [{ id: 'only-this-page' }])
    assert.equal(result.total, 125)
  })

  await t.test('sends each selected category in the same paginated request', async () => {
    fetch.mock.mockImplementation(async (url) => {
      const params = new URL(url, 'http://localhost').searchParams
      assert.deepEqual(params.getAll('category_ids'), ['cat_food', 'cat_bills'])
      assert.equal(params.get('page'), '2')
      return Response.json({ items: [], total: 0, total_pages: 0, page_size: 50 })
    })
    await fetchTransactions({ category_ids: ['cat_food', 'cat_bills'], page: 2 })
  })

  await t.test('requests spending evidence with calendar dates and uncategorized scope', async () => {
    fetch.mock.mockImplementation(async (url) => {
      const params = new URL(url, 'http://localhost').searchParams
      assert.equal(params.get('spending_only'), 'true')
      assert.equal(params.get('category_id'), 'uncat')
      assert.equal(params.get('start_date'), '2024-02-01')
      assert.equal(params.get('end_date'), '2024-02-29')
      assert.equal(params.get('page'), '2')
      assert.equal(params.get('page_size'), '10')
      return Response.json({ items: [], total: 0, total_pages: 0, page_size: 10 })
    })
    await fetchTransactions({ spending_only: true, category_id: 'uncat', start_date: '2024-02-01', end_date: '2024-02-29', page: 2, page_size: 10 })
  })

  await t.test('retains import scope through every page of a complete dataset', async () => {
    const pages = []
    fetch.mock.mockImplementation(async (url) => {
      const params = new URL(url, 'http://localhost').searchParams
      assert.equal(params.get('statement_import_id'), 'import /&1')
      const page = Number(params.get('page'))
      pages.push(page)
      return Response.json({ items: [{ id: page }], total: 2, total_pages: 2, page_size: 1 })
    })
    const result = await fetchAllTransactions({ statement_import_id: 'import /&1' })
    assert.deepEqual(pages, [1, 2])
    assert.deepEqual(result.map((row) => row.id), [1, 2])
  })

  await t.test('loads rows beyond the first 5,000 with the same month filters', async () => {
    const requestedPages = []
    fetch.mock.mockImplementation(async (url) => {
      const params = new URL(url, 'http://localhost').searchParams
      const page = Number(params.get('page'))
      requestedPages.push(page)
      assert.equal(params.get('start_date'), '2026-08-01')
      assert.equal(params.get('end_date'), '2026-08-31')
      assert.equal(params.get('page_size'), '5000')
      return Response.json({
        items: page === 1 ? Array.from({ length: 5000 }, (_, id) => ({ id })) : [{ id: 5000 }],
        total: 5001, total_pages: 2, page_size: 5000,
      })
    })
    const result = await fetchAllTransactions({ start_date: '2026-08-01', end_date: '2026-08-31' })
    assert.deepEqual(requestedPages, [1, 2])
    assert.equal(result.length, 5001)
    assert.equal(result.at(-1).id, 5000)
  })

  await t.test('empty result stops after one request', async () => {
    let calls = 0
    fetch.mock.mockImplementation(async () => {
      calls += 1
      return Response.json({ items: [], total: 0, total_pages: 0, page_size: 5000 })
    })
    assert.deepEqual(await fetchAllTransactions(), [])
    assert.equal(calls, 1)
  })

  await t.test('a later page failure rejects the incomplete dataset', async () => {
    fetch.mock.mockImplementation(async (url) => {
      const page = new URL(url, 'http://localhost').searchParams.get('page')
      return page === '1'
        ? Response.json({ items: [{ id: 1 }], total: 5001, total_pages: 2, page_size: 5000 })
        : new Response('Error', { status: 500 })
    })
    await assert.rejects(fetchAllTransactions(), /Failed to fetch transactions/)
  })
})
