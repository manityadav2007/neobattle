export type OtpPurpose = 'SIGNUP' | 'RESET_PASSWORD';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const DEFAULT_FROM = 'NeoBattle <onboarding@resend.dev>';

function buildOtpEmailContent(otp: string, purpose: OtpPurpose): {
  subject: string;
  text: string;
  html: string;
} {
  const isSignup = purpose === 'SIGNUP';
  const subject = isSignup
    ? 'Verify your NeoBattle account — OTP Code'
    : 'Reset your NeoBattle password — OTP Code';
  const heading = isSignup ? 'Verify your email address' : 'Reset your password';
  const intro = isSignup
    ? 'Use the verification code below to complete your NeoBattle account registration.'
    : 'Use the verification code below to reset your NeoBattle account password.';
  const ignoreNote = isSignup
    ? 'If you did not request to create a NeoBattle account, you can safely ignore this email.'
    : 'If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.';

  const text = `${heading}\n\n${intro}\n\nYour 6-digit OTP code: ${otp}\n\nThis code expires in 10 minutes.\n\n${ignoreNote}\n\n— NeoBattle`;

  const html = `
<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#09090b;font-family:Arial,Helvetica,sans-serif;color:#f4f4f5;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#09090b;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background-color:#18181b;border:1px solid #27272a;border-radius:16px;padding:32px;">
            <tr>
              <td align="center" style="padding-bottom:20px;">
                <span style="font-size:22px;font-weight:800;letter-spacing:2px;color:#f97316;">NEOBATTLE</span>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:12px;">
                <h1 style="margin:0;font-size:20px;color:#ffffff;">${heading}</h1>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:24px;font-size:14px;line-height:1.6;color:#a1a1aa;">
                ${intro}
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:24px;">
                <div style="display:inline-block;background-color:#09090b;border:1px solid #f97316;border-radius:12px;padding:16px 32px;font-size:32px;font-weight:800;letter-spacing:10px;color:#ffffff;font-family:'Courier New',monospace;">
                  ${otp}
                </div>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:20px;font-size:13px;color:#d4d4d8;">
                This code expires in <strong>10 minutes</strong>. Do not share it with anyone.
              </td>
            </tr>
            <tr>
              <td align="center" style="border-top:1px solid #27272a;padding-top:16px;font-size:12px;line-height:1.5;color:#71717a;">
                ${ignoreNote}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();

  return { subject, text, html };
}

export async function sendOtpEmail(
  to: string,
  otp: string,
  purpose: OtpPurpose
): Promise<{ sent: boolean; skipped?: boolean }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = (process.env.EMAIL_FROM || DEFAULT_FROM).trim();

  if (!apiKey) {
    console.warn(
      '[Mailer] WARNING: RESEND_API_KEY is not configured. OTP email was not sent.'
    );
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Email service is not configured on the server');
    }
    return { sent: false, skipped: true };
  }

  const { subject, text, html } = buildOtpEmailContent(otp, purpose);

  const response = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    console.error(`[Mailer] Resend API error (${response.status}):`, errorText || 'Unknown error');
    throw new Error('Failed to send verification email. Please try again.');
  }

  return { sent: true };
}
