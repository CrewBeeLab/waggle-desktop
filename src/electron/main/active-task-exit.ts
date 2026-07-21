export type ActiveTaskCloseDecision = 'allow' | 'request_confirmation' | 'confirmation_pending';
export type ActiveTaskExitResponse = 'close' | 'stay' | 'ignored';

export class ActiveTaskExitCoordinator {
  private activeTaskCount = 0;
  private confirmationPending = false;
  private allowNextClose = false;

  setActiveTaskCount(value: unknown) {
    const count = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
    this.activeTaskCount = Math.max(0, Math.min(99, count));
    return this.activeTaskCount;
  }

  handleWindowClose(): { decision: ActiveTaskCloseDecision; activeTaskCount: number } {
    if (this.allowNextClose) {
      this.allowNextClose = false;
      return { decision: 'allow', activeTaskCount: this.activeTaskCount };
    }
    if (this.activeTaskCount === 0) return { decision: 'allow', activeTaskCount: 0 };
    if (this.confirmationPending) return { decision: 'confirmation_pending', activeTaskCount: this.activeTaskCount };
    this.confirmationPending = true;
    return { decision: 'request_confirmation', activeTaskCount: this.activeTaskCount };
  }

  respond(shouldExit: boolean): ActiveTaskExitResponse {
    if (!this.confirmationPending) return 'ignored';
    this.confirmationPending = false;
    if (!shouldExit) return 'stay';
    this.allowNextClose = true;
    return 'close';
  }

  reset() {
    this.activeTaskCount = 0;
    this.confirmationPending = false;
    this.allowNextClose = false;
  }
}
