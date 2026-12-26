package to.wim.dealwatch.check

import android.content.Context
import android.os.Build
import android.webkit.WebView
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject
import java.io.File

/** The links and what was found, in one small file, so that a stopped run can go on later. Used on the main thread. */
class ResultStore private constructor(context: Context) {
    private val file = File(context.filesDir, "results.json")
    private val current = MutableStateFlow(load())

    val offers: List<Offer> =
        if ("links.tsv" in context.assets.list("").orEmpty()) {
            parseLinks(context.assets.open("links.tsv").bufferedReader().use { it.readText() })
        } else {
            emptyList()
        }

    /** The results by link. */
    val results: StateFlow<Map<String, CheckResult>> = current.asStateFlow()

    val todo: List<Offer> get() = offers.filter { it.url !in current.value }

    fun save(offer: Offer, result: CheckResult) = write(current.value + (offer.url to result))

    fun clear() = write(emptyMap())

    fun report(): String {
        val phone = "${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}, WebView ${WebView.getCurrentWebViewPackage()?.versionName}"
        val counts = current.value.values.groupingBy { it.status }.eachCount().map { "${it.key} ${it.value}" }
        val lines = offers.mapIndexed { index, offer -> "${index + 1} | ${current.value[offer.url]?.reportLine(offer) ?: "${offer.shop} | not checked"}" }
        return (listOf(phone, "${offers.size} links: ${counts.joinToString()}") + lines).joinToString("\n")
    }

    private fun write(all: Map<String, CheckResult>) {
        current.value = all
        val json = JSONObject()
        all.forEach { (url, result) -> json.put(url, result.toJson()) }
        val next = File(file.path + ".new")
        next.writeText(json.toString())
        next.renameTo(file)
    }

    private fun load(): Map<String, CheckResult> =
        runCatching {
            val json = JSONObject(file.readText())
            json.keys().asSequence().associateWith { fromJson(json.getJSONObject(it)) }
        }.getOrDefault(emptyMap())

    private fun CheckResult.toJson() =
        JSONObject()
            .put("status", status.name).put("size", size.name).put("price", price).put("currency", currency).put("reason", reason)
            .put("httpCode", httpCode).put("title", title).put("millis", millis).put("screenOn", screenOn).put("run", run)

    private fun fromJson(json: JSONObject) =
        CheckResult(
            Status.valueOf(json.getString("status")), Size.valueOf(json.getString("size")),
            json.optDouble("price").takeUnless(Double::isNaN), json.text("currency"), json.getString("reason"),
            json.getInt("httpCode"), json.getString("title"), json.getLong("millis"), json.getBoolean("screenOn"), json.getString("run"),
        )

    companion object {
        private var instance: ResultStore? = null

        fun of(context: Context): ResultStore = instance ?: ResultStore(context.applicationContext).also { instance = it }
    }
}
