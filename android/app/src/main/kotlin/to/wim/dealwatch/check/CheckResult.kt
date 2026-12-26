package to.wim.dealwatch.check

enum class Status { Ok, SoldOut, Gone, Blocked, Refused, Unreachable, Ambiguous, None }

enum class Size { InStock, Listed, Unknown, SoldOut, NotAsked }

/** What one page said, plus how the visit went. */
data class CheckResult(
    val status: Status,
    val size: Size = Size.NotAsked,
    val price: Double? = null,
    val currency: String? = null,
    val reason: String = "",
    val httpCode: Int = 0,
    val title: String = "",
    val millis: Long = 0,
    val screenOn: Boolean = false,
    /** Which run found it, such as "night 02:14". */
    val run: String = "",
) {
    val isRead: Boolean get() = status == Status.Ok || status == Status.SoldOut

    /** For the test report: fixed English words, so that every phone's report reads the same. */
    fun reportLine(offer: Offer): String {
        val found = listOf(status.name, price?.let { "${currency ?: "EUR"} $it" }, size.takeIf { it != Size.NotAsked }?.name)
        val visit = listOf("before ${offer.expected}", "${millis / 1000}s", if (screenOn) "screen on" else "screen off", run)
        // Only a page that could not be read needs explaining.
        val trouble = if (isRead) emptyList() else listOf("http $httpCode", reason, title, offer.url)
        return (listOf(offer.shop) + found + visit + trouble).filterNot { it.isNullOrEmpty() }.joinToString(" | ")
    }
}

/** Turns the words of extract.js into a [CheckResult]. */
fun resultOf(
    status: String,
    reason: String,
    price: Double?,
    currency: String?,
    sizeSeen: Boolean,
    sizeListed: Boolean,
    sizeUnknown: Boolean,
): CheckResult {
    val known =
        when (status) {
            "ok" -> Status.Ok
            "soldout" -> Status.SoldOut
            "gone" -> Status.Gone
            "blocked" -> Status.Blocked
            "ambiguous" -> Status.Ambiguous
            else -> Status.None
        }
    val size =
        when {
            known == Status.SoldOut && reason == "size" -> Size.SoldOut
            known != Status.Ok -> Size.NotAsked
            sizeSeen -> Size.InStock
            sizeListed -> Size.Listed
            sizeUnknown -> Size.Unknown
            else -> Size.NotAsked
        }
    return CheckResult(known, size, price.takeIf { known == Status.Ok }, currency, reason)
}
