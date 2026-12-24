const Message = require('../../shared/models/Message')
const { emitToAdmin } = require('../../infrastructure/socket')
const { auditLog } = require('../../shared/utilities/auditLogger')
const { createNotification } = require('../../admin/notifications/notifications.controller')
const { sendReplyEmail, sendContactNotification, escapeHtml } = require('../../infrastructure/email/emailService')
const { notifyContactSubmission } = require('../../infrastructure/telegram/telegramBot.service')

function getReplyEmailErrorMessage(error, reason) {
  const response = String(error?.response || '')
  const responseCode = Number(error?.responseCode)

  if (responseCode === 550 && /verified sender identity|from address does not match/i.test(response)) {
    return 'SendGrid requires a verified sender. Verify a Single Sender Identity or authenticate your sending domain in SendGrid, then set SMTP_FROM_EMAIL to that verified address and restart the backend.'
  }

  if (error?.code === 'EAUTH' || /authentication failed|invalid login/i.test(response)) {
    return 'SMTP authentication failed. Check SMTP_USER and SMTP_PASS, then restart the backend.'
  }

  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ENOTFOUND'].includes(error?.code)) {
    return 'Could not connect to the SMTP server. Check SMTP_HOST and SMTP_PORT, then try again.'
  }

  if (reason === 'SMTP not configured') {
    return 'SMTP is not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM_EMAIL, then restart the backend.'
  }

  if (reason === 'Sender email not configured') {
    return 'SMTP_FROM_EMAIL is not configured. Set it to a verified sender address and restart the backend.'
  }

  return 'Reply could not be emailed because the mail server rejected the request. Please check the mail configuration and try again.'
}

async function getMessages(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 20), 50)
    const skip = (page - 1) * limit

    const query = {}
    if (req.query.read === 'true' || req.query.isRead === 'true') query.isRead = true
    if (req.query.read === 'false' || req.query.isRead === 'false') query.isRead = false

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      query.$or = ['name', 'email', 'subject', 'message'].map((field) => ({
        [field]: new RegExp(escaped, 'i'),
      }))
    }

    const [totalCount, messages] = await Promise.all([
      Message.countDocuments(query),
      Message.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ])

    res.json({
      success: true,
      totalCount,
      messages: messages.map((m) => ({ ...m, read: m.isRead })),
      pagination: {
        page, limit,
        totalPages: Math.ceil(totalCount / limit) || 1,
        hasMore: skip + limit < totalCount,
      },
    })
  } catch (error) {
    console.error('[contact-messages] getMessages error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch messages' })
  }
}

async function getMessage(req, res) {
  try {
    const message = await Message.findById(req.params.id).lean()
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' })
    }
    res.json({ success: true, message: { ...message, read: message.isRead } })
  } catch (error) {
    console.error('[contact-messages] getMessage error:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch message' })
  }
}

async function createMessage(req, res) {
  try {
    const { name, email, phone, subject, message } = req.body

    if (!name || !email || !message) {
      return res.status(400).json({ success: false, message: 'Name, email, and message are required' })
    }

    // create with new Message model
    const newMessage = await Message.create({ name, email, phone, subject, message })

    await createNotification({
      type: 'contact_submission',
      title: `New Message from ${name}`,
      message: subject ? `${subject} — ${message.substring(0, 100)}` : message.substring(0, 100),
      link: '/admin/messages',
      metadata: { messageId: newMessage._id, name, email },
    })

    emitToAdmin('new_contact_message', {
      _id: newMessage._id,
      name,
      email,
      subject: subject || '',
      message: message.substring(0, 200),
      createdAt: newMessage.createdAt,
    })

    res.status(201).json({ success: true, message: newMessage, emailQueued: true })

    // Send email and Telegram notifications in the background so slow/blocked SMTP
    // or external webhooks never delay or time out the visitor's contact submission.
    const payload = typeof newMessage.toJSON === 'function' ? newMessage.toJSON() : newMessage
    Promise.resolve()
      .then(() => sendContactNotification(payload))
      .catch((emailErr) => {
        console.error('[contact-messages] notification email error:', emailErr.message)
      })

    Promise.resolve()
      .then(() => notifyContactSubmission(payload))
      .catch((telegramErr) => {
        console.error('[contact-messages] Telegram notification error:', telegramErr.message)
      })
  } catch (error) {
    console.error('[contact-messages] createMessage error:', error)
    res.status(500).json({ success: false, message: 'Failed to send message' })
  }
}

async function markRead(req, res) {
  try {
    const msg = await Message.findByIdAndUpdate(
      req.params.id,
      { isRead: true },
      { new: true },
    )
    if (!msg) {
      return res.status(404).json({ success: false, message: 'Message not found' })
    }
    await auditLog({ userId: req.user?._id, action: 'UPDATE', resource: 'Message', resourceId: msg._id, details: { action: 'markRead' }, req })
    res.json({ success: true, message: msg })
  } catch (error) {
    console.error('[contact-messages] markRead error:', error)
    res.status(500).json({ success: false, message: 'Failed to mark message as read' })
  }
}

async function markUnread(req, res) {
  try {
    const msg = await Message.findByIdAndUpdate(
      req.params.id,
      { isRead: false },
      { new: true },
    )
    if (!msg) {
      return res.status(404).json({ success: false, message: 'Message not found' })
    }
    await auditLog({ userId: req.user?._id, action: 'UPDATE', resource: 'Message', resourceId: msg._id, details: { action: 'markUnread' }, req })
    res.json({ success: true, message: msg })
  } catch (error) {
    console.error('[contact-messages] markUnread error:', error)
    res.status(500).json({ success: false, message: 'Failed to mark message as unread' })
  }
}

async function getUnreadCount(_req, res) {
  try {
    const count = await Message.countDocuments({ isRead: false })
    res.json({ success: true, count })
  } catch (error) {
    console.error('[contact-messages] getUnreadCount error:', error)
    res.status(500).json({ success: false, message: 'Failed to get unread count' })
  }
}

async function deleteMessage(req, res) {
  try {
    const msg = await Message.findByIdAndDelete(req.params.id)
    if (!msg) {
      return res.status(404).json({ success: false, message: 'Message not found' })
    }
    await auditLog({ userId: req.user?._id, action: 'DELETE', resource: 'Message', resourceId: msg._id, details: { from: msg.name || '' }, req })
    res.json({ success: true, message: 'Message deleted successfully' })
  } catch (error) {
    console.error('[contact-messages] deleteMessage error:', error)
    res.status(500).json({ success: false, message: 'Failed to delete message' })
  }
}

async function replyToMessage(req, res) {
  try {
    const { replyText } = req.body
    if (!replyText || !replyText.trim()) {
      return res.status(400).json({ success: false, message: 'Reply text is required' })
    }

    const msg = await Message.findById(req.params.id)
    if (!msg) {
      return res.status(404).json({ success: false, message: 'Message not found' })
    }

    const subject = `Re: ${msg.subject || 'Your message to our portfolio'}`
    const safeName = escapeHtml(msg.name)
    const safeEmail = escapeHtml(msg.email)
    const safeSubject = escapeHtml(msg.subject || '')
    const safeReply = escapeHtml(replyText.trim())

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <p style="color: #666; font-size: 13px; border-bottom: 1px solid #eee; padding-bottom: 10px;">
          Replying to: <strong>${safeName}</strong> (${safeEmail})
          ${msg.subject ? `<br>Original subject: ${safeSubject}` : ''}
        </p>
        <div style="padding: 16px 0; line-height: 1.6; color: #333; white-space: pre-wrap;">
          ${safeReply}
        </div>
        <hr style="border: none; border-top: 1px solid #eee; margin: 16px 0;">
        <p style="color: #999; font-size: 11px;">
          This reply was sent from your portfolio admin panel.
        </p>
      </div>
    `

    let emailResult = { sent: false }
    let emailError = null
    try {
      emailResult = await sendReplyEmail({
        to: msg.email,
        subject,
        html,
        text: replyText.trim(),
      })
    } catch (error) {
      emailError = error
      console.error('[contact-messages] email send error:', error.response || error.message)
    }

    if (!emailResult.sent) {
      await auditLog({
        userId: req.user?._id,
        action: 'UPDATE',
        resource: 'Message',
        resourceId: msg._id,
        details: { action: 'reply', emailSent: false },
        req,
        success: false,
      })
      return res.status(502).json({
        success: false,
        message: getReplyEmailErrorMessage(emailError, emailResult.reason),
      })
    }

    msg.replied = true
    msg.replyText = replyText.trim()
    msg.replyDate = new Date()
    msg.isRead = true
    await msg.save()

    await auditLog({ userId: req.user?._id, action: 'UPDATE', resource: 'Message', resourceId: msg._id, details: { action: 'reply', emailSent: true }, req })

    res.json({
      success: true,
      message: { ...msg.toJSON(), read: msg.isRead },
      emailSent: true,
    })
  } catch (error) {
    console.error('[contact-messages] replyToMessage error:', error)
    res.status(500).json({ success: false, message: 'Failed to send reply' })
  }
}

module.exports = { getMessages, getMessage, createMessage, markRead, markUnread, getUnreadCount, deleteMessage, replyToMessage }
