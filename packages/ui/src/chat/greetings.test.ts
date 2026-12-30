import { describe, expect, it } from "vitest";
import { dayPartForHour, greetingPool, pickGreeting } from "./greetings.js";

describe("greetings", () => {
  it("maps hours to morning, afternoon, evening and late matching ChatWelcome.dc.html", () => {
    expect(dayPartForHour(0)).toBe("late");
    expect(dayPartForHour(4)).toBe("late");
    expect(dayPartForHour(5)).toBe("morning");
    expect(dayPartForHour(11)).toBe("morning");
    expect(dayPartForHour(12)).toBe("afternoon");
    expect(dayPartForHour(16)).toBe("afternoon");
    expect(dayPartForHour(17)).toBe("evening");
    expect(dayPartForHour(21)).toBe("evening");
    expect(dayPartForHour(22)).toBe("late");
    expect(dayPartForHour(23)).toBe("late");
  });

  it("includes time-of-day lines with user name and any-time lines including Hinglish", () => {
    const morning = greetingPool(9, "Dhruv");
    expect(morning).toContain("Good morning, Dhruv");
    expect(morning).toContain("Morning, Dhruv. Chai first?");
    expect(morning).toContain("Kya karna hai, Dhruv?");
    expect(morning).toContain("What's on your mind?");
    expect(morning).toHaveLength(8);

    const evening = greetingPool(19, "Dhruv");
    expect(evening).toContain("Good evening, Dhruv");
    expect(evening).toContain("Aaj ka kya plan hai?");
    expect(evening).toContain("Kya karna hai, Dhruv?");

    const late = greetingPool(23, "Dhruv");
    expect(late).toContain("Up late, Dhruv?");
  });

  it("handles an omitted or blank name without dangling punctuation", () => {
    const pool = greetingPool(9, "   ");
    expect(pool).toContain("Good morning");
    expect(pool).toContain("Kya karna hai?");
    for (const line of pool) {
      expect(line).not.toMatch(/,\s*[.?]?$/);
    }
  });

  it("rotates away from the previous greeting when starting a new chat", () => {
    const first = pickGreeting({ name: "Dhruv", hour: 9, roll: 0 });
    expect(first).toBe("Good morning, Dhruv");

    const second = pickGreeting({ name: "Dhruv", hour: 9, roll: 0, previous: first });
    expect(second).not.toBe(first);
    expect(greetingPool(9, "Dhruv")).toContain(second);
  });

  it("covers every item in the pool across rolls", () => {
    const pool = greetingPool(14, "Dhruv");
    const seen = new Set<string>();
    for (let i = 0; i < pool.length; i++) {
      seen.add(pickGreeting({ name: "Dhruv", hour: 14, roll: (i + 0.1) / pool.length }));
    }
    expect(seen.size).toBe(pool.length);
  });
});
