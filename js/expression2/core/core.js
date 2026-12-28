import { E2ControlError } from "./e2lib.js";

export function registerCoreLuaPort(e2) {
  const { defineFunction, defineOperator, setCost, registerEvent, registerCallback } = e2;

  defineOperator({ name: "is", pars: "n", rets: "n", cost: 0 }, (_self, value) => (Number(value) !== 0 ? 1 : 0));

  setCost(1);
  defineFunction({ signature: "first()", ret: "n", nodiscard: true }, (self) =>
    self.entity?.first ? 1 : 0
  );
  defineFunction({ signature: "duped()", ret: "n", nodiscard: true }, (self) =>
    self.entity?.duped ? 1 : 0
  );
  defineFunction(
    { signature: "inputClk()", ret: "n", nodiscard: true, deprecated: "Use the input event instead" },
    (self) => (self.triggerinput ? 1 : 0)
  );
  defineFunction(
    { signature: "inputClkName()", ret: "s", nodiscard: true, deprecated: "Use the input event instead" },
    (self) => self.triggerinput || ""
  );
  registerEvent("input", [["InputName", "s"]]);

  registerCallback("destruct", (self) => {
    const { chip, data, entity } = self;
    if (entity.error) return;
    chip.executeEvent("removed", [entity.removing ? 0 : 1]);

    if (!data.runOnLast) return;
    data.runOnLast = false;
    data.last = true;
    chip.execute();
    data.last = false;
  });

  defineFunction(
    { signature: "last()", ret: "n", nodiscard: true, deprecated: "Use the removed event instead" },
    (self) => (self.data?.last ? 1 : 0)
  );
  registerEvent("removed", [["Resetting", "n"]]);

  defineFunction({ signature: "dupefinished()", ret: "n", nodiscard: true }, (self) =>
    self.entity?.dupefinished ? 1 : 0
  );
  defineFunction(
    { signature: "removing()", ret: "n", nodiscard: true, deprecated: "Use the removed event instead" },
    (self) => (self.entity?.removing ? 1 : 0)
  );
  defineFunction(
    { signature: "runOnLast(n)", nodiscard: true, deprecated: "Use the removed event instead" },
    (self, args) => {
      if (self.data?.last) return;
      if (self.data) self.data.runOnLast = args?.[0] !== 0;
    }
  );

  setCost(2);
  defineFunction("exit()", (self) => {
    self.resetScopes?.();
    throw new E2ControlError("exit", "exit");
  });
  defineFunction({ signature: "error(s)", noreturn: true, attrs: { noreturn: true } }, (_self, args) => {
    throw new E2ControlError("throw", String(args?.[0] ?? ""));
  });
  defineFunction("assert(n)", (_self, args) => {
    if (!args?.[0]) throw new E2ControlError("throw", "assert failed");
  });
  defineFunction("assert(n,s)", (_self, args) => {
    if (!args?.[0]) throw new E2ControlError("throw", String(args?.[1] ?? "assert failed"));
  });
  defineFunction("assertSoft(n)", (self, args) => {
    if (!args?.[0]) self.throw?.("assert failed");
  });
  defineFunction("assertSoft(n,s)", (self, args) => {
    if (!args?.[0]) self.throw?.(String(args?.[1] ?? "assert failed"));
  });
  defineFunction({ signature: "isStrict()", ret: "n", nodiscard: true }, (self) =>
    self.strict ? 1 : 0
  );

  setCost(100);
  defineFunction({ signature: "reset()", noreturn: true, attrs: { noreturn: true } }, (self) => {
    self.resetScopes?.();
    if (self.data?.last || self.entity?.first) {
      throw new E2ControlError("exit", "exit");
    }
    const now = self.registry.world.clock.nowSec();
    if (self.entity && self.entity.last_reset === now) {
      throw new E2ControlError("throw", "Attempted to reset the E2 twice in the same tick!");
    }
    if (self.entity) self.entity.last_reset = now;
    if (self.data) self.data.reset = true;
    throw new E2ControlError("exit", "exit");
  });

  registerCallback("postinit", () => {
    registerCallback("postexecute", (self) => {
      // The chip resets after this one, no other hook is for it any more
      if (self?.data?.reset) return "cancelhook";
    });
  });

  setCost(1);
  defineFunction({ signature: "ops()", ret: "n", nodiscard: true }, (self) => Math.round(self.prfbench ?? 0));
  defineFunction({ signature: "entity:ops()", ret: "n", nodiscard: true }, (_self, args) => {
    const entity = args?.[0];
    return entity?.context ? Math.round(entity.context.prfbench ?? 0) : 0;
  });
  defineFunction({ signature: "opcounter()", ret: "n", nodiscard: true }, (self) =>
    Math.ceil((self.prf ?? 0) + (self.prfcount ?? 0))
  );
  defineFunction({ signature: "cpuUsage()", ret: "n", nodiscard: true }, (self) => self.timebench ?? 0);
  defineFunction({ signature: "entity:cpuUsage()", ret: "n", nodiscard: true }, (_self, args) => {
    const entity = args?.[0];
    return entity?.context ? (entity.context.timebench ?? 0) : 0;
  });

  setCost(100);
  defineFunction({ signature: "totalCpuUsage()", ret: "n", nodiscard: true }, ({ entity }) =>
    e2.getTotalTime(entity.ownerId)
  );
  // The original looks for the chips of a variable that does not exist there, so it is 0 for every player too
  defineFunction({ signature: "entity:totalCpuUsage()", ret: "n", nodiscard: true }, () => 0);

  setCost(1);
  defineFunction({ signature: "perf()", ret: "n", nodiscard: true }, (self) => {
    const { quotas } = self;
    if (self.prf >= quotas.tick * 0.95 - 200) return 0;
    if (self.prf + self.prfcount >= quotas.hard) return 0;
    if (self.prf >= quotas.soft * 2) return 0;
    return 1;
  });
  defineFunction({ signature: "perf(n)", ret: "n", nodiscard: true }, (self, args) => {
    const { quotas } = self;
    const clamped = Math.max(0, Math.min(100, Number(args?.[0]) || 0));
    if (self.prf >= quotas.tick * clamped * 0.01) return 0;
    if (self.prf + self.prfcount >= quotas.hard * clamped * 0.01) return 0;
    if (clamped === 100) {
      if (self.prf >= quotas.soft * 2) return 0;
    } else if (self.prf >= quotas.soft * clamped * 0.01) {
      return 0;
    }
    return 1;
  });
  defineFunction({ signature: "minquota()", ret: "n", nodiscard: true }, ({ prf, quotas }) =>
    prf < quotas.soft ? Math.floor(quotas.soft - prf) : 0
  );
  defineFunction({ signature: "maxquota()", ret: "n", nodiscard: true }, ({ prf, prfcount, quotas }) => {
    if (prf >= quotas.tick) return 0;
    const tickquota = quotas.tick - prf;
    const hardquota = quotas.hard - prfcount - prf + quotas.soft;
    return Math.floor(Math.min(hardquota, tickquota));
  });
  defineFunction({ signature: "softQuota()", ret: "n", nodiscard: true }, (self) => self.quotas.soft);
  defineFunction({ signature: "hardQuota()", ret: "n", nodiscard: true }, (self) => self.quotas.hard);
  defineFunction({ signature: "timeQuota()", ret: "n", nodiscard: true }, (self) => self.quotas.time);

  registerCallback("postinit", () => {
    const seenIds = new Set(["n"]);
    const typeEntries = [["n", null]];

    const typesMap = e2.registry?.types;
    if (typesMap instanceof Map) {
      for (const entry of typesMap.values()) {
        if (!entry?.id || entry.id === "" || seenIds.has(entry.id)) continue;
        seenIds.add(entry.id);
        typeEntries.push([entry.id, entry.zero ?? null]);
      }
    }

    for (const [id, zero] of typeEntries) {
      defineFunction(
        {
          signature: `select(n${id}...)`,
          ret: id,
          rets: id,
          cost: 15,
          nodiscard: true
        },
        (_self, args = [], argTypes = []) => {
          const index = Number(args[0] ?? 1);
          const values = args.slice(1);
          if (!values.length) return zero;

          const clamped = Math.max(1, Math.min(values.length, Math.floor(index) || 1));
          const valueTypes = argTypes.slice(1);
          if (clamped !== 1 && valueTypes.length === values.length && valueTypes[clamped - 1] !== id) {
            return zero;
          }
          return values[clamped - 1];
        }
      );
    }
  });
}