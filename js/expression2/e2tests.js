// Runs a test of the E2 language: a script with a header like "## SHOULD_FAIL:COMPILE",
// as e2tests.lua of Wiremod does it.
import { createProgram } from "./base/program.js";
import { Chip } from "./chip/chip.js";

const HEADER_RE = /^##\s+SHOULD_(PASS|FAIL):(COMPILE|EXECUTE)/m;

/** Does what the test asks for: how far it came (stage) and the error that stopped it, if any. */
async function getOutcome(source, name, registry, step) {
  const getMessage = (err) => err?.message || String(err);
  let program;
  try {
    program = await createProgram(source, registry, { entryFile: name });
  } catch (err) {
    return { stage: "COMPILE", error: getMessage(err) };
  }
  if (step === "COMPILE") return { stage: "COMPILE", error: null };

  // The game has no chip for a test, entity() and owner() are the world there
  const { world } = registry.world.entities; // worldspawn
  const chip = new Chip(registry, { entity: world, owner: world });
  try {
    chip.upload(program);
    return { stage: "EXECUTE", error: null };
  } catch (err) {
    return { stage: "EXECUTE", error: getMessage(err) };
  } finally {
    chip.stop();
  }
}

/**
 * Returns the outcome of a test, whether it is the one that the header asks for ("passed")
 * and if not, why ("reason").
 */
export async function runE2Test(source, name, registry) {
  const [, should, step] = String(source).match(HEADER_RE) ?? [];
  if (!should) return { passed: false, reason: 'There is no "## SHOULD_..." header' };

  const outcome = await getOutcome(source, name, registry, step);
  const { stage, error } = outcome;
  const passed = stage === step && (error != null) === (should === "FAIL");
  let reason = "";
  if (!passed) reason = error != null ? `${stage}: ${error}` : `Should have failed to ${step.toLowerCase()}`;
  return { should, step, ...outcome, passed, reason };
}
