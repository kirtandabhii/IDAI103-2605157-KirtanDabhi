from limits import Limit, refusal


def test_a_limit_stops_and_then_opens_again():
    now = [0]
    limit = Limit(2, 10, clock=lambda: now[0])
    assert [limit.take(), limit.take(), limit.take()] == [True, True, False]
    now[0] = 10
    assert limit.take()


def test_one_visitor_cannot_use_up_the_day():
    day, busy = Limit(5, 100), Limit(2, 100)
    assert [bool(refusal(busy, day)) for _ in range(6)] == [False, False, True, True, True, True]
    assert len(day.used) == 2 and not refusal(Limit(2, 100), day)


def test_the_day_limit_covers_every_visitor():
    day = Limit(3, 100)
    assert [bool(refusal(Limit(2, 100), day)) for _ in range(4)] == [False, False, False, True]
