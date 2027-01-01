jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}))

const axios = require('axios')
const config = require('../../config')
const {
  sendTelegramMessage,
  notifyContactSubmission,
  notifyProjectInquiry,
  notifyAdminLogin,
  notifyUnauthorizedTelegramAttempt,
  notifyBackendError,
  notifyPortfolioVisit,
} = require('../telegramBot.service')
const { processTelegramUpdate, resetProcessedUpdates } = require('../telegramBot.handler')
const { handleWebhook } = require('../telegramBot.routes')
const {
  resolveWebhookUrl,
  registerWebhook,
  getWebhookInfo,
  sanitizeTelegramText,
} = require('../../../../scripts/registerTelegramWebhook')

function createWebhookRes() {
  const res = {
    statusCode: 200,
    body: null,
    status: jest.fn(function setStatus(code) {
      res.statusCode = code
      return res
    }),
    json: jest.fn(function setJson(data) {
      res.body = data
      return res
    }),
  }
  return res
}

describe('Telegram Bot notifications, resilience & commands', () => {
  const origEnv = {
    telegramBotToken: config.telegramBotToken,
    adminTelegramId: config.adminTelegramId,
    telegramWebhookSecret: config.telegramWebhookSecret,
    nodeEnv: config.nodeEnv,
  }

  beforeEach(() => {
    jest.clearAllMocks()
    resetProcessedUpdates()
    config.telegramBotToken = '123456:TEST_BOT_TOKEN_REDACTED'
    config.adminTelegramId = '987654321'
    config.telegramWebhookSecret = 'webhook-secret-test'
    config.nodeEnv = 'test'
  })

  afterAll(() => {
    Object.assign(config, origEnv)
  })

  it('sends formatted notifications for contact, project inquiry, login, unauthorized login, and sanitized backend errors', async () => {
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 42 } } })

    const contactRes = await notifyContactSubmission({
      name: 'Alice <Dev>',
      subject: 'Hello',
      message: 'Great portfolio site!',
    })
    expect(contactRes).toEqual({ sent: true, messageId: 42 })

    await notifyProjectInquiry({
      name: 'Bob',
      subject: 'Freelance SaaS build',
      message: 'Need help with a web app proposal.',
    })
    await notifyAdminLogin({ method: 'telegram', displayName: 'Desalegn', ipAddress: '127.0.0.1' })
    await notifyUnauthorizedTelegramAttempt({ telegramId: '555666', username: 'unknown', reason: 'UNAUTHORIZED_TELEGRAM_ACCOUNT' })
    await notifyBackendError({
      source: 'test.runner',
      message: 'Failed calling https://api.telegram.org/bot123456:SECRET_ABC/sendMessage Bearer mytoken123',
      statusCode: 500,
      path: '/api/auth/telegram/callback',
    })

    expect(axios.post).toHaveBeenCalledTimes(5)

    const contactPayload = axios.post.mock.calls[0][1]
    expect(contactPayload.chat_id).toBe('987654321')
    expect(contactPayload.text).toContain('CONTACT_SUBMISSION')
    expect(contactPayload.text).toContain('Alice &lt;Dev&gt;')

    const projectPayload = axios.post.mock.calls[1][1]
    expect(projectPayload.text).toContain('PROJECT_INQUIRY')

    const loginPayload = axios.post.mock.calls[2][1]
    expect(loginPayload.text).toContain('ADMIN_LOGIN_SUCCESS')

    const alertPayload = axios.post.mock.calls[3][1]
    expect(alertPayload.text).toContain('UNAUTHORIZED_TELEGRAM_LOGIN')
    expect(alertPayload.text).toContain('555666')

    const errorPayload = axios.post.mock.calls[4][1]
    expect(errorPayload.text).toContain('[REDACTED_BOT_TOKEN]')
    expect(errorPayload.text).toContain('Bearer [REDACTED]')
    expect(errorPayload.text).not.toContain('SECRET_ABC')
    expect(errorPayload.text).not.toContain('mytoken123')
  })

  it('skips cleanly without throwing when bot env vars are missing', async () => {
    config.telegramBotToken = ''
    config.adminTelegramId = ''

    const res = await sendTelegramMessage('Test')
    expect(res).toEqual({
      sent: false,
      reason: 'missing_configuration',
      missing: ['TELEGRAM_BOT_TOKEN', 'ADMIN_TELEGRAM_ID'],
    })
    expect(axios.post).not.toHaveBeenCalled()
  })

  it('retries safely and never throws when Telegram Bot API fails', async () => {
    axios.post.mockRejectedValue({
      response: { status: 502, data: { description: 'Bad Gateway' } },
      message: 'Request failed with status code 502',
    })

    const res = await sendTelegramMessage('Resilience check')
    expect(res.sent).toBe(false)
    expect(res.status).toBe(502)
    expect(axios.post).toHaveBeenCalledTimes(3) // 1 initial + 2 retries
  })

  it('handles /start, /help, and admin-only /status and /admin commands while blocking non-admins', async () => {
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 100 } } })

    // Authorized admin executes /status
    await processTelegramUpdate({
      message: {
        chat: { id: 987654321 },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/status',
      },
    })
    expect(axios.post.mock.calls[0][1].text).toContain('Operational')

    // Authorized admin executes /admin
    await processTelegramUpdate({
      message: {
        chat: { id: 987654321 },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/admin',
      },
    })
    expect(axios.post.mock.calls[1][1].text).toContain('Continue with Telegram')

    // Unauthorized user executes /status -> denied without leaking backend info
    await processTelegramUpdate({
      message: {
        chat: { id: 111222333 },
        from: { id: 111222333, first_name: 'Visitor' },
        text: '/status',
      },
    })
    expect(axios.post.mock.calls[2][1].text).toContain('Unauthorized')
    expect(axios.post.mock.calls[2][1].text).not.toContain('Operational')

    // Visitor executes /help -> allowed command list without exposing private assistant commands
    await processTelegramUpdate({
      message: {
        chat: { id: 111222333 },
        from: { id: 111222333, first_name: 'Visitor' },
        text: '/help',
      },
    })
    expect(axios.post.mock.calls[3][1].text).toContain('/start')
    expect(axios.post.mock.calls[3][1].text).not.toContain('Personal AI Assistant Commands')

    // Authorized admin executes /help -> includes portfolio + Personal AI Assistant commands
    await processTelegramUpdate({
      message: {
        chat: { id: 987654321 },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/help',
      },
    })
    expect(axios.post.mock.calls[4][1].text).toContain('/visitors')
    expect(axios.post.mock.calls[4][1].text).toContain('/assistant')
    expect(axios.post.mock.calls[4][1].text).toContain('/today')
    expect(axios.post.mock.calls[4][1].text).toContain('/tasks')
    expect(axios.post.mock.calls[4][1].text).toContain('/reminders')
    expect(axios.post.mock.calls[4][1].text).toContain('/voice')

    // Authorized admin executes /health & /visitors
    await processTelegramUpdate({
      message: {
        chat: { id: 987654321 },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/health',
      },
    })
    expect(axios.post.mock.calls[5][1].text).toContain('Portfolio Health')

    await processTelegramUpdate({
      message: {
        chat: { id: 987654321 },
        from: { id: 987654321, first_name: 'Desalegn' },
        text: '/visitors',
      },
    })
    expect(axios.post.mock.calls[6][1].text).toContain('Public Portfolio Visitors')

    // Unauthorized user executes /health and /visitors -> denied
    await processTelegramUpdate({
      message: {
        chat: { id: 111222333 },
        from: { id: 111222333, first_name: 'Visitor' },
        text: '/health',
      },
    })
    expect(axios.post.mock.calls[7][1].text).toContain('Unauthorized')

    await processTelegramUpdate({
      message: {
        chat: { id: 111222333 },
        from: { id: 111222333, first_name: 'Visitor' },
        text: '/visitors',
      },
    })
    expect(axios.post.mock.calls[8][1].text).toContain('Unauthorized')

    // BOT_COMMANDS sync list includes /voice and core portfolio/assistant commands
    const { BOT_COMMANDS } = require('../telegramBot.lifecycle')
    const cmdNames = BOT_COMMANDS.map((c) => c.command)
    expect(cmdNames).toEqual(expect.arrayContaining(['start', 'help', 'status', 'health', 'visitors', 'admin', 'assistant', 'voice']))
  })

  it('enforces webhook secret token on POST /api/telegram/webhook', async () => {
    const badRes = createWebhookRes()
    await handleWebhook({ headers: { 'x-telegram-bot-api-secret-token': 'wrong' }, body: {} }, badRes)
    expect(badRes.statusCode).toBe(403)

    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 10 } } })
    const goodRes = createWebhookRes()
    await handleWebhook(
      {
        headers: { 'x-telegram-bot-api-secret-token': 'webhook-secret-test' },
        body: { message: { chat: { id: 987654321 }, from: { id: 987654321 }, text: '/start' } },
      },
      goodRes,
    )
    expect(goodRes.statusCode).toBe(200)
    expect(goodRes.body).toEqual({ ok: true })
  })

  it('ignores duplicate webhook updates with the same update_id and rejects missing secret in production', async () => {
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 22 } } })

    const update = {
      update_id: 9001,
      message: { chat: { id: 987654321 }, from: { id: 987654321, first_name: 'Desalegn' }, text: '/start' },
    }
    const first = await processTelegramUpdate(update)
    const duplicate = await processTelegramUpdate(update)

    expect(first.handled).toBe(true)
    expect(duplicate).toEqual({ handled: false, reason: 'duplicate_update', updateId: 9001 })
    expect(axios.post).toHaveBeenCalledTimes(1)

    // Subsequent private admin notification works after /start
    const notifyRes = await notifyAdminLogin({ method: 'telegram', displayName: 'Desalegn', ipAddress: '1.2.3.4' })
    expect(notifyRes.sent).toBe(true)

    // Fail closed when TELEGRAM_WEBHOOK_SECRET is unset in production
    config.nodeEnv = 'production'
    config.telegramWebhookSecret = ''
    const prodRes = createWebhookRes()
    await handleWebhook({ headers: {}, body: update }, prodRes)
    expect(prodRes.statusCode).toBe(503)
  })

  it('registers webhook safely for Render endpoint and checks getWebhookInfo without leaking secrets', async () => {
    const prodEnv = {
      TELEGRAM_BOT_TOKEN: '123456:SENSITIVE_TOKEN_VALUE',
      TELEGRAM_WEBHOOK_SECRET: 'super-secret-header',
      RENDER_EXTERNAL_URL: 'https://portfolio-backend-lgvk.onrender.com',
    }
    expect(resolveWebhookUrl(prodEnv)).toBe('https://portfolio-backend-lgvk.onrender.com/api/telegram/webhook')

    axios.post.mockResolvedValueOnce({ data: { ok: true, description: 'Webhook was set' } })
    const regResult = await registerWebhook({ env: prodEnv, httpClient: axios })
    expect(regResult).toEqual({
      ok: true,
      webhookUrl: 'https://portfolio-backend-lgvk.onrender.com/api/telegram/webhook',
      secretConfigured: true,
      description: 'Webhook was set',
    })
    expect(axios.post).toHaveBeenCalledWith(
      'https://api.telegram.org/bot123456:SENSITIVE_TOKEN_VALUE/setWebhook',
      {
        url: 'https://portfolio-backend-lgvk.onrender.com/api/telegram/webhook',
        secret_token: 'super-secret-header',
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: false,
      },
      { timeout: 10000 },
    )

    axios.get.mockResolvedValueOnce({
      data: {
        ok: true,
        result: {
          url: 'https://portfolio-backend-lgvk.onrender.com/api/telegram/webhook',
          has_custom_certificate: false,
          pending_update_count: 0,
          allowed_updates: ['message', 'callback_query'],
        },
      },
    })
    const info = await getWebhookInfo({ env: prodEnv, httpClient: axios })
    expect(info.url).toBe('https://portfolio-backend-lgvk.onrender.com/api/telegram/webhook')
    expect(info.pendingUpdateCount).toBe(0)

    await expect(registerWebhook({ env: { TELEGRAM_BOT_TOKEN: '' }, httpClient: axios }))
      .rejects.toThrow(/TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET/)
    expect(sanitizeTelegramText('https://api.telegram.org/bot123456:SENSITIVE_TOKEN_VALUE/getWebhookInfo'))
      .not.toContain('SENSITIVE_TOKEN_VALUE')
  })

  it('sends portfolio visitor notifications with who, where, and what viewed', async () => {
    axios.post.mockResolvedValue({ data: { ok: true, result: { message_id: 77 } } })

    const res = await notifyPortfolioVisit({
      visitorName: 'Yibeltal',
      visitorType: 'new',
      page: '/projects',
      location: { city: 'Bahir Dar', region: 'Amhara', country: 'Ethiopia' },
      deviceInfo: { deviceType: 'Desktop', browser: 'Chrome', os: 'Windows' },
      discoveryChannel: 'LinkedIn Referral',
      ipAddress: '196.188.1.10',
    })

    expect(res).toEqual({ sent: true, messageId: 77 })
    const payload = axios.post.mock.calls[0][1]
    expect(payload.text).toContain('PORTFOLIO_VISIT')
    expect(payload.text).toContain('Yibeltal (New)')
    expect(payload.text).toContain('Bahir Dar, Amhara, Ethiopia')
    expect(payload.text).toContain('/projects')
    expect(payload.text).toContain('LinkedIn Referral')
  })
})
