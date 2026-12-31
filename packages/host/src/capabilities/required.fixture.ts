// The add-capability skill's required tests, shared by every real capability.
// All go through the engine's public call path, never `run` directly.
import { canBeUndone, type Scope, type Tier } from "@totum/shared";
import { describe, expect, it } from "vitest";
import type { Db } from "../db.js";
import type { AnyCapability } from "../engine.js";
import type { PathProbe } from "../grants.js";
import { allowAlways, allowSession, approve, call, deny, makeEngine, scriptedUser } from "../engine.fixture.js";

export interface RequiredCase {
  id: string;
  tier: Tier;
  input: unknown;
  scope: Scope;
  /** What the audit log stores, when `redact` changes it. Default: `input`. */
  logged?: unknown;
  /** The capability under test, with fake OS dependencies. */
  make: (db: Db) => AnyCapability[];
  /** Whether a successful call can be undone from the log. Default: tier 1. */
  undoable?: boolean;
  /** For folder scopes: how paths resolve. Default: nothing exists. */
  fs?: PathProbe;
  /** How many side effects happened so far (fake OS calls). */
  effects: () => number;
}

export function requiredCapabilityTests(c: RequiredCase): void {
  const engine = () => makeEngine({ capabilities: c.make, ...(c.fs ? { fs: c.fs } : {}) });

  describe(`${c.id}: required tests`, () => {
    it("a question about it says \"can be undone\" only if it can", () => {
      if (canBeUndone(c.id)) expect(c.undoable ?? c.tier === 1).toBe(true);
    });

    it("without a grant asks; denying fails with not_granted and a hint, and nothing runs", async () => {
      const f = engine();
      const before = c.effects();
      const user = scriptedUser([deny]);
      const result = await f.engine.call(call(c.id, c.input), user.ask);
      expect(user.asks[0]).toMatchObject({ kind: "grant", capability: c.id, scope: c.scope, tier: c.tier });
      expect(result).toMatchObject({ ok: false, code: "not_granted", hint: expect.any(String) });
      expect(c.effects()).toBe(before);
    });

    it("the denial is remembered for the task", async () => {
      const f = engine();
      const user = scriptedUser([deny]);
      const taskId = `deny-${c.id}`;
      await f.engine.call(call(c.id, c.input, { taskId }), user.ask);
      expect(await f.engine.call(call(c.id, c.input, { taskId }), user.ask)).toMatchObject({ ok: false, code: "not_granted" });
      expect(user.asks).toHaveLength(1);
    });

    it("granting runs it; always is offered (tier 0/1) unless untrusted content shaped the call", async () => {
      const f = engine();
      const user = scriptedUser([allowAlways]);
      expect(await f.engine.call(call(c.id, c.input), user.ask)).toMatchObject({ ok: true });
      expect(user.asks[0]).toMatchObject({ kind: "grant", lifetimes: ["session", "always"] });

      const g = engine();
      const shaped = scriptedUser([deny]);
      await g.engine.call(call(c.id, c.input, { shapedByUntrusted: true }), shaped.ask);
      expect(shaped.asks).toMatchObject([{ kind: "approval", grantsSession: true, scope: c.scope, shapedByUntrusted: true }]);
      expect(g.grants.list()).toEqual([]);
    });

    it("a grant for another scope doesn't count", async () => {
      const f = engine();
      f.grants.add({ capability: c.id, scope: { kind: "app", app: "something-else" }, lifetime: "always" });
      const user = scriptedUser([deny]);
      await f.engine.call(call(c.id, c.input), user.ask);
      expect(user.asks[0]).toMatchObject({ kind: "grant", scope: c.scope });
    });

    it("with a grant, a call shaped by untrusted content still needs approval; rejecting runs nothing", async () => {
      const f = engine();
      f.grants.add({ capability: c.id, scope: c.scope, lifetime: "always" });
      const before = c.effects();
      const user = scriptedUser([deny]);
      const result = await f.engine.call(call(c.id, c.input, { shapedByUntrusted: true }), user.ask);
      expect(user.asks[0]).toMatchObject({ kind: "approval", capability: c.id, shapedByUntrusted: true });
      expect(result).toMatchObject({ ok: false, code: "rejected" });
      expect(c.effects()).toBe(before);
      const approved = scriptedUser([approve]);
      expect(await f.engine.call(call(c.id, c.input, { shapedByUntrusted: true }), approved.ask)).toMatchObject({ ok: true });
    });

    it("writes an audit entry with capability, scope, input, outcome and approver", async () => {
      const f = engine();
      await f.engine.call(call(c.id, c.input, { taskId: "task-audit" }), scriptedUser([allowSession]).ask);
      expect(f.audit.list()).toEqual([
        expect.objectContaining({
          taskId: "task-audit",
          capability: c.id,
          tier: c.tier,
          scope: c.scope,
          input: JSON.stringify(c.logged ?? c.input),
          outcome: "ok",
          approver: "user",
          undoable: c.undoable ?? c.tier === 1,
        }),
      ]);
    });
  });
}
