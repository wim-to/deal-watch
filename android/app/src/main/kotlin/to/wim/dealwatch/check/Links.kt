package to.wim.dealwatch.check

import java.net.URI

/** One line of links.tsv: link, wanted sizes, price selector, and what the extension found. */
data class Offer(val url: String, val sizes: String, val selector: String, val expected: String) {
    val shop: String get() = hostOf(url).removePrefix("www.")
}

fun parseLinks(text: String): List<Offer> = text.lines()
    .filter { it.isNotBlank() && !it.startsWith("#") }
    .map { line ->
        val cells = line.split('\t').map(String::trim)
        Offer(cells[0], cells.getOrElse(1) { "" }, cells.getOrElse(2) { "" }, cells.getOrElse(3) { "" })
    }

/** Browsers accept characters in a link that [URI] refuses, such as a space or "|". */
private val ODD = Regex("""[^\w\-.~:/?#\[\]@!$&'()*+,;=%]""")
private fun parse(url: String): URI? = runCatching { URI(url.replace(ODD, "_").replace(Regex("%(?![0-9a-fA-F]{2})"), "_")) }.getOrNull()
fun hostOf(url: String): String = parse(url)?.host?.lowercase()?.trimEnd('.').orEmpty()

private val PRIVATE = Regex("""(^|\.)(localhost|local|internal|intranet|lan|home|corp|private|home\.arpa)$""")

/** An https page on the public web, by name. The same rule as `allowed` in lib/check.js. */
fun allowed(url: String): Boolean {
    val uri = parse(url) ?: return false
    val host = hostOf(url)
    return uri.scheme.equals("https", true) && uri.userInfo == null && (uri.port == -1 || uri.port == 443) &&
        '.' in host && !host.startsWith("[") && !PRIVATE.containsMatchIn(host) && !Regex("""[\d.]+""").matches(host)
}

/** The registered part of a name, roughly: "www.shop.co.uk" and "shop.co.uk" are one site. */
fun siteOf(url: String): String {
    val labels = hostOf(url).split('.')
    val long = labels.last().length == 2 && labels.size > 2 && labels[labels.size - 2] in setOf("co", "com", "org", "net", "ac", "or", "ne")
    return labels.takeLast(if (long) 3 else 2).joinToString(".")
}

/** A deleted product often redirects to the front page. */
fun sentHome(from: String, to: String): Boolean {
    val start = parse(from)?.path.orEmpty()
    val end = parse(to)?.path.orEmpty()
    return start.length > 1 && start != end && Regex("""(/([a-z]{2}([-_][a-z]{2})?/?)?)?""", RegexOption.IGNORE_CASE).matches(end)
}
