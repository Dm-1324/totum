// Greeting selection for ChatWelcome, matching docs/design/chat/ChatWelcome.dc.html.

export type DayPart = "morning" | "afternoon" | "evening" | "late";

export function dayPartForHour(hour: number): DayPart {
  if (hour < 5 || hour >= 22) return "late";
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

/**
 * Full greeting pool for a given hour and user name: time-of-day lines plus
 * any-time lines (including Hinglish), matching ChatWelcome.dc.html.
 */
export function greetingPool(hour: number, name?: string | undefined): readonly string[] {
  const cleanName = name?.trim() ?? "";
  const part = dayPartForHour(hour);

  const byTime: Record<DayPart, readonly string[]> = cleanName
    ? {
        morning: [
          `Good morning, ${cleanName}`,
          `Morning, ${cleanName}. Chai first?`,
          "Fresh start. What are we doing today?",
        ],
        afternoon: [
          `Good afternoon, ${cleanName}`,
          `Afternoon, ${cleanName}. What's next?`,
          "Lunch done? Let's get going.",
        ],
        evening: [
          `Good evening, ${cleanName}`,
          `Evening, ${cleanName}. Wrapping up or just starting?`,
          "Aaj ka kya plan hai?",
        ],
        late: [
          `Up late, ${cleanName}?`,
          "Night owl mode. What do you need?",
          "Still at it? I'm here.",
        ],
      }
    : {
        morning: [
          "Good morning",
          "Morning. Chai first?",
          "Fresh start. What are we doing today?",
        ],
        afternoon: [
          "Good afternoon",
          "Afternoon. What's next?",
          "Lunch done? Let's get going.",
        ],
        evening: [
          "Good evening",
          "Evening. Wrapping up or just starting?",
          "Aaj ka kya plan hai?",
        ],
        late: [
          "Up late?",
          "Night owl mode. What do you need?",
          "Still at it? I'm here.",
        ],
      };

  const anytime = cleanName
    ? [
        "What's on your mind?",
        `Kya karna hai, ${cleanName}?`,
        "Ready when you are.",
        "What should we get done?",
        `Back at it, ${cleanName}?`,
      ]
    : [
        "What's on your mind?",
        "Kya karna hai?",
        "Ready when you are.",
        "What should we get done?",
        "Back at it?",
      ];

  return [...byTime[part], ...anytime];
}

export interface PickGreetingOptions {
  readonly name?: string | undefined;
  readonly hour?: number | undefined;
  /** Value in [0, 1); defaults to Math.random(). */
  readonly roll?: number | undefined;
  /** Previous greeting to avoid repeating on the next new chat. */
  readonly previous?: string | undefined;
}

/**
 * Picks a greeting from the time-of-day + any-time pool.
 * When `previous` is provided, avoids repeating it when other options exist.
 */
export function pickGreeting(options: PickGreetingOptions = {}): string {
  const hour = options.hour ?? new Date().getHours();
  const pool = greetingPool(hour, options.name);
  const candidates =
    options.previous !== undefined && pool.length > 1
      ? pool.filter((line) => line !== options.previous)
      : pool;
  const list = candidates.length > 0 ? candidates : pool;
  const rawRoll = options.roll ?? Math.random();
  const normalized = Number.isFinite(rawRoll) ? Math.abs(rawRoll) % 1 : 0;
  const index = Math.floor(normalized * list.length) % list.length;
  return list[index] ?? pool[0] ?? "What's on your mind?";
}
