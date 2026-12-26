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
import kotlinx.coroutines.launch
import java.io.File
import java.time.Duration
import java.time.LocalTime
import java.time.ZonedDateTime

/** The first moment after [now] that the clock says [time]. */
fun nextTime(now: ZonedDateTime, time: LocalTime): ZonedDateTime = now.with(time).let { if (it.isAfter(now)) it else now.plusDays(1).with(time) }

/** "Check tonight": the way the real app would work. Android decides the exact moment. */
class NightJob : JobService() {
    private val scope = MainScope()
    private var run: Job? = null

    override fun onStartJob(params: JobParameters): Boolean {
        // The first start of the night begins afresh. A job that Android interrupted goes on.
        if (Checker.left.value == null && fresh(this).delete()) ResultStore.of(this).clear()
        val current = Checker.start(this, "night").also { run = it }
        scope.launch {
            current.join()
            jobFinished(params, false)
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
        private val START: LocalTime = LocalTime.of(2, 0)

        private fun fresh(context: Context) = File(context.filesDir, "night-is-new")

        /** True when Android accepted the plan. */
        fun schedule(context: Context): Boolean {
            fresh(context).createNewFile()
            val now = ZonedDateTime.now()
            val job =
                JobInfo.Builder(1, ComponentName(context, NightJob::class.java))
                    .setMinimumLatency(Duration.between(now, nextTime(now, START)).toMillis())
                    .setRequiresCharging(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED)
                    .setBackoffCriteria(JobInfo.DEFAULT_INITIAL_BACKOFF_MILLIS, JobInfo.BACKOFF_POLICY_LINEAR)
                    .build()
            return context.getSystemService(JobScheduler::class.java).schedule(job) == JobScheduler.RESULT_SUCCESS
        }
    }
}
