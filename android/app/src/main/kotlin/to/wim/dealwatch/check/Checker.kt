package to.wim.dealwatch.check

import android.content.Context
import android.os.PowerManager
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.time.LocalTime
import java.time.temporal.ChronoUnit

/** Checks the links one by one. There is one run at a time, whoever started it. Used on the main thread. */
object Checker {
    private val scope = MainScope()
    private var job: Job? = null
    private val linksLeft = MutableStateFlow<Int?>(null)

    /** How many links the current run still has to do, or null when nothing runs. */
    val left: StateFlow<Int?> = linksLeft.asStateFlow()

    /** Goes on with the links that have no result yet, or joins the run that is already going. */
    fun start(context: Context, run: String): Job {
        val before = job
        if (before?.isActive == true) return before
        val app = context.applicationContext
        return scope.launch {
            before?.join()
            check(app, run)
        }.also { job = it }
    }

    fun stop() {
        job?.cancel()
    }

    private suspend fun check(app: Context, run: String) {
        val store = ResultStore.of(app)
        val power = app.getSystemService(PowerManager::class.java)
        val lock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dealwatch:check")
        lock.acquire(LONGEST_MS)
        try {
            val reader = PageReader(app)
            val todo = store.todo
            todo.forEachIndexed { index, offer ->
                linksLeft.value = todo.size - index
                val screenOn = power.isInteractive
                val result = reader.check(offer)
                val time = LocalTime.now().truncatedTo(ChronoUnit.MINUTES)
                store.save(offer, result.copy(screenOn = screenOn, run = "$run $time"))
                delay(PAUSE_MS)
            }
        } finally {
            linksLeft.value = null
            if (lock.isHeld) lock.release()
        }
    }

    private const val LONGEST_MS = 3 * 60 * 60_000L
    private const val PAUSE_MS = 1_000L
}
