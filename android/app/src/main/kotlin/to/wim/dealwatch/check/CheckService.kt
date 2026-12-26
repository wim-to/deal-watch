package to.wim.dealwatch.check

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import to.wim.dealwatch.MainActivity
import to.wim.dealwatch.R

/** "Check now": keeps going when the screen is locked. */
class CheckService : Service() {
    private val scope = MainScope()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.check_running), NotificationManager.IMPORTANCE_LOW))
        startForeground(ID, notification(ResultStore.of(this).todo.size), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        val run = Checker.start(this, "now")
        scope.launch { Checker.left.collect { left -> if (left != null) manager.notify(ID, notification(left)) } }
        scope.launch {
            run.join()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_NOT_STICKY

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun notification(left: Int): Notification =
        Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_tag)
            .setContentTitle(getString(R.string.check_running))
            .setContentText(resources.getQuantityString(R.plurals.check_left, left, left))
            .setContentIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .build()

    private companion object {
        const val CHANNEL = "check"
        const val ID = 1
    }
}
