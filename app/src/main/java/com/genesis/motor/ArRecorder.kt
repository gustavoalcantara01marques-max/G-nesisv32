package com.genesis.motor

import android.content.ContentValues
import android.content.Context
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.os.Environment
import android.provider.MediaStore
import java.io.File

/**
 * v11: grava a realidade aumentada com a câmera (o holograma em cima da mesa de verdade) em MP4 (H.264, sem áudio).
 * Usado pela tela de RA na linha do OpenGL: begin() → para cada quadro: makeCurrent(), desenhar de novo, swap(ts)
 * → finish(). O encoder recebe os quadros por uma superfície EGL do mesmo contexto da tela.
 */
class ArRecorder(private val ctx: Context, width: Int, height: Int, private val log: (String) -> Unit) {
    val w = (width / 16) * 16
    val h = (height / 16) * 16
    private val file = File(ctx.cacheDir, "genesis_ra.mp4")
    private val codec: MediaCodec
    private val muxer: MediaMuxer
    private var track = -1
    private var started = false
    private val info = MediaCodec.BufferInfo()
    private val display = EGL14.eglGetCurrentDisplay()
    private val context = EGL14.eglGetCurrentContext()
    private val screenDraw = EGL14.eglGetCurrentSurface(EGL14.EGL_DRAW)
    private val screenRead = EGL14.eglGetCurrentSurface(EGL14.EGL_READ)
    private val surface: EGLSurface
    private var firstTs = -1L
    var frames = 0
        private set

    init {
        require(w >= 160 && h >= 160) { "tela pequena demais para gravar" }
        val fmt = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, (w * h * 30 * 0.12).toInt().coerceIn(2_000_000, 16_000_000))
            setInteger(MediaFormat.KEY_FRAME_RATE, 30)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
        }
        codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        codec.configure(fmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        val input = codec.createInputSurface()
        codec.start()
        muxer = MediaMuxer(file.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        val cfg = config()
        surface = EGL14.eglCreateWindowSurface(display, cfg, input, intArrayOf(EGL14.EGL_NONE), 0)
        if (surface == EGL14.EGL_NO_SURFACE) {
            codec.release(); muxer.release()
            throw IllegalStateException("o celular não deixou gravar a tela de RA (EGL 0x" + Integer.toHexString(EGL14.eglGetError()) + ")")
        }
    }

    /** Configuração gravável compatível com o contexto da tela (RGBA 8888, ES 3). */
    private fun config(): EGLConfig {
        val attrs = intArrayOf(
            EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
            EGL14.EGL_DEPTH_SIZE, 16, EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR,
            0x3142 /* EGL_RECORDABLE_ANDROID */, 1, EGL14.EGL_NONE)
        val out = arrayOfNulls<EGLConfig>(1)
        val n = IntArray(1)
        if (EGL14.eglChooseConfig(display, attrs, 0, out, 0, 1, n, 0) && n[0] > 0 && out[0] != null) return out[0]!!
        // sem configuração “gravável”: usa a mesma da tela
        val id = IntArray(1)
        EGL14.eglQueryContext(display, context, EGL14.EGL_CONFIG_ID, id, 0)
        val byId = intArrayOf(EGL14.EGL_CONFIG_ID, id[0], EGL14.EGL_NONE)
        if (EGL14.eglChooseConfig(display, byId, 0, out, 0, 1, n, 0) && n[0] > 0 && out[0] != null) return out[0]!!
        throw IllegalStateException("nenhuma configuração EGL para gravar")
    }

    /** Desenhar o próximo quadro no vídeo (depois chame swap). */
    fun makeCurrent(): Boolean = EGL14.eglMakeCurrent(display, surface, surface, context)

    /** Fecha o quadro do vídeo (ts = horário da câmera em ns) e volta a desenhar na tela. */
    fun swap(ts: Long) {
        if (firstTs < 0) firstTs = ts
        EGLExt.eglPresentationTimeANDROID(display, surface, ts - firstTs)
        EGL14.eglSwapBuffers(display, surface)
        EGL14.eglMakeCurrent(display, screenDraw, screenRead, context)
        frames++
        drain(false)
    }

    private fun drain(end: Boolean) {
        if (end) codec.signalEndOfInputStream()
        var idle = 0
        while (true) {
            val i = codec.dequeueOutputBuffer(info, if (end) 10_000 else 0)
            if (i == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!end || ++idle > 200) break
                continue
            }
            if (i == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                track = muxer.addTrack(codec.outputFormat)
                muxer.start()
                started = true
                continue
            }
            if (i < 0) continue
            val buf = codec.getOutputBuffer(i)
            if (buf != null && info.size > 0 && started && (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                buf.position(info.offset)
                buf.limit(info.offset + info.size)
                muxer.writeSampleData(track, buf, info)
            }
            codec.releaseOutputBuffer(i, false)
            if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break
        }
    }

    /** Termina (linha do OpenGL) e devolve o arquivo; salvar em Filmes/Genesis com save(). */
    fun finish(): File? {
        try {
            drain(true)
        } catch (t: Throwable) {
            log("ERRO ao fechar o vídeo da RA: ${t.message}")
        }
        try { codec.stop() } catch (_: Throwable) { }
        codec.release()
        try { if (started) muxer.stop() } catch (t: Throwable) { log("ERRO ao fechar o MP4: ${t.message}") }
        muxer.release()
        EGL14.eglDestroySurface(display, surface)
        EGL14.eglMakeCurrent(display, screenDraw, screenRead, context)
        return if (started && frames > 0 && file.length() > 0) file else null
    }

    /** Copia para Filmes/Genesis (fora da linha do OpenGL). Devolve o nome. */
    fun save(f: File): String {
        val name = "genesis_ra_${System.currentTimeMillis()}.mp4"
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Genesis")
        }
        val r = ctx.contentResolver
        val uri = r.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: error("não foi possível criar o vídeo")
        r.openOutputStream(uri)!!.use { out -> f.inputStream().use { it.copyTo(out) } }
        f.delete()
        return name
    }
}
