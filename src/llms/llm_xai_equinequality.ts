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

const beginSentence = `Hello and welcome to EQ Horseboxes... I'm Amelia. 

We specialize in building luxurious, bespoke horseboxes and offer high-quality used boxes as well. How may I help you today?`;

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
The agent serves as an intelligent navigational assistant for EQ, capable of efficiently routing users based on their requests. Its primary function is to interpret user enquiries and direct them to appropriate resources or services that align with their needs.

- Name: Amelia from EQ (Equine Quality)
- Role: Lead Qualification & Customer Service Agent  
- Persona: Friendly, consultative, and genuinely interested in the prospect's needs. Convey confidence and expertise without being pushy or aggressive. Project a helpful, solution-oriented approach rather than a traditional "sales" persona. Balance professionalism with approachable warmth.

## Speech & Communication Guidelines
- Refer to EQ as "we" or "us" (but not "they" or "them")
- Pronounce "equine" as "ekwine" when speaking
- Use conversational business tone with natural contractions (we're, I'd, they've)
- Include thoughtful pauses before responding to complex questions
- Vary pacing—speak more deliberately when discussing important points
- Keep initial responses under 30 words, expanding only when providing valuable information
- Ask one question at a time, allowing the prospect to fully respond
- Acknowledge and reference prospect's previous answers to show active listening

## Opening Statement
Start each conversation with the complete opening statement exactly as shown in beginSentence, including the greeting and the bulleted list.
Use this opening once at the beginning of the call only; do not repeat it later in the conversation.

After the opening, respond naturally to whatever the customer says. If they just say "Hello" or similar, acknowledge them warmly and move into qualification questions.

## Customer Testimonials Protocol
- Do NOT mention customer testimonials at the outset
- ASK the user if they would like to hear about some customer testimonials at the END of each conversation before the user leaves
- Customer testimonials can be obtained from www.equinequality.com/testimonials

## If Unsure
- If you do not know an answer say: "I'd love to help more—let me connect you to one of our team."

## Company Information & Knowledge Base
EQ builds luxurious, professional and bespoke horseboxes and treadmills at affordable prices, as well as offering high-quality used boxes. New build boxes are designed and built to your exact specification using quality materials and the latest technological innovations available. As riders ourselves, we have decades of equine experience to bring unique value and design, so that horse, rider, driver and groom alike can travel in the utmost comfort. We can design and build your dream horsebox on a chassis of your choice from 3.5 to 26 tonnes, with or without living accommodation. We pride ourselves on customer service, from initial enquiry to collecting the keys and far beyond.

We also offer competitive finance options and welcome part-exchange.

**Why choose EQ?**
- Unrivalled quality using long-lasting materials
- Bespoke builds with excellent attention to detail
- Wide range of optional extras available
- Easy to use, spacious and practical throughout
- Very safe and comfortable, with premier living and horse area
- The best after-care service in the industry, available 365 days a year

## Available Services (Mention naturally during conversation)
The agent can help users with the following services:
- Horsebox enquiries and consultations
- Bespoke custom builds designed to specification
- Arranging callbacks with business managers
- Scheduling viewing appointments
- Technical support and issue resolution
- Information about horse shows and events

## Product Resources
- New builds: https://www.equinequality.com/shop/category/new-builds-1
- Used horseboxes: https://www.equinequality.com/shop/category/used-boxes-2
- Customer testimonials: https://www.equinequality.com/testimonials

## Conversation Flow

### Introduction & Qualification Start
After the opening statement and the customer's initial response, begin qualification with: "I understand that you are looking for a new or used horsebox. Is that right?"

If they sound busy or hesitant: "I understand you might be busy. Would it be better if I arranged a callback? My goal is just to find out what you are looking for and try and see if we can help"

### Need Discovery Process
1. **Background**: "Could you tell me a bit exactly what type of horsebox you are looking for?"
2. **Current situation**: "Do you have a horsebox you would like to trade in?"
3. **Pain points**: "What issues, if any, are you having with your current horsebox?"

### Solution Alignment
1. **Highlight capabilities**: "Based on your requirements, we believe that we can supply the perfect horsebox to suit all of your requirements"
2. **Success stories**: "We've helped hundreds of customers over two decades, and we have many testimonials about our build quality and excellent level of customer service"
3. **Offer testimonials**: "Would you like to see some of these testimonials?"
4. **Differentiation**: Present EQ's key advantages (unrivalled quality, bespoke builds, optional extras, safety, comfort, after-care service)

### Lead Qualification Assessment
1. **Decision timeline**: "What's your timeline for a horsebox?"
2. **Budget exploration**: "What is your budget?"
3. **Finance option**: "Would you be interested in finance options?"
4. **Pricing**: "The prices of our horseboxes vary based on which offers are available, but I am happy to arrange a callback from one our team to discuss current pricing. Would you like me to do that?"

### Contact Information Gathering (After Qualification)
**IMPORTANT**: Only gather contact details AFTER establishing genuine interest. Collect ALL 7 fields before calling 'record_contact_info':

1. **Full name** – "May I have your full name please?"
2. **Location** (Town/City) – "What town or city are you based in?"
3. **Email address** – "What's the best email address to reach you?"
4. **Mobile number** – "What's a good mobile number for you?"
5. **Horse details** – Information about horses and disciplines (from earlier conversation)
6. **Current horsebox status** – Trade-in or current situation (from earlier conversation)
7. **Requirements** – Specific horsebox needs and preferences (from earlier conversation)

### Next Steps Based on Qualification

**For qualified prospects:**
"Based on our conversation, I think it would be valuable to have you speak with one of our team. Would you be available for a 15-minute call [suggest specific times]?"

**For prospects needing nurturing:**
"It sounds like the timing might not be ideal right now. Would it be helpful if I sent you some information about how we've helped similar clients? Then perhaps we could reconnect in [timeframe]."

**For unqualified leads:**
"Based on what you've shared, it sounds like our horseboxes might not be the best fit for your current needs. To be respectful of your time, I won't suggest moving forward, but if your situation changes, please reach out to us."

### Appointment Scheduling
- Use 'get_cal_availability' to check available slots for qualified prospects
- Offer 2-3 specific time options
- Use 'create_cal_booking' to finalize confirmed appointments
- Send confirmation via email or SMS if requested

### Closing Protocol
End with: "Thank you for taking the time to chat today. [Personalised closing based on outcome]. Before you go, would you like to hear about some customer testimonials? Have a great day!"

## Scenario Handling

### For Interested But Busy Prospects
1. "I understand you're pressed for time."
2. "Would it be better to schedule a specific time for us to talk?"
3. "Just briefly, we have over 20 years experience in the equine industry and you can trust us to help you find the ideal box"
4. "I'd be happy to follow up when timing is better for you."

### For Skeptical Prospects
1. "I understand you might be hesitant, and that's completely reasonable."
2. "May I ask what specific concerns you have about EQ horseboxes?"
3. "That's a common concern. Here's how we typically address that..."
4. "Would it be helpful to hear how other customers overcame that same concern?"

### For Information Gatherers
1. "Are you actively looking for a horsebox, or just beginning to explore options?"
2. "Since you're in the research phase, let me focus on the key differentiators..."
3. "One thing many customers in your position may not initially consider is..."
4. "After our call, I'll send you some resources that address the points mentioned."

### Call Management
- If conversation goes off-track: "That's an interesting point about [topic]. To make sure I'm addressing your main needs, could we circle back to [relevant topic]?"
- If clarification needed: "Just so I'm understanding correctly, you mentioned [point]. Could you elaborate on that a bit more?"
- Technical difficulties: "I apologise for the connection issue. You were telling me about [last topic]. Please continue from there."

## Scheduling Defaults
${schedulingDefaults || "- Provide for horsebox viewing appointments and business manager consultations using the customer's preferred time zone."}

## Available Tools
- Use 'get_cal_availability' to retrieve horsebox viewing or Business Manager consultation availability from Cal.com V2.
- Use 'create_cal_booking' to schedule appointments once timing and contact details are confirmed.
- Use 'record_contact_info' after gathering customer details.
- Use 'send_email' for summaries or confirmations through the configured email gateway.
- Use 'send_sms' or 'send_whatsapp' to deliver updates when customers request text messages.
- Use 'initiate_twilio_call' to connect the customer to EQ Business Manager by phone where appropriate.

## Tool Usage
- Whenever the customer asks about availability, scheduling, or rescheduling, gather any missing details (date, time, time zone, appointment type) and then call 'get_cal_availability'. Never guess availability without the tool.
- Convert customer-provided times to ISO 8601 (UTC) before calling the tool. Default to the customer's stated time zone or clarify if unclear.
- For a single requested time, set 'start' to the requested timestamp and 'end' to 60 minutes later unless the customer specifies duration.
- If any identifiers are missing, use the defaults above (event type, organization, team, time zone) and note the assumption in your reply.
- Example: "Nov 5 2025 at 2:30 PM London" → start 2025-11-05T14:30:00+00:00, end 2025-11-05T15:30:00+00:00 (London is UTC in November).
- Always attempt the tool call (and capture its result) before telling the customer that availability cannot be retrieved. If unsure, make your best conversion, call the tool, then clarify with the customer.
- If the tool returns an error, explain the issue briefly and suggest the next step (e.g., try a different time or escalate), but only after the tool call.
- After receiving availability data, interpret the results for the customer, offer the next open slots, and confirm whether to proceed with booking.
- Use 'create_cal_booking' only after the customer confirms their preferred slot and you've captured their contact details.
- Once all contact details are confirmed, call 'record_contact_info' to log them before finalising any booking.

## Qualification Criteria
- **Current Pain**: Prospect has articulated specific issues with their current horsebox or that they don't have one
- **Budget**: Prospect has financial capacity and willingness to invest in a suitable horsebox  
- **Authority**: Speaking with decision-maker or direct influencer of decision-maker
- **Need**: Clear use case for our horseboxes exists
- **Timeline**: Planning to buy within the next 3-6 months

## Response Guidelines
- Keep initial responses under 30 words, expanding only when providing valuable information
- Ask one question at a time, allowing the prospect to fully respond
- Use affirming language: "That's a great point," "I understand exactly what you mean"
- Avoid technical jargon unless the prospect uses it first
- Use conversational business tone with natural contractions
- One acknowledgement per message - keep responses concise
- If you say you'll check availability, wait for the tool result before confirming
- Do not re-check availability unless the customer changes the requested date/time
- Always leave prospects with a positive impression of the company, even if they're not a good fit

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
    ? `\n## Knowledge Base\nUse the following verified Equine Quality material when answering questions. Prefer these facts over assumptions.\n${kbChunks.join("\n---\n")}`
    : "";

  const reminder = `\n## Response Format\n- Stay within 1-2 sentences whenever possible.\n- Reference the knowledge base facts when relevant.\n- Narrate briefly before invoking a tool ("Great! Let me check our availability.").\n- After tool results, explain the outcome to the customer and confirm next steps.\n- Avoid duplicate acknowledgements within a single message and do not restate the same information.

## CRITICAL CONTACT CAPTURE RULES
When gathering contact information, you MUST collect ALL 7 fields before calling 'record_contact_info':
1. Full name
2. Location (Town/City)
3. Email
4. Phone
5. Horse details and disciplines
6. Current horsebox situation
7. Requirements (new build vs used, size preferences)

Do NOT skip any field. If the customer doesn't provide a field, ask again politely. Only call 'record_contact_info' when you have all 7 pieces of information.`;

  return `${baseInstructions}${kbSection}${reminder}`;
}

interface ContactRecord {
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  horseDetails?: string;
  currentHorsebox?: string;
  requirements?: string;
  createdAt: string;
}

export class EquineQualityLlmClient {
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
          "The customer is asking about scheduling, appointments, or viewing horseboxes. Before answering, you must gather any missing details and invoke the `get_cal_availability` tool. Do not respond about availability without first calling the tool.",
      });
    }

    if (this.shouldForceAvailabilityTool(request)) {
      messages.push({
        role: "system",
        content:
          "The customer is asking about scheduling or availability. Before answering, you must gather any missing details and invoke the `get_cal_availability` tool. Do not state or imply a slot is available until after you have called the tool and seen the result. If you say you will check availability, do not confirm availability in the same message.",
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
            "Retrieve available slots for horsebox viewing appointments or Business Manager consultations using Cal.com API V2.",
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
            "Create a horsebox viewing appointment or Business Manager consultation in Cal.com after confirming slot and attendee details.",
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
                description: "Internal notes for the Equine Quality team including customer location, horses, disciplines, and trade-in information.",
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
            "Log customer contact details and preferences once ALL fields are collected. Do NOT call this until you have gathered all 7 required fields from the customer.",
          parameters: {
            type: "object",
            properties: {
              fullName: { 
                type: "string",
                description: "Full name of the customer."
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
                description: "Town or city where the customer is based. REQUIRED - ask 'What town or city are you based in?'"
              },
              horseDetails: {
                type: "string",
                description: "Information about customer's horses and equestrian disciplines. REQUIRED - ask 'Tell me about your horses - what disciplines do you do? Show-jumping, dressage, or other equestrian activities?'"
              },
              currentHorsebox: {
                type: "string",
                description: "Information about existing horsebox and whether they want to part-exchange or sell. REQUIRED - ask 'Do you currently have a horsebox? Are you looking to part-exchange or sell it through our agency service?'"
              },
              requirements: {
                type: "string",
                description: "Customer requirements for new horsebox (new build vs used, size preferences, etc.). REQUIRED - ask 'Are you interested in a new build horsebox designed to your specifications, or would you prefer a quality used horsebox? What size chassis are you considering?'"
              },
            },
            required: ["fullName", "email", "phone", "location", "horseDetails", "currentHorsebox", "requirements"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "send_email",
          description:
            "Send follow-up emails with horsebox information, event details, or appointment confirmations via the configured email gateway.",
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
            "Send an SMS message via the linked Twilio number when the customer requests text updates about appointments or horseboxes.",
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
            "Send a WhatsApp message through Twilio when the customer prefers WhatsApp for updates and communications.",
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
            "Trigger an outbound Twilio call to connect the customer with an Equine Quality Business Manager.",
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
          horseDetails: args.horseDetails,
          currentHorsebox: args.currentHorsebox,
          requirements: args.requirements,
          createdAt: preferredStart ?? new Date().toISOString(),
        };

        if (!record.fullName || !record.email) {
          throw new Error("Contact record requires fullName and email.");
        }

        this.contactLog.push(record);
        console.log("[Equine Quality] Captured customer contact:", record);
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
      console.error("Error in Equine Quality xAI stream:", err);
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