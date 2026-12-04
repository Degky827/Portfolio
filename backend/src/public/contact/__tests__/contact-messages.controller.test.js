jest.mock('../../../shared/models/Message', () => ({ findById: jest.fn(), create: jest.fn() }))
jest.mock('../../../infrastructure/socket', () => ({ emitToAdmin: jest.fn() }))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn(async () => {}) }))
jest.mock('../../../admin/notifications/notifications.controller', () => ({ createNotification: jest.fn(async () => {}) }))
jest.mock('../../../infrastructure/telegram/telegramBot.service', () => ({
  notifyContactSubmission: jest.fn(async () => ({ sent: true })),
}))
jest.mock('../../../infrastructure/email/emailService', () => ({
  sendReplyEmail: jest.fn(),
  sendContactNotification: jest.fn(),
  escapeHtml: (value) => String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]),
}))

const Message = require('../../../shared/models/Message')
const { auditLog } = require('../../../shared/utilities/auditLogger')
const { sendReplyEmail, sendContactNotification } = require('../../../infrastructure/email/emailService')
const { notifyContactSubmission } = require('../../../infrastructure/telegram/telegramBot.service')
const { createMessage, replyToMessage } = require('../contact-messages.controller')

function response() {
  return {
    statusCode: 200,
    body: null,
    status: jest.fn(function setStatus(code) { this.statusCode = code; return this }),
    json: jest.fn(function setBody(body) { this.body = body; return this }),
  }
}

function contactMessage() {
  return {
    _id: 'message-1',
    name: 'Visitor',
    email: 'visitor@example.com',
    subject: 'Portfolio feedback',
    message: 'Great work',
    isRead: false,
    replied: false,
    save: jest.fn(async () => {}),
    toJSON: jest.fn(function toJSON() {
      const { save, toJSON, ...data } = this
      return data
    }),
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('admin contact replies', () => {
  it('reports SendGrid sender verification requirements without saving a failed reply', async () => {
    const message = contactMessage()
    Message.findById.mockResolvedValue(message)
    sendReplyEmail.mockRejectedValue({
      code: 'EMESSAGE',
      responseCode: 550,
      response: '550 The from address does not match a verified Sender Identity.',
    })
    const res = response()

    await replyToMessage({
      params: { id: message._id },
      body: { replyText: 'Thank you for your feedback.' },
      user: { _id: 'admin-1' },
    }, res)

    expect(res.statusCode).toBe(502)
    expect(res.body.message).toContain('Single Sender Identity')
    expect(res.body.message).toContain('SMTP_FROM_EMAIL')
    expect(message.save).not.toHaveBeenCalled()
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      details: { action: 'reply', emailSent: false },
      success: false,
    }))
  })

  it('reports SMTP authentication failures with the variables to check', async () => {
    Message.findById.mockResolvedValue(contactMessage())
    sendReplyEmail.mockRejectedValue({ code: 'EAUTH', response: '535 Authentication failed' })
    const res = response()

    await replyToMessage({
      params: { id: 'message-1' },
      body: { replyText: 'Thank you.' },
      user: { _id: 'admin-1' },
    }, res)

    expect(res.statusCode).toBe(502)
    expect(res.body.message).toContain('SMTP_USER and SMTP_PASS')
  })

  it('reports missing SMTP configuration clearly', async () => {
    Message.findById.mockResolvedValue(contactMessage())
    sendReplyEmail.mockResolvedValue({ sent: false, reason: 'SMTP not configured' })
    const res = response()

    await replyToMessage({
      params: { id: 'message-1' },
      body: { replyText: 'Thank you.' },
      user: { _id: 'admin-1' },
    }, res)

    expect(res.statusCode).toBe(502)
    expect(res.body.message).toContain('SMTP is not configured')
    expect(res.body.message).toContain('SMTP_FROM_EMAIL')
  })

  it('marks a message replied only after the email is accepted', async () => {
    const message = contactMessage()
    Message.findById.mockResolvedValue(message)
    sendReplyEmail.mockResolvedValue({ sent: true, messageId: 'mail-1' })
    const res = response()

    await replyToMessage({
      params: { id: message._id },
      body: { replyText: '  Thank you for your feedback.  ' },
      user: { _id: 'admin-1' },
    }, res)

    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual(expect.objectContaining({ success: true, emailSent: true }))
    expect(message.replied).toBe(true)
    expect(message.isRead).toBe(true)
    expect(message.replyText).toBe('Thank you for your feedback.')
    expect(message.replyDate).toBeInstanceOf(Date)
    expect(message.save).toHaveBeenCalledTimes(1)
    expect(auditLog).toHaveBeenCalledWith(expect.objectContaining({
      details: { action: 'reply', emailSent: true },
    }))
  })

  it('completes contact form submission (HTTP 201) even when Telegram Bot API fails', async () => {
    const savedMsg = {
      _id: 'message-2',
      name: 'Client',
      email: 'client@example.com',
      subject: 'New web app project inquiry',
      message: 'We would like to hire you for a React + Node project.',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      toJSON() { return { ...this } },
    }
    Message.create.mockResolvedValue(savedMsg)
    sendContactNotification.mockResolvedValue({ sent: true })
    notifyContactSubmission.mockRejectedValueOnce(new Error('Telegram timeout'))

    const res = response()
    await createMessage({
      body: {
        name: savedMsg.name,
        email: savedMsg.email,
        subject: savedMsg.subject,
        message: savedMsg.message,
      },
    }, res)

    expect(res.statusCode).toBe(201)
    expect(res.body.success).toBe(true)
    expect(notifyContactSubmission).toHaveBeenCalledTimes(1)
  })
})
