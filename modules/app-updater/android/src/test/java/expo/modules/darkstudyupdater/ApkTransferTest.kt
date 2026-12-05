package expo.modules.darkstudyupdater

import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

class ApkTransferTest {
  private val apk = ByteArray(512 * 1024) { (it % 251).toByte() }.apply {
    ZIP_MAGIC.copyInto(this)
  }

  @Test
  fun selectsByPayloadInsteadOfFirstHeaders() = withServer({ request ->
    if (request.path == "/first-headers") apkResponse().setBodyDelay(700, TimeUnit.MILLISECONDS)
    else apkResponse().setHeadersDelay(100, TimeUnit.MILLISECONDS)
  }) { server, file ->
    val urls = listOf(server.url("/first-headers").toString(), server.url("/first-payload").toString())
    val route = ApkTransfer().download(urls, file, apk.size.toLong(), allowResume = true)
    assertEquals(urls[1], route)
    assertArrayEquals(apk, file.readBytes())
  }

  @Test
  fun switchesStalledConnectionUsingTheBytesAlreadyWritten() {
    val firstChunk = 256 * 1024
    val range = AtomicReference<String>()
    withServer({ request ->
      val header = request.getHeader("Range")
      when {
        request.path == "/stalls" -> apkResponse().throttleBody(firstChunk.toLong(), 3, TimeUnit.SECONDS)
        header == null -> apkResponse().setBodyDelay(500, TimeUnit.MILLISECONDS)
        else -> {
          range.set(header)
          apkResponse(firstChunk)
        }
      }
    }) { server, file ->
      val client = OkHttpClient.Builder().readTimeout(1_200, TimeUnit.MILLISECONDS).build()
      ApkTransfer(client).download(
        listOf(server.url("/stalls").toString(), server.url("/backup").toString()),
        file, apk.size.toLong(), allowResume = true
      )
      assertEquals("bytes=$firstChunk-", range.get())
      assertArrayEquals(apk, file.readBytes())
    }
  }

  @Test
  fun recoversAPartialFileAndRejectsAnIncorrectRange() {
    val prefix = 50_000
    val range = AtomicReference<String>()
    withServer({ request ->
      if (request.path == "/bad-range") apkResponse(prefix - 1)
      else {
        range.set(request.getHeader("Range"))
        apkResponse(prefix)
      }
    }) { server, file ->
      file.writeBytes(apk.copyOf(prefix))
      ApkTransfer().download(
        listOf(server.url("/bad-range").toString(), server.url("/good-range").toString()),
        file, apk.size.toLong(), allowResume = true
      )
      val sha256 = MessageDigest.getInstance("SHA-256").digest(apk).joinToString("") { "%02x".format(it) }
      assertEquals("bytes=$prefix-", range.get())
      assertTrue(verifyUpdateFile(file, apk.size.toLong(), sha256))
      assertFalse(verifyUpdateFile(file, apk.size.toLong(), "0".repeat(64)))
    }
  }

  @Test
  fun keepsPartialBytesWhenNoSourceResponds() = withServer({ MockResponse().setResponseCode(503) }) { server, file ->
    val existing = apk.copyOf(50_000)
    file.writeBytes(existing)
    try {
      ApkTransfer().download(listOf(server.url("/offline").toString()), file, apk.size.toLong(), allowResume = true)
      throw AssertionError("Expected download to report a connection failure")
    } catch (_: IOException) {
      assertArrayEquals(existing, file.readBytes())
    }
  }

  private fun apkResponse(offset: Int = 0): MockResponse {
    val response = MockResponse().setBody(Buffer().write(apk, offset, apk.size - offset))
    return if (offset == 0) response else response
      .setResponseCode(206)
      .addHeader("Content-Range", "bytes $offset-${apk.lastIndex}/${apk.size}")
  }

  private fun withServer(handler: (RecordedRequest) -> MockResponse, test: (MockWebServer, File) -> Unit) {
    val destination = File.createTempFile("dark-study-update", ".part")
    try {
      MockWebServer().use { server ->
        server.dispatcher = object : Dispatcher() {
          override fun dispatch(request: RecordedRequest) = handler(request)
        }
        server.start()
        test(server, destination)
      }
    } finally {
      destination.delete()
    }
  }
}
