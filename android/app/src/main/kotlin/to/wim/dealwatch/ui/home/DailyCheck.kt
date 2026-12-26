package to.wim.dealwatch.ui.home

import android.text.format.DateFormat
import androidx.compose.foundation.clickable
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDialog
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import to.wim.dealwatch.R
import to.wim.dealwatch.check.DailyJob
import to.wim.dealwatch.check.Plan
import to.wim.dealwatch.check.PlanSettings
import to.wim.dealwatch.ui.theme.TileDefaults
import to.wim.dealwatch.ui.theme.TileItem
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/** The switch and the time of the daily check. */
@Composable
fun DailyCheck(enabled: Boolean) {
    val context = LocalContext.current
    val settings = remember { PlanSettings(context) }
    val plan by settings.plan.collectAsState(Plan())
    val scope = rememberCoroutineScope()
    var choosing by rememberSaveable { mutableStateOf(false) }
    val save = { next: Plan ->
        scope.launch {
            settings.save(next)
            DailyJob.apply(context, next)
        }
        Unit
    }

    // Android forgets the job when the phone restarts.
    LaunchedEffect(Unit) {
        val saved = settings.plan.first()
        if (saved.on && !DailyJob.isPlanned(context)) DailyJob.apply(context, saved)
    }

    TileItem(
        title = stringResource(R.string.daily_check),
        summary = stringResource(R.string.daily_when, timeText(plan.time)),
        enabled = enabled,
        shape = TileDefaults.GroupShape,
        trailing = { Switch(checked = plan.on, enabled = enabled, onCheckedChange = { save(plan.copy(on = it)) }) },
        modifier = Modifier.clickable(enabled = enabled) { choosing = true },
    )
    if (choosing) {
        TimeDialog(plan.time, onDismiss = { choosing = false }) {
            choosing = false
            save(Plan(on = true, time = it))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TimeDialog(time: LocalTime, onDismiss: () -> Unit, onSave: (LocalTime) -> Unit) {
    val state = rememberTimePickerState(time.hour, time.minute, DateFormat.is24HourFormat(LocalContext.current))
    TimePickerDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.daily_check)) },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
        confirmButton = { TextButton(onClick = { onSave(LocalTime.of(state.hour, state.minute)) }) { Text(stringResource(R.string.save)) } },
    ) { TimePicker(state) }
}

/** The time as the phone writes it, such as "02:00" or "2:00 AM". */
@Composable
private fun timeText(time: LocalTime): String {
    val locale = LocalConfiguration.current.locales[0]
    val pattern = DateFormat.getBestDateTimePattern(locale, if (DateFormat.is24HourFormat(LocalContext.current)) "Hm" else "hm")
    return time.format(DateTimeFormatter.ofPattern(pattern, locale))
}
