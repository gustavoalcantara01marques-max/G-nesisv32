package com.genesis.motor

/**
 * Leitor de JSON pequeno e sem dependências (Kotlin puro), para as respostas da Cloudflare e do Groq que
 * precisam ser conferidas campo a campo e testadas fora do Android. Objetos viram Map, listas viram List,
 * números viram Double. Erro de sintaxe → JsonError com a posição.
 */
class JsonError(msg: String) : Exception(msg)

object MiniJson {
    fun parse(text: String): Any? {
        val p = P(text)
        p.ws()
        val v = p.value()
        p.ws()
        if (p.i != text.length) throw JsonError("texto sobrando na posição ${p.i}")
        return v
    }

    /** Primeiro objeto {...} dentro de um texto (a IA às vezes escreve antes/depois, ou usa <think>). */
    fun firstObject(text: String): Map<String, Any?>? {
        val t = text.replace(Regex("(?s)<think>.*?</think>"), "")
        var start = t.indexOf('{')
        while (start >= 0) {
            var depth = 0
            var inStr = false
            var esc = false
            var i = start
            while (i < t.length) {
                val c = t[i]
                if (inStr) {
                    if (esc) esc = false else if (c == '\\') esc = true else if (c == '"') inStr = false
                } else when (c) {
                    '"' -> inStr = true
                    '{' -> depth++
                    '}' -> {
                        depth--
                        if (depth == 0) {
                            try {
                                @Suppress("UNCHECKED_CAST")
                                (parse(t.substring(start, i + 1)) as? Map<String, Any?>)?.let { return it }
                            } catch (_: JsonError) {
                            }
                            break
                        }
                    }
                }
                i++
            }
            start = t.indexOf('{', start + 1)
        }
        return null
    }

    /** Texto JSON de uma string (com aspas e escapes). */
    fun quote(s: String): String = buildString {
        append('"')
        for (c in s) when {
            c == '"' -> append("\\\"")
            c == '\\' -> append("\\\\")
            c == '\n' -> append("\\n")
            c == '\r' -> append("\\r")
            c == '\t' -> append("\\t")
            c < ' ' -> append(String.format("\\u%04x", c.code))
            else -> append(c)
        }
        append('"')
    }

    private class P(val s: String) {
        var i = 0
        fun ws() { while (i < s.length && s[i].isWhitespace()) i++ }
        fun value(): Any? {
            if (i >= s.length) throw JsonError("fim inesperado")
            return when (val c = s[i]) {
                '{' -> obj()
                '[' -> arr()
                '"' -> str()
                't' -> lit("true", true)
                'f' -> lit("false", false)
                'n' -> lit("null", null)
                else -> if (c == '-' || c.isDigit()) num() else throw JsonError("caractere '$c' inesperado na posição $i")
            }
        }
        fun lit(w: String, v: Any?): Any? {
            if (!s.startsWith(w, i)) throw JsonError("palavra inválida na posição $i")
            i += w.length
            return v
        }
        fun num(): Double {
            val a = i
            if (s[i] == '-') i++
            while (i < s.length && (s[i].isDigit() || s[i] in ".eE+-")) i++
            return s.substring(a, i).toDoubleOrNull() ?: throw JsonError("número inválido na posição $a")
        }
        fun str(): String {
            i++
            val b = StringBuilder()
            while (i < s.length) {
                val c = s[i++]
                when (c) {
                    '"' -> return b.toString()
                    '\\' -> {
                        if (i >= s.length) throw JsonError("escape incompleto")
                        when (val e = s[i++]) {
                            'n' -> b.append('\n'); 't' -> b.append('\t'); 'r' -> b.append('\r'); 'b' -> b.append('\b')
                            'f' -> b.append('\u000c'); '/' -> b.append('/'); '\\' -> b.append('\\'); '"' -> b.append('"')
                            'u' -> {
                                if (i + 4 > s.length) throw JsonError("escape \\u incompleto")
                                b.append(s.substring(i, i + 4).toInt(16).toChar()); i += 4
                            }
                            else -> throw JsonError("escape \\$e inválido")
                        }
                    }
                    else -> b.append(c)
                }
            }
            throw JsonError("texto sem fechar aspas")
        }
        fun arr(): List<Any?> {
            i++
            val out = ArrayList<Any?>()
            ws()
            if (i < s.length && s[i] == ']') { i++; return out }
            while (true) {
                ws(); out.add(value()); ws()
                if (i >= s.length) throw JsonError("lista sem fechar")
                if (s[i] == ',') { i++; continue }
                if (s[i] == ']') { i++; return out }
                throw JsonError("esperava , ou ] na posição $i")
            }
        }
        fun obj(): Map<String, Any?> {
            i++
            val out = LinkedHashMap<String, Any?>()
            ws()
            if (i < s.length && s[i] == '}') { i++; return out }
            while (true) {
                ws()
                if (i >= s.length || s[i] != '"') throw JsonError("esperava nome entre aspas na posição $i")
                val k = str(); ws()
                if (i >= s.length || s[i] != ':') throw JsonError("esperava : na posição $i")
                i++; ws()
                out[k] = value(); ws()
                if (i >= s.length) throw JsonError("objeto sem fechar")
                if (s[i] == ',') { i++; continue }
                if (s[i] == '}') { i++; return out }
                throw JsonError("esperava , ou } na posição $i")
            }
        }
    }
}
