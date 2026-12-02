jest.mock('../../../shared/models/NewsletterSubscriber', () => {
  const Model = jest.fn()
  Model.findOne = jest.fn()
  Model.create = jest.fn()
  Model.find = jest.fn()
  Model.findByIdAndDelete = jest.fn()
  return Model
})
jest.mock('../../../shared/models/FooterContent', () => ({ findOne: jest.fn() }))
jest.mock('../../../admin/notifications/notifications.controller', () => ({ createNotification: jest.fn(async () => ({})) }))
jest.mock('../../../shared/utilities/auditLogger', () => ({ auditLog: jest.fn(async () => ({})) }))
jest.mock('../../../infrastructure/socket', () => ({ emitToAll: jest.fn() }))
jest.mock('../../../infrastructure/email/emailService', () => ({
  sendNewsletterWelcomeEmail: jest.fn(async () => ({ sent: true })),
  sendNewsletterBroadcastEmail: jest.fn(async () => ({ sent: true })),
}))

const NewsletterSubscriber = require('../../../shared/models/NewsletterSubscriber')
const FooterContent = require('../../../shared/models/FooterContent')
const { createNotification } = require('../../../admin/notifications/notifications.controller')
const { emitToAll } = require('../../../infrastructure/socket')
const { sendNewsletterWelcomeEmail, sendNewsletterBroadcastEmail } = require('../../../infrastructure/email/emailService')
const {
  subscribeNewsletter,
  unsubscribeNewsletter,
  getNewsletterSubscribers,
  deleteNewsletterSubscriber,
  broadcastNewsletter,
} = require('../newsletter.controller')

function mockRes() {
  const res = { statusCode: 200, body: null }
  res.status = jest.fn((code) => { res.statusCode = code; return res })
  res.json = jest.fn((data) => { res.body = data; return res })
  res.send = jest.fn((data) => { res.body = data; return res })
  return res
}

describe('newsletter.controller', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    FooterContent.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue({ brandName: 'Desalegn Portfolio' }) })
  })

  it('rejects invalid email addresses', async () => {
    const req = { body: { email: 'not-an-email' } }
    const res = mockRes()

    await subscribeNewsletter(req, res)

    expect(res.statusCode).toBe(400)
    expect(res.body.success).toBe(false)
    expect(NewsletterSubscriber.create).not.toHaveBeenCalled()
  })

  it('creates a new subscriber, notifies admin, emits socket event, and sends welcome email', async () => {
    NewsletterSubscriber.findOne.mockResolvedValue(null)
    NewsletterSubscriber.create.mockResolvedValue({
      _id: 'sub-1',
      email: 'visitor@example.com',
      status: 'active',
      unsubscribeToken: 'tok123',
      subscribedAt: new Date('2026-01-01T00:00:00Z'),
    })

    const req = { body: { email: 'Visitor@Example.com ' }, protocol: 'https', get: () => 'portfolio.example.com' }
    const res = mockRes()

    await subscribeNewsletter(req, res)

    expect(NewsletterSubscriber.create).toHaveBeenCalledWith({
      email: 'visitor@example.com',
      status: 'active',
      source: 'footer',
    })
    expect(res.statusCode).toBe(201)
    expect(res.body.success).toBe(true)
    expect(res.body.alreadySubscribed).toBe(false)
    expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({
      type: 'newsletter_subscription',
    }))
    expect(emitToAll).toHaveBeenCalledWith('newsletter:updated', { action: 'subscribed', email: 'visitor@example.com' })
    expect(sendNewsletterWelcomeEmail).toHaveBeenCalledWith(expect.objectContaining({
      email: 'visitor@example.com',
      brandName: 'Desalegn Portfolio',
    }))
  })

  it('handles duplicate active subscriptions gracefully', async () => {
    NewsletterSubscriber.findOne.mockResolvedValue({ email: 'visitor@example.com', status: 'active' })
    const req = { body: { email: 'visitor@example.com' } }
    const res = mockRes()

    await subscribeNewsletter(req, res)

    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual(expect.objectContaining({ success: true, alreadySubscribed: true }))
    expect(NewsletterSubscriber.create).not.toHaveBeenCalled()
  })

  it('unsubscribes via token cleanly', async () => {
    const save = jest.fn(async () => {})
    NewsletterSubscriber.findOne.mockResolvedValue({
      email: 'visitor@example.com',
      status: 'active',
      save,
    })

    const req = { method: 'POST', query: {}, body: { token: 'tok123' } }
    const res = mockRes()

    await unsubscribeNewsletter(req, res)

    expect(save).toHaveBeenCalled()
    expect(res.body.success).toBe(true)
  })

  it('lists subscribers with counts and broadcasts updates to active subscribers', async () => {
    const lean = jest.fn().mockResolvedValue([
      { _id: '1', email: 'a@example.com', status: 'active' },
      { _id: '2', email: 'b@example.com', status: 'unsubscribed' },
    ])
    const select = jest.fn().mockReturnValue({ lean })
    const sort = jest.fn().mockReturnValue({ select })
    NewsletterSubscriber.find.mockReturnValueOnce({ sort })

    const listRes = mockRes()
    await getNewsletterSubscribers({}, listRes)
    expect(listRes.body.counts).toEqual({ total: 2, active: 1, unsubscribed: 1 })

    const saveSub = jest.fn(async () => {})
    NewsletterSubscriber.find.mockResolvedValueOnce([
      { _id: '1', email: 'a@example.com', status: 'active', unsubscribeToken: 'tokA', save: saveSub },
    ])
    const broadcastReq = {
      user: { _id: 'admin-1' },
      body: { subject: 'New Project Launched!', message: 'Check out my latest work.' },
      protocol: 'https',
      get: () => 'portfolio.example.com',
    }
    const broadcastRes = mockRes()
    await broadcastNewsletter(broadcastReq, broadcastRes)

    expect(sendNewsletterBroadcastEmail).toHaveBeenCalledWith(expect.objectContaining({
      email: 'a@example.com',
      subject: 'New Project Launched!',
    }))
    expect(saveSub).toHaveBeenCalled()
    expect(broadcastRes.body.sentCount).toBe(1)

    NewsletterSubscriber.findByIdAndDelete.mockResolvedValue({ _id: '1', email: 'a@example.com' })
    const delRes = mockRes()
    await deleteNewsletterSubscriber({ params: { id: '1' }, user: { _id: 'admin-1' } }, delRes)
    expect(delRes.body.success).toBe(true)
  })
})
