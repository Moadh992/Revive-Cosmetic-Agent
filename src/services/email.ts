interface EmailConfig {
  endpoint?: string;
  token?: string;
  defaultFrom?: string;
}

export interface SendEmailParams {
  to: string;
  subject: string;
  body: string;
  fromName?: string;
  replyTo?: string;
  cc?: string[];
  bcc?: string[];
  metadata?: Record<string, any>;
}

class EmailService {
  private endpoint?: string;
  private token?: string;
  private defaultFrom?: string;

  constructor(config?: EmailConfig) {
    this.endpoint =
      config?.endpoint ?? process.env.EMAIL_WEBHOOK_URL ?? process.env.MAKE_SEND_EMAIL_URL;
    this.token = config?.token ?? process.env.EMAIL_WEBHOOK_TOKEN;
    this.defaultFrom = config?.defaultFrom ?? process.env.EMAIL_DEFAULT_FROM;
  }

  async sendEmail(params: SendEmailParams): Promise<{ delivered: boolean }> {
    if (!this.endpoint) {
      throw new Error(
        "Email endpoint is not configured. Set EMAIL_WEBHOOK_URL or MAKE_SEND_EMAIL_URL.",
      );
    }

    const payload = {
      to: params.to,
      cc: params.cc ?? [],
      bcc: params.bcc ?? [],
      subject: params.subject,
      body: params.body,
      fromName: params.fromName ?? "Revive Cosmetic Treatments",
      replyTo: params.replyTo ?? this.defaultFrom,
      metadata: params.metadata ?? {},
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.token) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }

    const response = await fetch(this.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(`Email webhook failed (${response.status}): ${message}`);
    }

    return { delivered: true };
  }
}

export const emailService = new EmailService();
