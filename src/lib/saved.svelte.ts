const KEY = 'inscribed.saved';
function read(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => Number.isInteger(x) && x > 0) : [];
  } catch {
    return [];
  }
}
/** Places somebody wants to keep. They stay in this browser and are never sent anywhere. */
class Saved {
  ids = $state<number[]>(read());
  has(id: number) {
    return this.ids.includes(id);
  }
  toggle(id: number) {
    this.ids = this.has(id) ? this.ids.filter((x) => x !== id) : [...this.ids, id];
    try {
      localStorage.setItem(KEY, JSON.stringify(this.ids));
    } catch {
      /* private browsing: kept until the page closes */
    }
  }
}
export const saved = new Saved();
