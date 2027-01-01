#!/usr/bin/env node

const { spawnSync } = require('child_process')
const path = require('path')
const { MongoMemoryServer } = require('mongodb-memory-server')

async function main() {
  const args = process.argv.slice(2)
  let mongod = null

  if (!process.env.TEST_MONGO_URI) {
    mongod = await MongoMemoryServer.create()
    process.env.TEST_MONGO_URI = mongod.getUri()
  }

  try {
    const jestBin = path.resolve(__dirname, '..', 'node_modules', 'jest', 'bin', 'jest.js')
    const result = spawnSync(process.execPath, [jestBin, '--forceExit', '--detectOpenHandles', ...args], {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'inherit',
      env: process.env,
    })
    process.exitCode = result.status ?? 1
  } finally {
    if (mongod) {
      await mongod.stop()
    }
  }
}

main().catch((err) => {
  console.error('[test-mongo-runner] Fatal error:', err.message)
  process.exit(1)
})
