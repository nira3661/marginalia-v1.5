import { logger } from "./logger.js";

/**
 * Sends a transactional HTML email by POSTing to EMAIL_WEBHOOK_URL.
 * In local development when EMAIL_WEBHOOK_URL is unset, logs the email contents
 * (including any verification/reset links) to the console instead of throwing.
 *
 * @param {{ to: string, subject: string, html: string }} options
 */
export async function sendEmail({ to, subject, html }) {
  const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  const secret = process.env.EMAIL_WEBHOOK_SECRET;

  if (!webhookUrl) {
    const urls = html.match(/https?:\/\/[^\s"'<>]+/g) || [];
    logger.info("EMAIL_WEBHOOK_URL not set — logging email instead of sending", {
      to,
      subject,
      urls,
    });
    console.log(
      `\n--- EMAIL (dev fallback) ---\nTo: ${to}\nSubject: ${subject}\n${html}\n--- END EMAIL ---\n`,
    );
    return { skipped: true };
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret, to, subject, html }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    const message = errorText || `Email webhook failed with status ${response.status}`;
    logger.error("Email webhook delivery failed", {
      to,
      subject,
      status: response.status,
      error: message,
    });
    throw new Error(message);
  }

  logger.info("Email sent via webhook", { to, subject, status: response.status });
  return { skipped: false, status: response.status };
}
