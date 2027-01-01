const { execFile } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts')
const config = require('../../infrastructure/config')
const { VOICE_LIST_CACHE_TTL_MS } = require('./voice.constants')
const { speedToEdgeRate, isValidMp3Buffer } = require('./voice.formatter')
const { createVoiceError, validateProviderConfig } = require('./voice.validation')

const providers = new Map()
let cachedVoices = null
let cachedVoicesAt = 0
let cachedNodeVoices = null
let cachedNodeVoicesAt = 0

function sanitizeProviderError(raw) {
  return String(raw || 'TTS synthesis failed')
    .replace(/([A-Za-z]:)?[\\/][^\s'"]+/g, '[PATH]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 200)
}

function runCommand(bin, args, { timeoutMs }) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
      },
      (err, stdout, stderr) => {
        if (err) {
          err.stdout = stdout
          err.stderr = stderr
          return reject(err)
        }
        return resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') })
      },
    )
  })
}

function classifyEdgeTtsError(err) {
  const stderr = String(err?.stderr || '')
  const msg = String(err?.message || '')
  const combined = `${msg} ${stderr}`

  if (err?.code === 'ENOENT') {
    return createVoiceError('Python executable for Edge TTS was not found.', 'VOICE_PYTHON_MISSING', 503)
  }
  if (/No module named ['"]?edge_tts['"]?/i.test(combined)) {
    return createVoiceError('Python edge-tts package is not installed.', 'VOICE_PACKAGE_MISSING', 503)
  }
  if (err?.killed || err?.signal === 'SIGTERM' || err?.code === 'ETIMEDOUT' || /timed out/i.test(combined)) {
    return createVoiceError('Edge TTS synthesis timed out.', 'VOICE_PROVIDER_TIMEOUT', 504)
  }
  if (/voice.*not found|invalid voice/i.test(combined)) {
    return createVoiceError('Requested Edge TTS voice is not available.', 'VOICE_UNAVAILABLE', 400)
  }
  if (/ClientConnectorError|ServerDisconnectedError|NoAudioReceived|WSServerHandshakeError|ConnectTimeout|NameResolutionError|getaddrinfo|5\d\d/i.test(combined)) {
    const netErr = createVoiceError(
      `Edge TTS network error: ${sanitizeProviderError(stderr || msg)}`,
      'VOICE_PROVIDER_NETWORK_ERROR',
      502,
    )
    netErr.recoverable = true
    return netErr
  }

  return createVoiceError(
    `Edge TTS failed: ${sanitizeProviderError(stderr || msg)}`,
    'VOICE_PROVIDER_UNAVAILABLE',
    502,
  )
}

function parseVoiceListOutput(stdout) {
  const voices = new Set()
  const lines = String(stdout || '').split(/\r?\n/)
  for (const line of lines) {
    const match = /^\s*([a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9-]+)\s+/.exec(line)
    if (match) {
      voices.add(match[1])
    }
  }
  return voices
}

async function listAvailableVoices({ forceRefresh = false } = {}) {
  const now = Date.now()
  if (!forceRefresh && cachedVoices && now - cachedVoicesAt < VOICE_LIST_CACHE_TTL_MS) {
    return cachedVoices
  }

  const { pythonBin, timeoutMs } = validateProviderConfig('edge_tts')
  try {
    const { stdout } = await runCommand(pythonBin, ['-m', 'edge_tts', '--list-voices'], { timeoutMs })
    const voices = parseVoiceListOutput(stdout)
    if (voices.size > 0) {
      cachedVoices = voices
      cachedVoicesAt = now
    }
    return voices
  } catch (err) {
    throw classifyEdgeTtsError(err)
  }
}

async function verifyVoiceAvailable(voiceId) {
  const voices = await listAvailableVoices()
  if (voices.size > 0 && !voices.has(voiceId)) {
    throw createVoiceError(
      `Voice "${voiceId}" is not available in Edge TTS.`,
      'VOICE_UNAVAILABLE',
      400,
    )
  }
  return true
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function escapeXmlForSsml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function classifyNodeEdgeTtsError(err) {
  const msg = String(err?.message || '')
  if (/timed out/i.test(msg)) {
    return createVoiceError('Edge TTS synthesis timed out.', 'VOICE_PROVIDER_TIMEOUT', 504)
  }
  if (/WebSocket error|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|Unexpected server response|Stream closed|closed before/i.test(msg)) {
    const netErr = createVoiceError(
      `Edge TTS network error: ${sanitizeProviderError(msg)}`,
      'VOICE_PROVIDER_NETWORK_ERROR',
      502,
    )
    netErr.recoverable = true
    return netErr
  }
  return createVoiceError(
    `Edge TTS failed: ${sanitizeProviderError(msg)}`,
    'VOICE_PROVIDER_UNAVAILABLE',
    502,
  )
}

async function listAvailableNodeVoices({ forceRefresh = false, timeoutMs = 15000 } = {}) {
  const now = Date.now()
  if (!forceRefresh && cachedNodeVoices && now - cachedNodeVoicesAt < VOICE_LIST_CACHE_TTL_MS) {
    return cachedNodeVoices
  }

  const tts = new MsEdgeTTS({ connectionTimeoutMs: Math.min(timeoutMs, 10000), synthesisTimeoutMs: timeoutMs })
  try {
    const rawVoices = await tts.getVoices()
    const voices = new Set(
      (Array.isArray(rawVoices) ? rawVoices : [])
        .map((v) => String(v?.ShortName || '').trim())
        .filter(Boolean),
    )
    if (voices.size > 0) {
      cachedNodeVoices = voices
      cachedNodeVoicesAt = now
    }
    return voices
  } catch (err) {
    throw classifyNodeEdgeTtsError(err)
  } finally {
    try {
      tts.close()
    } catch {
      // Ignore cleanup error
    }
  }
}

async function verifyNodeVoiceAvailable(voiceId, { timeoutMs } = {}) {
  const voices = await listAvailableNodeVoices({ timeoutMs })
  if (voices.size > 0 && !voices.has(voiceId)) {
    throw createVoiceError(
      `Voice "${voiceId}" is not available in Edge TTS.`,
      'VOICE_UNAVAILABLE',
      400,
    )
  }
  return true
}

const nodeEdgeTtsProvider = {
  name: 'edge_tts_node',
  supportedFormats: ['mp3'],

  async synthesize({ text, voiceId, speed = 1.0 }) {
    const { timeoutMs, maxRetries } = validateProviderConfig('edge_tts_node')
    await verifyNodeVoiceAvailable(voiceId, { timeoutMs })

    const rateStr = speedToEdgeRate(speed)
    const safeText = escapeXmlForSsml(text)
    let lastError = null

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const tts = new MsEdgeTTS({
        connectionTimeoutMs: Math.min(timeoutMs, 10000),
        synthesisTimeoutMs: timeoutMs,
      })
      try {
        await tts.setMetadata(voiceId, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
        const { audioStream } = tts.toStream(safeText, { rate: rateStr })
        const chunks = []
        for await (const chunk of audioStream) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        }
        const buffer = Buffer.concat(chunks)

        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
          throw createVoiceError('Edge TTS generated an empty audio buffer.', 'EMPTY_VOICE_AUDIO', 502)
        }
        if (!isValidMp3Buffer(buffer)) {
          throw createVoiceError('Edge TTS output is not a valid MP3 buffer.', 'INVALID_VOICE_AUDIO', 502)
        }

        return {
          buffer,
          format: 'mp3',
          provider: 'edge_tts_node',
        }
      } catch (err) {
        const classified = err.code && err.status ? err : classifyNodeEdgeTtsError(err)
        lastError = classified
        if (classified.recoverable && attempt < maxRetries) {
          await sleep(300 * (attempt + 1))
          continue
        }
        throw classified
      } finally {
        try {
          tts.close()
        } catch {
          // Ignore cleanup error
        }
      }
    }

    throw lastError || createVoiceError('Edge TTS synthesis failed.', 'VOICE_PROVIDER_UNAVAILABLE', 502)
  },
}

const edgeTtsProvider = {
  name: 'edge_tts',
  supportedFormats: ['mp3'],

  async synthesize({ text, voiceId, speed = 1.0 }) {
    const { pythonBin, timeoutMs, maxRetries } = validateProviderConfig('edge_tts')

    await verifyVoiceAvailable(voiceId)

    const rateArg = `--rate=${speedToEdgeRate(speed)}`
    let lastError = null

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      let tmpDir = null
      try {
        tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'edge-tts-'))
        const inputTxtPath = path.join(tmpDir, 'input.txt')
        const outputMp3Path = path.join(tmpDir, 'output.mp3')

        // Write text to temp file to prevent shell/CLI flag injection and length limits
        await fs.promises.writeFile(inputTxtPath, String(text || ''), 'utf8')

        await runCommand(
          pythonBin,
          [
            '-m',
            'edge_tts',
            '--file',
            inputTxtPath,
            '--voice',
            voiceId,
            rateArg,
            '--no-progress',
            '--write-media',
            outputMp3Path,
          ],
          { timeoutMs },
        )

        const buffer = await fs.promises.readFile(outputMp3Path)
        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
          throw createVoiceError('Edge TTS generated an empty audio file.', 'EMPTY_VOICE_AUDIO', 502)
        }
        if (!isValidMp3Buffer(buffer)) {
          throw createVoiceError('Edge TTS output is not a valid MP3 file.', 'INVALID_VOICE_AUDIO', 502)
        }

        return {
          buffer,
          format: 'mp3',
          provider: 'edge_tts',
        }
      } catch (err) {
        const classified = err.code && err.status ? err : classifyEdgeTtsError(err)
        lastError = classified

        if (classified.recoverable && attempt < maxRetries) {
          await sleep(300 * (attempt + 1))
          continue
        }
        throw classified
      } finally {
        if (tmpDir) {
          await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
        }
      }
    }

    throw lastError || createVoiceError('Edge TTS synthesis failed.', 'VOICE_PROVIDER_UNAVAILABLE', 502)
  },
}

function registerVoiceProvider(name, adapter) {
  if (!name || !adapter || typeof adapter.synthesize !== 'function') {
    throw new Error('Voice provider adapter must implement synthesize().')
  }
  providers.set(String(name).toLowerCase(), adapter)
}

function getVoiceProvider(name = config.voiceProvider || 'edge_tts') {
  const key = String(name || 'edge_tts').trim().toLowerCase()
  const aliasMap = {
    edge: 'edge_tts',
    node_edge_tts: 'edge_tts_node',
    cloud_edge_tts: 'edge_tts_node',
  }
  const normalized = aliasMap[key] || key
  const adapter = providers.get(normalized)
  if (!adapter) {
    throw createVoiceError(`TTS provider "${key}" is not registered.`, 'UNSUPPORTED_VOICE_PROVIDER', 400)
  }
  return adapter
}

function resetVoiceProviderCache() {
  cachedVoices = null
  cachedVoicesAt = 0
  cachedNodeVoices = null
  cachedNodeVoicesAt = 0
}

registerVoiceProvider('edge_tts', edgeTtsProvider)
registerVoiceProvider('edge_tts_node', nodeEdgeTtsProvider)

module.exports = {
  registerVoiceProvider,
  getVoiceProvider,
  edgeTtsProvider,
  nodeEdgeTtsProvider,
  listAvailableVoices,
  listAvailableNodeVoices,
  verifyVoiceAvailable,
  parseVoiceListOutput,
  resetVoiceProviderCache,
  sanitizeProviderError,
  escapeXmlForSsml,
}
