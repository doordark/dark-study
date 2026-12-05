package expo.modules.darkstudyupdater

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

/** Lets the package installer open only the verified APK in the app's no-backup directory. */
class UpdateFileProvider : ContentProvider() {
  override fun onCreate() = true

  override fun getType(uri: Uri) = "application/vnd.android.package-archive"

  override fun query(
    uri: Uri,
    projection: Array<out String>?,
    selection: String?,
    selectionArgs: Array<out String>?,
    sortOrder: String?
  ): Cursor? {
    val apk = runCatching { verifiedFile(uri) }.getOrNull() ?: return null
    val columns = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
    return MatrixCursor(columns, 1).apply {
      addRow(columns.map {
        when (it) {
          OpenableColumns.DISPLAY_NAME -> "dark-study-update.apk"
          OpenableColumns.SIZE -> apk.length()
          else -> null
        }
      })
    }
  }

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
    if (mode != "r") throw FileNotFoundException()
    return ParcelFileDescriptor.open(verifiedFile(uri), ParcelFileDescriptor.MODE_READ_ONLY)
  }

  override fun insert(uri: Uri, values: ContentValues?): Uri? = throw UnsupportedOperationException()
  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int =
    throw UnsupportedOperationException()
  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int =
    throw UnsupportedOperationException()

  private fun verifiedFile(uri: Uri): File {
    val ctx = context ?: throw FileNotFoundException()
    val job = UpdateFiles.get(ctx)?.takeIf { it.phase == READY && uri.pathSegments == listOf(it.id) }
      ?: throw FileNotFoundException()
    return job.apk(ctx).takeIf {
      it.isFile && it.length() == job.verifiedSize && it.lastModified() == job.verifiedTime
    } ?: throw FileNotFoundException()
  }

  companion object {
    internal fun uri(context: Context, id: String) = Uri.Builder().scheme("content")
      .authority("${context.packageName}.DarkStudyUpdateFileProvider").appendPath(id).build()
  }
}
