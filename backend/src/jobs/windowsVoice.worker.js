#!/usr/bin/env node

const path = require('path')
const config = require('../infrastructure/config')
const {
  startWindowsVoiceWorker,
  runWorkerHealthCheck,
} = require('../modules/voice/voice.worker')

function getRuntimePaths() {
  const repoRoot = path.resolve(__dirname, '..', '..', '..')
  const runtimeDir = process.env.WINDOWS_VOICE_WORKER_RUNTIME_DIR
    ? path.resolve(process.env.WINDOWS_VOICE_WORKER_RUNTIME_DIR)
    : path.join(repoRoot, 'windows-worker', 'runtime')

  return {
    runtimeDir,
    lockFilePath: path.join(runtimeDir, 'worker.lock.json'),
    heartbeatFilePath: path.join(runtimeDir, 'worker.heartbeat.json'),
    stopFilePath: path.join(runtimeDir, 'worker.stop'),
  }
}

async function main() {
  const fs = require('fs')
  const args = new Set(process.argv.slice(2))
  const { lockFilePath, heartbeatFilePath, stopFilePath } = getRuntimePaths()

  if (args.has('--health')) {
    const report = await runWorkerHealthCheck({
      lockFilePath,
      heartbeatFilePath,
      checkVoices: !args.has('--skip-voices'),
      connectDb: true,
      disconnectAfter: true,
    })
    console.log(JSON.stringify(report, null, 2))
    process.exit(report.ok ? 0 : 1)
    return
  }

  await fs.promises.rm(stopFilePath, { force: true }).catch(() => {})

  const worker = await startWindowsVoiceWorker({
    workerMode: config.windowsVoiceWorkerMode,
    concurrency: config.windowsVoiceWorkerConcurrency,
    pollIntervalMs: config.windowsVoiceWorkerPollMs,
    lockFilePath,
    heartbeatFilePath,
    checkVoicesOnStart: !args.has('--skip-voices'),
    connectDb: true,
    syncDbIndexes: true,
    disconnectOnStop: true,
  })

  if (!worker) return

  console.log(`[windows-voice-worker] Ready (${worker.workerId}, mode=${worker.workerMode})`)

  let isStopping = false
  let stopWatcher = null
  const handleShutdown = async (signal) => {
    if (isStopping) return
    isStopping = true
    if (stopWatcher) {
      clearInterval(stopWatcher)
      stopWatcher = null
    }
    console.log(`[windows-voice-worker] ${signal} received, draining active jobs gracefully...`)
    try {
      await worker.stop({ drainTimeoutMs: 10000 })
      await fs.promises.rm(stopFilePath, { force: true }).catch(() => {})
      process.exit(0)
    } catch (err) {
      console.error('[windows-voice-worker] Shutdown error:', err.message)
      process.exit(1)
    }
  }

  stopWatcher = setInterval(() => {
    if (fs.existsSync(stopFilePath)) {
      void handleShutdown('STOP_SIGNAL_FILE')
    }
  }, 500)
  if (typeof stopWatcher.unref === 'function') {
    stopWatcher.unref()
  }

  process.on('SIGINT', () => { void handleShutdown('SIGINT') })
  process.on('SIGTERM', () => { void handleShutdown('SIGTERM') })
  process.on('SIGBREAK', () => { void handleShutdown('SIGBREAK') })
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[windows-voice-worker] Startup failed:', err.message)
    process.exit(1)
  })
}

module.exports = {
  main,
  getRuntimePaths,
}
