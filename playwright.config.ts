import { defineConfig } from '@playwright/test'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 60000,
  use: {
    channel: 'msedge',
    baseURL: 'http://127.0.0.1:3198',
    viewport: { width: 1400, height: 950 },
  },
  webServer: {
    command: 'npm start',
    url: 'http://127.0.0.1:3198/api/health',
    env: {
      PORT: '3198',
      RANKCAST_NO_DOTENV: '1',
      RANKCAST_DATA: join(tmpdir(), 'rankcast-tests-' + Date.now()),
    },
    timeout: 20000,
  },
})
