// Only follow a video that played in the foreground.
export class Follow {
  source = null;
  showing = false;
  dismissed = false;

  update(players, activeId) {
    const current = players.get(activeId);
    if (current && !current.hidden && !current.paused && this.source !== activeId) {
      this.source = activeId;
      this.showing = false;
      this.dismissed = false;
    }
    const player = players.get(this.source);
    if (!player) {
      this.source = null;
      this.showing = this.dismissed = false;
    } else if (activeId === this.source && !player.hidden) {
      this.showing = this.dismissed = false;
    } else if (!this.dismissed && !player.paused) {
      this.showing = true;
    }
    return this.showing ? this.source : null;
  }

  dismiss() {
    this.dismissed = true;
    this.showing = false;
  }
}
