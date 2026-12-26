package to.wim.dealwatch.check

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.time.LocalTime

/** The daily check: whether it is on, and from which time. */
data class Plan(val on: Boolean = false, val time: LocalTime = LocalTime.of(2, 0))

private val Context.settings by preferencesDataStore(name = "backed_up_settings")

class PlanSettings(context: Context) {
    private val store = context.applicationContext.settings

    val plan: Flow<Plan> =
        store.data.map { saved ->
            val usual = Plan()
            Plan(saved[ON] ?: usual.on, saved[MINUTE]?.let { LocalTime.ofSecondOfDay(it * 60L) } ?: usual.time)
        }

    suspend fun save(plan: Plan) {
        store.edit {
            it[ON] = plan.on
            it[MINUTE] = plan.time.toSecondOfDay() / 60
        }
    }

    private companion object {
        val ON = booleanPreferencesKey("daily_check")
        val MINUTE = intPreferencesKey("daily_check_minute")
    }
}
