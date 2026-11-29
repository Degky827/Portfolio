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

module.exports = { sendEmail, sendReplyEmail, sendContactNotification, getTransporter, escapeHtml }
