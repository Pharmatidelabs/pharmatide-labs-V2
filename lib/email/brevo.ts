// lib/email/brevo.ts
export async function sendBrevoEmail({
  toEmail,
  toName,
  subject,
  htmlContent,
}: {
  toEmail: string;
  toName: string;
  subject: string;
  htmlContent: string;
}) {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    console.error("BREVO_API_KEY is not set in environment variables.");
    return;
  }

  // Replace with your verified Brevo sender email
  const senderEmail = process.env.BREVO_SENDER_EMAIL || "noreply@pharmatidelabs.com";
  const senderName = process.env.BREVO_SENDER_NAME || "Pharmatide Labs";

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: toEmail, name: toName }],
        subject,
        htmlContent,
      }),
    });

    if (!response.ok) {
      const errorData = await response.text();
      console.error("Brevo API error:", response.status, errorData);
    }
  } catch (error) {
    console.error("Failed to send Brevo email:", error);
  }
}
