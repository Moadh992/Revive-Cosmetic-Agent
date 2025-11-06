# revive-cosmetic-agent

This backend repo demonstrates a custom LLM WebSocket server for Revive Cosmetic Treatments' AI agent. The agent handles customer inquiries about cosmetic treatments including wrinkle reducing injections, dermal fillers, acupuncture, and Obagi Nu-Derm skincare, scheduling appointments, and connecting customers with the treatment team. Retell server connects to this backend, sending live transcripts and receiving intelligent responses. See [API Docs](https://docs.retellai.com/guide/custom-llm-websocket) for walkthrough.

The protocol of messages we send and expect to receive is documented [here](https://docs.retellai.com/api-references/llm-websocket).

To set up inbound, make phone calls, see [API Docs](https://docs.retellai.com/guide/phone-setup) for a walkthrough.

This repo contains `azure OpenAI`, `OpenAI`, and [`OpenRouter`](https://openrouter.ai), modify the import inside `src/server.ts` to switch between which one to use.

Check this [Youtube Tutorial](https://youtu.be/Tz969io9cPc?feature=shared&t=344) containing a walkthrough using the [Frontend Demo](https://github.com/adam-team/retell-frontend-reactjs-demo/tree/client_sdk) and this repo.

## Steps to run locally to test

1. Add Retell and your LLM API key (Azure OpenAI / OpenAI / OpenRouter) to ".env.development".

   - Azure OpenAI is pretty fast and stable: [guide for setup](https://docs.retellai.com/guide/azure-open-ai)
   - OpenAI is the most widely used one, although the latency can vary.
   - OpenRouter allows you to choose between tons of Open Source AI Models.

2. Install dependencies

```bash
npm install
```

3. In another bash, use ngrok to expose this port to the public network

```bash
ngrok http 8080
```

4. Start the server

```bash
npm run dev
```

You should see a fowarding address like
`https://dc14-2601-645-c57f-8670-9986-5662-2c9a-adbd.ngrok-free.app`, and you
are going to take the hostname `dc14-2601-645-c57f-8670-9986-5662-2c9a-adbd.ngrok-free.app`, prepend it with `wss://`, postpend with
`/llm-websocket` (the route setup to handle LLM websocket connection in the code) to create the url to use in the [dashboard](https://beta.retellai.com/dashboard) to create a new agent. Now
the agent you created should connect with your localhost.

The custom LLM URL would look like
`wss://dc14-2601-645-c57f-8670-9986-5662-2c9a-adbd.ngrok-free.app/llm-websocket`

## Revive Cosmetic Treatments agent configuration

The Revive Cosmetic Treatments agent uses xAI for language generation, the Retell knowledge base, Cal.com for scheduling cosmetic treatment consultations and appointments, and Twilio/Make for customer outreach. Configure the following environment variables (e.g. in `.env.development`):

- `XAI_API_KEY` (required) and optional `XAI_BASE_URL`, `XAI_MODEL`
- `RETELL_API_KEY`, `REVIVE_COSMETIC_KB_ID`, optional `RETELL_API_BASE_URL`
- `CAL_COM_API_KEY` with optional `CAL_COM_API_BASE_URL`, `CAL_COM_API_VERSION` (default 2024-08-13), `CAL_EVENT_TYPE_ID`, `CAL_EVENT_TYPE_SLUG`, `CAL_EVENT_USERNAME`, `CAL_ORGANIZATION_SLUG`, `CAL_TEAM_SLUG`, `CAL_DEFAULT_TIMEZONE`, `CAL_DEFAULT_LANGUAGE`
- `EMAIL_WEBHOOK_URL` or `MAKE_SEND_EMAIL_URL`, plus optional `EMAIL_WEBHOOK_TOKEN`, `EMAIL_DEFAULT_FROM`
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM`, `TWILIO_WHATSAPP_FROM`, `TWILIO_VOICE_FROM`, `TWILIO_VOICE_WEBHOOK_URL`

The agent exposes tool calls for Cal.com availability and bookings for cosmetic treatment consultations and appointments, sending email/SMS/WhatsApp messages with treatment information and appointment details, logging customer contact details and treatment preferences, and initiating phone calls via Twilio to connect customers with the Revive Cosmetic Treatments team. Ensure the corresponding APIs are active and reachable from the server.

## Agent Capabilities

The Revive Cosmetic Treatments agent is designed to:
- Explain all Revive services and cosmetic treatments (wrinkle reducing injections, dermal fillers, acupuncture, Obagi Nu-Derm)
- Match customer needs with appropriate treatment options
- Gather customer location, contact details, and treatment preferences
- Ask about previous cosmetic treatments and current skincare concerns
- Inquire about customers' aesthetic goals and skin conditions
- Provide detailed information about treatment benefits, side effects, and aftercare
- Schedule appointments for consultations and treatments
- Arrange calls with practitioners for detailed treatment discussions
- Pass calls to Revive staff in real time when needed
- Handle incoming calls from the number advertised on the Revive Cosmetic Treatments website

## Run in prod

To run in prod, you probably want to customize your LLM solution, host the code
in a cloud, and use that IP to create the agent.
