package expo.modules.darkstudyupdater

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import java.io.IOException
import java.util.concurrent.Executors

class UpdateDownloadService : Service() {
  private var lastStartId = 0
  private var ownRun: RunningUpdate? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    lastStartId = startId
    if (intent == null) {
      stopSelfResult(startId)
      return START_NOT_STICKY
    }
    val job = UpdateFiles.get(this)?.takeIf { it.pending }
    if (job == null) {
      stopSelfResult(startId)
      return START_NOT_STICKY
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(
          NOTIFICATION_ID,
          notification(),
          ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        )
      } else {
        startForeground(NOTIFICATION_ID, notification())
      }
    } catch (_: IllegalStateException) {
      runCatching { UpdateFiles.setPhase(this, job.id, RETRY, "无法启动后台下载，请返回前台重试") }
      stopSelfResult(startId)
      return START_NOT_STICKY
    } catch (_: SecurityException) {
      runCatching { UpdateFiles.setPhase(this, job.id, RETRY, "无法启动后台下载，请重试") }
      stopSelfResult(startId)
      return START_NOT_STICKY
    }
    if (ownRun?.matches(job) == true) return START_NOT_STICKY

    ownRun?.transfer?.cancel()
    val run = RunningUpdate(job.id, job.attempt, ApkTransfer())
    ownRun = run
    running = run
    val context = applicationContext
    worker.execute {
      try {
        runJob(context, job, run.transfer)
      } finally {
        mainExecutorCompat {
          if (ownRun === run) {
            ownRun = null
            if (running === run) running = null
            stopSelfResult(lastStartId)
          }
        }
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    ownRun?.let {
      it.transfer.cancel()
      if (running === it) running = null
    }
    ownRun = null
    super.onDestroy()
  }

  override fun onTimeout(startId: Int, fgsType: Int) {
    ownRun?.let { run ->
      run.transfer.cancel()
      runCatching { UpdateFiles.setPhase(this, run.id, RETRY, "后台下载已暂停，请继续下载") }
    }
    stopSelf()
  }

  private fun mainExecutorCompat(action: () -> Unit) {
    android.os.Handler(mainLooper).post { action() }
  }

  private fun notification(): Notification {
    val manager = getSystemService(NotificationManager::class.java)
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "应用更新", NotificationManager.IMPORTANCE_LOW))
      Notification.Builder(this, CHANNEL)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    packageManager.getLaunchIntentForPackage(packageName)?.let { launch ->
      builder.setContentIntent(PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE))
    }
    return builder
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle("Dark Study 更新")
      .setContentText("正在下载或校验安装包")
      .setOnlyAlertOnce(true)
      .setOngoing(true)
      .build()
  }

  private data class RunningUpdate(val id: String, val attempt: Int, val transfer: ApkTransfer) {
    fun matches(job: UpdateJob) = job.id == id && job.attempt == attempt
  }

  companion object {
    private const val CHANNEL = "dark_study_app_update"
    private const val NOTIFICATION_ID = 58122
    private val worker = Executors.newSingleThreadExecutor()
    @Volatile private var running: RunningUpdate? = null

    internal fun start(context: Context, job: UpdateJob) {
      if (running?.matches(job) == true) return
      val intent = Intent(context, UpdateDownloadService::class.java)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
        else context.startService(intent)
      } catch (_: IllegalStateException) {
        // Android may reject a start if the app moved to the background during the tap.
        // Leave the pending record for the next foreground resume.
      } catch (_: SecurityException) {
        UpdateFiles.setPhase(context, job.id, RETRY, "无法启动后台下载，请重试")
      }
    }

    internal fun cancel(id: String) {
      running?.takeIf { it.id == id }?.transfer?.cancel()
    }

    private fun runJob(context: Context, job: UpdateJob, transfer: ApkTransfer) {
      val powerManager = context.getSystemService(PowerManager::class.java)
      val wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "DarkStudy:AppUpdate")
      try {
        transfer.checkCancelled()
        val saved = UpdateFiles.get(context)
        if (saved == null || saved.id != job.id || saved.attempt != job.attempt) return
        wakeLock.acquire(15 * 60 * 1000L)
        job.ensureFolder(context)
        val apk = job.apk(context)
        val partial = if (apk.isFile) apk else job.partial(context)
        val candidates = job.urls
        val canResume = job.sha256.isNotEmpty()
        val route = if (partial != apk && (job.phase != VERIFYING || !partial.isFile)) {
          transfer.download(candidates, partial, job.size, allowResume = canResume)
        } else null
        transfer.checkCancelled()
        if (!UpdateFiles.setPhase(context, job.id, VERIFYING)) return
        if (verifyUpdateFile(partial, job.size, job.sha256, transfer::checkCancelled)) {
          UpdateFiles.finish(context, job, partial)
          return
        }

        // Discard corrupt bytes only. A stalled or offline connection keeps its partial file.
        partial.delete()
        val alternatives = candidates.filterNot { it == route }
        if (canResume && alternatives.isNotEmpty() && UpdateFiles.setPhase(context, job.id, DOWNLOADING)) {
          val clean = job.partial(context)
          transfer.download(alternatives, clean, job.size, allowResume = true)
          transfer.checkCancelled()
          if (!UpdateFiles.setPhase(context, job.id, VERIFYING)) return
          if (verifyUpdateFile(clean, job.size, job.sha256, transfer::checkCancelled)) {
            UpdateFiles.finish(context, job, clean)
            return
          }
          clean.delete()
        }
        throw IOException("安装包完整性校验失败，请重新下载")
      } catch (error: Exception) {
        try {
          transfer.checkCancelled()
          val message = if (error is IOException) error.message ?: "下载中断，请继续下载"
            else "更新任务中断，请继续下载"
          UpdateFiles.setPhase(context, job.id, RETRY, message)
        } catch (_: IOException) {
          // Stop leaves the persisted job intact; cancellation explicitly removes the job.
        }
      } finally {
        if (wakeLock.isHeld) wakeLock.release()
        if (UpdateFiles.get(context)?.id != job.id) job.clean(context)
      }
    }
  }
}
