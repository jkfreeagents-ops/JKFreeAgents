import { Resend } from 'resend'

const apiKey = process.env.RESEND_API_KEY
const fromEmail = process.env.RESEND_FROM_EMAIL

const resend = apiKey ? new Resend(apiKey) : null

// Never throws — a failed email shouldn't abort auction resolution, which
// has already committed roster/cap/history changes by the time it sends.
// Callers should log/collect the returned error instead.
export async function sendEmail({ to, subject, html }) {
  if (!resend || !fromEmail) {
    const error = 'RESEND_API_KEY or RESEND_FROM_EMAIL is not configured'
    console.error(`sendEmail(${to}) skipped: ${error}`)
    return { success: false, error }
  }

  try {
    const { error } = await resend.emails.send({ from: fromEmail, to, subject, html })
    if (error) {
      console.error(`sendEmail(${to}) failed`, error)
      return { success: false, error: error.message ?? String(error) }
    }
    return { success: true }
  } catch (err) {
    console.error(`sendEmail(${to}) threw`, err)
    return { success: false, error: err.message ?? String(err) }
  }
}
