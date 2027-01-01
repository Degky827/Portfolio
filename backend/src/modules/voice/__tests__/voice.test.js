jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

jest.mock('child_process', () => ({
  execFile: jest.fn(),
}))

const mockMsEdgeInstances = []
let mockNodeBehavior = {
  voices: [
    { ShortName: 'en-US-AriaNeural' },
    { ShortName: 'en-US-GuyNeural' },
    { ShortName: 'am-ET-MekdesNeural' },
    { ShortName: 'am-ET-AmehaNeural' },
  ],
  onStream: null,
}

jest.mock('msedge-tts', () => {
  const { Readable } = require('stream')
  class MockMsEdgeTTS {
    constructor() {
      this.voice = null
      this.calls = []
      this.closed = false
      mockMsEdgeInstances.push(this)
    }
    async getVoices() {
      return mockNodeBehavior.voices
    }
    async setMetadata(voiceName) {
      this.voice = voiceName
    }
    toStream(input, opts) {
      this.calls.push({ voice: this.voice, input, opts })
      if (mockNodeBehavior.onStream) {
        return mockNodeBehavior.onStream({ voice: this.voice, input, opts })
      }
      const buf = Buffer.concat([Buffer.from([0xff, 0xf3, 0x64, 0xc4, 0x00, 0x00]), Buffer.from(`node-${this.voice}`)])
      return { audioStream: Readable.from([buf]) }
    }
    close() {
      this.closed = true
    }
  }
  return {
    MsEdgeTTS: MockMsEdgeTTS,
    OUTPUT_FORMAT: { AUDIO_24KHZ_48KBITRATE_MONO_MP3: 'audio-24khz-48kbitrate-mono-mp3' },
  }
})

const fs = require('fs')
const path = require('path')
const axios = require('axios')
const { execFile } = require('child_process')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const AssistantSettings = require('../../assistant/models/AssistantSettings')
const { getOrCreateAssistantSettings, updateAssistantSettings } = require('../../assistant/assistant.repository')
const { synthesizeSpeech, resetVoiceServiceState } = require('../voice.service')
const { deliverVoiceNote } = require('../voice.telegram')
const { registerVoiceProvider, resetVoiceProviderCache } = require('../voice.provider')
const { validateProviderConfig } = require('../voice.validation')
const { splitBilingualSegments, isValidMp3Buffer } = require('../voice.formatter')

jest.setTimeout(30000)

const FAKE_VOICE_LIST = [
  'Name                             Gender    ContentCategories      VoicePersonalities',
  '-------------------------------  --------  ---------------------  -------------------',
  'am-ET-AmehaNeural                Male      General                Friendly, Positive',
  'am-ET-MekdesNeural               Female    General                Friendly, Positive',
  'en-US-AriaNeural                 Female    News, Novel            Positive, Confident',
  'en-US-GuyNeural                  Male      News, Novel            Passion',
].join('\n')

function createValidMp3Buffer(tag = 'TEST') {
  return Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00'), Buffer.from(`mp3-frame-${tag}-data`)])
}

function mockEdgeTtsExec({
  voiceListStdout = FAKE_VOICE_LIST,
  onSynthesize,
} = {}) {
  execFile.mockImplementation((bin, args, opts, cb) => {
    if (args.includes('--list-voices')) {
      return cb(null, voiceListStdout, '')
    }
    const writeIdx = args.indexOf('--write-media')
    const outPath = writeIdx >= 0 ? args[writeIdx + 1] : null
    const fileIdx = args.indexOf('--file')
    const inPath = fileIdx >= 0 ? args[fileIdx + 1] : null

    if (onSynthesize) {
      return onSynthesize({ bin, args, inPath, outPath, cb })
    }

    if (outPath) {
      fs.writeFileSync(outPath, createValidMp3Buffer('OK'))
    }
    return cb(null, '', '')
  })
}

describe('Phase 4 Task 1 Correction: Free Edge TTS Voice Foundation', () => {
  const AUTHORIZED_ID = '987654325'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    voiceProvider: config.voiceProvider,
    edgeTtsPythonBin: config.edgeTtsPythonBin,
    edgeTtsTimeoutMs: config.edgeTtsTimeoutMs,
    edgeTtsMaxRetries: config.edgeTtsMaxRetries,
    voiceMaxChars: config.voiceMaxChars,
    voiceRateLimitPerHour: config.voiceRateLimitPerHour,
  }

  beforeEach(() => {
    jest.clearAllMocks()
    resetVoiceServiceState()
    resetVoiceProviderCache()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.voiceProvider = 'edge_tts'
    config.edgeTtsPythonBin = 'python'
    config.edgeTtsTimeoutMs = 20000
    config.edgeTtsMaxRetries = 2
    config.voiceMaxChars = 1500
    config.voiceRateLimitPerHour = 30
  })

  afterAll(() => {
    Object.assign(config, origEnv)
  })

  it('validates Edge TTS config without Azure credentials and rejects unsafe Python binary paths', () => {
    expect(validateProviderConfig('edge_tts')).toEqual({
      provider: 'edge_tts',
      pythonBin: 'python',
      timeoutMs: 20000,
      maxRetries: 2,
    })

    config.edgeTtsPythonBin = 'python; rm -rf /'
    expect(() => validateProviderConfig('edge_tts')).toThrow(/Invalid Python executable/)
    expect(() => validateProviderConfig('azure')).toThrow(/Unsupported TTS provider/)
  })

  it('synthesizes English, Amharic, and bilingual messages safely using temp files and cleans up temp directories', async () => {
    const seenTempDirs = []
    mockEdgeTtsExec({
      onSynthesize: ({ args, inPath, outPath, cb }) => {
        seenTempDirs.push(path.dirname(outPath))
        const voice = args[args.indexOf('--voice') + 1]
        const inputText = fs.readFileSync(inPath, 'utf8')
        fs.writeFileSync(outPath, createValidMp3Buffer(`${voice}:${inputText.slice(0, 6)}`))
        cb(null, '', '')
      },
    })

    // 1. English synthesis (female/male voices + rate)
    const enRes = await synthesizeSpeech(AUTHORIZED_ID, {
      text: '<b>Good morning!</b> You have 2 meetings.',
      language: 'en',
      voiceId: 'en-US-GuyNeural',
      speed: 1.2,
    })
    expect(enRes.provider).toBe('edge_tts')
    expect(enRes.mimeType).toBe('audio/mpeg')
    expect(enRes.filename).toBe('assistant-voice.mp3')
    expect(isValidMp3Buffer(enRes.audioBuffer)).toBe(true)

    // Duplicate call uses cache
    const enCached = await synthesizeSpeech(AUTHORIZED_ID, {
      text: 'Good morning! You have 2 meetings.',
      language: 'en',
      voiceId: 'en-US-GuyNeural',
      speed: 1.2,
    })
    expect(enCached.cached).toBe(true)

    // 2. Amharic synthesis
    const amRes = await synthesizeSpeech(AUTHORIZED_ID, {
      text: 'እንደምን አደርክ! ዛሬ ስብሰባ አለህ።',
      language: 'am',
      voiceId: 'am-ET-MekdesNeural',
    })
    expect(amRes.language).toBe('am')
    expect(amRes.voiceId).toBe('am-ET-MekdesNeural')

    // 3. Bilingual synthesis splits segments in order without translating
    const segments = splitBilingualSegments('Meeting at 10 AM. እንደምን አደርክ። Review tasks.')
    expect(segments).toEqual([
      { language: 'en', text: 'Meeting at 10 AM.' },
      { language: 'am', text: 'እንደምን አደርክ።' },
      { language: 'en', text: 'Review tasks.' },
    ])

    const biRes = await synthesizeSpeech(AUTHORIZED_ID, {
      text: 'Meeting at 10 AM. እንደምን አደርክ። Review tasks.',
      language: 'bilingual',
      englishVoiceId: 'en-US-AriaNeural',
      amharicVoiceId: 'am-ET-AmehaNeural',
    })
    expect(biRes.language).toBe('bilingual')
    expect(biRes.segments).toEqual([
      { language: 'en', voiceId: 'en-US-AriaNeural' },
      { language: 'am', voiceId: 'am-ET-AmehaNeural' },
      { language: 'en', voiceId: 'en-US-AriaNeural' },
    ])
    expect(isValidMp3Buffer(biRes.audioBuffer)).toBe(true)

    // All temporary directories were cleaned up
    for (const dir of seenTempDirs) {
      expect(fs.existsSync(dir)).toBe(false)
    }
  })

  it('handles missing Python, missing edge-tts package, missing voice, network retries, timeout, empty audio, and cleans up', async () => {
    // 1. Missing Python
    execFile.mockImplementationOnce((_b, _a, _o, cb) => {
      const err = new Error('spawn python ENOENT')
      err.code = 'ENOENT'
      cb(err, '', '')
    })
    await expect(synthesizeSpeech(AUTHORIZED_ID, { text: 'Test 1', language: 'en' }))
      .rejects.toMatchObject({ code: 'VOICE_PYTHON_MISSING', status: 503 })

    // 2. Missing edge-tts package
    resetVoiceProviderCache()
    execFile.mockImplementationOnce((_b, _a, _o, cb) => {
      cb(new Error('Command failed'), '', 'python: No module named edge_tts')
    })
    await expect(synthesizeSpeech(AUTHORIZED_ID, { text: 'Test 2', language: 'en' }))
      .rejects.toMatchObject({ code: 'VOICE_PACKAGE_MISSING', status: 503 })

    // 3. Missing voice at runtime
    resetVoiceProviderCache()
    mockEdgeTtsExec()
    await expect(synthesizeSpeech(AUTHORIZED_ID, { text: 'Test 3', language: 'en', voiceId: 'en-US-NonExistentNeural' }))
      .rejects.toMatchObject({ code: 'VOICE_UNAVAILABLE', status: 400 })

    // 4. Network failure retries up to edgeTtsMaxRetries then fails cleanly & cleans up temp dir
    const failedTempDirs = []
    config.edgeTtsMaxRetries = 1
    mockEdgeTtsExec({
      onSynthesize: ({ outPath, cb }) => {
        failedTempDirs.push(path.dirname(outPath))
        cb(new Error('Network error'), '', 'aiohttp.client_exceptions.ClientConnectorError: Cannot connect')
      },
    })
    await expect(synthesizeSpeech(AUTHORIZED_ID, { text: 'Test 4', language: 'en' }))
      .rejects.toMatchObject({ code: 'VOICE_PROVIDER_NETWORK_ERROR', status: 502 })
    expect(failedTempDirs).toHaveLength(2) // 1 initial + 1 retry
    failedTempDirs.forEach((d) => expect(fs.existsSync(d)).toBe(false))

    // 5. Timeout
    mockEdgeTtsExec({
      onSynthesize: ({ cb }) => {
        const err = new Error('Process timed out')
        err.killed = true
        cb(err, '', '')
      },
    })
    await expect(synthesizeSpeech(AUTHORIZED_ID, { text: 'Test 5', language: 'en' }))
      .rejects.toMatchObject({ code: 'VOICE_PROVIDER_TIMEOUT', status: 504 })

    // 6. Empty audio file
    mockEdgeTtsExec({
      onSynthesize: ({ outPath, cb }) => {
        fs.writeFileSync(outPath, Buffer.alloc(0))
        cb(null, '', '')
      },
    })
    await expect(synthesizeSpeech(AUTHORIZED_ID, { text: 'Test 6', language: 'en' }))
      .rejects.toMatchObject({ code: 'EMPTY_VOICE_AUDIO', status: 502 })

    // 7. Invalid text & unsupported language
    await expect(synthesizeSpeech(AUTHORIZED_ID, { text: '   ', language: 'en' }))
      .rejects.toMatchObject({ code: 'INVALID_VOICE_TEXT', status: 400 })
    await expect(synthesizeSpeech(AUTHORIZED_ID, { text: 'Bonjour', language: 'fr' }))
      .rejects.toMatchObject({ code: 'UNSUPPORTED_VOICE_LANGUAGE', status: 400 })
  })

  it('delivers MP3 voice notes to Telegram and blocks unauthorized users', async () => {
    mockEdgeTtsExec()
    const unauth = await deliverVoiceNote(OTHER_ID, { text: 'Secret', language: 'en' })
    expect(unauth.sent).toBe(false)
    expect(unauth.authorized).toBe(false)
    expect(axios.post).not.toHaveBeenCalled()

    axios.post.mockResolvedValueOnce({ data: { ok: true, result: { message_id: 888 } } })
    const ok = await deliverVoiceNote(AUTHORIZED_ID, {
      text: 'Reminder: Project meeting starts in 15 minutes.',
      language: 'en',
      caption: 'Schedule Alert',
    })
    expect(ok.sent).toBe(true)
    expect(ok.messageId).toBe(888)
    expect(axios.post.mock.calls[0][0]).toContain('/sendVoice')
  })

  it('preserves provider abstraction for future providers', async () => {
    registerVoiceProvider('custom_mock', {
      name: 'custom_mock',
      async synthesize() {
        return { buffer: createValidMp3Buffer('CUSTOM'), format: 'mp3', provider: 'custom_mock' }
      },
    })

    const res = await synthesizeSpeech(AUTHORIZED_ID, {
      text: 'Custom adapter test',
      language: 'en',
      providerName: 'custom_mock',
    })
    expect(res.provider).toBe('custom_mock')
  })

  it('supports pure-Node edge_tts_node provider for English, Amharic, XML escaping, and retries without Python', async () => {
    mockMsEdgeInstances.length = 0
    mockNodeBehavior = {
      voices: [
        { ShortName: 'en-US-AriaNeural' },
        { ShortName: 'am-ET-MekdesNeural' },
      ],
      onStream: null,
    }
    resetVoiceProviderCache()

    expect(validateProviderConfig('edge_tts_node')).toMatchObject({ provider: 'edge_tts_node' })

    const resEn = await synthesizeSpeech(AUTHORIZED_ID, {
      text: 'Meeting at 10 & check "status"',
      language: 'en',
      speed: 1.2,
      providerName: 'edge_tts_node',
    })
    expect(resEn.provider).toBe('edge_tts_node')
    expect(isValidMp3Buffer(resEn.audioBuffer)).toBe(true)
    const call = mockMsEdgeInstances[mockMsEdgeInstances.length - 1].calls[0]
    expect(call.input).toContain('&amp;')
    expect(call.input).toContain('&quot;')
    expect(call.opts).toEqual({ rate: '+20%' })
    expect(mockMsEdgeInstances.every((i) => i.closed)).toBe(true)

    const resBi = await synthesizeSpeech(AUTHORIZED_ID, {
      text: 'Hello Amharic. ሰላም።',
      language: 'bilingual',
      providerName: 'edge_tts_node',
    })
    expect(isValidMp3Buffer(resBi.audioBuffer)).toBe(true)

    await expect(synthesizeSpeech(AUTHORIZED_ID, {
      text: 'Invalid voice',
      language: 'en',
      voiceId: 'en-US-MissingNeural',
      providerName: 'edge_tts_node',
    })).rejects.toMatchObject({ code: 'VOICE_UNAVAILABLE', status: 400 })

    // Falls back cleanly inside deliverVoiceNote when Python is missing and allowNodeFallback is true
    execFile.mockImplementation((_b, _a, _o, cb) => {
      const err = new Error('spawn python ENOENT')
      err.code = 'ENOENT'
      cb(err, '', '')
    })
    axios.post.mockResolvedValueOnce({ data: { ok: true, result: { message_id: 991 } } })
    const cloudRes = await deliverVoiceNote(AUTHORIZED_ID, {
      text: 'Phone test without PC',
      language: 'en',
      allowNodeFallback: true,
    })
    expect(cloudRes.sent).toBe(true)
    expect(cloudRes.confirmed).toBe(true)
    expect(axios.post.mock.calls[0][0]).toContain('/sendVoice')
  })

  describe('AssistantSettings Voice Persistence (Real MongoDB)', () => {
    let dbConnected = false

    beforeAll(async () => {
      const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
      try {
        await mongoose.connect(uri, { dbName: 'portfolio_assistant_test', serverSelectionTimeoutMS: 10000 })
        await AssistantSettings.syncIndexes()
        dbConnected = true
      } catch {
        dbConnected = false
      }
    })

    afterAll(async () => {
      if (dbConnected) {
        await AssistantSettings.deleteMany({ telegramUserId: AUTHORIZED_ID })
        await mongoose.disconnect()
      }
    })

    beforeEach(async () => {
      if (dbConnected) {
        await AssistantSettings.deleteMany({ telegramUserId: AUTHORIZED_ID })
      }
    })

    it('persists Edge TTS voice defaults and bilingual preferences in AssistantSettings', async () => {
      if (!dbConnected) throw new Error('MongoDB test database unavailable.')

      const defaults = await getOrCreateAssistantSettings(AUTHORIZED_ID)
      expect(defaults.voiceEnglishId).toBe('en-US-AriaNeural')
      expect(defaults.voiceAmharicId).toBe('am-ET-MekdesNeural')

      const updated = await updateAssistantSettings(AUTHORIZED_ID, {
        voiceEnabled: true,
        voiceLanguage: 'am',
        voiceAnnouncementLanguage: 'bilingual',
        voiceEnglishId: 'en-US-GuyNeural',
        voiceAmharicId: 'am-ET-AmehaNeural',
        voiceSpeed: 1.1,
      })

      expect(updated.voiceLanguage).toBe('am')
      expect(updated.voiceAnnouncementLanguage).toBe('bilingual')
      expect(updated.voiceEnglishId).toBe('en-US-GuyNeural')
      expect(updated.voiceAmharicId).toBe('am-ET-AmehaNeural')

      mockEdgeTtsExec()
      const res = await synthesizeSpeech(AUTHORIZED_ID, { text: 'ሰላም ደሳለኝ' })
      expect(res.language).toBe('am')
      expect(res.voiceId).toBe('am-ET-AmehaNeural')
      expect(res.speed).toBe(1.1)
    })
  })
})
