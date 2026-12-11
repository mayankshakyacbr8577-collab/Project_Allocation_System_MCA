
import nodemailer from "nodemailer";

export const isEmailConfigured = () =>
  Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASSWORD);

const createTransporter = () =>
  nodemailer.createTransport({
    host: process.env.EMAIL_HOST || "smtp.gmail.com",
    port: Number(process.env.EMAIL_PORT) || 587,
    secure: false, // Gmail uses STARTTLS on port 587
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
  });

// Verify SMTP connection (non-fatal if credentials not configured)
export const verifyEmailConnection = async () => {
  if (!isEmailConfigured()) {
    console.warn("Email Service skipped: EMAIL_USER / EMAIL_PASSWORD not configured.");
    return { configured: false };
  }
  try {
    const transporter = createTransporter();
    await transporter.verify();
    console.log("Email Service Connected Successfully!");
    return { configured: true };
  } catch (error) {
    console.error("Email Service Connection Failed:", error.message);
    throw error;
  }
};

// Reusable email sending function
export const sendEmail = async ({ to, subject, html, attachments }) => {
  if (!isEmailConfigured()) {
    const err = new Error("SMTP email service is not configured.");
    err.code = "EMAIL_NOT_CONFIGURED";
    throw err;
  }
  try {
    const transporter = createTransporter();
    const info = await transporter.sendMail({
      from: `"Project Allocation System" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      html,
      ...(attachments ? { attachments } : {}),
    });

    console.log("Email sent successfully:", info.messageId);

    return info;
  } catch (error) {
    console.error("Email sending failed:", error.message);
    throw error;
  }
};
