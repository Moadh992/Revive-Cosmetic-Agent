import { URLSearchParams } from "url";
import * as chrono from "chrono-node";
import { DateTime } from "luxon";

interface CalComConfig {
  apiKey?: string;
  baseUrl?: string;
  apiVersion?: string;
}

/**
 * Validates that a timezone is a valid IANA timezone identifier.
 * 
 * @param timezone Timezone to validate (e.g., "Asia/Dubai")
 * @returns true if valid IANA timezone, false otherwise
 */
function isValidTimezone(timezone: string): boolean {
  try {
    return Boolean(timezone && DateTime.local().setZone(timezone).isValid);
  } catch {
    return false;
  }
}

/**
 * Attempts to parse a human-friendly date/time string into an ISO timestamp.
 * Returns null if parsing fails or confidence is low.
 * 
 * @param dateStr A human-friendly date string (e.g., "November 17, 2025 at 2:00 PM")
 * @param timeZone IANA timezone (e.g., "Asia/Dubai")
 * @returns ISO 8601 string with offset (e.g., "2025-11-17T14:00:00+04:00") or null
 */
function parseHumanDate(dateStr: string, timeZone?: string): string | null {
  try {
    // Validate timezone first if provided
    if (!timeZone || !isValidTimezone(timeZone)) {
      console.warn(`[CalComService] Valid timezone required (e.g., 'Asia/Dubai'). Received: ${timeZone}`);
      return null;
    }

    // Try to parse with chrono
    const parsed = chrono.parse(dateStr, undefined, { forwardDate: true });
    if (!parsed.length || parsed[0].start.get('hour') == null) {
      return null;
    }

    // Get components from the parsed date
    const components = parsed[0].start;
    const hour = components.get('hour');
    const minute = components.get('minute') || 0;
    const year = components.get('year');
    const month = components.get('month');
    const day = components.get('day');

    // Create DateTime directly in the target timezone
    const dt = DateTime.fromObject(
      {
        year,
        month,
        day,
        hour,
        minute,
      },
      {
        zone: timeZone  // This ensures the time is interpreted in the target timezone
      }
    );

    if (!dt.isValid) {
      console.warn("[CalComService] Failed to create valid datetime in timezone", timeZone);
      return null;
    }

    // Format with explicit timezone offset (e.g., +04:00 for Dubai)
    const iso = dt.toISO({
      includeOffset: true,
      suppressMilliseconds: true,
      format: 'extended'  // Use extended format to ensure +HH:MM offset format
    });

    if (!iso) {
      return null;
    }

    // Verify we have the correct format with offset (not Z)
    if (iso.endsWith('Z')) {
      console.warn("[CalComService] Generated UTC timestamp instead of local offset");
      return null;
    }

    return iso;
  } catch (err) {
    console.warn("[CalComService] Failed to parse human date:", err);
    return null;
  }
}

/**
 * Validates that a string is a proper ISO timestamp with timezone information.
 * 
 * @param isoStr String that should be an ISO timestamp
 * @returns true if valid ISO with timezone info, false otherwise
 */
function isValidISOWithZone(isoStr: string): boolean {
  try {
    const dt = DateTime.fromISO(isoStr);
    // Only accept timestamps with explicit offsets (e.g., +04:00), not UTC 'Z'
    return dt.isValid && /[+-]\d{2}:?\d{2}$/.test(isoStr);
  } catch {
    return false;
  }
}

/**
 * Sanitizes a booking payload for logging by removing sensitive fields.
 * This is only used for console.log - the actual API call gets the real values.
 */
function sanitizeBookingPayload(payload: Record<string, any>): Record<string, any> {
  // Deep clone to avoid modifying the original
  const sanitized: Record<string, any> = {};
  
  // Only copy defined values
  Object.entries(payload).forEach(([key, value]) => {
    if (value === undefined) return;
    
    if (key === 'attendee' && value) {
      sanitized.attendee = {
        ...value,
        // Mask sensitive fields for logging
        email: value.email?.replace(/^(.{2}).*@/, "$1***@"),
        phoneNumber: value.phoneNumber?.replace(/^(.{3}).*(.{2})$/, "$1***$2"),
      };
    } else {
      sanitized[key] = value;
    }
  });
  
  return sanitized;
}

export interface GetAvailabilityParams {
  /** ISO 8601 string (UTC) for range start. */
  start: string;
  /** ISO 8601 string (UTC) for range end. */
  end: string;
  /** Optional IANA timezone for interpretation of returned slots (e.g. "Europe/London"). */
  timeZone?: string;
  /** Event type ID for the booking template. */
  eventTypeId?: number;
  /** Event type slug when using username/team lookups. */
  eventTypeSlug?: string;
  /** Username of the host (required when using eventTypeSlug for personal event types). */
  username?: string;
  /** List of usernames when requesting mutual availability for dynamic events. */
  usernames?: string[];
  /** Cal.com organization slug, used alongside username or teamSlug when scoped to an org. */
  organizationSlug?: string;
  /** Team slug for team event types. */
  teamSlug?: string;
  /** Optional meeting duration in minutes. */
  duration?: number;
  /** Optional response format (`default` | `range`). */
  format?: "default" | "range" | string;
  /** Booking UID when rescheduling to unlock the existing slot. */
  bookingUidToReschedule?: string;
}

export interface CreateBookingParams {
  eventTypeId?: number;
  eventTypeSlug?: string;
  organizationSlug?: string;
  username?: string;
  teamSlug?: string;
  start: string;
  end?: string;
  /** IANA timezone identifier (e.g., 'Asia/Dubai') - used for parsing human-friendly dates */
  timezone?: string;
  attendee: {
    name: string;
    email: string;
    /** @deprecated Use top-level timezone instead */
    timeZone?: string;
    /** @deprecated Use top-level timezone instead */
    timezone?: string;
    language?: string;
    phoneNumber?: string;
  };
  secondaryAttendees?: Array<{
    name: string;
    email: string;
    timeZone?: string;
    phoneNumber?: string;
  }>;
}

export interface AvailabilitySlot {
  date: string;
  start: string;
  end?: string;
}

export interface AvailabilityResponse {
  slots: AvailabilitySlot[];
  raw?: Record<string, any>;
}

export interface BookingResponse {
  bookingId: string;
  raw?: Record<string, any>;
}

class CalComService {
  private apiKey?: string;
  private baseUrl: string;
  private apiVersion: string;

  constructor(config?: CalComConfig) {
    this.apiKey = config?.apiKey ?? process.env.CAL_COM_API_KEY;
    this.baseUrl =
      config?.baseUrl ?? process.env.CAL_COM_API_BASE_URL ?? "https://api.cal.com/v2";
    this.apiVersion = config?.apiVersion ?? process.env.CAL_COM_API_VERSION ?? "2024-09-04";
  }

  /**
   * Build headers for requests. Allows overriding the cal-api-version per request
   * because the availability endpoint and bookings endpoint require different
   * API versions in your setup.
   */
  private buildHeaders(overrideApiVersion?: string): Record<string, string> {
    const headers: Record<string, string> = {
      "cal-api-version": overrideApiVersion ?? this.apiVersion,
    };

    if (this.apiKey) {
      headers["Authorization"] = `Bearer ${this.apiKey}`;
    } else {
      console.warn(
        "[CalComService] CAL_COM_API_KEY is not configured. Requests will likely fail.",
      );
    }

    return headers;
  }

  private async request<T>(
    path: string,
    init: RequestInit,
    errorMessage: string,
    // Optional override for cal.com API version for endpoints that require a
    // different version (e.g. bookings -> "2024-08-13").
    overrideApiVersion?: string,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const response = await fetch(url, {
      ...init,
      headers: {
        ...this.buildHeaders(overrideApiVersion),
        ...(init.headers ?? {}),
      },
    });

    const bodyText = await response.text();
    let parsedBody: any = null;
    try {
      parsedBody = bodyText ? JSON.parse(bodyText) : null;
    } catch (err) {
      console.error(
        `[CalComService] Non-JSON response (status ${response.status}): ${bodyText}`,
      );
    }

    if (!response.ok) {
      throw new Error(
        `${errorMessage} (${response.status}): ${
          parsedBody ? JSON.stringify(parsedBody) : bodyText
        }`,
      );
    }

    return (parsedBody ?? {}) as T;
  }

  async getAvailability(params: GetAvailabilityParams): Promise<AvailabilityResponse> {
    if (!params.start || !params.end) {
      throw new Error("Cal.com availability requires 'start' and 'end' parameters");
    }

    const query = new URLSearchParams();
    query.set("start", params.start);
    query.set("end", params.end);

    if (params.timeZone) query.set("timeZone", params.timeZone);
    if (params.eventTypeId != null) query.set("eventTypeId", String(params.eventTypeId));
    if (params.eventTypeSlug) query.set("eventTypeSlug", params.eventTypeSlug);
    if (params.username) query.set("username", params.username);
    if (params.organizationSlug)
      query.set("organizationSlug", params.organizationSlug);
    if (params.teamSlug) query.set("teamSlug", params.teamSlug);
    if (params.usernames?.length)
      query.set("usernames", params.usernames.filter(Boolean).join(","));
    if (params.duration != null) query.set("duration", String(params.duration));
    if (params.format) query.set("format", params.format);
    if (params.bookingUidToReschedule)
      query.set("bookingUidToReschedule", params.bookingUidToReschedule);

    const payload = await this.request<Record<string, any>>(
      `/slots?${query.toString()}`,
      {
        method: "GET",
      },
      "Failed to fetch availability from Cal.com",
    );

    const slots: AvailabilitySlot[] = [];
    const data = payload?.data ?? {};
    for (const [date, entries] of Object.entries<any>(data)) {
      if (!Array.isArray(entries)) {
        continue;
      }
      for (const entry of entries) {
        const start = entry?.start ?? entry?.start_time ?? entry?.time ?? null;
        const end = entry?.end ?? entry?.end_time ?? entry?.endTime ?? entry?.finish ?? null;
        if (start) {
          slots.push({
            date,
            start,
            end: end ?? undefined,
          });
        }
      }
    }

    return {
      slots,
      raw: payload,
    };
  }

  async createBooking(params: CreateBookingParams): Promise<BookingResponse> {
    // Prefer the explicit top-level timezone, then fall back to attendee timeZone/timezone
    const timeZone = params.timezone ?? params.attendee.timeZone ?? params.attendee.timezone;
    
    // Always require a valid timezone for reliable date parsing
    if (!timeZone) {
      throw new Error(
        "Cal.com booking requires a valid IANA timezone (e.g., 'Asia/Dubai'). " +
        "Provide it in params.timezone or params.attendee.timeZone."
      );
    }
    
    // Validate the timezone is a valid IANA identifier
    if (!isValidTimezone(timeZone)) {
      throw new Error(
        `Invalid timezone: "${timeZone}". Must be a valid IANA timezone identifier ` +
        `(e.g., "Asia/Dubai", "America/New_York"). See https://en.wikipedia.org/wiki/List_of_tz_database_time_zones`
      );
    }

    // Debug: log raw booking inputs for troubleshooting mapping issues
    console.log("[CalComService] Requested booking inputs:", {
      start: params.start,
      timezone: timeZone,
    });

    const attendee = {
      name: params.attendee.name,
      email: params.attendee.email,
      timeZone,
      phoneNumber: params.attendee.phoneNumber,
    };

    // Allow eventTypeId to come from params, or fallback to env var CAL_COM_EVENT_TYPE_ID
    // or CAL_COM_EVENT_TYPE. This lets callers omit it and rely on configuration.
    const envEventTypeId = process.env.CAL_COM_EVENT_TYPE_ID ?? process.env.CAL_COM_EVENT_TYPE;
    const resolvedEventTypeId =
      params.eventTypeId ?? (envEventTypeId ? Number(envEventTypeId) : undefined);

    const { eventTypeSlug, username, teamSlug } = params;
    if (!resolvedEventTypeId && !(eventTypeSlug && (username || teamSlug))) {
      throw new Error(
        "Cal.com booking requires eventTypeId (or set CAL_COM_EVENT_TYPE_ID) or eventTypeSlug with username/teamSlug.",
      );
    }

    // Get the start time, trying multiple approaches:
    // 1. If params.start is a valid ISO with timezone, use it directly
    // 2. If it's a human-readable date, try to parse it with the timezone
    // 3. Fall back to createdAt only if explicitly allowed (default: false)
    const allowCreatedAtFallback = process.env.CAL_COM_ALLOW_CREATED_AT_FALLBACK === "true";
    let start = params.start;
    let needsParsing = true;

    if (start && isValidISOWithZone(start)) {
      needsParsing = false; // Already valid ISO with timezone
    } else if (start && typeof start === "string") {
      // Try to parse human date with timezone
      const parsed = parseHumanDate(start, timeZone);
      if (parsed) {
        start = parsed;
        needsParsing = false;
      } else {
        throw new Error(
          "Cal.com booking requires a valid ISO timestamp with timezone offset, or a human-readable date plus timezone. " +
          "Example ISO: '2025-11-19T15:30:00+04:00'. Example human: 'November 19, 2025 at 3:30 PM' with timezone: 'Asia/Dubai'.",
        );
      }
    }

    // Only try createdAt if we're still looking and it's allowed
    if (needsParsing && allowCreatedAtFallback) {
      // Type assertion just for createdAt access - we know these might exist from the request
      const input = params as { createdAt?: string; attendee?: { createdAt?: string } };
      const maybeCreatedAt = input.createdAt ?? input.attendee?.createdAt;
      if (maybeCreatedAt && typeof maybeCreatedAt === "string") {
        console.warn(
          "[CalComService] No valid 'start' for booking; using createdAt as start. " +
          "This is allowed because CAL_COM_ALLOW_CREATED_AT_FALLBACK=true but you should pass the desired appointment time.",
        );
        start = maybeCreatedAt;
      }
    }

    // Final validation - we must have a valid ISO timestamp by now
    if (!start || !isValidISOWithZone(start)) {
      throw new Error(
        "Cal.com booking requires a start time with timezone information. Provide either:\n" +
        "1. ISO timestamp with offset (e.g., '2025-11-19T15:30:00+04:00')\n" +
        "2. Human date (e.g., 'November 19 at 3:30 PM') plus timezone (e.g., 'Asia/Dubai')",
      );
    }

    // Build the body, only including defined values
    const body: Record<string, any> = {
      start,
      attendee,
    };

    // Only add these fields if they have values
    if (resolvedEventTypeId) body.eventTypeId = resolvedEventTypeId;
    if (eventTypeSlug) body.eventTypeSlug = eventTypeSlug;
    if (params.organizationSlug) body.organizationSlug = params.organizationSlug;
    if (username) body.username = username;
    if (teamSlug) body.teamSlug = teamSlug;
    
    // If an end was provided upstream, warn and ignore it. Cal.com will compute end from event type duration.
    if (params.end) {
      console.warn(
        "[CalComService] 'end' was provided but will be ignored; Cal.com derives end from event type duration.",
      );
    }

    // Explicitly remove end time - let Cal.com handle duration based on eventTypeId
    // if (params.end) body.end = params.end;  // Removed this line

    // Log both the sanitized and actual payloads for debugging
    console.log("[CalComService] Creating booking (sanitized for logging):", sanitizeBookingPayload(body));
    console.log("[CalComService] Actual payload to Cal.com (sensitive data):", body);

    // Bookings should use the older API version per docs/setup; allow override.
    const bookingApiVersion = process.env.CAL_COM_BOOKING_API_VERSION ?? "2024-08-13";

    const payload = await this.request<Record<string, any>>(
      "/bookings",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
      "Failed to create Cal.com booking",
      bookingApiVersion,
    );

    const bookingId =
      payload.id ??
      payload.bookingId ??
      payload.event?.uid ??
      payload.booking?.uid ??
      "";

    return {
      bookingId,
      raw: payload,
    };
  }
}

export const calComService = new CalComService();
