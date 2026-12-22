const BURST = 60;
const PER_SECOND = 10;

/** Allows a burst of messages, then a steady few a second: far more than play needs. */
export class MessageLimit {
  private left = BURST;
  constructor(private at: number) {}

  allow(now: number) {
    this.left = Math.min(BURST, this.left + ((now - this.at) / 1000) * PER_SECOND);
    this.at = now;
    if (this.left < 1) return false;
    this.left--;
    return true;
  }
}
