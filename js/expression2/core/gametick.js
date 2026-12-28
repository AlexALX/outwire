// js/expression2/core/gametick.js
// Port of gametick.lua: chips that run in every tick of the world.

const DEPRECATED = "Use the tick event instead";

export function registerGameTickLib(registry) {
  const { __e2: e2 } = registry;
  const contexts = new Set(); // of the chips that called runOnTick(1)

  e2.registerEvent("tick");
  e2.registerCallback("destruct", (self) => contexts.delete(self));

  registry.world.clock.onTick(() => {
    for (const context of [...contexts]) {
      context.data.tickrun = true;
      context.chip.execute();
      context.data.tickrun = false;
    }
    e2.triggerEvent("tick");
  });

  e2.defineFunction({ signature: "runOnTick(n)", cost: 1, deprecated: DEPRECATED }, (self, [activate]) => {
    if (activate !== 0) contexts.add(self);
    else contexts.delete(self);
  });
  e2.defineFunction({ signature: "tickClk()", ret: "n", cost: 1, nodiscard: true, deprecated: DEPRECATED }, (self) =>
    self.data.tickrun ? 1 : 0
  );
}
