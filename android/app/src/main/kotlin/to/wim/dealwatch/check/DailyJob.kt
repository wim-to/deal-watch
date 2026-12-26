package to.wim.dealwatch.check

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.io.File
import java.time.Duration
import java.time.LocalTime
import java.time.ZonedDateTime

/** The first moment after [now] that the clock says [time]. */
fun nextTime(now: ZonedDateTime, time: LocalTime): ZonedDateTime = now.with(time).let { if (it.isAfter(now)) it else now.plusDays(1).with(time) }

/** The daily check, the way the real app would work. Android decides the exact moment. */
class DailyJob : JobService() {
    private val scope = MainScope()
    private var run: Job? = null

    override fun onStartJob(params: JobParameters): Boolean {
        // The first start of the day begins afresh. A job that Android interrupted goes on.
        if (Checker.left.value == null && fresh(this).delete()) ResultStore.of(this).clear()
        val current = Checker.start(this, "planned").also { run = it }
        scope.launch {
            current.join()
            val plan = PlanSettings(this@DailyJob).plan.first()
            jobFinished(params, false)
            // After jobFinished: planning a job stops the one that still runs.
            apply(this@DailyJob, plan)
        }
        return true
    }

    /** Android ends a job after some minutes. True asks for another turn. */
    override fun onStopJob(params: JobParameters): Boolean {
        scope.cancel()
        run?.cancel()
        return true
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val ID = 1

        private fun fresh(context: Context) = File(context.filesDir, "round-is-new")

        fun isPlanned(context: Context): Boolean = context.getSystemService(JobScheduler::class.java).getPendingJob(ID) != null

        /** Plans the next check, or cancels it. */
        fun apply(context: Context, plan: Plan) {
            val scheduler = context.getSystemService(JobScheduler::class.java)
            if (!plan.on) return scheduler.cancel(ID)
            fresh(context).createNewFile()
            val now = ZonedDateTime.now()
            scheduler.schedule(
                JobInfo.Builder(ID, ComponentName(context, DailyJob::class.java))
                    .setMinimumLatency(Duration.between(now, nextTime(now, plan.time)).toMillis())
                    .setRequiresCharging(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED)
                    .setBackoffCriteria(JobInfo.DEFAULT_INITIAL_BACKOFF_MILLIS, JobInfo.BACKOFF_POLICY_LINEAR)
                    .build(),
            )
        }
    }
}
