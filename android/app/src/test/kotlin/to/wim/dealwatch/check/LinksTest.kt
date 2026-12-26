package to.wim.dealwatch.check

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LinksTest {
    @Test
    fun `reads links, sizes and selectors`() {
        val offers = parseLinks("# comment\nhttps://www.shop.be/a\t42, 42 2/3\t.price\t€ 99\n\nhttps://b.nl/x\n")
        assertEquals(listOf("shop.be", "b.nl"), offers.map { it.shop })
        assertEquals("42, 42 2/3", offers[0].sizes)
        assertEquals("", offers[1].selector)
    }

    @Test
    fun `opens only public https pages`() {
        listOf("https://www.shop.be/a?b=c", "https://shop.co.uk:443/").forEach { assertTrue(it, allowed(it)) }
        listOf(
            "http://shop.be/", "https://192.168.1.1/", "https://[::1]/", "https://router.local/", "https://localhost/",
            "https://a:b@shop.be/", "https://shop.be:8443/", "intent://shop.be/#Intent;end", "file:///data/x", "about:blank", "",
        ).forEach { assertFalse(it, allowed(it)) }
    }

    @Test
    fun `accepts odd characters that shops put in their links`() {
        assertTrue(allowed("https://shop.be/p?color=black|red&size=42 2/3"))
        assertEquals("shop.be", siteOf("https://www.shop.be/p?color=black|red"))
    }

    @Test
    fun `sees which addresses belong to one site`() {
        assertEquals(siteOf("https://www.shop.co.uk/a"), siteOf("https://shop.co.uk/"))
        assertEquals("shop.be", siteOf("https://nl.shop.be/"))
    }

    @Test
    fun `notices being sent to the front page`() {
        assertTrue(sentHome("https://shop.be/p/1", "https://shop.be/"))
        assertTrue(sentHome("https://shop.be/p/1", "https://shop.be/nl-be/"))
        assertFalse(sentHome("https://shop.be/p/1", "https://shop.be/p/2"))
        assertFalse(sentHome("https://shop.be/", "https://shop.be/"))
    }
}
