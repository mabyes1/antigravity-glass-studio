// Pure state machine helper for "Antigravity running without CDP" toast notifications.
export function createNoCdpGuard({ graceMs = 5000 } = {}) {
  let seenPid = 0;
  let firstSeenAt = 0;
  let notifiedPid = 0;

  return {
    reset() {
      seenPid = 0;
      firstSeenAt = 0;
    },
    onConnected() {
      seenPid = 0;
      firstSeenAt = 0;
      notifiedPid = 0;
    },
    evaluate(info, now = Date.now()) {
      const pid = Number(info?.mainPid) || 0;
      if (pid <= 0 || info?.hasCdp === true) {
        seenPid = 0;
        firstSeenAt = 0;
        return false;
      }
      if (pid === notifiedPid) return false;
      if (pid !== seenPid) {
        seenPid = pid;
        firstSeenAt = now;
        return false;
      }
      if ((now - firstSeenAt) < graceMs) return false;
      notifiedPid = pid;
      return true;
    }
  };
}
