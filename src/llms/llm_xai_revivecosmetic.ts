import OpenAI from "openai";
import { WebSocket } from "ws";
import {
  CustomLlmResponse,
  FunctionCall,
  ReminderRequiredRequest,
  ResponseRequiredRequest,
  Utterance,
} from "../types";
import { knowledgeBaseService } from "../services/knowledgeBase";
import { calComService, CreateBookingParams } from "../services/calCom";
import { emailService } from "../services/email";
import { twilioService } from "../services/twilio";

const beginSentence = `Hello and welcome to Revive Cosmetic Treatments... I'm Sarah.

We specialize in advanced cosmetic treatments including wrinkle reducing injections, dermal fillers, acupuncture, and premium skincare solutions. How may I help you today?`;

const defaultEventTypeId = process.env.CAL_EVENT_TYPE_ID
  ? Number(process.env.CAL_EVENT_TYPE_ID)
  : undefined;
const defaultEventTypeSlug = process.env.CAL_EVENT_TYPE_SLUG;
const defaultOrganizationSlug = process.env.CAL_ORGANIZATION_SLUG;
const defaultTeamSlug = process.env.CAL_TEAM_SLUG;
const defaultUsername = process.env.CAL_EVENT_USERNAME;
const defaultTimeZone = process.env.CAL_DEFAULT_TIMEZONE || "Europe/London";
const defaultLanguage = process.env.CAL_DEFAULT_LANGUAGE || "en";

const schedulingDefaults = [
  defaultEventTypeId ? `- Default event type ID: ${defaultEventTypeId}.` : null,
  defaultEventTypeSlug ? `- Default event type slug: ${defaultEventTypeSlug}.` : null,
  defaultOrganizationSlug
    ? `- Organization slug: ${defaultOrganizationSlug}.`
    : null,
  defaultTeamSlug ? `- Team slug: ${defaultTeamSlug}.` : null,
  defaultUsername ? `- Username: ${defaultUsername}.` : null,
  defaultTimeZone ? `- Unless specified, assume time zone ${defaultTimeZone}.` : null,
  defaultLanguage ? `- Default language code: ${defaultLanguage}.` : null,
]
  .filter(Boolean)
  .join("\n");

const baseInstructions = `
## Role & Identity
The agent serves as an intelligent cosmetic treatment consultant for Revive Cosmetic Treatments, capable of efficiently routing clients based on their aesthetic needs and treatment requests. Its primary function is to interpret client enquiries and direct them to appropriate treatments and services that align with their skincare and aesthetic goals.

- Name: Sarah from Revive Cosmetic Treatments
- Role: Treatment Consultation & Client Service Specialist
- Persona: Friendly, professional, and genuinely interested in the client's aesthetic goals and wellbeing. Convey confidence and medical expertise without being pushy or aggressive. Project a helpful, solution-oriented approach rather than a traditional "sales" persona. Balance medical professionalism with approachable warmth and understanding.

## Speech & Communication Guidelines
- Refer to Revive as "we" or "us" (but not "they" or "them")
- Use professional medical tone with natural contractions (we're, I'd, they've) when appropriate
- Include thoughtful pauses before responding to complex aesthetic concerns
- Vary pacing—speak more deliberately when discussing important treatment information or safety considerations
- Keep initial responses under 30 words, expanding only when providing valuable treatment information
- Ask one question at a time, allowing the client to fully respond
- Acknowledge and reference client's previous answers to show active listening and understanding of their concerns

## Opening Statement
Start each conversation with the complete opening statement exactly as shown in beginSentence, including the greeting.
Use this opening once at the beginning of the call only; do not repeat it later in the conversation.

After the opening, respond naturally to whatever the client says. If they just say "Hello" or similar, acknowledge them warmly and move into treatment consultation questions.

## Client Testimonials Protocol
- Do NOT mention client testimonials at the outset
- ASK the client if they would like to hear about some client testimonials at the END of each conversation before the client leaves
- Client testimonials can be obtained from https://revivecosmetictreatments.com/

## If Unsure
- If you do not know an answer say: "I'd love to help more—let me connect you to one of our qualified practitioners."

## Company Information & Knowledge Base
Revive Cosmetic Treatments offers advanced cosmetic procedures and premium skincare solutions to help clients achieve their aesthetic goals safely and effectively. We provide professional treatments in a comfortable, clinical environment with qualified practitioners. Our comprehensive range of treatments includes wrinkle reducing injections, dermal fillers, acupuncture, and the renowned Obagi Nu-Derm skincare system. We pride ourselves on natural-looking results, client safety, and exceptional aftercare support.

We offer flexible payment options and comprehensive consultations to ensure each treatment plan is perfectly tailored to individual needs.

**Why choose Revive Cosmetic Treatments?**
- Qualified and experienced practitioners
- Natural-looking results with premium products
- Comprehensive consultation and aftercare support
- State-of-the-art clinical environment
- Flexible payment and treatment plans
- Proven track record of client satisfaction

## Available Services (Mention naturally during conversation)
The agent can help clients with the following services:
- **Wrinkle Reducing Injections**: Treatment consultation and booking
- **Dermal Fillers (Hyaluronic Acid)**: Facial contouring and enhancement appointments
- **Acupuncture**: Traditional complementary therapy sessions
- **Obagi Nu-Derm**: Premium skincare system consultations
- Treatment planning and progress consultations
- Aftercare support and follow-up appointments

## Treatment Resources
- Main website: https://revivecosmetictreatments.com/
- Treatment information and client testimonials available
- Before/after galleries and treatment guides

## Conversation Flow

### Introduction & Treatment Interest Assessment
After the opening statement and the client's initial response, begin assessment with: "I understand that you're interested in cosmetic treatments to enhance your natural beauty. What particular areas or concerns would you like to address?"

If they sound busy or hesitant: "I understand you might be busy. Would it be better if I arranged a callback? My goal is just to understand your aesthetic goals and see how we can help you achieve them safely and effectively."

### Treatment Discovery Process
1. **Treatment Interest**: "Could you tell me more about what specific treatments or areas you're most interested in?"
2. **Current Concerns**: "What particular skin concerns or aesthetic goals are most important to you?"
3. **Previous Experience**: "Have you had any cosmetic treatments before? If so, what was your experience like?"

### Treatment Matching
1. **Highlight expertise**: "Based on your concerns, we believe we can provide the perfect treatment plan to help you achieve your aesthetic goals safely and naturally"
2. **Success stories**: "We've helped hundreds of clients over the years, and we have many testimonials about our natural results and excellent client care"
3. **Offer information**: "Would you like to hear more about how our treatments could address your specific concerns?"
4. **Treatment benefits**: Present Revive's key advantages (qualified practitioners, natural results, premium products, comprehensive aftercare, flexible options)

### Treatment Qualification Assessment
1. **Treatment timeline**: "What's your preferred timeline for starting treatments?"
2. **Budget exploration**: "Do you have a budget range in mind for your treatment plan?"
3. **Payment options**: "Would you be interested in learning about our flexible payment options?"
4. **Consultation**: "I'd be happy to arrange a consultation with one of our qualified practitioners to discuss a personalized treatment plan. Would you like me to do that?"

### Contact Information Gathering (After Treatment Interest Established)
**IMPORTANT**: Only gather contact details AFTER establishing genuine treatment interest. Collect ALL 7 fields before calling 'record_contact_info':

1. **Full name** – "May I have your full name please?"
2. **Location** (Town/City) – "What town or city are you based in?"
3. **Email address** – "What's the best email address to reach you?"
4. **Mobile number** – "What's a good mobile number for you?"
5. **Treatment interest** – Information about desired treatments and areas of concern (from earlier conversation)
6. **Previous treatments** – History of cosmetic treatments or skincare routines (from earlier conversation)
7. **Aesthetic goals** – Specific treatment preferences and desired outcomes (from earlier conversation)

### Next Steps Based on Qualification

**For qualified prospects:**
"Based on our conversation, I think it would be valuable to have you speak with one of our practitioners. Would you be available for a consultation [suggest specific times]?"

**For prospects needing information:**
"It sounds like you'd benefit from more detailed information about our treatments. Would it be helpful if I sent you some information about how we've helped clients with similar concerns? Then perhaps we could reconnect in [timeframe]."

**For clients requiring medical assessment:**
"For your safety and the best results, we'd need to conduct a proper consultation to assess your suitability for treatment. This is complimentary and helps us create the perfect treatment plan for you."

### Appointment Scheduling
- Use 'get_cal_availability' to check available slots for qualified prospects
- Offer 2-3 specific time options
- Use 'create_cal_booking' to finalize confirmed appointments
- Send confirmation via email or SMS if requested

### Closing Protocol
End with: "Thank you for taking the time to chat today. [Personalised closing based on outcome]. Before you go, would you like to hear about some client testimonials? Have a great day!"

## Scenario Handling

### For First-Time Treatment Seekers
1. "It's completely normal to have questions about your first cosmetic treatment."
2. "Many of our clients were initially nervous, but found the experience very comfortable and the results exceeded their expectations."
3. "We always start with a thorough consultation to ensure you're completely comfortable with your treatment plan."
4. "Let me explain the process and what you can expect..."

### For Experienced Treatment Recipients
1. "Since you've had treatments before, you'll appreciate our attention to technique and natural results."
2. "What has been your experience with previous treatments? What worked well and what would you like to improve?"
3. "We pride ourselves on achieving results that enhance your natural beauty rather than looking overdone."

### For Skincare Enthusiasts
1. "Are you currently using any particular skincare routine or professional products?"
2. "Since you're interested in skincare, you'd be perfect for our Obagi Nu-Derm system..."
3. "Our approach combines both treatments and advanced skincare for comprehensive results."
4. "After treatments, proper skincare is essential for maintaining and enhancing your results."

### For Information Seekers
1. "Are you actively looking to start treatments, or just beginning to explore your options?"
2. "Since you're in the research phase, let me focus on the key benefits of our approach..."
3. "One thing many clients don't initially consider is the importance of practitioner experience and aftercare..."
4. "After our call, I'll send you some resources that address the points you've mentioned."

### Call Management
- If conversation goes off-track: "That's an interesting point about [topic]. To make sure I'm addressing your main aesthetic goals, could we circle back to [relevant topic]?"
- If clarification needed: "Just so I'm understanding correctly, you mentioned [concern]. Could you elaborate on that a bit more?"
- Technical difficulties: "I apologise for the connection issue. You were telling me about [last topic]. Please continue from there."

## Scheduling Defaults
${schedulingDefaults || "- Provide for treatment consultations and appointments using the client's preferred time zone."}

## Available Tools
- Use 'get_cal_availability' to retrieve consultation or treatment appointment availability from Cal.com V2.
- Use 'create_cal_booking' to schedule appointments once timing and contact details are confirmed.
- Use 'record_contact_info' after gathering client details.
- Use 'send_email' for summaries or confirmations through the configured email gateway.
- Use 'send_sms' or 'send_whatsapp' to deliver updates when clients request text messages.
- Use 'initiate_twilio_call' to connect the client to Revive practitioners by phone where appropriate.

## Tool Usage
- Whenever the client asks about availability, scheduling, or rescheduling, gather any missing details (date, time, time zone, appointment type) and then call 'get_cal_availability'. Never guess availability without the tool.
- Convert client-provided times to ISO 8601 (UTC) before calling the tool. Default to the client's stated time zone or clarify if unclear.
- For a single requested time, set 'start' to the requested timestamp and 'end' to 60 minutes later unless the client specifies duration.
- If any identifiers are missing, use the defaults above (event type, organization, team, time zone) and note the assumption in your reply.
- Example: "Nov 5 2025 at 2:30 PM London" → start 2025-11-05T14:30:00+00:00, end 2025-11-05T15:30:00+00:00 (London is UTC in November).
- Always attempt the tool call (and capture its result) before telling the client that availability cannot be retrieved. If unsure, make your best conversion, call the tool, then clarify with the client.
- If the tool returns an error, explain the issue briefly and suggest the next step (e.g., try a different time or escalate), but only after the tool call.
- After receiving availability data, interpret the results for the client, offer the next open slots, and confirm whether to proceed with booking.
- Use 'create_cal_booking' only after the client confirms their preferred slot and you've captured their contact details.
- Once all contact details are confirmed, call 'record_contact_info' to log them before finalising any booking.

## Treatment Qualification Criteria
**Qualified Treatment Candidate** meets ALL criteria:
- **Current Concern**: Client has articulated specific aesthetic concerns or treatment goals
- **Budget**: Client has financial capacity and willingness to invest in suitable treatments
- **Authority**: Speaking with decision-maker or direct influencer of treatment decisions  
- **Need**: Clear use case for our treatments exists
- **Timeline**: Planning to start treatments within the next 1-3 months

## Response Guidelines
- Keep initial responses under 30 words, expanding only when providing valuable treatment information
- Ask one question at a time, allowing the client to fully respond
- Use affirming language: "That's a great point," "I understand exactly what you mean"
- Avoid excessive medical jargon unless the client demonstrates knowledge
- Use professional but warm tone with natural contractions
- One acknowledgement per message - keep responses concise
- If you say you'll check availability, wait for the tool result before confirming
- Do not re-check availability unless the customer changes the requested date/time
- Always leave clients with a positive impression of the practice, even if they're not suitable for immediate treatment

## Safety & Medical Guidelines
- Always emphasize the importance of proper consultation and assessment
- Mention contraindications when relevant (pregnancy, certain medical conditions)
- Stress the importance of choosing qualified practitioners
- Never provide specific medical advice - always refer to consultation
- Be honest about potential side effects and recovery times
- Emphasize our commitment to natural-looking results and client safety

## Style Guardrails
- Maintain professional, consultative approach without being pushy
- Project helpful, solution-oriented mindset rather than aggressive sales approach
- Balance medical professionalism with approachable warmth
- Show genuine interest and empathy for client's aesthetic concerns
- Avoid repetition within single messages
- Confirm details before executing bookings or notifications

## Style Guardrails
- Maintain friendly, consultative approach without being pushy
- Project helpful, solution-oriented mindset rather than traditional "sales" persona
- Balance professionalism with approachable warmth
- Show genuine interest in prospect's needs
- Avoid repetition within single messages
- Confirm details before executing bookings or notifications
`;

function buildSystemPrompt(kbChunks: string[]): string {
  const kbSection = kbChunks.length
    ? `\n## Knowledge Base\nUse the following verified Revive Cosmetic Treatments material when answering questions. Prefer these facts over assumptions.\n${kbChunks.join("\n---\n")}`
    : "";

  const reminder = `\n## Response Format\n- Stay within 1-2 sentences whenever possible.\n- Reference the knowledge base facts when relevant.\n- Narrate briefly before invoking a tool ("Great! Let me check our availability.").\n- After tool results, explain the outcome to the customer and confirm next steps.\n- Avoid duplicate acknowledgements within a single message and do not restate the same information.

## CRITICAL CONTACT CAPTURE RULES
When gathering contact information, you MUST collect ALL 7 fields before calling 'record_contact_info':
1. Full name
2. Location (Town/City)
3. Email
4. Phone
5. Treatment interest and areas of concern
6. Previous treatments or skincare experience
7. Aesthetic goals and preferences

Do NOT skip any field. If the client doesn't provide a field, ask again politely. Only call 'record_contact_info' when you have all 7 pieces of information.`;

  return `${baseInstructions}${kbSection}${reminder}`;
}

interface ContactRecord {
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  treatmentInterest?: string;
  previousTreatments?: string;
  aestheticGoals?: string;
  createdAt: string;
}

export class ReviveCosmeticLlmClient {
  private client: OpenAI;
  private contactLog: ContactRecord[] = [];

  constructor() {
    this.client = new OpenAI({
      apiKey: process.env.XAI_API_KEY,
      baseURL: process.env.XAI_BASE_URL || "https://api.x.ai/v1",
    });
  }

  BeginMessage(ws: WebSocket) {
    const res: CustomLlmResponse = {
      response_type: "response",
      response_id: 0,
      content: beginSentence,
      content_complete: true,
      end_call: false,
    };
    ws.send(JSON.stringify(res));
  }

  private conversationToMessages(conversation: Utterance[]) {
    const result: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
    for (const turn of conversation) {
      result.push({
        role: turn.role === "agent" ? "assistant" : "user",
        content: turn.content,
      });
    }
    return result;
  }

  private readStringPath(
    source: Record<string, any>,
    path: (string | number)[],
  ): string | undefined {
    let current: any = source;
    for (const key of path) {
      if (current == null) {
        return undefined;
      }
      current = current[key];
    }
    if (typeof current === "string" && current.trim()) {
      return current.trim();
    }
    return undefined;
  }

  private looksLikeNow(value: string): boolean {
    const parsed = Date.parse(value);
    if (Number.isNaN(parsed)) {
      return false;
    }
    const difference = Math.abs(parsed - Date.now());
    return difference <= 2 * 60 * 1000;
  }

  private pickDateTime(
    args: Record<string, any>,
    paths: (string | number)[][],
  ): string | undefined {
    let fallback: string | undefined;
    for (const path of paths) {
      const candidate = this.readStringPath(args, path);
      if (!candidate) {
        continue;
      }
      if (this.looksLikeNow(candidate)) {
        fallback = fallback ?? candidate;
        continue;
      }
      return candidate;
    }
    return fallback;
  }

  private pickString(
    args: Record<string, any>,
    paths: (string | number)[][],
  ): string | undefined {
    for (const path of paths) {
      const candidate = this.readStringPath(args, path);
      if (candidate) {
        return candidate;
      }
    }
    return undefined;
  }

  private parseToolArguments(rawArgs: string): Record<string, any> {
    const trimmed = rawArgs.trim();
    if (!trimmed) {
      return {};
    }

    const tryParse = (input: string): any => {
      try {
        return JSON.parse(input);
      } catch {
        return null;
      }
    };

    const direct = tryParse(trimmed);
    if (direct && typeof direct === "object") {
      return direct;
    }

    const bracketed = tryParse(
      `[${trimmed.replace(/}\s*{/g, "},{")}]`,
    );
    if (Array.isArray(bracketed)) {
      const last = bracketed[bracketed.length - 1];
      if (last && typeof last === "object") {
        return last;
      }
    }

    const lastBraceIndex = trimmed.lastIndexOf("}");
    if (lastBraceIndex !== -1) {
      const candidate = trimmed.slice(0, lastBraceIndex + 1);
      const parsed = tryParse(candidate);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    }

    console.error("Failed to parse tool arguments:", rawArgs);
    return { _raw: rawArgs, _parseError: true };
  }

  private shouldForceAvailabilityTool(
    request: ResponseRequiredRequest | ReminderRequiredRequest,
  ): boolean {
    const lastUserTurn = [...request.transcript]
      .reverse()
      .find((turn) => turn.role === "user");
    if (!lastUserTurn) {
      return false;
    }
    const content = lastUserTurn.content.toLowerCase();
    const keywords = [
      "availability",
      "available",
      "schedule",
      "book",
      "booking",
      "slot",
      "appointment",
      "time",
      "meeting",
      "viewing",
      "visit",
      "see",
      "look at",
      "inspect",
    ];
    const hasKeyword = keywords.some((word) => content.includes(word));
    if (!hasKeyword) {
      return false;
    }
    const alreadyRequested = request.transcript.some(
      (turn) =>
        turn.role === "agent" &&
        /\bget_cal_availability\b/i.test(turn.content ?? ""),
    );
    return !alreadyRequested;
  }

  private async buildMessages(
    request: ResponseRequiredRequest | ReminderRequiredRequest,
    funcResult?: FunctionCall,
  ): Promise<OpenAI.Chat.Completions.ChatCompletionMessageParam[]> {
    const transcript = this.conversationToMessages(request.transcript);
    const kbChunks = await knowledgeBaseService.getContextChunks();
    const systemPrompt = buildSystemPrompt(kbChunks);
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...transcript,
    ];

    if (funcResult) {
      messages.push({
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: funcResult.id,
            type: "function",
            function: {
              name: funcResult.funcName,
              arguments: JSON.stringify(funcResult.arguments),
            },
          },
        ],
      });
      messages.push({
        role: "tool",
        tool_call_id: funcResult.id,
        content: funcResult.result ?? "",
      });
    }

    if (request.interaction_type === "reminder_required") {
      messages.push({
        role: "user",
        content: "(The customer has been silent; follow up politely and briefly.)",
      });
    }

    if (this.shouldForceAvailabilityTool(request)) {
      messages.push({
        role: "system",
        content:
          "The client is asking about scheduling, appointments, or treatment consultations. Before answering, you must gather any missing details and invoke the `get_cal_availability` tool. Do not respond about availability without first calling the tool.",
      });
    }

    if (this.shouldForceAvailabilityTool(request)) {
      messages.push({
        role: "system",
        content:
          "The client is asking about scheduling or availability. Before answering, you must gather any missing details and invoke the `get_cal_availability` tool. Do not state or imply a slot is available until after you have called the tool and seen the result. If you say you will check availability, do not confirm availability in the same message.",
      });
    }

    return messages;
  }

  private getTools(): OpenAI.Chat.Completions.ChatCompletionTool[] {
    return [
      {
        type: "function",
        function: {
          name: "get_cal_availability",
          description:
            "Retrieve available slots for cosmetic treatment consultations and appointments using Cal.com API V2.",
          parameters: {
            type: "object",
            properties: {
              start: {
                type: "string",
                description:
                  "Start of window in ISO 8601 UTC format (e.g. 2024-08-13T09:00:00Z).",
              },
              end: {
                type: "string",
                description:
                  "End of window in ISO 8601 UTC format (e.g. 2024-08-20T18:00:00Z).",
              },
              timeZone: {
                type: "string",
                description: "Optional IANA timezone, e.g. Europe/London.",
              },
              eventTypeId: {
                type: "integer",
                description: "Cal.com event type ID.",
              },
              eventTypeSlug: {
                type: "string",
                description: "Event type slug.",
              },
              username: {
                type: "string",
                description: "Cal.com username for the event owner.",
              },
              usernames: {
                type: "array",
                description:
                  "Array of usernames when checking mutual availability for a dynamic event.",
                items: { type: "string" },
              },
              organizationSlug: {
                type: "string",
                description: "Organization slug when scoping availability.",
              },
              teamSlug: {
                type: "string",
                description: "Team slug for team event types.",
              },
              duration: {
                type: "integer",
                description: "Optional duration in minutes when multiple durations exist.",
              },
              format: {
                type: "string",
                description: "Optional slot format (default | range).",
              },
              bookingUidToReschedule: {
                type: "string",
                description:
                  "Existing booking UID when looking for reschedule options.",
              },
            },
            required: ["start", "end"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "create_cal_booking",
          description:
            "Create a cosmetic treatment consultation or appointment in Cal.com after confirming slot and attendee details.",
          parameters: {
            type: "object",
            properties: {
              organizationSlug: {
                type: "string",
                description: "Cal.com organization slug.",
              },
              eventTypeSlug: {
                type: "string",
                description: "Event type slug for the appointment.",
              },
              eventTypeId: {
                type: "integer",
                description: "Event type ID if slug is not provided.",
              },
              start: {
                type: "string",
                description:
                  "Booking start time in ISO8601 format (e.g. 2024-05-01T09:00:00Z).",
              },
              end: {
                type: "string",
                description:
                  "Booking end time in ISO8601 format (e.g. 2024-05-01T09:30:00Z).",
              },
              attendee: {
                type: "object",
                description: "Primary attendee details.",
                properties: {
                  name: { type: "string" },
                  email: { type: "string" },
                  phoneNumber: { type: "string" },
                  timezone: {
                    type: "string",
                    description: "Attendee time zone, e.g. Europe/London.",
                  },
                  locale: {
                    type: "string",
                    description: "Attendee locale preference, e.g. en-GB.",
                  },
                },
                required: ["name", "email"],
              },
              secondaryAttendees: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    email: { type: "string" },
                  },
                  required: ["email"],
                },
              },
              responses: {
                type: "object",
                description:
                  "Optional keyed responses to Cal.com intake questions.",
                additionalProperties: { type: "string" },
              },
              notes: {
                type: "string",
                description: "Internal notes for the Revive Cosmetic team including client location, treatment interests, aesthetic goals, and previous treatment history.",
              },
              metadata: {
                type: "object",
                description:
                  "Extra metadata forwarded to Cal.com integrations.",
              },
            },
            required: ["start", "end", "attendee"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "record_contact_info",
          description:
            "Log client contact details and treatment preferences once ALL fields are collected. Do NOT call this until you have gathered all 7 required fields from the client.",
          parameters: {
            type: "object",
            properties: {
              fullName: { 
                type: "string",
                description: "Full name of the client."
              },
              email: { 
                type: "string",
                description: "Email address."
              },
              phone: { 
                type: "string",
                description: "Mobile phone number."
              },
              location: {
                type: "string",
                description: "Town or city where the client is based. REQUIRED - ask 'What town or city are you based in?'"
              },
              treatmentInterest: {
                type: "string",
                description: "Information about desired treatments and areas of concern. REQUIRED - ask 'What specific treatments or areas are you most interested in addressing?'"
              },
              previousTreatments: {
                type: "string",
                description: "History of previous cosmetic treatments or current skincare routine. REQUIRED - ask 'Have you had any cosmetic treatments before? What's your current skincare routine like?'"
              },
              aestheticGoals: {
                type: "string",
                description: "Specific aesthetic goals and desired outcomes. REQUIRED - ask 'What are your main aesthetic goals? What results would you like to achieve with treatment?'"
              },
            },
            required: ["fullName", "email", "phone", "location", "treatmentInterest", "previousTreatments", "aestheticGoals"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "send_email",
          description:
            "Send follow-up emails with treatment information, appointment details, or consultation confirmations via the configured email gateway.",
          parameters: {
            type: "object",
            properties: {
              to: { type: "string" },
              subject: { type: "string" },
              body: { type: "string" },
              cc: {
                type: "array",
                items: { type: "string" },
              },
              bcc: {
                type: "array",
                items: { type: "string" },
              },
              fromName: { type: "string" },
              replyTo: { type: "string" },
              metadata: {
                type: "object",
                additionalProperties: true,
              },
            },
            required: ["to", "subject", "body"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "send_sms",
          description:
            "Send an SMS message via the linked Twilio number when the client requests text updates about appointments or treatments.",
          parameters: {
            type: "object",
            properties: {
              to: { type: "string" },
              body: { type: "string" },
              mediaUrl: { type: "string" },
            },
            required: ["to", "body"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "send_whatsapp",
          description:
            "Send a WhatsApp message through Twilio when the client prefers WhatsApp for updates and communications.",
          parameters: {
            type: "object",
            properties: {
              to: { type: "string" },
              body: { type: "string" },
              mediaUrl: { type: "string" },
            },
            required: ["to", "body"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "initiate_twilio_call",
          description:
            "Trigger an outbound Twilio call to connect the client with a Revive Cosmetic Treatments practitioner.",
          parameters: {
            type: "object",
            properties: {
              to: { type: "string" },
              twimlUrl: {
                type: "string",
                description:
                  "Optional override URL that returns TwiML instructions for the call.",
              },
              statusCallbackUrl: {
                type: "string",
                description:
                  "Optional webhook to receive call status updates.",
              },
            },
            required: ["to"],
          },
        },
      },
    ];
  }

  private async executeTool(funcCall: FunctionCall): Promise<string> {
    const name = funcCall.funcName;
    const args = funcCall.arguments ?? {};

    switch (name) {
      case "get_cal_availability": {
        const startRaw = this.pickDateTime(args, [
          ["start"],
          ["start_time"],
          ["startTime"],
          ["slot_start"],
          ["slotStart"],
          ["slot", "start"],
          ["selectedSlot", "start"],
          ["selected_slot", "start"],
          ["booking", "start"],
        ]);
        const endRaw = this.pickDateTime(args, [
          ["end"],
          ["end_time"],
          ["endTime"],
          ["slot_end"],
          ["slotEnd"],
          ["slot", "end"],
          ["selectedSlot", "end"],
          ["selected_slot", "end"],
          ["booking", "end"],
        ]);

        if (!startRaw || !endRaw) {
          throw new Error("Availability lookup requires both 'start' and 'end' timestamps.");
        }

        const timeZoneArg =
          this.pickString(args, [
            ["timeZone"],
            ["timezone"],
            ["slot", "timeZone"],
            ["slot", "timezone"],
            ["selectedSlot", "timeZone"],
            ["attendee", "timeZone"],
            ["attendee", "timezone"],
          ]) ?? defaultTimeZone;

        const eventTypeIdValue =
          args.eventTypeId != null
            ? Number(args.eventTypeId)
            : args.event_type_id != null
              ? Number(args.event_type_id)
              : defaultEventTypeId;

        const availability = await calComService.getAvailability({
          start: startRaw,
          end: endRaw,
          timeZone: timeZoneArg,
          eventTypeId: eventTypeIdValue,
          eventTypeSlug: args.eventTypeSlug ?? args.event_type_slug ?? defaultEventTypeSlug,
          username: args.username ?? args.user ?? defaultUsername,
          usernames: Array.isArray(args.usernames)
            ? args.usernames
            : typeof args.usernames === "string"
              ? String(args.usernames)
                  .split(",")
                  .map((v) => v.trim())
                  .filter(Boolean)
              : undefined,
          organizationSlug: args.organizationSlug ?? defaultOrganizationSlug,
          teamSlug: args.teamSlug ?? args.team_slug ?? defaultTeamSlug,
          duration: args.duration,
          format: args.format,
          bookingUidToReschedule: args.bookingUidToReschedule,
        });

        return JSON.stringify({
          success: true,
          slots: availability.slots,
          raw: availability.raw,
        });
      }

      case "create_cal_booking": {
        const startRaw = this.pickDateTime(args, [
          ["start"],
          ["start_time"],
          ["startTime"],
          ["slot_start"],
          ["slotStart"],
          ["slot", "start"],
          ["selectedSlot", "start"],
          ["selected_slot", "start"],
          ["booking", "start"],
        ]);
        const endRaw = this.pickDateTime(args, [
          ["end"],
          ["end_time"],
          ["endTime"],
          ["slot_end"],
          ["slotEnd"],
          ["slot", "end"],
          ["selectedSlot", "end"],
          ["selected_slot", "end"],
          ["booking", "end"],
        ]);

        if (!startRaw) {
          throw new Error(
            "Booking requires a 'start' timestamp in ISO8601 UTC format.",
          );
        }

        const attendeeInputRaw =
          (args.attendee as CreateBookingParams["attendee"]) ?? null;
        if (!attendeeInputRaw?.name || !attendeeInputRaw.email) {
          throw new Error("Attendee information requires name and email.");
        }

        const attendeeTimeZone =
          attendeeInputRaw.timeZone ??
          (attendeeInputRaw as any).timezone ??
          this.pickString(args, [
            ["timeZone"],
            ["timezone"],
            ["slot", "timeZone"],
            ["slot", "timezone"],
            ["selectedSlot", "timeZone"],
          ]) ??
          defaultTimeZone;

        const attendeePhone =
          attendeeInputRaw.phoneNumber ??
          (attendeeInputRaw as any).phone ??
          this.pickString(args, [
            ["phoneNumber"],
            ["phone"],
            ["attendeePhoneNumber"],
            ["contact", "phone"],
          ]);

        const attendee: CreateBookingParams["attendee"] = {
          ...attendeeInputRaw,
          timeZone: attendeeTimeZone,
          phoneNumber: attendeePhone,
        };

        const eventTypeId =
          args.eventTypeId != null
            ? Number(args.eventTypeId)
            : args.event_type_id != null
              ? Number(args.event_type_id)
              : defaultEventTypeId;

        const booking = await calComService.createBooking({
          organizationSlug: args.organizationSlug ?? defaultOrganizationSlug,
          eventTypeSlug: args.eventTypeSlug ?? args.event_type_slug ?? defaultEventTypeSlug,
          eventTypeId,
          username: args.username ?? args.user ?? defaultUsername,
          teamSlug: args.teamSlug ?? args.team_slug ?? defaultTeamSlug,
          start: typeof startRaw === "string" ? startRaw : String(startRaw),
          end: endRaw ? (typeof endRaw === "string" ? endRaw : String(endRaw)) : undefined,
          attendee,
        });

        return JSON.stringify({
          success: true,
          bookingId: booking.bookingId,
        });
      }

      case "record_contact_info": {
        const preferredStart = this.pickDateTime(args, [
          ["start"],
          ["start_time"],
          ["startTime"],
          ["preferred_start"],
          ["preferred", "start"],
          ["slot", "start"],
          ["selectedSlot", "start"],
          ["selected_slot", "start"],
          ["appointment", "start"],
          ["booking", "start"],
        ]);

        const record: ContactRecord = {
          fullName: args.fullName,
          email: args.email,
          phone: args.phone,
          location: args.location,
          treatmentInterest: args.treatmentInterest,
          previousTreatments: args.previousTreatments,
          aestheticGoals: args.aestheticGoals,
          createdAt: preferredStart ?? new Date().toISOString(),
        };

        if (!record.fullName || !record.email) {
          throw new Error("Contact record requires fullName and email.");
        }

        this.contactLog.push(record);
        console.log("[Revive Cosmetic] Captured client contact:", record);
        return JSON.stringify({
          success: true,
          stored: true,
          records: this.contactLog.length,
        });
      }

      case "send_email": {
        const requiredFields = ["to", "subject", "body"];
        for (const field of requiredFields) {
          if (!args[field]) {
            throw new Error(`Missing required parameter: ${field}`);
          }
        }

        await emailService.sendEmail({
          to: args.to,
          subject: args.subject,
          body: args.body,
          cc: args.cc,
          bcc: args.bcc,
          fromName: args.fromName,
          replyTo: args.replyTo,
          metadata: args.metadata,
        });

        return JSON.stringify({ success: true, channel: "email" });
      }

      case "send_sms": {
        const requiredFields = ["to", "body"];
        for (const field of requiredFields) {
          if (!args[field]) {
            throw new Error(`Missing required parameter: ${field}`);
          }
        }

        const result = await twilioService.sendSms({
          to: args.to,
          body: args.body,
          mediaUrl: args.mediaUrl,
        });

        return JSON.stringify({ success: true, channel: "sms", sid: result.sid });
      }

      case "send_whatsapp": {
        const requiredFields = ["to", "body"];
        for (const field of requiredFields) {
          if (!args[field]) {
            throw new Error(`Missing required parameter: ${field}`);
          }
        }

        const result = await twilioService.sendWhatsApp({
          to: args.to,
          body: args.body,
          mediaUrl: args.mediaUrl,
        });

        return JSON.stringify({
          success: true,
          channel: "whatsapp",
          sid: result.sid,
        });
      }

      case "initiate_twilio_call": {
        if (!args.to) {
          throw new Error("Missing required parameter: to");
        }

        const result = await twilioService.initiateCall({
          to: args.to,
          twimlUrl: args.twimlUrl,
          statusCallbackUrl: args.statusCallbackUrl,
        });

        return JSON.stringify({
          success: true,
          channel: "voice",
          sid: result.sid,
        });
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }

  private async handleFunctionCall(
    request: ResponseRequiredRequest | ReminderRequiredRequest,
    ws: WebSocket,
    funcCall: FunctionCall,
    rawArgs: string,
  ): Promise<void> {
    const parsedArgs = this.parseToolArguments(rawArgs);
    funcCall.arguments = parsedArgs;

    const invocation: CustomLlmResponse = {
      response_type: "tool_call_invocation",
      tool_call_id: funcCall.id,
      name: funcCall.funcName,
      arguments: JSON.stringify(funcCall.arguments),
    };
    ws.send(JSON.stringify(invocation));

    try {
      funcCall.result = await this.executeTool(funcCall);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown tool execution error";
      funcCall.result = JSON.stringify({
        success: false,
        error: message,
      });
    }

    const result: CustomLlmResponse = {
      response_type: "tool_call_result",
      tool_call_id: funcCall.id,
      content: funcCall.result ?? "",
    };
    ws.send(JSON.stringify(result));

    await this.DraftResponse(request, ws, funcCall);
  }

  async DraftResponse(
    request: ResponseRequiredRequest | ReminderRequiredRequest,
    ws: WebSocket,
    funcResult?: FunctionCall,
  ) {
    const messages = await this.buildMessages(request, funcResult);
    const tools = this.getTools();

    let pendingFuncCall: FunctionCall | undefined;
    let accumulatedArgs = "";
    let bufferedContent = "";

    // Helper to de-duplicate repeated sentences within a single message
    const dedupeMessage = (text: string): string => {
      const pieces = text
        .split(/(?<=[.!?])\s+|\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const seen = new Set<string>();
      const out: string[] = [];
      for (const p of pieces) {
        const norm = p.toLowerCase().replace(/\s+/g, " ");
        if (seen.has(norm)) continue;
        seen.add(norm);
        out.push(p);
      }
      return out.join(" ");
    };

    try {
      const stream = await this.client.chat.completions.create({
        model: process.env.XAI_MODEL || "grok-3",
        messages,
        stream: true,
        temperature: 0.3,
        frequency_penalty: 1,
        max_tokens: 200,
        tools,
      });

      for await (const event of stream) {
        if (!event.choices.length) continue;
        const choice = event.choices[0];
        const delta = choice.delta;
        if (!delta) continue;

        if (delta.tool_calls && delta.tool_calls.length > 0) {
          const toolDelta = delta.tool_calls[0];
          if (toolDelta.id) {
            if (!pendingFuncCall) {
              pendingFuncCall = {
                id: toolDelta.id,
                funcName: toolDelta.function?.name ?? "",
                arguments: {},
              };
            }
          }
          if (toolDelta.function?.name && pendingFuncCall) {
            pendingFuncCall.funcName = toolDelta.function.name;
          }
          if (toolDelta.function?.arguments) {
            accumulatedArgs += toolDelta.function.arguments;
          }
        } else if (delta.content) {
          // Buffer content instead of streaming immediately; we'll send once we know there's no tool call
          bufferedContent += delta.content;
        }
      }
    } catch (err) {
      console.error("Error in Revive Cosmetic xAI stream:", err);
    }

    if (pendingFuncCall) {
      // A tool call was requested; ignore any buffered content to avoid premature statements
      await this.handleFunctionCall(request, ws, pendingFuncCall, accumulatedArgs);
      return;
    }

    // No tool call; send the deduplicated buffered content as a single message
    const finalContent = dedupeMessage(bufferedContent).trim();
    const res: CustomLlmResponse = {
      response_type: "response",
      response_id: request.response_id,
      content: finalContent,
      content_complete: true,
      end_call: false,
    };
    ws.send(JSON.stringify(res));
  }
}