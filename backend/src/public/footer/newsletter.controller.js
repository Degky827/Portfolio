const crypto = require('crypto')
const NewsletterSubscriber = require('../../shared/models/NewsletterSubscriber')
const FooterContent = require('../../shared/models/FooterContent')
const { createNotification } = require('../../admin/notifications/notifications.controller')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { emitToAll } = require('../../infrastructure/socket')
const {
  sendNewsletterWelcomeEmail,
  sendNewsletterBroadcastEmail,
} = require('../../infrastructure/email/emailService')
const config = require('../../infrastructure/config')

function buildUnsubscribeUrl(req, token) {
  const origin = config.backendUrl || `${req.protocol || 'http'}://${req.get?.('host') || 'localhost:5000'}`
  return `${origin.replace(/\/$/, '')}/api/footer/newsletter/unsubscribe?token=${encodeURIComponent(token)}`
}

async function resolveBrandName() {
  try {
    const footer = await FooterContent.findOne().lean()
    return footer?.brandName || 'Portfolio'
  } catch {
    return 'Portfolio'
  }
}

async function subscribeNewsletter(req, res) {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase()
    const source = String(req.body?.source || 'footer').trim().slice(0, 40) || 'footer'

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' })
    }

    let subscriber = await NewsletterSubscriber.findOne({ email })
    let alreadySubscribed = false

    if (subscriber) {
      if (subscriber.status === 'active') {
        alreadySubscribed = true
      } else {
        subscriber.status = 'active'
        subscriber.subscribedAt = new Date()
        subscriber.unsubscribedAt = null
        if (!subscriber.unsubscribeToken) {
          subscriber.unsubscribeToken = crypto.randomBytes(24).toString('hex')
        }
        await subscriber.save()
      }
    } else {
      subscriber = await NewsletterSubscriber.create({
        email,
        status: 'active',
        source,
      })
    }

    if (alreadySubscribed) {
      return res.json({
        success: true,
        alreadySubscribed: true,
        message: 'You are already subscribed to updates!',
      })
    }

    res.status(201).json({
      success: true,
      alreadySubscribed: false,
      message: 'Thank you for subscribing! You will receive the latest portfolio updates.',
      subscriber: {
        _id: subscriber._id,
        email: subscriber.email,
        status: subscriber.status,
        subscribedAt: subscriber.subscribedAt,
      },
    })

    try {
      await createNotification({
        type: 'newsletter_subscription',
        title: 'New Newsletter Subscriber',
        message: `${email} subscribed to portfolio updates.`,
        link: '/admin/footer',
        metadata: { subscriberId: subscriber._id, email, source },
      })
    } catch (err) {
      console.warn('[newsletter] notification warning:', err.message)
    }

    emitToAll('newsletter:updated', { action: 'subscribed', email })

    const brandName = await resolveBrandName()
    const unsubscribeUrl = buildUnsubscribeUrl(req, subscriber.unsubscribeToken)
    sendNewsletterWelcomeEmail({ email, brandName, unsubscribeUrl }).catch((err) => {
      console.warn('[newsletter] welcome email skipped:', err.message)
    })
  } catch (error) {
    console.error('[newsletter] subscribe error:', error)
    res.status(500).json({ success: false, message: 'Failed to subscribe. Please try again.' })
  }
}

async function unsubscribeNewsletter(req, res) {
  try {
    const token = String(req.query?.token || req.body?.token || '').trim()
    const email = String(req.body?.email || req.query?.email || '').trim().toLowerCase()

    const query = token ? { unsubscribeToken: token } : email ? { email } : null
    if (!query) {
      return res.status(400).json({ success: false, message: 'Unsubscribe token or email is required.' })
    }

    const subscriber = await NewsletterSubscriber.findOne(query)
    if (!subscriber) {
      return res.status(404).json({ success: false, message: 'Subscriber not found.' })
    }

    subscriber.status = 'unsubscribed'
    subscriber.unsubscribedAt = new Date()
    await subscriber.save()

    emitToAll('newsletter:updated', { action: 'unsubscribed', email: subscriber.email })

    if (req.method === 'GET' && req.accepts?.('html')) {
      return res.send(
        '<!doctype html><html><body style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;text-align:center;color:#1e293b;"><h2>Unsubscribed</h2><p>You have been unsubscribed from portfolio newsletter updates.</p></body></html>',
      )
    }

    return res.json({ success: true, message: 'You have been unsubscribed from updates.' })
  } catch (error) {
    console.error('[newsletter] unsubscribe error:', error)
    return res.status(500).json({ success: false, message: 'Failed to unsubscribe.' })
  }
}

async function getNewsletterSubscribers(_req, res) {
  try {
    const subscribers = await NewsletterSubscriber.find()
      .sort({ subscribedAt: -1, createdAt: -1 })
      .select('-unsubscribeToken')
      .lean()

    const activeCount = subscribers.filter((s) => s.status === 'active').length
    const unsubscribedCount = subscribers.length - activeCount

    res.json({
      success: true,
      subscribers,
      counts: {
        total: subscribers.length,
        active: activeCount,
        unsubscribed: unsubscribedCount,
      },
    })
  } catch (error) {
    console.error('[newsletter] list error:', error)
    res.status(500).json({ success: false, message: 'Failed to load newsletter subscribers.' })
  }
}

async function deleteNewsletterSubscriber(req, res) {
  try {
    const subscriber = await NewsletterSubscriber.findByIdAndDelete(req.params.id)
    if (!subscriber) {
      return res.status(404).json({ success: false, message: 'Subscriber not found.' })
    }

    res.json({ success: true, message: 'Subscriber removed.' })
    await auditLog({
      userId: req.user?._id,
      action: 'DELETE',
      resource: 'NewsletterSubscriber',
      resourceId: subscriber._id,
      details: { email: subscriber.email },
      req,
    })
    emitToAll('newsletter:updated', { action: 'deleted' })
  } catch (error) {
    console.error('[newsletter] delete error:', error)
    res.status(500).json({ success: false, message: 'Failed to delete subscriber.' })
  }
}

async function broadcastNewsletter(req, res) {
  try {
    const subject = String(req.body?.subject || '').trim()
    const message = String(req.body?.message || '').trim()

    if (!subject || !message) {
      return res.status(400).json({ success: false, message: 'Subject and message are required.' })
    }

    const activeSubscribers = await NewsletterSubscriber.find({ status: 'active' })
    if (activeSubscribers.length === 0) {
      return res.status(400).json({ success: false, message: 'No active subscribers to send updates to.' })
    }

    const brandName = await resolveBrandName()
    let sentCount = 0
    let smtpConfigured = true

    for (const sub of activeSubscribers) {
      const unsubscribeUrl = buildUnsubscribeUrl(req, sub.unsubscribeToken)
      const result = await sendNewsletterBroadcastEmail({
        email: sub.email,
        subject,
        message,
        brandName,
        unsubscribeUrl,
      })

      if (result?.sent) {
        sentCount++
        sub.lastNotifiedAt = new Date()
        await sub.save()
      } else if (result?.reason === 'SMTP not configured') {
        smtpConfigured = false
        break
      }
    }

    await auditLog({
      userId: req.user?._id,
      action: 'CREATE',
      resource: 'NewsletterBroadcast',
      details: { subject, recipientCount: activeSubscribers.length, sentCount, smtpConfigured },
      req,
    })

    if (!smtpConfigured) {
      return res.status(200).json({
        success: true,
        sentCount: 0,
        totalActive: activeSubscribers.length,
        smtpConfigured: false,
        message: `Newsletter queued for ${activeSubscribers.length} active subscriber(s), but SMTP email delivery is not configured in server environment.`,
      })
    }

    return res.json({
      success: true,
      sentCount,
      totalActive: activeSubscribers.length,
      smtpConfigured: true,
      message: `Update sent to ${sentCount} of ${activeSubscribers.length} active subscriber(s).`,
    })
  } catch (error) {
    console.error('[newsletter] broadcast error:', error)
    return res.status(500).json({ success: false, message: 'Failed to broadcast newsletter update.' })
  }
}

module.exports = {
  subscribeNewsletter,
  unsubscribeNewsletter,
  getNewsletterSubscribers,
  deleteNewsletterSubscriber,
  broadcastNewsletter,
}
