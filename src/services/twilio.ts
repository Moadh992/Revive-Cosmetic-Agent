import { URLSearchParams } from "url";

interface TwilioConfig {
  accountSid?: string;
  authToken?: string;
  smsFrom?: string;
  whatsappFrom?: string;
  voiceFrom?: string;
  voiceWebhookUrl?: string;
}

export interface SendMessageParams {
  to: string;
  body: string;
  from?: string;
  mediaUrl?: string;
}

export interface InitiateCallParams {
  to: string;
  from?: string;
  /**
   * URL returning TwiML instructions. Defaults to configured webhook.
   */
  twimlUrl?: string;
  statusCallbackUrl?: string;
}

class TwilioService {
  private accountSid?: string;
  private authToken?: string;
  private smsFrom?: string;
  private whatsappFrom?: string;
  private voiceFrom?: string;
  private voiceWebhookUrl?: string;
  private baseUrl: string;

  constructor(config?: TwilioConfig) {
    this.accountSid =
      config?.accountSid ?? process.env.TWILIO_ACCOUNT_SID;
    this.authToken = config?.authToken ?? process.env.TWILIO_AUTH_TOKEN;
    this.smsFrom = config?.smsFrom ?? process.env.TWILIO_SMS_FROM;
    this.whatsappFrom =
      config?.whatsappFrom ?? process.env.TWILIO_WHATSAPP_FROM;
    this.voiceFrom = config?.voiceFrom ?? process.env.TWILIO_VOICE_FROM;
    this.voiceWebhookUrl =
      config?.voiceWebhookUrl ?? process.env.TWILIO_VOICE_WEBHOOK_URL;
    this.baseUrl = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}`;
  }

  private ensureCredentials(): void {
    if (!this.accountSid || !this.authToken) {
      throw new Error(
        "Twilio credentials missing. Configure TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.",
      );
    }
  }

  private buildAuthHeader(): string {
    return `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`).toString("base64")}`;
  }

  private async post<T>(path: string, params: URLSearchParams): Promise<T> {
    this.ensureCredentials();
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: {
        Authorization: this.buildAuthHeader(),
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      },
      body: params.toString(),
    });

    const text = await response.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch (err) {
      parsed = null;
    }

    if (!response.ok) {
      throw new Error(
        `Twilio request failed (${response.status}): ${text}`,
      );
    }

    return (parsed ?? {}) as T;
  }

  async sendSms(params: SendMessageParams): Promise<{ sid: string }> {
    const from = params.from ?? this.smsFrom;
    if (!from) {
      throw new Error("TWILIO_SMS_FROM is not configured.");
    }

    const data = new URLSearchParams();
    data.append("To", params.to);
    data.append("From", from);
    data.append("Body", params.body);
    if (params.mediaUrl) {
      data.append("MediaUrl", params.mediaUrl);
    }

    const result = await this.post<Record<string, any>>("/Messages.json", data);
    return { sid: result.sid ?? "" };
  }

  async sendWhatsApp(params: SendMessageParams): Promise<{ sid: string }> {
    const from = params.from ?? this.whatsappFrom;
    if (!from) {
      throw new Error("TWILIO_WHATSAPP_FROM is not configured.");
    }

    const to = params.to.startsWith("whatsapp:")
      ? params.to
      : `whatsapp:${params.to}`;

    const data = new URLSearchParams();
    data.append("To", to);
    data.append("From", from.startsWith("whatsapp:") ? from : `whatsapp:${from}`);
    data.append("Body", params.body);

    if (params.mediaUrl) {
      data.append("MediaUrl", params.mediaUrl);
    }

    const result = await this.post<Record<string, any>>("/Messages.json", data);
    return { sid: result.sid ?? "" };
  }

  async initiateCall(params: InitiateCallParams): Promise<{ sid: string }> {
    const from = params.from ?? this.voiceFrom;
    if (!from) {
      throw new Error("TWILIO_VOICE_FROM is not configured.");
    }

    const twimlUrl = params.twimlUrl ?? this.voiceWebhookUrl;
    if (!twimlUrl) {
      throw new Error(
        "Twilio voice webhook URL missing. Configure TWILIO_VOICE_WEBHOOK_URL.",
      );
    }

    const data = new URLSearchParams();
    data.append("To", params.to);
    data.append("From", from);
    data.append("Url", twimlUrl);
    if (params.statusCallbackUrl) {
      data.append("StatusCallback", params.statusCallbackUrl);
    }

    const result = await this.post<Record<string, any>>("/Calls.json", data);
    return { sid: result.sid ?? "" };
  }
}

export const twilioService = new TwilioService();
