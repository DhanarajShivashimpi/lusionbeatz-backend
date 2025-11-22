import nodemailer from "nodemailer";

// Validate SMTP configuration
function validateSMTPConfig(): {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromEmail: string;
} | null {
  const requiredEnvVars = [
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASS",
    "FROM_EMAIL",
  ];

  const missing = requiredEnvVars.filter((v) => !process.env[v]);

  if (missing.length > 0) {
    console.error(`❌ Missing SMTP credentials: ${missing.join(", ")}`);
    return null;
  }

  return {
    host: process.env.SMTP_HOST!,
    port: Number(process.env.SMTP_PORT),
    user: process.env.SMTP_USER!,
    pass: process.env.SMTP_PASS!,
    fromEmail: process.env.FROM_EMAIL!,
  };
}

// Create transporter (reusable)
function createTransporter(config: ReturnType<typeof validateSMTPConfig>) {
  if (!config) {
    throw new Error("SMTP configuration missing");
  }

  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: true, // true for port 465 (Gmail)
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });
}

/**
 * Send OTP email via Gmail
 * @param email - Recipient email address
 * @param otp - 6-digit OTP code
 * @returns Promise with success/error
 */
export async function sendOTP(
  email: string,
  otp: string
): Promise<{ success: boolean; message: string }> {
  try {
    // Validate config
    const config = validateSMTPConfig();
    if (!config) {
      return {
        success: false,
        message: "Missing SMTP credentials",
      };
    }

    // Debug log (only user part for security)
    console.log(`📧 Sending OTP to ${email} from ${config.user}...`);

    // Create transporter
    const transporter = createTransporter(config);

    // Prepare email
    const mailOptions = {
      from: config.fromEmail,
      to: email,
      subject: "Your LusionBeatz OTP Code",
      text: `Your OTP is ${otp}. It expires in 10 minutes.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto;">
          <h2 style="color: #ab47bc;">LusionBeatz Email Verification</h2>
          <p>Your OTP code is:</p>
          <div style="background: #f5f5f5; padding: 20px; border-radius: 8px; text-align: center;">
            <h1 style="color: #ab47bc; font-size: 32px; letter-spacing: 4px; font-family: monospace; margin: 0;">${otp}</h1>
          </div>
          <p style="color: #666; margin-top: 20px;">This code expires in 10 minutes.</p>
          <p style="color: #999; font-size: 12px; margin-top: 30px;">If you didn't request this code, please ignore this email.</p>
        </div>
      `,
    };

    // Send email
    await transporter.sendMail(mailOptions);

    console.log(`✅ OTP email sent successfully to ${email}`);
    return {
      success: true,
      message: "OTP sent successfully",
    };
  } catch (error: any) {
    const errorMessage = error.message || "Unknown error";
    console.error(`❌ Failed to send OTP: ${errorMessage}`);

    // Specific error messages for common issues
    if (errorMessage.includes("Invalid login")) {
      console.error("🔐 Gmail Auth Issue: App password may be incorrect or expired");
      return {
        success: false,
        message: "Gmail authentication failed. Regenerate App Password at myaccount.google.com/apppasswords",
      };
    }
    if (errorMessage.includes("535")) {
      console.error("🔐 Gmail rejected credentials - verify app password");
      return {
        success: false,
        message: "Invalid Gmail credentials. Use 16-digit App Password from myaccount.google.com/apppasswords",
      };
    }
    if (errorMessage.includes("ECONNREFUSED")) {
      return {
        success: false,
        message: "Connection refused. Check SMTP_HOST and SMTP_PORT.",
      };
    }

    return {
      success: false,
      message: errorMessage,
    };
  }
}
