"""Keeps a public link from using up the owner's Gemini allowance."""
import threading
import time
from collections import deque

VISIT_LIMIT, VISIT_SECONDS = 12, 600   # one visitor: 12 requests in ten minutes
DAY_LIMIT, DAY_SECONDS = 200, 86_400   # everyone together: 200 requests in a day


class Limit:
    """At most `most` uses in any `seconds`. Safe to share between visitors."""

    def __init__(self, most, seconds, clock=time.monotonic):
        self.most, self.seconds, self.clock, self.used, self.lock = most, seconds, clock, deque(), threading.Lock()

    def take(self):
        with self.lock:
            now = self.clock()
            while self.used and now - self.used[0] >= self.seconds:
                self.used.popleft()
            if len(self.used) >= self.most:
                return False
            self.used.append(now)
            return True


def refusal(visit, day):
    """Count one request. Returns why it cannot be sent, or nothing if it can."""
    if not visit.take():
        return "That is a lot of requests in a short time. Wait ten minutes, or play one of the three ready opponents."
    if not day.take():
        return "CoachBot has reached its limit for today. The three ready opponents still work."
    return ""
