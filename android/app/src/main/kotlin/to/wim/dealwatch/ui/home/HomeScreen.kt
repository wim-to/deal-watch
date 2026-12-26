package to.wim.dealwatch.ui.home

import android.Manifest
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import to.wim.dealwatch.R
import to.wim.dealwatch.check.CheckResult
import to.wim.dealwatch.check.CheckService
import to.wim.dealwatch.check.Checker
import to.wim.dealwatch.check.NightJob
import to.wim.dealwatch.check.Offer
import to.wim.dealwatch.check.ResultStore
import to.wim.dealwatch.check.Status
import to.wim.dealwatch.ui.theme.TileDefaults
import to.wim.dealwatch.ui.theme.TileItem
import to.wim.dealwatch.ui.theme.tilePosition

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(store: ResultStore, onOpen: (Offer) -> Unit) {
    val context = LocalContext.current
    val results by store.results.collectAsState()
    val left by Checker.left.collectAsState()
    val messages = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val planned = stringResource(R.string.night_planned)
    val refused = stringResource(R.string.night_refused)

    // The check works without this permission too; there is just no progress to see.
    val askThenCheck = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { check(context, store) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.app_name)) },
                actions = {
                    TextButton(onClick = { share(context, store.report()) }, enabled = results.isNotEmpty()) {
                        Text(stringResource(R.string.share))
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(messages) },
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(innerPadding),
            contentPadding = PaddingValues(horizontal = TileDefaults.Margin, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(TileDefaults.Gap),
        ) {
            item(key = "summary") {
                Summary(store.offers.size, results.values, left, Modifier.padding(bottom = 16.dp)) {
                    if (left != null) {
                        OutlinedButton(onClick = Checker::stop) { Text(stringResource(R.string.stop)) }
                    } else {
                        Button(
                            enabled = store.offers.isNotEmpty(),
                            onClick = {
                                if (Build.VERSION.SDK_INT >= 33) askThenCheck.launch(Manifest.permission.POST_NOTIFICATIONS) else check(context, store)
                            },
                        ) { Text(stringResource(R.string.check_now)) }
                    }
                    OutlinedButton(
                        enabled = store.offers.isNotEmpty(),
                        onClick = {
                            val message = if (NightJob.schedule(context)) planned else refused
                            scope.launch { messages.showSnackbar(message) }
                        },
                    ) { Text(stringResource(R.string.check_tonight)) }
                }
            }
            itemsIndexed(store.offers, key = { _, offer -> offer.url }) { index, offer ->
                val outcome = results[offer.url]?.let { resultText(it) } ?: stringResource(R.string.not_checked)
                TileItem(
                    title = offer.shop,
                    summary = stringResource(R.string.now_and_before, outcome, offer.expected),
                    shape = TileDefaults.shape(tilePosition(index, store.offers.size)),
                    modifier = Modifier.clickable { onOpen(offer) },
                )
            }
        }
    }
}

@Composable
private fun Summary(total: Int, results: Collection<CheckResult>, left: Int?, modifier: Modifier, buttons: @Composable () -> Unit) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            text =
                if (total == 0) {
                    stringResource(R.string.no_links)
                } else {
                    stringResource(R.string.summary, results.count { it.isRead }, total, results.count { it.status == Status.Blocked })
                },
            style = MaterialTheme.typography.titleMedium,
        )
        if (left != null) {
            LinearProgressIndicator(progress = { if (total == 0) 0f else results.size / total.toFloat() }, modifier = Modifier.fillMaxWidth())
            Text(pluralStringResource(R.plurals.check_left, left, left), style = MaterialTheme.typography.bodyMedium)
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { buttons() }
    }
}

private fun check(context: Context, store: ResultStore) {
    // A finished round starts over; a stopped one goes on.
    if (store.todo.isEmpty()) store.clear()
    context.startForegroundService(Intent(context, CheckService::class.java))
}

private fun share(context: Context, report: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, report)
    context.startActivity(Intent.createChooser(send, null))
}
