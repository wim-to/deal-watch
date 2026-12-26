package to.wim.dealwatch.check

import android.annotation.SuppressLint
import android.content.Context
import android.os.SystemClock
import android.view.View
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject

private class ShopClient(private val onCrash: () -> Unit) : WebViewClient() {
    // Shops try to open their own app, and a page shouldn't lead to a router or an intranet.
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
        request.isForMainFrame && !allowed(request.url.toString())

    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        onCrash()
        return true
    }
}

/** Nobody is there to answer a dialog, and the page would wait for it. */
private object NoDialogs : WebChromeClient() {
    override fun onJsAlert(view: WebView, url: String, message: String, result: JsResult) = true.also { result.cancel() }
    override fun onJsConfirm(view: WebView, url: String, message: String, result: JsResult) = true.also { result.cancel() }
    override fun onJsPrompt(view: WebView, url: String, message: String, value: String?, result: JsPromptResult) = true.also { result.cancel() }
    override fun onJsBeforeUnload(view: WebView, url: String, message: String, result: JsResult) = true.also { result.confirm() }
}

/** A browser page. [onCrash] is called when the page's process died; the view is then of no more use. */
@SuppressLint("SetJavaScriptEnabled") // Many shops write their price with a script. The page gets no access to the app.
fun shopWebView(context: Context, onCrash: () -> Unit): WebView =
    WebView(context).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        webViewClient = ShopClient(onCrash)
    }

/** Reads pages with the extension's extract.js. */
class PageReader(private val context: Context) {
    private val extractor = context.assets.open("extract.js").bufferedReader().use { it.readText() }

    /** Reads the page as it is now, without waiting for it to finish loading. */
    suspend fun readNow(view: WebView, offer: Offer): Reading? {
        val options =
            JSONObject()
                .put("sizes", JSONArray(offer.sizes.split(',').map(String::trim).filter(String::isNotEmpty)))
                .put("rule", JSONObject().apply { if (offer.selector.isNotEmpty()) put("price", offer.selector) })
        val answer = CompletableDeferred<String?>()
        view.evaluateJavascript(
            """(() => {
              const url = location.href;
              const page = { url, state: document.readyState, title: document.title.slice(0, 80),
                code: performance.getEntriesByType('navigation')[0]?.responseStatus ?? 0 };
              try { $extractor
                page.found = DealWatchExtract.extract(document, { ...$options, url });
              } catch (error) { page.found = { status: 'none', reason: String(error) }; }
              if (['none', 'selector', 'ambiguous'].includes(page.found.status)) {
                // Says in the report where the page does show prices.
                const places = new Set();
                for (const el of document.querySelectorAll('span, div, p, strong, b')) {
                  const text = el.textContent.trim();
                  if (text.length > 20 || !/€|EUR/.test(text) || !/\d/.test(text)) continue;
                  places.add('#' + (el.closest('[id]')?.id ?? '') + ' .' + (el.closest('[class]')?.classList[0] ?? '') + ' ' + text);
                  if (places.size === 8) break;
                }
                page.found.reason = [page.found.reason, ...places].filter(Boolean).join('; ');
              }
              return page; })()""",
        ) { answer.complete(it) }
        val page = withTimeoutOrNull(ANSWER_MS) { answer.await() } ?: return null
        return runCatching { readingOf(JSONObject(page)) }.getOrNull()
    }

    /** Opens the page out of sight and reads it until the answer is certain. */
    suspend fun check(offer: Offer): CheckResult {
        if (!allowed(offer.url)) return CheckResult(Status.Refused)
        val started = SystemClock.elapsedRealtime()
        var crashed = false
        val view = shopWebView(context) { crashed = true }
        view.webChromeClient = NoDialogs
        // Shops leave things out on a page without a size.
        val screen = context.resources.displayMetrics
        val exactly = { size: Int -> View.MeasureSpec.makeMeasureSpec(size, View.MeasureSpec.EXACTLY) }
        view.measure(exactly(screen.widthPixels), exactly(screen.heightPixels))
        view.layout(0, 0, screen.widthPixels, screen.heightPixels)
        val visit = PageVisit(offer)
        try {
            view.loadUrl(offer.url)
            do {
                delay(WAIT_MS)
                if (crashed) return CheckResult(Status.Unreachable, reason = "crashed")
            } while (!visit.look(readNow(view, offer)) && SystemClock.elapsedRealtime() - started < PAGE_MS)
            return visit.result.copy(millis = SystemClock.elapsedRealtime() - started)
        } finally {
            view.destroy()
        }
    }

    private fun readingOf(page: JSONObject): Reading {
        val found = page.getJSONObject("found")
        return Reading(
            url = page.getString("url"),
            state = page.getString("state"),
            httpCode = page.getInt("code"),
            title = page.getString("title"),
            found =
                resultOf(
                    status = found.getString("status"),
                    reason = found.text("reason").orEmpty(),
                    price = found.optDouble("price").takeUnless(Double::isNaN),
                    currency = found.text("currency"),
                    sizeSeen = found.optBoolean("sizeSeen"),
                    sizeListed = found.optBoolean("sizeListed"),
                    sizeUnknown = found.optBoolean("sizeUnknown"),
                ),
        )
    }

    private companion object {
        const val PAGE_MS = 30_000L
        const val WAIT_MS = 1_500L
        const val ANSWER_MS = 8_000L
    }
}

/** optString turns null into the word "null". */
internal fun JSONObject.text(name: String): String? = if (isNull(name)) null else getString(name)
