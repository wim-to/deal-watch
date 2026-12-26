package to.wim.dealwatch.ui.page

import android.webkit.WebView
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.launch
import to.wim.dealwatch.R
import to.wim.dealwatch.check.CheckResult
import to.wim.dealwatch.check.Offer
import to.wim.dealwatch.check.PageReader
import to.wim.dealwatch.check.ResultStore
import to.wim.dealwatch.check.Status
import to.wim.dealwatch.check.allowed
import to.wim.dealwatch.check.shopWebView
import to.wim.dealwatch.ui.home.resultText

/** Shows a shop's page, for example to answer a robot check by hand. Cookies are shared with the checks. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PageScreen(offer: Offer, store: ResultStore, onClose: () -> Unit) {
    val context = LocalContext.current
    val reader = remember { PageReader(context.applicationContext) }
    val messages = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var page by remember { mutableStateOf<WebView?>(null) }
    var read by remember { mutableStateOf<CheckResult?>(null) }

    read?.let { result ->
        val message = stringResource(R.string.page_read, resultText(result))
        LaunchedEffect(result) {
            messages.showSnackbar(message)
            read = null
        }
    }
    BackHandler { page?.takeIf { it.canGoBack() }?.goBack() ?: onClose() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(offer.shop) },
                navigationIcon = {
                    IconButton(onClick = onClose) { Icon(painterResource(R.drawable.ic_back), stringResource(R.string.back)) }
                },
                actions = {
                    TextButton(
                        enabled = page != null,
                        onClick = {
                            val view = page ?: return@TextButton
                            scope.launch {
                                val reading = reader.readNow(view, offer)
                                val found = reading?.found ?: CheckResult(Status.None)
                                val result = found.copy(httpCode = reading?.httpCode ?: 0, title = reading?.title.orEmpty(), screenOn = true, run = "by hand")
                                store.save(offer, result)
                                read = result
                            }
                        },
                    ) { Text(stringResource(R.string.read_page)) }
                },
            )
        },
        snackbarHost = { SnackbarHost(messages) },
    ) { innerPadding ->
        AndroidView(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            factory = {
                shopWebView(it, onCrash = onClose).also { view ->
                    page = view
                    if (allowed(offer.url)) view.loadUrl(offer.url)
                }
            },
            onRelease = {
                page = null
                it.destroy()
            },
        )
    }
}
