package com.genesis.motor

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.sqrt

/**
 * v32: características do áudio para reconhecer a voz do dono (Kotlin puro, testado no computador).
 * Banco de filtros "fbank" no estilo do Kaldi, como o WeSpeaker espera: 16 kHz, janela de 25 ms (400 amostras),
 * passo de 10 ms, janela de Povey, pré-ênfase 0,97, tira o nível DC, FFT de 512, 80 filtros mel (20 Hz até 8 kHz),
 * log da energia; depois tira a média de cada filtro (CMN). As amostras ficam na escala de 16 bits (sem dividir por 32768).
 */
object Fbank {
    const val RATE = 16000
    const val BINS = 80
    private const val FRAME = 400
    private const val SHIFT = 160
    private const val NFFT = 512

    private val window = FloatArray(FRAME) { i -> Math.pow(0.5 - 0.5 * cos(2 * PI * i / (FRAME - 1)), 0.85).toFloat() }
    private val mel: Array<FloatArray> by lazy { melBank() }

    private fun melOf(f: Double) = 1127.0 * ln(1.0 + f / 700.0)

    private fun melBank(): Array<FloatArray> {
        val half = NFFT / 2
        val lo = melOf(20.0); val hi = melOf(RATE / 2.0)
        val step = (hi - lo) / (BINS + 1)
        return Array(BINS) { b ->
            val l = lo + b * step; val c = l + step; val r = c + step
            FloatArray(half + 1) { k ->
                val m = melOf(k * RATE.toDouble() / NFFT)
                when {
                    m <= l || m >= r -> 0f
                    m <= c -> ((m - l) / (c - l)).toFloat()
                    else -> ((r - m) / (r - c)).toFloat()
                }
            }
        }
    }

    /** Número de quadros para n amostras (bordas cortadas, como snip_edges do Kaldi). */
    fun frames(n: Int): Int = if (n < FRAME) 0 else 1 + (n - FRAME) / SHIFT

    /** Áudio PCM 16 bits → [quadros × 80] já com a média tirada (CMN). */
    @JvmStatic
    fun compute(pcm: ShortArray): Array<FloatArray> {
        val T = frames(pcm.size)
        val out = Array(T) { FloatArray(BINS) }
        val re = DoubleArray(NFFT); val im = DoubleArray(NFFT)
        val buf = DoubleArray(FRAME)
        for (t in 0 until T) {
            val off = t * SHIFT
            var mean = 0.0
            for (i in 0 until FRAME) { buf[i] = pcm[off + i].toDouble(); mean += buf[i] }
            mean /= FRAME
            for (i in 0 until FRAME) buf[i] -= mean
            for (i in FRAME - 1 downTo 1) buf[i] -= 0.97 * buf[i - 1]
            buf[0] -= 0.97 * buf[0]
            java.util.Arrays.fill(re, 0.0); java.util.Arrays.fill(im, 0.0)
            for (i in 0 until FRAME) re[i] = buf[i] * window[i]
            fft(re, im)
            val row = out[t]
            for (b in 0 until BINS) {
                val w = mel[b]
                var e = 0.0
                for (k in 0..NFFT / 2) if (w[k] != 0f) e += w[k] * (re[k] * re[k] + im[k] * im[k])
                row[b] = ln(max(e, 1.1920929e-7)).toFloat()
            }
        }
        if (T > 0) for (b in 0 until BINS) {
            var m = 0.0
            for (t in 0 until T) m += out[t][b]
            m /= T
            for (t in 0 until T) out[t][b] = (out[t][b] - m).toFloat()
        }
        return out
    }

    /** FFT de raiz 2 no lugar. */
    private fun fft(re: DoubleArray, im: DoubleArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while (j and bit != 0) { j = j xor bit; bit = bit shr 1 }
            j = j xor bit
            if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t }
        }
        var len = 2
        while (len <= n) {
            val ang = -2 * PI / len
            val wr = cos(ang); val wi = kotlin.math.sin(ang)
            var i = 0
            while (i < n) {
                var cr = 1.0; var ci = 0.0
                for (k in 0 until len / 2) {
                    val ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci
                    val ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr
                    re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai
                    re[i + k] += ar; im[i + k] += ai
                    val nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
                }
                i += len
            }
            len = len shl 1
        }
    }

    /** Só os trechos com voz (energia por janela de 30 ms acima de um limiar relativo). Devolve o áudio colado. */
    @JvmStatic
    fun voiced(pcm: ShortArray): ShortArray {
        val win = RATE * 30 / 1000
        val n = pcm.size / win
        if (n == 0) return ShortArray(0)
        val e = DoubleArray(n)
        for (w in 0 until n) { var s = 0.0; for (i in 0 until win) { val v = pcm[w * win + i].toDouble(); s += v * v }; e[w] = sqrt(s / win) }
        val sorted = e.sortedArray()
        val floor = sorted[(n * 0.15).toInt().coerceIn(0, n - 1)]
        val peak = sorted[(n * 0.95).toInt().coerceIn(0, n - 1)]
        val th = max(150.0, floor + 0.25 * (peak - floor))
        val out = ArrayList<Short>(pcm.size)
        for (w in 0 until n) if (e[w] >= th) for (i in 0 until win) out.add(pcm[w * win + i])
        return out.toShortArray()
    }

    @JvmStatic
    fun cosine(a: FloatArray, b: FloatArray): Float {
        var d = 0.0; var na = 0.0; var nb = 0.0
        for (i in a.indices) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
        return if (na == 0.0 || nb == 0.0) 0f else (d / sqrt(na * nb)).toFloat()
    }

    /** Média das amostras cadastradas (cada uma normalizada antes). */
    @JvmStatic
    fun meanOf(list: List<FloatArray>): FloatArray {
        if (list.isEmpty()) return FloatArray(0)
        val out = FloatArray(list[0].size)
        for (v in list) {
            var n = 0.0; for (x in v) n += x * x
            val s = if (n > 0) (1 / sqrt(n)).toFloat() else 0f
            for (i in out.indices) out[i] += v[i] * s
        }
        val k = list.size.toFloat(); for (i in out.indices) out[i] = out[i] / k
        return out
    }
}
