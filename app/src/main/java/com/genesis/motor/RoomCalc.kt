package com.genesis.motor

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * v32: ESCANEAR O CÔMODO. O ARCore acha as superfícies (chão, mesas, teto e paredes) enquanto você anda; aqui
 * (Kotlin puro, testado no computador) isso vira a sala: medidas do chão (retângulo de menor área que cobre tudo),
 * pé-direito, paredes (comprimento e altura) e móveis (superfícies horizontais acima do chão).
 * As medidas do ARCore costumam errar 1 a 3 cm por metro; o resultado é aproximado.
 */
object RoomCalc {
    /** Uma superfície vista: tipo 0 = horizontal para cima (chão, mesa), 1 = horizontal para baixo (teto), 2 = vertical (parede). */
    class Plane(val type: Int, val pts: FloatArray, val y: Float)

    class Rect(val cx: Float, val cz: Float, val len: Float, val wid: Float, val angle: Float) { val area get() = len * wid }

    /** Fecho convexo (x,z) — cadeia monótona. */
    fun hull(xz: List<FloatArray>): List<FloatArray> {
        val p = xz.distinctBy { (it[0] * 1000).toInt() to (it[1] * 1000).toInt() }.sortedWith(compareBy({ it[0] }, { it[1] }))
        if (p.size < 3) return p
        fun cross(o: FloatArray, a: FloatArray, b: FloatArray) = (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
        val lo = ArrayList<FloatArray>(); val up = ArrayList<FloatArray>()
        for (q in p) { while (lo.size >= 2 && cross(lo[lo.size - 2], lo[lo.size - 1], q) <= 0) lo.removeAt(lo.size - 1); lo.add(q) }
        for (q in p.reversed()) { while (up.size >= 2 && cross(up[up.size - 2], up[up.size - 1], q) <= 0) up.removeAt(up.size - 1); up.add(q) }
        lo.removeAt(lo.size - 1); up.removeAt(up.size - 1)
        return lo + up
    }

    /** Retângulo de menor área que contém os pontos (testa a direção de cada lado do fecho). */
    fun minRect(xz: List<FloatArray>): Rect? {
        val h = hull(xz)
        if (h.size < 3) return null
        var best: Rect? = null
        for (i in h.indices) {
            val a = h[i]; val b = h[(i + 1) % h.size]
            val ang = atan2(b[1] - a[1], b[0] - a[0])
            val c = cos(-ang); val s = sin(-ang)
            var x0 = Float.MAX_VALUE; var x1 = -Float.MAX_VALUE; var z0 = Float.MAX_VALUE; var z1 = -Float.MAX_VALUE
            for (q in h) {
                val x = q[0] * c - q[1] * s; val z = q[0] * s + q[1] * c
                x0 = min(x0, x); x1 = max(x1, x); z0 = min(z0, z); z1 = max(z1, z)
            }
            val area = (x1 - x0) * (z1 - z0)
            if (best == null || area < best.area - 1e-6f) {
                val mx = (x0 + x1) / 2; val mz = (z0 + z1) / 2
                val ci = cos(ang); val si = sin(ang)
                val len = max(x1 - x0, z1 - z0); val wid = min(x1 - x0, z1 - z0)
                best = Rect(mx * ci - mz * si, mx * si + mz * ci, len, wid, ang)
            }
        }
        return best
    }

    fun area(poly: List<FloatArray>): Float {
        var a = 0f
        for (i in poly.indices) { val p = poly[i]; val q = poly[(i + 1) % poly.size]; a += p[0] * q[1] - q[0] * p[1] }
        return abs(a) / 2f
    }

    private fun xz(p: Plane) = (0 until p.pts.size / 3).map { floatArrayOf(p.pts[it * 3], p.pts[it * 3 + 2]) }

    class Wall(val len: Float, val height: Float)
    class Furniture(val height: Float, val len: Float, val wid: Float, val kind: String)
    class Room(val ok: Boolean, val err: String = "", val len: Float = 0f, val wid: Float = 0f, val area: Float = 0f,
               val floorArea: Float = 0f, val ceiling: Float? = null, val walls: List<Wall> = emptyList(), val furniture: List<Furniture> = emptyList())

    fun analyze(planes: List<Plane>): Room {
        val horiz = planes.filter { it.type == 0 && it.pts.size >= 9 }
        if (horiz.isEmpty()) return Room(false, "não vi o chão")
        /* chão: a superfície horizontal mais baixa com área boa (as mais baixas com até 10 cm de diferença) */
        val byArea = horiz.map { it to area(hull(xz(it))) }
        val floorY = byArea.filter { it.second > 0.25f }.minOfOrNull { it.first.y } ?: horiz.minOf { it.y }
        val floors = horiz.filter { abs(it.y - floorY) < 0.10f }
        val walls = planes.filter { it.type == 2 && it.pts.size >= 6 }
        val ceil = planes.filter { it.type == 1 && it.y > floorY + 1.8f }.maxByOrNull { area(hull(xz(it))) }
        /* sala: o chão e os pés das paredes */
        val pts = ArrayList<FloatArray>()
        floors.forEach { pts.addAll(xz(it)) }
        walls.forEach { pts.addAll(xz(it)) }
        val r = minRect(pts) ?: return Room(false, "vi pouca coisa")
        val wl = ArrayList<Wall>()
        for (w in walls) {
            val p = xz(w)
            var len = 0f
            for (i in p.indices) for (j in i + 1 until p.size) len = max(len, hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]))
            var y0 = Float.MAX_VALUE; var y1 = -Float.MAX_VALUE
            for (i in 0 until w.pts.size / 3) { y0 = min(y0, w.pts[i * 3 + 1]); y1 = max(y1, w.pts[i * 3 + 1]) }
            if (len >= 0.3f) wl.add(Wall(len.r2(), (y1 - y0).r2()))
        }
        /* móveis: superfícies horizontais de 20 cm a 1,6 m acima do chão */
        val fl = ArrayList<Furniture>()
        for (h in horiz) {
            val dy = h.y - floorY
            if (dy < 0.2f || dy > 1.6f) continue
            val rr = minRect(xz(h)) ?: continue
            if (rr.len < 0.15f) continue
            fl.add(Furniture(dy.r2(), rr.len.r2(), rr.wid.r2(), when { dy < 0.55f -> "assento ou mesa de centro"; dy < 0.95f -> "mesa ou bancada"; else -> "balcão ou prateleira" }))
        }
        return Room(true, "", r.len.r2(), r.wid.r2(), r.area.r2(), floors.sumOf { area(hull(xz(it))).toDouble() }.toFloat().r2(),
            ceil?.let { (it.y - floorY).r2() }, wl, fl)
    }

    /**
     * "Cabe um sofá de 2 metros aqui?": cabe se alguma parede (ou o lado da sala) tem o comprimento + 10 cm de folga
     * e a largura da sala deixa passar a profundidade + 60 cm de circulação.
     */
    fun fits(room: Room, lenM: Float, depthM: Float): Pair<Boolean, String> {
        if (!room.ok || room.len <= 0f) return Pair(false, "não tenho a medida da sala")
        val along = max(room.len, room.walls.maxOfOrNull { it.len } ?: 0f)
        val okLen = along >= lenM + 0.10f
        val okDepth = room.wid >= depthM + 0.60f
        val br = java.util.Locale("pt", "BR")
        val why = when {
            okLen && okDepth -> String.format(br, "o lado maior tem %.2f m e sobra espaço para passar", along)
            !okLen -> String.format(br, "o maior lado que medi tem %.2f m", along)
            else -> String.format(br, "a sala tem %.2f m de largura e ficaria apertado para passar", room.wid)
        }
        return Pair(okLen && okDepth, why)
    }

    private fun Float.r2() = Math.round(this * 100) / 100f
}
