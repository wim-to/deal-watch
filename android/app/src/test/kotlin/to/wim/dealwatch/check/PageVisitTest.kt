package to.wim.dealwatch.check

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PageVisitTest {
    private val offer = Offer("https://www.shop.be/p/1", "42", "", "€ 99")
    private val inStock = CheckResult(Status.Ok, Size.InStock, 99.0, "EUR")
    private val nothing = CheckResult(Status.None)

    private fun page(found: CheckResult, state: String = "complete", code: Int = 200, url: String = offer.url) = Reading(url, state, code, "Shoe", found)

    @Test
    fun `a complete page with a price and the size ends the visit`() {
        val visit = PageVisit(offer)
        assertTrue(visit.look(page(inStock)))
        assertEquals(99.0, visit.result.price)
        assertEquals("Shoe", visit.result.title)
    }

    @Test
    fun `half a page is not believed, the same answer twice is`() {
        val visit = PageVisit(offer)
        assertFalse(visit.look(page(inStock, "loading")))
        assertEquals(Status.Unreachable, visit.result.status)
        assertFalse(visit.look(page(inStock, "interactive")))
        assertTrue(visit.look(page(inStock, "interactive")))
    }

    @Test
    fun `waits for the sizes, and keeps the price when they never come`() {
        val visit = PageVisit(offer)
        val unknown = inStock.copy(size = Size.Unknown)
        repeat(PageVisit.TRIES - 1) { assertFalse(visit.look(page(unknown))) }
        assertTrue(visit.look(page(unknown)))
        assertEquals(Status.Ok, visit.result.status)
        assertEquals(Size.Unknown, visit.result.size)
    }

    @Test
    fun `a refusal without a price is a block, a refusal with a price is not`() {
        val blocked = PageVisit(offer)
        repeat(PageVisit.TRIES) { blocked.look(page(nothing, code = 403)) }
        assertEquals(Status.Blocked, blocked.result.status)
        val passed = PageVisit(offer)
        assertFalse(passed.look(page(nothing, code = 403)))
        assertTrue(passed.look(page(inStock)))
        assertEquals(Status.Ok, passed.result.status)
    }

    @Test
    fun `a missing page and the front page mean the offer is gone`() {
        assertEquals(Status.Gone, PageVisit(offer).apply { assertTrue(look(page(nothing, code = 404))) }.result.status)
        assertEquals(Status.Gone, PageVisit(offer).apply { assertTrue(look(page(inStock, url = "https://www.shop.be/"))) }.result.status)
    }

    @Test
    fun `another site is no answer, but may send the visitor back`() {
        val visit = PageVisit(offer)
        assertFalse(visit.look(page(inStock, url = "https://queue.example.com/")))
        assertEquals(Status.Refused, visit.result.status)
        assertTrue(visit.look(page(inStock)))
    }

    @Test
    fun `a browser error page ends as unreachable`() {
        val visit = PageVisit(offer)
        assertFalse(visit.look(null))
        assertFalse(visit.look(page(nothing, url = "about:blank")))
        repeat(PageVisit.TRIES - 1) { assertFalse(visit.look(page(nothing, url = "chrome-error://chromewebdata/"))) }
        assertTrue(visit.look(page(nothing, url = "chrome-error://chromewebdata/")))
        assertEquals(Status.Unreachable, visit.result.status)
    }

    @Test
    fun `the words of the extractor are understood`() {
        assertEquals(Size.SoldOut, resultOf("soldout", "size", null, null, sizeSeen = false, sizeListed = false, sizeUnknown = false).size)
        assertEquals(Size.Listed, resultOf("ok", "", 9.0, "EUR", sizeSeen = false, sizeListed = true, sizeUnknown = false).size)
        assertEquals(Status.None, resultOf("selector", "invalid", null, null, sizeSeen = false, sizeListed = false, sizeUnknown = false).status)
    }

    @Test
    fun `the report explains only what could not be read`() {
        assertEquals("shop.be | Ok | EUR 99.0 | InStock | before € 99 | 0s | screen off", inStock.reportLine(offer))
        assertEquals("shop.be | Blocked | before € 99 | 0s | screen off | http 403 | https://www.shop.be/p/1", CheckResult(Status.Blocked, httpCode = 403).reportLine(offer))
    }
}
