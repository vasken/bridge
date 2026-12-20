// Storage can be blocked in private browsing; a choice then lasts for the visit.
export function load(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
}
