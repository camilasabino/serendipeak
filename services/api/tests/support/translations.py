import datetime

START = datetime.datetime(2026, 12, 11, 12, 0, tzinfo=datetime.UTC)


class SteppingClock:
    """Each reading is one minute after the previous one."""

    def __init__(self):
        self._now = START

    def now(self):
        self._now += datetime.timedelta(minutes=1)

        return self._now


class FrozenClock:
    def now(self):
        return START
