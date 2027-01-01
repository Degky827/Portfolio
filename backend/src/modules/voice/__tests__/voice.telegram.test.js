jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

jest.mock('child_process', () => ({
  execFile: jest.fn(),
}))

jest.mock('msedge-tts', () => {
  const { Readable } = require('stream')
  return {
    MsEdgeTTS: class MockMsEdgeTTS {
      async getVoices() {
        return [
          { ShortName: 'en-US-AriaNeural' },
          { ShortName: 'en-US-GuyNeural' },
          { ShortName: 'am-ET-MekdesNeural' },
          { ShortName: 'am-ET-AmehaNeural' },
        ]
      }
      async setMetadata() {}
      toStream() {
        const buf = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfb, 0x90, 0x64, 0x00, 0x00])
        return { audioStream: Readable.from([buf]) }
      }
      close() {}
    },
    OUTPUT_FORMAT: { AUDIO_24KHZ_48KBITRATE_MONO_MP3: 'audio-24khz-48kbitrate-mono-mp3' },
  }
})

const fs = require('fs')
const { execFile } = require('child_process')
const axios = require('axios')
const mongoose = require('mongoose')
const config = require('../../../infrastructure/config')
const { processTelegramUpdate, resetProcessedUpdates } = require('../../../infrastructure/telegram/telegramBot.handler')
const { resetProcessedCallbacks } = require('../../assistant/assistant.middleware')
const AssistantSettings = require('../../assistant/models/AssistantSettings')
const AssistantReminder = require('../../reminders/reminder.model')
const ReminderJob = require('../../reminders/reminderJob.model')
const AssistantActivityLog = require('../../assistant/models/AssistantActivityLog')
const reminderService = require('../../reminders/reminder.service')
const { runWorkerTick } = require('../../reminders/reminder.worker')
const { deliverReminderWithVoicePolicy } = require('../../reminders/reminder.delivery')
const { resetVoiceProviderCache } = require('../voice.provider')
const { resetVoiceServiceState } = require('../voice.service')
const { deliverVoiceNote, clearVoiceSession } = require('../voice.telegram')
const { splitBilingualSegments } = require('../voice.formatter')

jest.setTimeout(90000)

const VALID_MP3 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfb, 0x90, 0x64, 0x00, 0x00, 0x01, 0x02])
const VOICE_LIST_STDOUT = [
  'en-US-AriaNeural   Female  General',
  'en-US-GuyNeural    Male    General',
  'am-ET-MekdesNeural Female  General',
  'am-ET-AmehaNeural  Male    General',
].join('\n')

function mockEdgeTts(capturedTexts = []) {
  execFile.mockImplementation((bin, args, opts, cb) => {
    if (args.includes('--list-voices')) {
      return cb(null, VOICE_LIST_STDOUT, '')
    }
    const fileIdx = args.indexOf('--file')
    if (fileIdx >= 0 && args[fileIdx + 1]) {
      try {
        capturedTexts.push({
          voice: args[args.indexOf('--voice') + 1],
          rate: args.find((a) => String(a).startsWith('--rate=')),
          text: fs.readFileSync(args[fileIdx + 1], 'utf8'),
        })
      } catch {
        // Ignore read error
      }
    }
    const outIdx = args.indexOf('--write-media')
    if (outIdx >= 0 && args[outIdx + 1]) {
      fs.writeFileSync(args[outIdx + 1], VALID_MP3)
    }
    return cb(null, '', '')
  })
}

describe('Phase 4 Task 3: Complete Telegram Voice Integration (Real MongoDB + Mocked Edge TTS & Telegram)', () => {
  const AUTHORIZED_ID = '987654326'
  const OTHER_ID = '111222333'
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    telegramAssistantAllowedUserId: config.telegramAssistantAllowedUserId,
    voiceProvider: config.voiceProvider,
    edgeTtsPythonBin: config.edgeTtsPythonBin,
    nodeEnv: config.nodeEnv,
  }

  let updateCounter = 9000
  const nextUpdateId = () => ++updateCounter

  const sendCommand = (text, userId = AUTHORIZED_ID) => processTelegramUpdate({
    update_id: nextUpdateId(),
    message: {
      chat: { id: Number(userId), type: 'private' },
      from: { id: Number(userId), first_name: 'Desalegn' },
      text,
    },
  })

  const sendCallback = (data, userId = AUTHORIZED_ID) => processTelegramUpdate({
    update_id: nextUpdateId(),
    callback_query: {
      id: `cb_${nextUpdateId()}`,
      from: { id: Number(userId), first_name: 'Desalegn' },
      message: { message_id: 1200, chat: { id: Number(userId), type: 'private' } },
      data,
    },
  })

  beforeAll(async () => {
    const uri = process.env.TEST_MONGO_URI || config.mongoUri || 'mongodb://127.0.0.1:27017/portfolio_assistant_test'
    await mongoose.connect(uri, { dbName: 'portfolio_assistant_test', serverSelectionTimeoutMS: 20000 })
    await Promise.all([
      AssistantSettings.syncIndexes(),
      AssistantReminder.syncIndexes(),
      ReminderJob.syncIndexes(),
      AssistantActivityLog.syncIndexes(),
    ])
  })

  afterAll(async () => {
    await Promise.all([
      AssistantSettings.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantReminder.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      ReminderJob.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantActivityLog.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
    Object.assign(config, origEnv)
    await mongoose.disconnect()
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    resetProcessedUpdates()
    resetProcessedCallbacks()
    resetVoiceProviderCache()
    resetVoiceServiceState()
    clearVoiceSession(AUTHORIZED_ID)
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.telegramAssistantAllowedUserId = AUTHORIZED_ID
    config.voiceProvider = 'edge_tts'
    config.edgeTtsPythonBin = 'python'
    config.nodeEnv = 'test'
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 3301 } } })
    mockEdgeTts()

    await Promise.all([
      AssistantSettings.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantReminder.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      ReminderJob.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
      AssistantActivityLog.deleteMany({ telegramUserId: { $in: [AUTHORIZED_ID, OTHER_ID] } }),
    ])
  })

  it('opens /voice dashboard, configures language/voices/speed/toggles, and protects against unauthorized users', async () => {
    // Unauthorized access blocked
    const unauthCmd = await sendCommand('/voice', OTHER_ID)
    expect(unauthCmd.isAdmin).toBe(false)
    expect(axios.post.mock.calls[0][1].text).toContain('Unauthorized')

    axios.post.mockClear()
    const unauthCb = await sendCallback('ast:voc:tog:master', OTHER_ID)
    expect(unauthCb.authorized).toBe(false)
    expect(axios.post.mock.calls[0][1].show_alert).toBe(true)

    // Authorized /voice command
    axios.post.mockClear()
    const cmdRes = await sendCommand('/voice', AUTHORIZED_ID)
    expect(cmdRes.handled).toBe(true)
    expect(axios.post.mock.calls[0][1].text).toContain('VOICE ASSISTANT (FREE EDGE TTS)')

    // Toggle voice enabled, pick bilingual, male EN/AM voices, and 1.25x speed
    await sendCallback('ast:voc:tog:master')
    await sendCallback('ast:voc:lang:bilingual')
    await sendCallback('ast:voc:en:guy')
    await sendCallback('ast:voc:am:ameha')
    await sendCallback('ast:voc:spd:1.25')

    const saved = await AssistantSettings.findOne({ telegramUserId: AUTHORIZED_ID }).lean()
    expect(saved).toMatchObject({
      voiceEnabled: true,
      voiceAnnouncementLanguage: 'bilingual',
      voiceEnglishId: 'en-US-GuyNeural',
      voiceAmharicId: 'am-ET-AmehaNeural',
      voiceSpeed: 1.25,
    })

    // Configure automatic announcements for morning briefing, evening report, custom/schedule/task reminders
    await sendCallback('ast:voc:auto')
    await sendCallback('ast:voc:auto:enable_all')
    const afterAuto = await AssistantSettings.findOne({ telegramUserId: AUTHORIZED_ID }).lean()
    expect(afterAuto).toMatchObject({
      voiceEnabled: true,
      voiceDeliveryMorningBriefing: true,
      voiceDeliveryEveningReport: true,
      voiceDeliveryReminders: true,
    })
  })

  it('delivers test voice samples and custom text preserving names, dates, times, IDs without translation', async () => {
    const captured = []
    mockEdgeTts(captured)

    await AssistantSettings.create({
      telegramUserId: AUTHORIZED_ID,
      voiceEnabled: true,
      voiceLanguage: 'en',
      voiceAnnouncementLanguage: 'bilingual',
      voiceEnglishId: 'en-US-GuyNeural',
      voiceAmharicId: 'am-ET-AmehaNeural',
      voiceSpeed: 1.15,
    })

    // Run bilingual test sample via keyboard callback
    axios.post.mockClear()
    const testRes = await sendCallback('ast:voc:runtest:bilingual')
    expect(testRes.delivered).toBe(true)
    expect(testRes.channel).toBe('voice')
    const sendVoiceCall = axios.post.mock.calls.find(([url]) => String(url).includes('/sendVoice'))
    expect(sendVoiceCall).toBeTruthy()
    expect(captured.some((c) => c.voice === 'en-US-GuyNeural' && c.rate === '--rate=+15%')).toBe(true)
    expect(captured.some((c) => c.voice === 'am-ET-AmehaNeural' && c.rate === '--rate=+15%')).toBe(true)

    // Custom text flow preserves names, dates, times, technical terms, and identifiers verbatim (no translation)
    captured.length = 0
    await sendCallback('ast:voc:custom')
    const customInput = 'Meeting with Desalegn on 2027-03-15 at 10:30 AM for PR-42 API_v2 deployment. ስብሰባው በ10:30 AM ላይ ነው።'
    axios.post.mockClear()
    const customRes = await sendCommand(customInput)
    expect(customRes.handled).toBe(true)
    expect(customRes.delivered).toBe(true)

    const combinedSpoken = captured.map((c) => c.text).join(' ')
    expect(combinedSpoken).toContain('Desalegn')
    expect(combinedSpoken).toContain('2027-03-15')
    expect(combinedSpoken).toContain('10:30 AM')
    expect(combinedSpoken).toContain('PR-42')
    expect(combinedSpoken).toContain('API_v2')
    expect(combinedSpoken).toContain('ስብሰባው')

    const segs = splitBilingualSegments(customInput)
    expect(segs.some((s) => s.language === 'en')).toBe(true)
    expect(segs.some((s) => s.language === 'am')).toBe(true)
  })

  it('does not report delivery success until Telegram confirms message_id and handles offline local worker safely', async () => {
    await AssistantSettings.create({
      telegramUserId: AUTHORIZED_ID,
      voiceEnabled: true,
      voiceLanguage: 'en',
      voiceAnnouncementLanguage: 'en',
      voiceDeliveryReminders: true,
    })

    // Unconfirmed Telegram response (missing result.message_id) must NOT count as confirmed delivery
    axios.post.mockResolvedValueOnce({ data: { ok: true, result: {} } })
    const unconfirmed = await deliverVoiceNote(AUTHORIZED_ID, {
      text: 'Confirmation check',
      language: 'en',
    })
    expect(unconfirmed.sent).toBe(false)
    expect(unconfirmed.confirmed).toBe(false)

    // Create a voice-enabled reminder and verify pending voice job stays pending while local worker is offline / text-only runs
    const refNow = new Date('2027-02-10T05:00:00.000Z')
    const rem = await reminderService.createReminder(AUTHORIZED_ID, {
      title: 'Offline Worker Preservation Test',
      type: 'custom',
      scheduledAt: '2027-02-10 09:00',
    }, { referenceNow: refNow })

    let job = await ReminderJob.findOne({ reminderId: rem._id }).lean()
    expect(job.deliveryChannel).toBe('voice')
    expect(job.status).toBe('pending')

    // Cloud text-only worker will NOT steal the voice job
    const cloudTick = await runWorkerTick({
      workerId: 'cloud-text-only',
      now: new Date('2027-02-10T06:30:00.000Z'),
      workerMode: 'text',
      authorizedUserId: AUTHORIZED_ID,
    })
    expect(cloudTick.processed).toBe(0)
    job = await ReminderJob.findOne({ reminderId: rem._id }).lean()
    expect(job.status).toBe('pending')

    // Toggling voice OFF automatically switches pending job back to text delivery
    await sendCallback('ast:voc:tog:master')
    job = await ReminderJob.findOne({ reminderId: rem._id }).lean()
    expect(job.deliveryChannel).toBe('text')

    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 4401 } } })
    const deliveredAsText = await runWorkerTick({
      workerId: 'win-worker',
      now: new Date('2027-02-10T06:30:00.000Z'),
      workerMode: 'all',
      authorizedUserId: AUTHORIZED_ID,
      deliveryFn: deliverReminderWithVoicePolicy,
    })
    expect(deliveredAsText.results[0]).toMatchObject({ status: 'delivered', channel: 'text' })

    // Standalone English & Amharic Telegram delivery tests + offline/missing Edge TTS text fallback
    axios.post.mockClear()
    const enSample = await sendCallback('ast:voc:runtest:en')
    expect(enSample.delivered).toBe(true)
    expect(enSample.channel).toBe('voice')
    expect(axios.post.mock.calls.some(([url]) => String(url).includes('/sendVoice'))).toBe(true)

    axios.post.mockClear()
    const amSample = await sendCallback('ast:voc:runtest:am')
    expect(amSample.delivered).toBe(true)
    expect(amSample.channel).toBe('voice')
    expect(axios.post.mock.calls.some(([url]) => String(url).includes('/sendVoice'))).toBe(true)

    // When Python/Edge TTS is missing on the Render web server, test sample queues a voice_test job for Windows worker
    resetVoiceProviderCache()
    resetVoiceServiceState()
    execFile.mockImplementation((bin, args, opts, cb) => {
      const err = new Error('spawn python ENOENT')
      err.code = 'ENOENT'
      return cb(err, '', '')
    })
    axios.post.mockClear()
    const queuedRes = await sendCallback('ast:voc:runtest:en')
    expect(queuedRes.delivered).toBe(false)
    expect(queuedRes.queued).toBe(true)
    expect(queuedRes.channel).toBe('queued_worker')
    expect(axios.post.mock.calls.some(([url, body]) => String(url).includes('/sendMessage') && String(body?.text || '').includes('Voice Test Queued for Windows 11 Worker'))).toBe(true)

    const queuedJob = await ReminderJob.findById(queuedRes.jobId).lean()
    expect(queuedJob).toMatchObject({
      jobKind: 'voice_test',
      deliveryChannel: 'voice',
      status: 'pending',
    })

    // Windows 11 voice worker picks up the queued voice_test job and delivers the voice note
    resetVoiceProviderCache()
    resetVoiceServiceState()
    mockEdgeTts()
    axios.post.mockClear()
    const workerTestTick = await runWorkerTick({
      workerId: 'win-worker-test',
      now: new Date(Date.now() + 2000),
      workerMode: 'voice',
      authorizedUserId: AUTHORIZED_ID,
      deliveryFn: deliverReminderWithVoicePolicy,
    })
    expect(workerTestTick.results[0]).toMatchObject({
      status: 'delivered',
      channel: 'voice',
      reminderType: 'voice_test',
    })
    expect(axios.post.mock.calls.some(([url]) => String(url).includes('/sendVoice'))).toBe(true)

    // When DB is unavailable and local Edge TTS is missing, it falls back safely to text
    resetVoiceProviderCache()
    resetVoiceServiceState()
    execFile.mockImplementation((bin, args, opts, cb) => {
      const err = new Error('spawn python ENOENT')
      err.code = 'ENOENT'
      return cb(err, '', '')
    })
    const createSpy = jest.spyOn(ReminderJob, 'create').mockRejectedValueOnce(new Error('DB offline'))
    try {
      axios.post.mockClear()
      const offlineFallback = await sendCallback('ast:voc:runtest:current')
      expect(offlineFallback.delivered).toBe(false)
      expect(offlineFallback.channel).toBe('text_fallback')
      expect(axios.post.mock.calls.some(([url, body]) => String(url).includes('/sendMessage') && String(body?.text || '').includes('Voice Synthesis Unavailable'))).toBe(true)
    } finally {
      createSpy.mockRestore()
    }

    // In production (Render without Python/edge-tts), Test Voice automatically uses pure-Node edge_tts_node and sends voice note directly to Telegram
    resetVoiceProviderCache()
    resetVoiceServiceState()
    config.nodeEnv = 'production'
    try {
      axios.post.mockClear()
      const prodTest = await sendCallback('ast:voc:runtest:am')
      expect(prodTest.delivered).toBe(true)
      expect(prodTest.channel).toBe('voice')
      expect(axios.post.mock.calls.some(([url]) => String(url).includes('/sendVoice'))).toBe(true)
    } finally {
      config.nodeEnv = 'test'
    }
  })
})
