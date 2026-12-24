const nodemailer = require('nodemailer')

let transporter = null

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

function getTransporter() {
  if (transporter) return transporter

  const host = process.env.SMTP_HOST
  const port = parseInt(process.env.SMTP_PORT, 10) || 587
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS

  if (!host || !user || !pass) {
    console.warn('[email] SMTP not configured — emails will not be sent')
    return null
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  })

  return transporter
}

async function sendEmail({ to, subject, html, text, fromName, fromEmail, replyTo }) {
  const transport = getTransporter()
  if (!transport) return { sent: false, reason: 'SMTP not configured' }

  const senderName = fromName || process.env.SMTP_FROM_NAME || 'Portfolio'
  const senderEmail = fromEmail || process.env.SMTP_FROM_EMAIL || process.env.SMTP_FROM
  if (!senderEmail) return { sent: false, reason: 'Sender email not configured' }

  const info = await transport.sendMail({
    from: `"${senderName}" <${senderEmail}>`,
    to,
    subject: String(subject).replace(/[\r\n]+/g, ' '),
    html,
    text,
    ...(replyTo ? { replyTo } : {}),
  })

  return { sent: true, messageId: info.messageId }
}

async function sendReplyEmail(options) {
  return sendEmail(options)
}

async function sendContactNotification(message) {
  const to = process.env.ADMIN_EMAIL || process.env.SMTP_FROM_EMAIL || process.env.SMTP_FROM
  if (!to) return { sent: false, reason: 'Admin email not configured' }

  const name = escapeHtml(message.name)
  const email = escapeHtml(message.email)
  const phone = message.phone ? escapeHtml(message.phone) : ''
  const subject = message.subject ? `New portfolio message: ${message.subject}` : 'New portfolio contact message'
  const text = [
    `New contact message from ${message.name}`,
    `Email: ${message.email}`,
    message.phone ? `Phone: ${message.phone}` : '',
    '',
    message.message,
  ].filter(Boolean).join('\n')

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937;">
      <h2 style="margin-bottom: 4px;">New portfolio contact message</h2>
      <p style="margin-top: 0; color: #6b7280;">Submitted through your public contact form.</p>
      <div style="padding: 16px; border: 1px solid #e5e7eb; border-radius: 12px; background: #f9fafb;">
        <p style="margin: 0 0 8px;"><strong>Name:</strong> ${name}</p>
        <p style="margin: 0 0 8px;"><strong>Email:</strong> ${email}</p>
        ${phone ? `<p style="margin: 0 0 8px;"><strong>Phone:</strong> ${phone}</p>` : ''}
        ${message.subject ? `<p style="margin: 0;"><strong>Subject:</strong> ${escapeHtml(message.subject)}</p>` : ''}
      </div>
      <div style="margin-top: 20px; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(message.message)}</div>
      <p style="margin-top: 24px; color: #6b7280; font-size: 12px;">This message is also available in the admin Message Center.</p>
    </div>
  `

  return sendEmail({ to, subject, html, text, replyTo: message.email })
}

async function sendNewsletterWelcomeEmail({ email, brandName = 'Portfolio', unsubscribeUrl = '' }) {
  const safeBrand = escapeHtml(brandName)
  const safeEmail = escapeHtml(email)
  const safeUnsubUrl = unsubscribeUrl ? escapeHtml(unsubscribeUrl) : ''
  const subject = `Welcome to ${brandName} Updates`
  const text = [
    `Thanks for subscribing to ${brandName} updates!`,
    `You'll receive notifications when new projects, articles, or major portfolio updates are published.`,
    unsubscribeUrl ? `Unsubscribe anytime: ${unsubscribeUrl}` : '',
  ].filter(Boolean).join('\n\n')

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
      <h2 style="color: #0284c7; margin-bottom: 8px;">Subscribed to ${safeBrand}</h2>
      <p>Hi (${safeEmail}),</p>
      <p>Thank you for subscribing! You will now receive updates whenever new projects, case studies, or major portfolio milestones are published.</p>
      ${safeUnsubUrl ? `<p style="margin-top: 24px; font-size: 12px; color: #64748b;">No longer want updates? <a href="${safeUnsubUrl}" style="color: #0284c7;">Unsubscribe</a></p>` : ''}
    </div>
  `

  return sendEmail({ to: email, subject, html, text })
}

async function sendNewsletterBroadcastEmail({ email, subject, message, brandName = 'Portfolio', unsubscribeUrl = '' }) {
  const safeBrand = escapeHtml(brandName)
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br />')
  const safeUnsubUrl = unsubscribeUrl ? escapeHtml(unsubscribeUrl) : ''
  const text = [
    message,
    unsubscribeUrl ? `Unsubscribe: ${unsubscribeUrl}` : '',
  ].filter(Boolean).join('\n\n---\n')

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
      <div style="padding-bottom: 12px; border-bottom: 2px solid #0284c7; margin-bottom: 16px;">
        <strong style="color: #0284c7; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em;">${safeBrand} Newsletter</strong>
      </div>
      <div style="line-height: 1.6; font-size: 14px;">${safeMessage}</div>
      ${safeUnsubUrl ? `<p style="margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">You received this because you subscribed on ${safeBrand}. <a href="${safeUnsubUrl}" style="color: #0284c7;">Unsubscribe</a></p>` : ''}
    </div>
  `

  return sendEmail({ to: email, subject, html, text })
}

async function sendPasswordResetEmail({ to, name = 'Administrator', resetUrl, expiresMinutes = 15, brandName = 'Portfolio Admin' }) {
  const safeName = escapeHtml(name || 'Administrator')
  const safeBrand = escapeHtml(brandName)
  const safeUrl = escapeHtml(resetUrl)
  const subject = `Reset your ${brandName} password`
  const text = [
    `Hi ${name || 'Administrator'},`,
    '',
    `We received a request to reset your ${brandName} password.`,
    `Open the link below within ${expiresMinutes} minutes to set a new password:`,
    resetUrl,
    '',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n')

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
      <h2 style="color: #0284c7; margin-bottom: 8px;">Password Reset Request</h2>
      <p>Hi ${safeName},</p>
      <p>We received a request to reset your ${safeBrand} password. Click the button below within ${expiresMinutes} minutes to choose a new password:</p>
      <p style="margin: 24px 0;">
        <a href="${safeUrl}" style="display: inline-block; background: #0284c7; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 10px;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569; word-break: break-all;">Or copy and paste this link into your browser:<br />${safeUrl}</p>
      <p style="margin-top: 24px; font-size: 12px; color: #64748b;">If you did not request a password reset, you can safely ignore this email.</p>
    </div>
  `

  return sendEmail({ to, subject, html, text })
}

module.exports = {
  sendEmail,
  sendReplyEmail,
  sendContactNotification,
  sendNewsletterWelcomeEmail,
  sendNewsletterBroadcastEmail,
  sendPasswordResetEmail,
  getTransporter,
  escapeHtml,
}
