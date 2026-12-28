import { expect, it } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import supertest from 'supertest'
import { Controller } from '../src/services/controller'
import { Store } from '../src/services/storage.service'
import { routes } from '../src/routes/api'
import { AuthorizedProvider } from '../src/providers/authorized.provider'
it('API local, simulation, export, delete, isolated snapshot', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rankcast-'))
  const providers = ['DEMO', 'LIVE'] as const
  const [demo, live] = await Promise.all(
    providers.map(async (mode) => {
      const store = new Store(root, mode)
      await store.load()
      return new Controller(store, new AuthorizedProvider(), () => {})
    }),
  )
  const app = express()
  app.use(express.json(), routes(live, demo))
  const r = supertest(app)
  const h = { 'x-rankcast': 'dashboard' }
  await r.post('/session/start?mode=DEMO').set(h).send({}).expect(200)
  await r
    .post('/demo/event?mode=DEMO')
    .set(h)
    .send({ event: 'WIN' })
    .expect(200)
  const csv = await r.get('/export?mode=DEMO&format=csv').set(h).expect(200)
  expect(csv.text).toContain('WIN,WIN')
  expect((await r.get('/overlay/snapshot?mode=DEMO')).body.stats.wins).toBe(1)
  expect((await r.get('/overlay/snapshot')).body.player).toBeNull()
  await r.post('/session/stop?mode=DEMO').set(h).send({}).expect(200)
  await r.post('/session/resume?mode=DEMO').set(h).send({}).expect(200)
  expect(demo.view().stats?.wins).toBe(1)
  await r
    .post('/session/reset?mode=DEMO')
    .set(h)
    .send({ confirm: true })
    .expect(200)
  expect(demo.view().stats?.wins).toBe(0)
  expect(demo.panel().sessions).toHaveLength(2)
  await r.post('/delete?mode=DEMO').set(h).send({ confirm: true }).expect(200)
  expect(demo.panel().sessions).toHaveLength(0)
})
