import { baseOf, isStandard, readCustomSystem, type AnySystem } from "./custom-system";
import { load, save } from "./storage";

const SYSTEM_KEY = "bridge.system";
const CUSTOM_KEY = "bridge.customSystem";
const CUSTOM = "custom";

/** The player's own system, kept while they play a standard one. */
export const savedCustomSystem = () => readCustomSystem(load(CUSTOM_KEY));

/** The system last chosen for a solo game. */
export function savedSystem(): AnySystem {
  const choice = load(SYSTEM_KEY);
  if (choice === CUSTOM) return savedCustomSystem() ?? "SAYC";
  return isStandard(choice) ? choice : "SAYC";
}

/** The same for a shared table, where only the standard systems are played. */
export const savedStandardSystem = () => baseOf(savedSystem());

export function saveSystem(system: AnySystem) {
  save(SYSTEM_KEY, isStandard(system) ? system : CUSTOM);
  if (!isStandard(system)) save(CUSTOM_KEY, JSON.stringify(system));
}
