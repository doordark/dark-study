package expo.modules.darkstudyupdater

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.os.Build
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.UUID

internal const val DOWNLOADING = "downloading"
internal const val VERIFYING = "verifying"
internal const val READY = "downloaded"
internal const val RETRY = "available"

internal data class UpdateJob(
  val id: String,
  val release: String,
  val urls: List<String>,
  val size: Long,
  val sha256: String,
  val phase: String = DOWNLOADING,
  val message: String = "",
  val verifiedSize: Long = 0,
  val verifiedTime: Long = 0,
  val attempt: Int = 0
) {
  val pending: Boolean get() = phase == DOWNLOADING || phase == VERIFYING

  private fun folder(context: Context) = File(context.noBackupFilesDir, "app-update")
  fun partial(context: Context) = File(folder(context), "$id.part")
  fun apk(context: Context) = File(folder(context), "$id.apk")
  fun ensureFolder(context: Context) {
    val path = folder(context)
    if (!path.isDirectory && !path.mkdirs()) throw IOException("无法创建更新下载目录")
  }

  fun clean(context: Context) {
    partial(context).delete()
    apk(context).delete()
  }

  fun snapshot(context: Context): Map<String, Any?> {
    val stored = apk(context)
    return mapOf(
      "id" to id,
      "release" to release,
      "phase" to phase,
      "message" to message,
      "bytes" to (if (stored.isFile) stored.length() else partial(context).length()).toDouble(),
      "size" to size.toDouble()
    )
  }

  fun encode(): String = JSONObject()
    .put("id", id)
    .put("release", release)
    .put("urls", JSONArray(urls))
    .put("size", size)
    .put("sha256", sha256)
    .put("phase", phase)
    .put("message", message)
    .put("verifiedSize", verifiedSize)
    .put("verifiedTime", verifiedTime)
    .put("attempt", attempt)
    .toString()

  companion object {
    fun decode(raw: String): UpdateJob {
      val json = JSONObject(raw)
      val urls = json.getJSONArray("urls")
      return UpdateJob(
        json.getString("id"),
        json.getString("release"),
        List(urls.length()) { urls.getString(it) },
        json.getLong("size"),
        json.getString("sha256"),
        json.getString("phase"),
        json.optString("message"),
        json.optLong("verifiedSize"),
        json.optLong("verifiedTime"),
        json.optInt("attempt")
      )
    }
  }
}

internal object UpdateFiles {
  @Synchronized
  fun get(context: Context): UpdateJob? =
    runCatching { UpdateJob.decode(record(context).readFully().toString(Charsets.UTF_8)) }.getOrNull()

  @Synchronized
  fun begin(context: Context, release: String, urls: List<String>, size: Long, sha256: String): UpdateJob {
    val previous = get(context)
    if (previous?.pending == true) return previous
    val job = if (previous != null && previous.urls.first() == urls.first() &&
      previous.sha256 == sha256 && previous.size == size
    ) {
      if (previous.phase == READY) return previous
      previous.copy(release = release, urls = urls, phase = DOWNLOADING, message = "", attempt = previous.attempt + 1)
    } else {
      UpdateJob(UUID.randomUUID().toString(), release, urls, size, sha256)
    }
    save(context, job)
    if (previous != null && previous.id != job.id) previous.clean(context)
    return job
  }

  @Synchronized
  fun setPhase(context: Context, id: String, phase: String, message: String = ""): Boolean {
    val job = get(context)?.takeIf { it.id == id } ?: return false
    save(context, job.copy(phase = phase, message = message))
    return true
  }

  @Synchronized
  fun finish(context: Context, job: UpdateJob, partial: File) {
    if (get(context)?.id != job.id) return
    val apk = job.apk(context)
    if (partial != apk && !partial.renameTo(apk)) throw IOException("无法保存已校验的安装包")
    save(context, job.copy(phase = READY, verifiedSize = apk.length(), verifiedTime = apk.lastModified()))
  }

  @Synchronized
  fun remove(context: Context, id: String) {
    val job = get(context)?.takeIf { it.id == id } ?: return
    record(context).delete()
    UpdateDownloadService.cancel(job.id)
    job.clean(context)
  }

  fun prepareInstall(context: Context, id: String): String? {
    val job = get(context)?.takeIf { it.id == id && it.phase == READY } ?: return null
    val apk = job.apk(context)
    val sameFile = apk.isFile && apk.length() == job.verifiedSize &&
      job.verifiedTime != 0L && apk.lastModified() == job.verifiedTime
    if (!sameFile) {
      val valid = runCatching { verifyUpdateFile(apk, job.size, job.sha256) }.getOrDefault(false)
      if (!valid) {
        apk.delete()
        setPhase(context, id, RETRY, "安装包已失效，请重新下载")
        return null
      }
      finish(context, job, apk)
    }
    if (!matchesInstalledApp(context, apk)) {
      apk.delete()
      setPhase(context, id, RETRY, "安装包的应用标识、版本或签名与当前应用不符")
      return null
    }
    return UpdateFileProvider.uri(context, id).toString()
  }

  private fun record(context: Context) = AtomicFile(File(context.noBackupFilesDir, "dark-study-update.json"))

  private fun save(context: Context, job: UpdateJob) {
    val record = record(context)
    val output = record.startWrite()
    try {
      output.write(job.encode().toByteArray(Charsets.UTF_8))
      record.finishWrite(output)
    } catch (error: IOException) {
      record.failWrite(output)
      throw error
    }
  }
}

@Suppress("DEPRECATION")
private fun matchesInstalledApp(context: Context, apk: File): Boolean = runCatching {
  val flag = if (Build.VERSION.SDK_INT >= 28) {
    PackageManager.GET_SIGNING_CERTIFICATES or PackageManager.GET_SIGNATURES
  } else {
    PackageManager.GET_SIGNATURES
  }
  val manager = context.packageManager
  val archive = manager.getPackageArchiveInfo(apk.absolutePath, flag) ?: return false
  if (archive.packageName != context.packageName) return false
  val installed = manager.getPackageInfo(context.packageName, flag)
  val isNewer = if (Build.VERSION.SDK_INT >= 28) {
    archive.longVersionCode > installed.longVersionCode
  } else {
    archive.versionCode > installed.versionCode
  }
  if (!isNewer) return false

  fun signatures(info: PackageInfo): Set<Signature> =
    if (Build.VERSION.SDK_INT >= 28) {
      val signingInfo = info.signingInfo
      if (signingInfo != null) {
        signingInfo.apkContentsSigners.orEmpty().toSet()
      } else {
        info.signatures.orEmpty().toSet()
      }
    } else {
      info.signatures.orEmpty().toSet()
    }

  val signingCertificates = signatures(installed)
  signingCertificates.isNotEmpty() && signingCertificates == signatures(archive)
}.getOrDefault(false)
