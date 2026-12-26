package to.wim.dealwatch.check

/** The page at one moment. [found] is what extract.js made of it. */
data class Reading(
    val url: String,
    /** document.readyState: "loading", "interactive" or "complete". */
    val state: String,
    val httpCode: Int,
    val title: String,
    val found: CheckResult,
)

/**
 * Decides when a page that is still loading has said enough. It follows readUntilSettled in the
 * extension's lib/check.js.
 */
class PageVisit(private val offer: Offer) {
    private var tries = 0
    private var previous: CheckResult? = null

    /** The best answer so far. */
    var result = CheckResult(Status.Unreachable)
        private set

    /** Takes one more look at the page. True when the visit is over. */
    fun look(reading: Reading?): Boolean {
        // Nothing to read yet, or the page is just being replaced.
        if (reading == null || reading.url == "about:blank") return false
        val complete = reading.state == "complete"
        // The browser's own error page.
        if (!reading.url.startsWith("http")) return again(complete)
        // Half a page can show a price without the "sold out" below it.
        if (reading.state == "loading") return false
        if (!allowed(reading.url)) return end(CheckResult(Status.Refused), reading)
        if (siteOf(reading.url) != siteOf(offer.url)) {
            // Can be a waiting room or a check that sends the visitor back.
            result = CheckResult(Status.Refused, reason = "elsewhere").of(reading)
            return again(complete)
        }
        if (reading.httpCode == 404 || reading.httpCode == 410) return end(CheckResult(Status.Gone), reading)
        if (sentHome(offer.url, reading.url)) return end(CheckResult(Status.Gone, reason = "home"), reading)
        val found = reading.found
        result = (if (found.status == Status.None && reading.httpCode in REFUSALS) CheckResult(Status.Blocked) else found).of(reading)
        // The list of sizes can come after the price, and what is sold out after the list.
        val certain = found.isRead && found.size != Size.Unknown && (found == previous || (complete && found.size != Size.Listed))
        previous = found
        return certain || again(complete)
    }

    private fun CheckResult.of(reading: Reading) = copy(httpCode = reading.httpCode, title = reading.title)

    private fun end(last: CheckResult, reading: Reading): Boolean {
        result = last.of(reading)
        return true
    }

    /** Once a page is complete, a price written by a script gets a few more looks. */
    private fun again(complete: Boolean): Boolean {
        if (complete) tries++
        return tries >= TRIES
    }

    companion object {
        const val TRIES = 4
        private val REFUSALS = setOf(403, 429, 503)
    }
}
