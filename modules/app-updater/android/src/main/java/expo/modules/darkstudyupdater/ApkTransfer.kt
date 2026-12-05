package expo.modules.darkstudyupdater

import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.Closeable
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import java.util.concurrent.ExecutorCompletionService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

internal class ApkTransfer(
  private val client: OkHttpClient = updateHttpClient
) {
  private val lock = Any()
  private val calls = mutableSetOf<Call>()
  @Volatile private var stopped = false

  fun cancel() = synchronized(lock) {
    stopped = true
    calls.forEach { it.cancel() }
  }

  fun checkCancelled() {
    if (stopped) throw IOException("下载已取消")
  }

  fun download(urls: List<String>, file: File, size: Long, allowResume: Boolean): String? {
    if (size > MAX_APK_BYTES) throw IOException("安装包大小超过限制")
    if (file.length() > 0 && (!allowResume || file.length() > MAX_APK_BYTES || (size > 0 && file.length() > size))) {
      if (!file.delete()) throw IOException("无法清理不完整的安装包")
    }
    val remaining = urls.toMutableList()
    while (remaining.isNotEmpty() && (size <= 0 || file.length() != size)) {
      checkCancelled()
      val offset = file.length()
      // Prefer Range. A source ignoring Range may still be useful: skip the already saved
      // bytes of its full response and leave the partial file intact if that request fails.
      val route = race(remaining, offset, size, useRange = offset > 0)
        ?: (if (offset > 0) race(remaining, offset, size, useRange = false) else null)
        ?: throw IOException("下载线路无响应，请检查网络后继续下载")
      remaining.remove(route.url)
      try {
        route.use {
          if (offset + route.sample.size > MAX_APK_BYTES ||
            (route.total > 0 && offset + route.sample.size > route.total)
          ) {
            throw IOException("下载内容超过安装包大小")
          }
          FileOutputStream(file, offset > 0).use { output ->
            output.write(route.sample)
            var written = offset + route.sample.size
            val buffer = ByteArray(IO_BUFFER_BYTES)
            while (true) {
              checkCancelled()
              val read = route.input.read(buffer)
              if (read < 0) break
              if (written + read > MAX_APK_BYTES || (route.total > 0 && written + read > route.total)) {
                throw IOException("下载内容超过安装包大小")
              }
              output.write(buffer, 0, read)
              written += read
            }
          }
          if (route.total > 0 && file.length() != route.total) {
            throw IOException("安装包下载未完成")
          }
          return route.url
        }
      } catch (_: IOException) {
        checkCancelled()
        if (!allowResume && !file.delete() && file.exists()) throw IOException("无法清理不完整的安装包")
      } finally {
        forget(route.call)
      }
    }
    checkCancelled()
    if (size <= 0 || file.length() != size) throw IOException("连接中断，请继续下载")
    return null
  }

  private fun race(urls: List<String>, offset: Long, size: Long, useRange: Boolean): Route? {
    val executor = ExecutorCompletionService<Route?>(routeExecutor)
    val batch = urls.map { url ->
      val builder = Request.Builder().url(url).header("Accept-Encoding", "identity")
      if (useRange) builder.header("Range", "bytes=$offset-")
      val call = client.newCall(builder.build())
      synchronized(lock) {
        checkCancelled()
        calls += call
      }
      url to call
    }
    var winner: Route? = null
    val futures = batch.map { (url, call) ->
      executor.submit {
        try {
          open(url, call, offset, size, useRange)
        } catch (_: IOException) {
          null
        }
      }
    }
    try {
      val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(if (useRange || offset == 0L) 12 else 45)
      repeat(batch.size) {
        checkCancelled()
        val remaining = deadline - System.nanoTime()
        if (remaining <= 0) return null
        val result = executor.poll(remaining, TimeUnit.NANOSECONDS) ?: return null
        winner = result.get()
        if (winner != null) return winner
      }
      return null
    } finally {
      batch.forEach { (_, call) ->
        if (call !== winner?.call) {
          call.cancel()
          forget(call)
        }
      }
      for (future in futures) {
        // Let cancelled probes finish so a Response racing the winner is always closed.
        routeExecutor.execute {
          runCatching { future.get()?.takeIf { it !== winner }?.close() }
        }
      }
    }
  }

  private fun open(url: String, call: Call, offset: Long, size: Long, useRange: Boolean): Route {
    val response = call.execute()
    try {
      val body = response.body ?: throw IOException("下载响应为空")
      val total = if (useRange) {
        val range = CONTENT_RANGE.matchEntire(response.header("Content-Range").orEmpty())
          ?: throw IOException("线路没有返回有效的续传范围")
        val start = range.groupValues[1].toLongOrNull()
        val end = range.groupValues[2].toLongOrNull()
        val length = range.groupValues[3].toLongOrNull() ?: throw IOException("续传范围无效")
        if (response.code != 206 || start != offset || offset >= length || end != length - 1 ||
          (body.contentLength() >= 0 && body.contentLength() != length - offset)
        ) throw IOException("续传范围错误")
        length
      } else {
        if (response.code != 200) throw IOException("下载失败（HTTP ${response.code}）")
        body.contentLength()
      }
      if (response.header("Content-Encoding")?.equals("identity", true) == false ||
        (size > 0 && total >= 0 && total != size)
      ) throw IOException("安装包响应不匹配")

      val expected = if (size > 0) size else total
      if (size > MAX_APK_BYTES || total > MAX_APK_BYTES || expected > MAX_APK_BYTES) {
        throw IOException("安装包大小超过限制")
      }
      val input = body.byteStream()
      if (!useRange) {
        if (!readPrefix(input, 4).contentEquals(ZIP_MAGIC)) throw IOException("下载地址未返回 APK")
        if (offset > 0) skipPrefix(input, offset - ZIP_MAGIC.size)
      }
      val remaining = if (expected > 0) expected - offset else SAMPLE_BYTES.toLong()
      if (remaining <= 0) throw IOException("安装包大小无效")
      val sampleSize = minOf(SAMPLE_BYTES.toLong(), remaining).toInt()
      val sample = if (offset == 0L) ZIP_MAGIC + readPrefix(input, sampleSize - ZIP_MAGIC.size)
        else readPrefix(input, sampleSize)
      if (sample.isEmpty() || (expected > 0 && sample.size != sampleSize)) throw IOException("安装包响应不完整")
      return Route(url, call, response, input, sample, expected)
    } catch (error: Exception) {
      response.close()
      throw error
    }
  }

  private fun skipPrefix(input: InputStream, count: Long) {
    val buffer = ByteArray(IO_BUFFER_BYTES)
    var remaining = count
    while (remaining > 0) {
      checkCancelled()
      val read = input.read(buffer, 0, minOf(remaining, buffer.size.toLong()).toInt())
      if (read < 0) throw IOException("线路返回的安装包不完整")
      remaining -= read
    }
  }

  private fun forget(call: Call) = synchronized(lock) { calls.remove(call) }

  private class Route(
    val url: String,
    val call: Call,
    private val response: Response,
    val input: InputStream,
    val sample: ByteArray,
    val total: Long
  ) : Closeable {
    override fun close() = response.close()
  }
}

internal const val MAX_APK_BYTES = 512L * 1024 * 1024
internal val ZIP_MAGIC = byteArrayOf(0x50, 0x4b, 0x03, 0x04)
private const val SAMPLE_BYTES = 128 * 1024
private const val IO_BUFFER_BYTES = 128 * 1024
private val CONTENT_RANGE = Regex("bytes (\\d+)-(\\d+)/(\\d+)")
private val routeExecutor = Executors.newCachedThreadPool()
private val updateHttpClient = OkHttpClient.Builder()
  .connectTimeout(5, TimeUnit.SECONDS)
  .readTimeout(8, TimeUnit.SECONDS)
  .followSslRedirects(false)
  .retryOnConnectionFailure(false)
  .build()

internal fun readPrefix(input: InputStream, size: Int): ByteArray {
  if (size < 0) throw IOException("安装包过小")
  val bytes = ByteArray(size)
  var filled = 0
  while (filled < bytes.size) {
    val read = input.read(bytes, filled, bytes.size - filled)
    if (read < 0) break
    filled += read
  }
  return if (filled == size) bytes else bytes.copyOf(filled)
}

internal fun verifyUpdateFile(
  file: File,
  size: Long,
  sha256: String,
  checkCancelled: () -> Unit = {}
): Boolean {
  if (!file.isFile || file.length() < ZIP_MAGIC.size || (size > 0 && file.length() != size)) return false
  return file.inputStream().use { input ->
    val header = readPrefix(input, ZIP_MAGIC.size)
    if (!header.contentEquals(ZIP_MAGIC)) return false
    if (sha256.isEmpty()) return true
    val digest = MessageDigest.getInstance("SHA-256")
    digest.update(header)
    val buffer = ByteArray(IO_BUFFER_BYTES)
    while (true) {
      checkCancelled()
      val read = input.read(buffer)
      if (read < 0) break
      digest.update(buffer, 0, read)
    }
    val hex = digest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
    hex == sha256
  }
}
