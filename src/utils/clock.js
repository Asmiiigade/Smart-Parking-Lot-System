/**
 * Time source abstraction. Injecting it lets tests and the demo simulate hours
 * or days passing without waiting in real time.
 */
export const systemClock = Object.freeze({
  now: () => new Date(),
});

/** Manually advanced clock for tests and simulations. */
export class SimulatedClock {
  #now;

  constructor(start = new Date('2026-01-01T08:00:00Z')) {
    this.#now = new Date(start);
  }

  now() {
    return new Date(this.#now);
  }

  advance({ days = 0, hours = 0, minutes = 0, seconds = 0 } = {}) {
    const ms = (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
    this.#now = new Date(this.#now.getTime() + ms);
  }
}
