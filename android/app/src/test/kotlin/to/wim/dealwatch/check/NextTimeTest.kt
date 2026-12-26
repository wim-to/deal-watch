package to.wim.dealwatch.check

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalTime
import java.time.ZonedDateTime

class NextTimeTest {
    private val two = LocalTime.of(2, 0)

    private fun next(now: String) = nextTime(ZonedDateTime.parse(now), two).toString()

    @Test
    fun `is tomorrow during the day and today after midnight`() {
        assertEquals("2026-12-27T02:00+01:00[Europe/Brussels]", next("2026-12-26T15:30:00+01:00[Europe/Brussels]"))
        assertEquals("2026-12-27T02:00+01:00[Europe/Brussels]", next("2026-12-27T00:30:00+01:00[Europe/Brussels]"))
        assertEquals("2026-12-28T02:00+01:00[Europe/Brussels]", next("2026-12-27T02:00:00+01:00[Europe/Brussels]"))
    }
}
