import test from "node:test";
import assert from "node:assert/strict";
import { createCoreRegistry } from "../../js/expression2/core/init.js";
import { createChip } from "../../js/expression2/chip/chip.js";

test("lambda timers run and keep enclosing E2 function variables", async () => {
  const registry = createCoreRegistry();
  const outputs = [];
  const errors = [];
  registry.world.chat.subscribeOutput((output) => outputs.push(output));
  const source = `
@strict
function schedule(Url:string) {
    timer(0.01, function() {
        try {
            print(Url, "after")
            fileLoad(Url)
        } catch(E:string) {
            print(E)
        }
    })
}
event chat(Player:entity, Said:string, Team:number) {
    schedule(Said)
}
event fileErrored(FilePath:string, Status:number) {
    print("file-error")
}
`;

  const chip = await createChip(source, registry, { onError: (error) => errors.push(error) });
  chip.executeEvent("chat", [registry.world.localPlayer, "chat-url.txt", 0]);
  assert.deepEqual(outputs, []);
  registry.world.clock.step(20);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.deepEqual(
    outputs.map((output) => output.text).sort(),
    ["chat-url.txt\tafter", "file-error"]
  );
  assert.deepEqual(errors, []);
});

test("a lambda timer does not count the run that it is in", async () => {
  const registry = createCoreRegistry();
  const outputs = [];
  registry.world.chat.subscribeOutput((output) => outputs.push(output.text));
  await createChip(`timer("a", 0.01, 3, function() { print(timerRepsLeft("a") + " of " + timerGetReps("a")) })`, registry);
  for (let i = 0; i < 6; i++) registry.world.clock.step(15);
  assert.deepEqual(outputs, ["2 of 3", "1 of 3", "0 of 3"]);
});
