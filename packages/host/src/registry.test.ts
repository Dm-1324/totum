import { PRODUCTION_CAPABILITY_SPECS } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { openDb } from "./db.js";
import { productionCapabilities } from "./registry.js";

describe("productionCapabilities", () => {
  const capabilities = productionCapabilities(openDb(":memory:"));

  it("contains no test capabilities", () => {
    expect(capabilities.map((c) => c.id).filter((id) => id.startsWith("test."))).toEqual([]);
  });

  it("implements exactly the specs the model is offered, with the same tier and description", () => {
    expect(capabilities.map((c) => [c.id, c.tier, c.description])).toEqual(
      PRODUCTION_CAPABILITY_SPECS.map((s) => [s.id, s.tier, s.description]),
    );
  });
});
