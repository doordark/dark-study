package expo.modules.darkstudyupdater

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

class UpdaterModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext).applicationContext

  override fun definition() = ModuleDefinition {
    Name("DarkStudyUpdater")

    AsyncFunction("getState") {
      UpdateFiles.get(context)?.snapshot(context)
    }

    AsyncFunction("start") { release: String, urls: List<String>, size: Double, sha256: String ->
      val ctx = context
      require(urls.isNotEmpty() && urls.size <= 5 && urls.all {
        val url = it.toHttpUrlOrNull()
        url?.isHttps == true && url.username.isEmpty() && url.password.isEmpty()
      }) { "下载地址无效" }
      require(size >= 0 && size <= MAX_APK_BYTES.toDouble() && size.isFinite() && size % 1 == 0.0) { "安装包大小无效" }
      require(sha256.isEmpty() || sha256.matches(Regex("[0-9a-f]{64}"))) { "安装包校验信息无效" }
      val job = UpdateFiles.begin(ctx, release, urls, size.toLong(), sha256)
      if (job.pending) UpdateDownloadService.start(ctx, job)
      (UpdateFiles.get(ctx) ?: job).snapshot(ctx)
    }

    AsyncFunction("resume") {
      val ctx = context
      val job = UpdateFiles.get(ctx)?.takeIf { it.pending }
      if (job != null) UpdateDownloadService.start(ctx, job)
    }

    AsyncFunction("cancel") { id: String ->
      UpdateFiles.remove(context, id)
    }

    AsyncFunction("prepareInstall") { id: String ->
      UpdateFiles.prepareInstall(context, id)
    }
  }
}
