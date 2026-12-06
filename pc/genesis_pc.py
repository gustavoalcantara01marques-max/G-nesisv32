#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Gênesis PC (v24) - ponte entre o Gênesis do celular e este computador, so na rede de casa.

O que faz: abrir programas e sites, musica e volume, bloquear, desligar/reiniciar (o celular pede o seu
"sim" por voz antes), digitar texto, area de transferencia, foto da tela, avisos na tela, receber e
mandar arquivos (pasta Downloads/Genesis) e um painel no navegador (http://localhost:8765) para conversar
com o Gênesis pelo teclado do PC.
v24: parear lendo um QR (no painel e nesta janela), copia da memoria do Gênesis com busca por sentido
(SQLite + sqlite-vec quando disponivel) e um servidor MCP para outras IAs usarem as mesmas acoes seguras
(Genesis-PC.exe --mcp, ou http://127.0.0.1:8765/mcp com a chave do painel). Pedidos sensiveis do MCP
(energia, digitar, copiar, ler a area de transferencia) so acontecem depois do "sim" por voz no celular.

Seguranca:
- so responde a enderecos da rede de casa (192.168.x.x, 10.x.x.x, 172.16-31.x.x) e ao proprio PC;
- o celular precisa parear uma vez com o codigo de 6 numeros que aparece nesta janela;
- so existe uma lista fechada de acoes; nada de comandos livres no terminal;
- o painel do navegador so abre no proprio PC e tem uma chave propria (sites nao conseguem usa-lo).

Roda com Python 3.8+ sem instalar nada (Windows, Linux ou macOS). No Windows tambem ha o Genesis-PC.exe.
"""
import base64, ctypes, difflib, glob, hashlib, ipaddress, json, os, platform, re, secrets, shutil, socket
import subprocess, sys, tempfile, threading, time, unicodedata, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

VERSION = "24.0"
PORT = int(os.environ.get("GENESIS_PC_PORT") or os.environ.get("Gênesis_PC_PORT", "8765"))
WIN = os.name == "nt"
MAC = sys.platform == "darwin"
LIN = not WIN and not MAC
HOME = os.path.expanduser("~")
CONF_PATH = os.path.join(HOME, ".auren_pc.json")
OUT = os.path.join(HOME, "Downloads", "Genesis")
MAX_UPLOAD = 200 * 1024 * 1024
NOWIN = 0x08000000 if WIN else 0  # CREATE_NO_WINDOW

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

LOCK = threading.RLock()
COND = threading.Condition(LOCK)
STATE = {"code": "", "fails": 0, "inbox": [], "replies": [], "seen": 0.0, "seen_name": "", "seq": 0, "confirms": {}, "console": False}
PANEL_KEY = secrets.token_urlsafe(18)


def log(msg):
    print(time.strftime("[%H:%M:%S] ") + str(msg), flush=True)


def norm(s):
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


# ---------------------------------------------------------------- configuracao (aparelhos pareados)
def conf_load():
    try:
        with open(CONF_PATH, "r", encoding="utf-8") as f:
            c = json.load(f)
            if isinstance(c, dict):
                c.setdefault("devices", [])
                c.setdefault("apps", {})
                return c
    except Exception:
        pass
    return {"devices": [], "apps": {}}


CONF = conf_load()


def conf_save():
    try:
        tmp = CONF_PATH + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(CONF, f, ensure_ascii=False, indent=1)
        os.replace(tmp, CONF_PATH)
    except Exception as e:
        log("Nao consegui salvar a configuracao: %s" % e)


def new_code():
    STATE["code"] = "%06d" % secrets.randbelow(1000000)
    STATE["fails"] = 0
    log("CODIGO PARA PAREAR: %s %s" % (STATE["code"][:3], STATE["code"][3:]))
    if STATE.get("console"):
        show_pair_qr()


def token_hash(t):
    return hashlib.sha256(("auren-pc:" + str(t)).encode("utf-8")).hexdigest()


def token_ok(t):
    if not t:
        return None
    h = token_hash(t)
    for d in CONF["devices"]:
        if secrets.compare_digest(d.get("h", ""), h):
            return d
    return None


# ---------------------------------------------------------------- ajudantes do sistema
def run(args, inp=None, env=None, timeout=20, wait=True):
    e = dict(os.environ)
    if env:
        e.update(env)
    if not wait:
        subprocess.Popen(args, env=e, creationflags=NOWIN, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return ""
    r = subprocess.run(args, input=inp, env=e, capture_output=True, timeout=timeout, creationflags=NOWIN)
    return (r.stdout or b"").decode("utf-8", "replace")


def ps(script, env=None, timeout=30, wait=True):
    """PowerShell com o texto do usuario sempre em variaveis de ambiente (nunca dentro do script)."""
    head = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;$ProgressPreference='SilentlyContinue';\n"
    enc = base64.b64encode((head + script).encode("utf-16-le")).decode("ascii")
    return run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc], env=env, timeout=timeout, wait=wait)


def have(cmd):
    return shutil.which(cmd) is not None


def lan_ips():
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ips.append(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    return [ip for ip in ips if ip_private(ip) and not ip.startswith("127.")] or ["127.0.0.1"]


def ip_private(ip):
    try:
        a = ipaddress.ip_address(ip.split("%")[0])
        if a.version == 6 and a.ipv4_mapped:
            a = a.ipv4_mapped
        return a.is_private or a.is_loopback or a.is_link_local
    except Exception:
        return False


def ip_loop(ip):
    try:
        a = ipaddress.ip_address(ip.split("%")[0])
        if a.version == 6 and a.ipv4_mapped:
            a = a.ipv4_mapped
        return a.is_loopback
    except Exception:
        return False


def os_name():
    if WIN:
        try:
            b = sys.getwindowsversion().build
            return "Windows 11" if b >= 22000 else "Windows 10" if b >= 10240 else "Windows"
        except Exception:
            return "Windows"
    if MAC:
        return "macOS " + platform.mac_ver()[0]
    return "Linux"


# ---------------------------------------------------------------- estado do PC
def status():
    st = {"name": socket.gethostname(), "os": os_name(), "cpu": None, "ram": None, "bat": None, "plug": None, "up": None}
    try:
        if WIN:
            k = ctypes.windll.kernel32

            class FT(ctypes.Structure):
                _fields_ = [("lo", ctypes.c_uint32), ("hi", ctypes.c_uint32)]

            def times():
                i, kk, u = FT(), FT(), FT()
                k.GetSystemTimes(ctypes.byref(i), ctypes.byref(kk), ctypes.byref(u))
                v = lambda f: (f.hi << 32) | f.lo
                return v(i), v(kk), v(u)

            a = times()
            time.sleep(0.3)
            b = times()
            idle, tot = b[0] - a[0], (b[1] - a[1]) + (b[2] - a[2])
            st["cpu"] = round(100 * (tot - idle) / tot) if tot else None

            class MS(ctypes.Structure):
                _fields_ = [("len", ctypes.c_uint32), ("load", ctypes.c_uint32), ("tp", ctypes.c_uint64), ("ap", ctypes.c_uint64), ("tf", ctypes.c_uint64),
                            ("af", ctypes.c_uint64), ("tv", ctypes.c_uint64), ("av", ctypes.c_uint64), ("ae", ctypes.c_uint64)]
            m = MS()
            m.len = ctypes.sizeof(MS)
            if k.GlobalMemoryStatusEx(ctypes.byref(m)):
                st["ram"] = int(m.load)

            class PS(ctypes.Structure):
                _fields_ = [("ac", ctypes.c_ubyte), ("flag", ctypes.c_ubyte), ("pct", ctypes.c_ubyte), ("sys", ctypes.c_ubyte), ("lt", ctypes.c_uint32), ("ft", ctypes.c_uint32)]
            p = PS()
            if k.GetSystemPowerStatus(ctypes.byref(p)) and p.flag != 128 and p.pct != 255:
                st["bat"] = int(p.pct)
                st["plug"] = p.ac == 1
            k.GetTickCount64.restype = ctypes.c_uint64
            st["up"] = int(k.GetTickCount64() / 1000)
        elif LIN:
            def cpu():
                with open("/proc/stat") as f:
                    v = [int(x) for x in f.readline().split()[1:]]
                return v[3] + v[4], sum(v)
            a = cpu()
            time.sleep(0.3)
            b = cpu()
            d = b[1] - a[1]
            st["cpu"] = round(100 * (d - (b[0] - a[0])) / d) if d else None
            mem = {}
            with open("/proc/meminfo") as f:
                for line in f:
                    k2, v = line.split(":", 1)
                    mem[k2] = int(v.split()[0])
            if mem.get("MemTotal"):
                st["ram"] = round(100 * (1 - mem.get("MemAvailable", 0) / mem["MemTotal"]))
            for bdir in glob.glob("/sys/class/power_supply/BAT*"):
                try:
                    st["bat"] = int(open(bdir + "/capacity").read().strip())
                    st["plug"] = open(bdir + "/status").read().strip() in ("Charging", "Full")
                except Exception:
                    pass
            with open("/proc/uptime") as f:
                st["up"] = int(float(f.read().split()[0]))
        else:
            try:
                st["cpu"] = round(min(100, os.getloadavg()[0] * 100 / (os.cpu_count() or 1)))
            except Exception:
                pass
            out = run(["pmset", "-g", "batt"], timeout=5)
            m2 = re.search(r"(\d+)%", out)
            if m2:
                st["bat"] = int(m2.group(1))
                st["plug"] = "AC Power" in out
    except Exception as e:
        log("status: %s" % e)
    return st


# ---------------------------------------------------------------- programas instalados
APPS = {"list": [], "t": 0}
ALIASES_WIN = {
    "bloco de notas": ["notepad.exe"], "notepad": ["notepad.exe"], "calculadora": ["calc.exe"],
    "explorador": ["explorer.exe"], "explorador de arquivos": ["explorer.exe"], "arquivos": ["explorer.exe"], "pastas": ["explorer.exe"],
    "meus documentos": ["explorer.exe", os.path.join(HOME, "Documents")], "downloads": ["explorer.exe", os.path.join(HOME, "Downloads")],
    "pasta do genesis": ["explorer.exe", OUT], "pasta do gênesis": ["explorer.exe", OUT], "pasta do auren": ["explorer.exe", OUT], "gerenciador de tarefas": ["taskmgr.exe"], "paint": ["mspaint.exe"],
    "configuracoes": ["ms-settings:"], "ajustes": ["ms-settings:"], "terminal": ["wt.exe"], "prompt de comando": ["cmd.exe"],
}


def apps_scan():
    found = []
    try:
        if WIN:
            roots = [os.path.join(os.environ.get("APPDATA", ""), r"Microsoft\Windows\Start Menu\Programs"),
                     os.path.join(os.environ.get("PROGRAMDATA", r"C:\ProgramData"), r"Microsoft\Windows\Start Menu\Programs"),
                     os.path.join(HOME, "Desktop"), os.path.join(os.environ.get("PUBLIC", r"C:\Users\Public"), "Desktop")]
            for r in roots:
                for p in glob.glob(os.path.join(r, "**", "*"), recursive=True):
                    if p.lower().endswith((".lnk", ".url", ".appref-ms")):
                        n = os.path.splitext(os.path.basename(p))[0]
                        if re.search(r"uninstall|desinstal|readme|leia-me|help|ajuda", n, re.I):
                            continue
                        found.append({"n": n, "kind": "file", "p": p})
            try:
                out = ps("Get-StartApps | ForEach-Object { $_.Name + [char]9 + $_.AppID }", timeout=25)
                for line in out.splitlines():
                    if "\t" in line:
                        n, aid = line.split("\t", 1)
                        if n.strip() and aid.strip():
                            found.append({"n": n.strip(), "kind": "uwp", "p": aid.strip()})
            except Exception:
                pass
        elif MAC:
            for p in glob.glob("/Applications/*.app") + glob.glob(os.path.join(HOME, "Applications/*.app")) + glob.glob("/System/Applications/*.app"):
                found.append({"n": os.path.splitext(os.path.basename(p))[0], "kind": "mac", "p": p})
        else:
            for d in ["/usr/share/applications", os.path.join(HOME, ".local/share/applications"), "/var/lib/flatpak/exports/share/applications"]:
                for p in glob.glob(os.path.join(d, "*.desktop")):
                    name = None
                    try:
                        with open(p, encoding="utf-8", errors="replace") as f:
                            for line in f:
                                if line.startswith("NoDisplay=true"):
                                    name = None
                                    break
                                if name is None and line.startswith("Name="):
                                    name = line[5:].strip()
                    except Exception:
                        continue
                    if name:
                        found.append({"n": name, "kind": "desktop", "p": p})
    except Exception as e:
        log("lista de programas: %s" % e)
    seen, uniq = set(), []
    for a in found:
        k = norm(a["n"])
        if k and k not in seen:
            seen.add(k)
            uniq.append(a)
    APPS["list"], APPS["t"] = uniq, time.time()
    return uniq


def apps_get():
    if not APPS["list"] or time.time() - APPS["t"] > 600:
        apps_scan()
    return APPS["list"]


def app_find(q):
    nq = norm(q)
    if not nq:
        return None
    best, score = None, 0.0
    toks = nq.split()
    for a in apps_get() + [{"n": k, "kind": "custom", "p": v} for k, v in CONF.get("apps", {}).items()]:
        na = norm(a["n"])
        if na == nq:
            s = 100
        elif na.startswith(nq) or nq.startswith(na):
            s = 85 - abs(len(na) - len(nq)) * 0.5
        elif all(t in na.split() for t in toks):
            s = 72
        elif nq in na:
            s = 60
        else:
            s = difflib.SequenceMatcher(None, nq, na).ratio() * 55
        if a["kind"] == "custom":
            s += 5
        if s > score:
            best, score = a, s
    return best if score >= 45 else None


def open_app(name):
    nq = norm(name)
    if WIN and nq in ALIASES_WIN:
        args = ALIASES_WIN[nq]
        if args[0].endswith(":"):
            os.startfile(args[0])
        else:
            if args[0] == "explorer.exe" and len(args) > 1:
                os.makedirs(args[1], exist_ok=True)
            subprocess.Popen(args, creationflags=0)
        return name
    a = app_find(name)
    if not a:
        return None
    if a["kind"] in ("file", "custom"):
        if WIN:
            os.startfile(a["p"])
        elif MAC:
            subprocess.Popen(["open", a["p"]])
        else:
            subprocess.Popen(["xdg-open", a["p"]])
    elif a["kind"] == "uwp":
        subprocess.Popen(["explorer.exe", "shell:AppsFolder\\" + a["p"]])
    elif a["kind"] == "mac":
        subprocess.Popen(["open", a["p"]])
    elif a["kind"] == "desktop":
        did = os.path.basename(a["p"])[:-8]
        if have("gtk-launch"):
            subprocess.Popen(["gtk-launch", did], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif have("gio"):
            subprocess.Popen(["gio", "launch", a["p"]], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            return None
    return a["n"]


# ---------------------------------------------------------------- teclado, midia, tela
if WIN:
    from ctypes import wintypes

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]

    class MOUSEINPUT(ctypes.Structure):
        _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD), ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]

    class HARDWAREINPUT(ctypes.Structure):
        _fields_ = [("uMsg", wintypes.DWORD), ("wParamL", wintypes.WORD), ("wParamH", wintypes.WORD)]

    class _IU(ctypes.Union):
        _fields_ = [("ki", KEYBDINPUT), ("mi", MOUSEINPUT), ("hi", HARDWAREINPUT)]

    class INPUT(ctypes.Structure):
        _fields_ = [("type", wintypes.DWORD), ("u", _IU)]

    def _key(vk=0, scan=0, flags=0):
        i = INPUT()
        i.type = 1
        i.u.ki = KEYBDINPUT(vk, scan, flags, 0, 0)
        return i

    def win_type(text):
        seq = []
        for ch in text:
            if ch == "\n":
                seq += [_key(0x0D), _key(0x0D, 0, 2)]
                continue
            b = ch.encode("utf-16-le")
            for i in range(0, len(b), 2):
                u = int.from_bytes(b[i:i + 2], "little")
                seq += [_key(0, u, 4), _key(0, u, 4 | 2)]
        for i in range(0, len(seq), 200):
            part = seq[i:i + 200]
            arr = (INPUT * len(part))(*part)
            ctypes.windll.user32.SendInput(len(part), arr, ctypes.sizeof(INPUT))
            time.sleep(0.01)

    def win_vk(vk, times=1):
        for _ in range(max(1, times)):
            ctypes.windll.user32.keybd_event(vk, 0, 0, 0)
            ctypes.windll.user32.keybd_event(vk, 0, 2, 0)
            time.sleep(0.02)

MEDIA_VK = {"play": 0xB3, "next": 0xB0, "prev": 0xB1, "vol_up": 0xAF, "vol_down": 0xAE, "mute": 0xAD, "stop": 0xB2}


def media(k, n=1):
    n = max(1, min(25, int(n or 1)))
    if WIN:
        win_vk(MEDIA_VK[k], n)
        return True
    if MAC:
        if k in ("vol_up", "vol_down"):
            run(["osascript", "-e", "set volume output volume ((output volume of (get volume settings)) %s %d)" % ("+" if k == "vol_up" else "-", 6 * n)])
        elif k == "mute":
            run(["osascript", "-e", "set volume output muted not (output muted of (get volume settings))"])
        else:
            key = {"play": "16", "next": "17", "prev": "18", "stop": "16"}[k]
            run(["osascript", "-e", 'tell application "System Events" to key code %s' % key])
        return True
    if k in ("play", "next", "prev", "stop") and have("playerctl"):
        run(["playerctl", {"play": "play-pause", "next": "next", "prev": "previous", "stop": "stop"}[k]])
        return True
    if k in ("vol_up", "vol_down", "mute") and have("pactl"):
        if k == "mute":
            run(["pactl", "set-sink-mute", "@DEFAULT_SINK@", "toggle"])
        else:
            run(["pactl", "set-sink-volume", "@DEFAULT_SINK@", ("+" if k == "vol_up" else "-") + str(5 * n) + "%"])
        return True
    return False


def type_text(t):
    t = str(t)[:2000]
    if WIN:
        time.sleep(0.3)
        win_type(t)
        return True
    if MAC:
        run(["osascript", "-e", "on run argv\ntell application \"System Events\" to keystroke (item 1 of argv)\nend run", t])
        return True
    if have("xdotool"):
        run(["xdotool", "type", "--delay", "8", "--", t])
        return True
    if have("wtype"):
        run(["wtype", "--", t])
        return True
    return False


def clip_set(t):
    t = str(t)[:20000]
    if WIN:
        ps("Set-Clipboard -Value $env:AUREN_X", env={"AUREN_X": t})
        return True
    if MAC:
        run(["pbcopy"], inp=t.encode("utf-8"))
        return True
    for c in (["wl-copy"], ["xclip", "-selection", "clipboard"], ["xsel", "-b", "-i"]):
        if have(c[0]):
            run(c, inp=t.encode("utf-8"))
            return True
    return False


def clip_get():
    if WIN:
        return ps("Get-Clipboard -Raw").rstrip("\r\n")
    if MAC:
        return run(["pbpaste"])
    for c in (["wl-paste", "-n"], ["xclip", "-selection", "clipboard", "-o"], ["xsel", "-b", "-o"]):
        if have(c[0]):
            return run(c)
    return None


def screenshot(mx=1600):
    mx = max(320, min(3840, int(mx or 1600)))
    fd, out = tempfile.mkstemp(suffix=".jpg")
    os.close(fd)
    try:
        if WIN:
            ps("""Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type 'using System;using System.Runtime.InteropServices;public class AurenDpi{[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();}'
[AurenDpi]::SetProcessDPIAware()|Out-Null
$b=[System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height
$g=[System.Drawing.Graphics]::FromImage($bmp);$g.CopyFromScreen($b.Left,$b.Top,0,0,$bmp.Size)
$s=[Math]::Min(1.0,[double]$env:AUREN_MAX/[Math]::Max($b.Width,$b.Height));$w=[int]($b.Width*$s);$h=[int]($b.Height*$s)
$o=New-Object System.Drawing.Bitmap $w,$h;$g2=[System.Drawing.Graphics]::FromImage($o);$g2.InterpolationMode='HighQualityBicubic';$g2.DrawImage($bmp,0,0,$w,$h)
$enc=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|Where-Object{$_.MimeType -eq 'image/jpeg'}
$p=New-Object System.Drawing.Imaging.EncoderParameters 1
$p.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality),([long]74)
$o.Save($env:AUREN_OUT,$enc,$p)""", env={"AUREN_MAX": str(mx), "AUREN_OUT": out}, timeout=30)
        elif MAC:
            run(["screencapture", "-x", "-t", "jpg", out], timeout=20)
        else:
            png = out[:-4] + ".png"
            for c in (["grim", png], ["gnome-screenshot", "-f", png], ["scrot", "-o", png], ["import", "-window", "root", png]):
                if have(c[0]):
                    run(c, timeout=20)
                    if os.path.exists(png) and os.path.getsize(png) > 0:
                        with open(png, "rb") as f:
                            data = f.read()
                        os.remove(png)
                        return data, "image/png"
            return None, ""
        if os.path.exists(out) and os.path.getsize(out) > 0:
            with open(out, "rb") as f:
                return f.read(), "image/jpeg"
        return None, ""
    finally:
        try:
            os.remove(out)
        except Exception:
            pass


def notify(title, text):
    title, text = str(title or "Gênesis")[:80], str(text or "")[:400]
    log("AVISO: %s - %s" % (title, text))
    if WIN:
        ps("""Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$n=New-Object System.Windows.Forms.NotifyIcon;$n.Icon=[System.Drawing.SystemIcons]::Information
$n.BalloonTipTitle=$env:AUREN_T;$n.BalloonTipText=$env:AUREN_X;$n.Visible=$true;$n.ShowBalloonTip(9000);Start-Sleep -Seconds 10;$n.Dispose()""",
           env={"AUREN_T": title, "AUREN_X": text}, wait=False)
        return True
    if MAC:
        run(["osascript", "-e", "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run", title, text], wait=False)
        return True
    if have("notify-send"):
        run(["notify-send", title, text], wait=False)
        return True
    return False


def power(k):
    if WIN:
        if k == "shutdown":
            run(["shutdown", "/s", "/t", "60", "/c", "Gênesis: o computador vai desligar em 1 minuto."], wait=False)
        elif k == "restart":
            run(["shutdown", "/r", "/t", "60", "/c", "Gênesis: o computador vai reiniciar em 1 minuto."], wait=False)
        elif k == "cancel":
            run(["shutdown", "/a"], wait=False)
        elif k == "sleep":
            run(["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"], wait=False)
        return True
    if MAC:
        cmd = {"shutdown": "shut down", "restart": "restart", "sleep": "sleep"}.get(k)
        if cmd:
            run(["osascript", "-e", 'tell application "System Events" to %s' % cmd], wait=False)
            return True
        return False
    if k == "shutdown":
        run(["shutdown", "-h", "+1"], wait=False)
    elif k == "restart":
        run(["shutdown", "-r", "+1"], wait=False)
    elif k == "cancel":
        run(["shutdown", "-c"], wait=False)
    elif k == "sleep":
        run(["systemctl", "suspend"], wait=False)
    return True


def lock():
    if WIN:
        return bool(ctypes.windll.user32.LockWorkStation())
    if MAC:
        run(["pmset", "displaysleepnow"])
        return True
    for c in (["loginctl", "lock-session"], ["xdg-screensaver", "lock"]):
        if have(c[0]):
            run(c)
            return True
    return False


def open_path(p):
    if WIN:
        os.startfile(p)
    elif MAC:
        subprocess.Popen(["open", p])
    else:
        subprocess.Popen(["xdg-open", p], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


# ---------------------------------------------------------------- arquivos (so a pasta Downloads/Genesis)
def safe_name(n):
    n = os.path.basename(str(n or "arquivo").replace("\\", "/"))
    n = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", n).strip(" .") or "arquivo"
    return n[:120]


def unique_path(name):
    os.makedirs(OUT, exist_ok=True)
    base, ext = os.path.splitext(name)
    p, i = os.path.join(OUT, name), 1
    while os.path.exists(p):
        p = os.path.join(OUT, "%s (%d)%s" % (base, i, ext))
        i += 1
    return p


def files_list():
    os.makedirs(OUT, exist_ok=True)
    L = []
    for p in glob.glob(os.path.join(OUT, "*")):
        if os.path.isfile(p):
            L.append({"name": os.path.basename(p), "size": os.path.getsize(p), "t": int(os.path.getmtime(p) * 1000)})
    return sorted(L, key=lambda x: -x["t"])[:60]


MIME = {".stl": "model/stl", ".3mf": "model/3mf", ".obj": "model/obj", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
        ".gif": "image/gif", ".pdf": "application/pdf", ".txt": "text/plain", ".zip": "application/zip", ".gcode": "text/x-gcode", ".mp4": "video/mp4", ".mp3": "audio/mpeg"}


# ---------------------------------------------------------------- acoes que o celular pode pedir
def act(b):
    a = str(b.get("a", ""))
    if a == "ping":
        return {"ok": True, "msg": "pong"}
    if a == "status":
        return dict(ok=True, **status())
    if a == "open_url":
        u = str(b.get("url", "")).strip()
        if not re.match(r"^https?://[^\s]+$", u, re.I):
            return {"ok": False, "msg": "endereço inválido"}
        webbrowser.open(u)
        return {"ok": True, "msg": u}
    if a == "open_app":
        name = str(b.get("name", ""))[:80]
        r = open_app(name)
        return {"ok": bool(r), "msg": r or "não encontrei esse programa"}
    if a == "list_apps":
        return {"ok": True, "apps": [x["n"] for x in apps_get()][:400]}
    if a == "media":
        k = str(b.get("k", ""))
        if k not in MEDIA_VK:
            return {"ok": False, "msg": "comando de mídia desconhecido"}
        return {"ok": media(k, b.get("n", 1)), "msg": k}
    if a == "lock":
        return {"ok": lock(), "msg": "bloqueado"}
    if a == "power":
        k = str(b.get("k", ""))
        if k not in ("shutdown", "restart", "sleep", "cancel"):
            return {"ok": False, "msg": "ação inválida"}
        log("ENERGIA: %s (pedido do celular, confirmado por voz lá)" % k)
        return {"ok": power(k), "msg": k}
    if a == "type":
        return {"ok": type_text(b.get("text", "")), "msg": "digitado"}
    if a == "clip_set":
        return {"ok": clip_set(b.get("text", "")), "msg": "copiado"}
    if a == "clip_get":
        t = clip_get()
        return {"ok": t is not None, "text": (t or "")[:4000]}
    if a == "screenshot":
        data, mime = screenshot(b.get("max", 1600))
        if not data:
            return {"ok": False, "msg": "não consegui capturar a tela"}
        return {"ok": True, "mime": mime, "b64": base64.b64encode(data).decode("ascii")}
    if a == "notify":
        return {"ok": notify(b.get("title", "Gênesis"), b.get("text", "")), "msg": "avisado"}
    if a == "open_folder":
        os.makedirs(OUT, exist_ok=True)
        open_path(OUT)
        return {"ok": True, "msg": OUT}
    if a == "unpair":
        return {"ok": True}
    if a == "mem_sync":
        n, total = mem_sync(b.get("items") or [], b.get("del") or [], bool(b.get("wipe")))
        return {"ok": True, "n": n, "total": total, "vec": MEMDB["vec"]}
    if a == "mem_search":
        return {"ok": True, "items": mem_search(b.get("q", ""), b.get("k", 6))}
    return {"ok": False, "msg": "ação desconhecida"}



# ---------------------------------------------------------------- v24: QR para parear em um toque (gerador proprio, sem bibliotecas)
QR_EC_M = {1: (10, [(1, 16)]), 2: (16, [(1, 28)]), 3: (26, [(1, 44)]), 4: (18, [(2, 32)]), 5: (24, [(2, 43)]), 6: (16, [(4, 27)]),
           7: (18, [(4, 31)]), 8: (22, [(2, 38), (2, 39)]), 9: (22, [(3, 36), (2, 37)]), 10: (26, [(4, 43), (1, 44)])}
QR_ALIGN = {1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]}


def _gf_mul(x, y):
    z = 0
    for i in range(7, -1, -1):
        z = (z << 1) ^ ((z >> 7) * 0x11D)
        z ^= ((y >> i) & 1) * x
    return z & 0xFF


def _rs_divisor(degree):
    r = [0] * (degree - 1) + [1]
    root = 1
    for _ in range(degree):
        for j in range(degree):
            r[j] = _gf_mul(r[j], root)
            if j + 1 < degree:
                r[j] ^= r[j + 1]
        root = _gf_mul(root, 0x02)
    return r


def _rs_remainder(data, div):
    r = [0] * len(div)
    for b in data:
        f = b ^ r.pop(0)
        r.append(0)
        for i, c in enumerate(div):
            r[i] ^= _gf_mul(c, f)
    return r


def qr_matrix(text, force_mask=None):
    """QR (modelo 2), modo byte, correcao M, versoes 1 a 10. Devolve lista de linhas (True = escuro)."""
    data = text.encode("utf-8")
    for ver in range(1, 11):
        ec, groups = QR_EC_M[ver]
        cap = sum(n * d for n, d in groups)
        cbits = 8 if ver < 10 else 16
        if 4 + cbits + len(data) * 8 <= cap * 8:
            break
    else:
        raise ValueError("texto grande demais para o QR")
    bits = []
    def put(v, n):
        for i in range(n - 1, -1, -1):
            bits.append((v >> i) & 1)
    put(4, 4)
    put(len(data), cbits)
    for b in data:
        put(b, 8)
    put(0, min(4, cap * 8 - len(bits)))
    while len(bits) % 8:
        bits.append(0)
    cw = [int("".join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits), 8)]
    pad = 0xEC
    while len(cw) < cap:
        cw.append(pad)
        pad ^= 0xEC ^ 0x11
    # blocos e correcao de erros, intercalados
    blocks, k = [], 0
    div = _rs_divisor(ec)
    for n, d in groups:
        for _ in range(n):
            blk = cw[k:k + d]
            k += d
            blocks.append((blk, _rs_remainder(blk, div)))
    final = []
    for i in range(max(len(b[0]) for b in blocks)):
        for b in blocks:
            if i < len(b[0]):
                final.append(b[0][i])
    for i in range(ec):
        for b in blocks:
            final.append(b[1][i])
    size = ver * 4 + 17
    M = [[False] * size for _ in range(size)]
    F = [[False] * size for _ in range(size)]
    def setf(x, y, dark):
        M[y][x] = dark
        F[y][x] = True
    for i in range(size):
        setf(6, i, i % 2 == 0)
        setf(i, 6, i % 2 == 0)
    for cx, cy in ((3, 3), (size - 4, 3), (3, size - 4)):
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                x, y = cx + dx, cy + dy
                if 0 <= x < size and 0 <= y < size:
                    d = max(abs(dx), abs(dy))
                    setf(x, y, d not in (2, 4))
    al = QR_ALIGN[ver]
    for i in al:
        for j in al:
            if (i == 6 and j == 6) or (i == 6 and j == al[-1]) or (i == al[-1] and j == 6):
                continue
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    setf(i + dx, j + dy, max(abs(dx), abs(dy)) != 1)
    def format_bits(mask):
        d = (0 << 3) | mask  # correcao M = 00
        r = d
        for _ in range(10):
            r = (r << 1) ^ ((r >> 9) * 0x537)
        return ((d << 10) | (r & 0x3FF)) ^ 0x5412
    def draw_format(mask):
        b = format_bits(mask)
        g = lambda i: (b >> i) & 1 == 1
        for i in range(6):
            setf(8, i, g(i))
        setf(8, 7, g(6))
        setf(8, 8, g(7))
        setf(7, 8, g(8))
        for i in range(9, 15):
            setf(14 - i, 8, g(i))
        for i in range(8):
            setf(size - 1 - i, 8, g(i))
        for i in range(8, 15):
            setf(8, size - 15 + i, g(i))
        setf(8, size - 8, True)
    draw_format(0)
    if ver >= 7:
        r = ver
        for _ in range(12):
            r = (r << 1) ^ ((r >> 11) * 0x1F25)
        vb = (ver << 12) | (r & 0xFFF)
        for i in range(18):
            bit = (vb >> i) & 1 == 1
            a, b2 = size - 11 + i % 3, i // 3
            setf(a, b2, bit)
            setf(b2, a, bit)
    # dados em zigue-zague
    i = 0
    right = size - 1
    while right >= 1:
        if right == 6:
            right = 5
        for vert in range(size):
            for j in range(2):
                x = right - j
                up = ((right + 1) & 2) == 0
                y = size - 1 - vert if up else vert
                if not F[y][x] and i < len(final) * 8:
                    M[y][x] = ((final[i >> 3] >> (7 - (i & 7))) & 1) == 1
                    i += 1
        right -= 2
    masks = [lambda x, y: (x + y) % 2 == 0, lambda x, y: y % 2 == 0, lambda x, y: x % 3 == 0, lambda x, y: (x + y) % 3 == 0,
             lambda x, y: (x // 3 + y // 2) % 2 == 0, lambda x, y: x * y % 2 + x * y % 3 == 0, lambda x, y: (x * y % 2 + x * y % 3) % 2 == 0,
             lambda x, y: ((x + y) % 2 + x * y % 3) % 2 == 0]
    def apply(m):
        f = masks[m]
        for y in range(size):
            for x in range(size):
                if not F[y][x] and f(x, y):
                    M[y][x] = not M[y][x]
    def penalty():
        p = 0
        lines = [row[:] for row in M] + [[M[y][x] for y in range(size)] for x in range(size)]
        pat = [True, False, True, True, True, False, True]
        for ln in lines:
            run, last = 0, None
            for v in ln:
                if v == last:
                    run += 1
                else:
                    if run >= 5:
                        p += 3 + run - 5
                    run, last = 1, v
            if run >= 5:
                p += 3 + run - 5
            for s in range(len(ln) - 6):
                if ln[s:s + 7] == pat:
                    before = ln[max(0, s - 4):s]
                    after = ln[s + 7:s + 11]
                    if (len(before) == 4 and not any(before)) or (len(after) == 4 and not any(after)):
                        p += 40
        for y in range(size - 1):
            for x in range(size - 1):
                if M[y][x] == M[y][x + 1] == M[y + 1][x] == M[y + 1][x + 1]:
                    p += 3
        dark = sum(sum(1 for v in row if v) for row in M)
        p += (abs(dark * 20 - size * size * 10) + size * size - 1) // (size * size) * 10
        return p
    best = None
    for m in (range(8) if force_mask is None else [force_mask]):
        apply(m)
        draw_format(m)
        sc = penalty()
        if best is None or sc < best[0]:
            best = (sc, m)
        apply(m)
    apply(best[1])
    draw_format(best[1])
    return M


def qr_svg(text, px=6):
    M = qr_matrix(text)
    n, q = len(M), 4
    s = (n + 2 * q) * px
    rects = "".join('<rect x="%d" y="%d" width="%d" height="%d"/>' % ((x + q) * px, (y + q) * px, px, px) for y in range(n) for x in range(n) if M[y][x])
    return '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" shape-rendering="crispEdges"><rect width="100%%" height="100%%" fill="#fff"/><g fill="#000">%s</g></svg>' % (s, s, s, s, rects)


def qr_console(text):
    """QR com meio-blocos (claro = branco), para a janela preta do console."""
    M = qr_matrix(text)
    n, q = len(M), 2
    L = lambda x, y: not (0 <= x < n and 0 <= y < n and M[y][x])
    out = []
    for y in range(-q, n + q, 2):
        row = ""
        for x in range(-q, n + q):
            a, b = L(x, y), L(x, y + 1)
            row += "█" if a and b else "▀" if a else "▄" if b else " "
        out.append("  " + row)
    return "\n".join(out)


def pair_payload():
    ips = [ip for ip in lan_ips() if not ip.startswith("127.")][:2]
    return "genesis-pc://pair?h=%s&p=%d&c=%s" % (",".join(ips) or "127.0.0.1", PORT, STATE["code"])


def show_pair_qr():
    try:
        print(qr_console(pair_payload()), flush=True)
        print("  No celular: \"Gênesis, conectar ao PC por QR\" (ou o botao Ler QR em Configuracoes > PC).", flush=True)
    except Exception as e:
        try:
            log("QR no console indisponível (%s): use o painel http://localhost:%d" % (e, PORT))
        except Exception:
            pass


# ---------------------------------------------------------------- v24: memoria com busca por sentido (SQLite + sqlite-vec)
DB_PATH = os.path.join(HOME, ".auren_pc.db")
EMB_D = 256
EMB_STOP = set("a o e de da do das dos em no na nos nas um uma uns umas para pra pro por com sem que se ao aos as os eu voce ele ela meu minha seu sua isso esse essa este esta aquele aquela mais muito muita tambem ja nao sim como quando onde qual quais tem ter foi ser sao era ou mas ate sobre entre depois antes auren senhor quero gosto gostaria fica ficar".split())
MEMDB = {"db": None, "vec": False, "lock": threading.Lock(), "err": ""}


def _emb_stem(w):
    if len(w) <= 3:
        return w
    for a, b in ((r"(coes|cao)$", "c"), (r"(mente)$", ""), (r"(oes|aes)$", "ao"), (r"(ais)$", "al"), (r"(eis)$", "el"), (r"(ns)$", "m"),
                 (r"([^s])s$", r"\1"), (r"(inho|inha)$", ""), (r"(ado|ada|ido|ida)$", "")):
        w = re.sub(a, b, w, count=1)
    return w


def _emb_tok(s):
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    T = [w for w in re.sub(r"[^a-z0-9]+", " ", s).split() if w and w not in EMB_STOP]
    return [w for w in (_emb_stem(w) for w in T) if len(w) > 1]


def _fnv(s):
    h = 2166136261
    for ch in s:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def embed(text, extra=""):
    v = [0.0] * EMB_D
    def add(f, w):
        h = _fnv(f)
        v[h % EMB_D] += (-1 if h & 0x80000000 else 1) * w
    def go(s, k):
        T = _emb_tok(s)
        for i, w in enumerate(T):
            add("w:" + w, 1 * k)
            if i:
                add("b:" + T[i - 1] + "_" + w, .6 * k)
            g = "#" + w + "#"
            for j in range(len(g) - 2):
                add("c:" + g[j:j + 3], .3 * k)
    go(text, 1)
    if extra:
        go(extra, .85)
    n = sum(x * x for x in v) ** .5 or 1.0
    return [x / n for x in v]


def _pack(v):
    import struct
    return struct.pack("<%df" % len(v), *v)


def _unpack(b):
    import struct
    return list(struct.unpack("<%df" % (len(b) // 4), b))


def mem_db():
    if MEMDB["db"] is not None:
        return MEMDB["db"]
    import sqlite3
    db = sqlite3.connect(DB_PATH, check_same_thread=False)
    db.execute("CREATE TABLE IF NOT EXISTS mem(id TEXT PRIMARY KEY, kind TEXT, text TEXT, c TEXT, t INTEGER, vec BLOB)")
    db.execute("CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)")
    try:
        import sqlite_vec  # opcional: busca vetorial dentro do SQLite
        db.enable_load_extension(True)
        sqlite_vec.load(db)
        db.enable_load_extension(False)
        db.execute("CREATE VIRTUAL TABLE IF NOT EXISTS vec_mem USING vec0(embedding float[%d])" % EMB_D)
        MEMDB["vec"] = True
    except Exception as e:
        MEMDB["vec"] = False
        MEMDB["err"] = str(e)[:120]
    db.commit()
    MEMDB["db"] = db
    return db


def mem_sync(items, dels, wipe):
    db = mem_db()
    with MEMDB["lock"]:
        if wipe:
            db.execute("DELETE FROM mem")
            if MEMDB["vec"]:
                db.execute("DELETE FROM vec_mem")
        for i in dels or []:
            r = db.execute("SELECT rowid FROM mem WHERE id=?", (str(i),)).fetchone()
            if r:
                db.execute("DELETE FROM mem WHERE rowid=?", (r[0],))
                if MEMDB["vec"]:
                    db.execute("DELETE FROM vec_mem WHERE rowid=?", (r[0],))
        n = 0
        for it in (items or [])[:2000]:
            mid, text = str(it.get("id", ""))[:40], str(it.get("text", ""))[:600]
            if not mid or not text:
                continue
            c = str(it.get("c", ""))[:300]
            v = embed(text, c)
            db.execute("INSERT INTO mem(id,kind,text,c,t,vec) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,text=excluded.text,c=excluded.c,t=excluded.t,vec=excluded.vec",
                       (mid, str(it.get("kind", "nota"))[:20], text, c, int(it.get("t", 0) or 0), _pack(v)))
            if MEMDB["vec"]:
                rid = db.execute("SELECT rowid FROM mem WHERE id=?", (mid,)).fetchone()[0]
                db.execute("DELETE FROM vec_mem WHERE rowid=?", (rid,))
                db.execute("INSERT INTO vec_mem(rowid, embedding) VALUES(?, ?)", (rid, _pack(v)))
            n += 1
        db.commit()
        total = db.execute("SELECT COUNT(*) FROM mem").fetchone()[0]
    return n, total


def mem_search(q, k=6):
    db = mem_db()
    qv = embed(q)
    k = max(1, min(20, int(k or 6)))
    with MEMDB["lock"]:
        res = []
        if MEMDB["vec"]:
            try:
                rows = db.execute("SELECT rowid, distance FROM vec_mem WHERE embedding MATCH ? AND k = ?", (_pack(qv), k * 2)).fetchall()
                for rid, d in rows:
                    m = db.execute("SELECT id,kind,text,c,t FROM mem WHERE rowid=?", (rid,)).fetchone()
                    if m:
                        res.append((1 - d * d / 2, m))
            except Exception as e:
                MEMDB["vec"] = False
                MEMDB["err"] = str(e)[:120]
                res = []
        if not MEMDB["vec"]:
            for m in db.execute("SELECT id,kind,text,c,t,vec FROM mem"):
                v = _unpack(m[5])
                res.append((sum(a * b for a, b in zip(qv, v)), m[:5]))
    res.sort(key=lambda x: -x[0])
    return [{"score": round(s, 3), "id": m[0], "tipo": m[1], "texto": m[2], "conceitos": m[3], "quando": time.strftime("%Y-%m-%d %H:%M", time.localtime((m[4] or 0) / 1000))}
            for s, m in res[:k] if s > .12]


def _mem_count():
    try:
        return mem_db().execute("SELECT COUNT(*) FROM mem").fetchone()[0]
    except Exception:
        return 0


# ---------------------------------------------------------------- v24: confirmacao por voz no celular (para pedidos do MCP)
def phone_online():
    return bool(STATE["seen"]) and time.time() - STATE["seen"] < 40


def confirm_phone(cat, desc, timeout=45):
    with COND:
        if not phone_online():
            return False, "O Gênesis do celular não está conectado agora. Ações sensíveis precisam do “sim” por voz nele."
        STATE["seq"] += 1
        cid = "c%d" % STATE["seq"]
        STATE["confirms"][cid] = None
        STATE["inbox"].append({"id": cid, "type": "confirm", "cat": cat, "desc": desc})
        COND.notify_all()
        end = time.time() + timeout
        while STATE["confirms"].get(cid) is None and time.time() < end:
            COND.wait(max(0.05, end - time.time()))
        r = STATE["confirms"].pop(cid, None)
    if r is True:
        return True, ""
    if r is False:
        return False, "Recusado no celular."
    return False, "Ninguém confirmou no celular em %d segundos." % timeout


def phone_ask(kind, text, timeout=90):
    with COND:
        if not phone_online():
            return None
        STATE["seq"] += 1
        qid = "m%d" % STATE["seq"]
        STATE["inbox"].append({"id": qid, "type": kind, "text": text})
        COND.notify_all()
        end = time.time() + timeout
        while time.time() < end:
            for r in STATE["replies"]:
                if r["id"] == qid:
                    return r["text"]
            COND.wait(max(0.05, end - time.time()))
    return ""


# ---------------------------------------------------------------- v24: servidor MCP (para outras IAs usarem as mesmas acoes seguras)
MCP_PROTOS = ["2025-06-18", "2025-03-26", "2024-11-05"]


def _t(text):
    return [{"type": "text", "text": str(text)}]


def _mcp_tools():
    S = lambda props, req=None: {"type": "object", "properties": props, "required": req or []}
    s = {"type": "string"}
    return [
        ("status_do_pc", "Estado deste PC (sistema, bateria, memória, celular conectado).", S({}), None, lambda a: _t(json.dumps(dict(status(), celular_conectado=phone_online()), ensure_ascii=False))),
        ("abrir_site", "Abre um endereço http/https no navegador do PC.", S({"url": s}, ["url"]), None, lambda a: _t(act({"a": "open_url", "url": a.get("url", "")})["msg"])),
        ("abrir_programa", "Abre um programa instalado pelo nome (ex.: Creality Print, Spotify).", S({"nome": s}, ["nome"]), None, lambda a: _t(act({"a": "open_app", "name": a.get("nome", "")})["msg"])),
        ("listar_programas", "Lista os programas que o Gênesis PC sabe abrir.", S({}), None, lambda a: _t(", ".join(act({"a": "list_apps"})["apps"][:300]))),
        ("midia", "Controla a música/vídeo do PC.", S({"acao": {"type": "string", "enum": sorted(MEDIA_VK)}, "vezes": {"type": "integer"}}, ["acao"]), None,
         lambda a: _t("ok" if act({"a": "media", "k": a.get("acao", ""), "n": a.get("vezes", 1)}).get("ok") else "falhou")),
        ("bloquear_tela", "Bloqueia a tela do PC.", S({}), None, lambda a: _t("bloqueado" if lock() else "falhou")),
        ("energia", "Desliga, reinicia (em 60 s), suspende ou cancela. Pede o “sim” por voz no celular.", S({"acao": {"type": "string", "enum": ["shutdown", "restart", "sleep", "cancel"]}}, ["acao"]),
         lambda a: None if a.get("acao") == "cancel" else ("pc-energia", {"shutdown": "Desligar o PC", "restart": "Reiniciar o PC", "sleep": "Suspender o PC"}.get(a.get("acao"), "Energia do PC")),
         lambda a: _t(act({"a": "power", "k": a.get("acao", "")})["msg"])),
        ("digitar", "Digita um texto no programa aberto. Pede o “sim” por voz no celular.", S({"texto": s}, ["texto"]), lambda a: ("pc-digitar", "Digitar no PC: “%s”" % str(a.get("texto", ""))[:80]),
         lambda a: _t("digitado" if type_text(a.get("texto", "")) else "falhou")),
        ("copiar", "Põe um texto na área de transferência. Pede o “sim” por voz no celular.", S({"texto": s}, ["texto"]), lambda a: ("pc-digitar", "Copiar no PC: “%s”" % str(a.get("texto", ""))[:80]),
         lambda a: _t("copiado" if clip_set(a.get("texto", "")) else "falhou")),
        ("ler_area_de_transferencia", "Lê o que está copiado. Pede o “sim” por voz no celular.", S({}), lambda a: ("pc-digitar", "Ler a área de transferência do PC"), lambda a: _t(clip_get() or "(vazia)")),
        ("captura_de_tela", "Foto da tela do PC.", S({"max": {"type": "integer"}}), None, lambda a: _shot(a)),
        ("aviso_na_tela", "Mostra um aviso na tela do PC.", S({"titulo": s, "texto": s}, ["texto"]), None, lambda a: _t("avisado" if notify(a.get("titulo", "Gênesis"), a.get("texto", "")) else "falhou")),
        ("listar_arquivos", "Arquivos da pasta Downloads/Genesis (troca com o celular).", S({}), None, lambda a: _t(json.dumps(files_list()[:50], ensure_ascii=False))),
        ("buscar_memoria", "Busca por sentido nas lembranças do Gênesis (cópia do celular).", S({"consulta": s, "k": {"type": "integer"}}, ["consulta"]), None,
         lambda a: _t(json.dumps(mem_search(a.get("consulta", ""), a.get("k", 6)), ensure_ascii=False) or "[]")),
        ("falar_no_celular", "O Gênesis fala este texto em voz alta no celular.", S({"texto": s}, ["texto"]), None, lambda a: _t(phone_ask("say", str(a.get("texto", ""))[:600], 20) or "O celular não está conectado.")),
        ("perguntar_ao_auren", "Faz um pedido ao Gênesis do celular (impressora, casa, agenda...) e devolve a resposta. Ações sensíveis lá continuam pedindo “sim” por voz.",
         S({"pergunta": s}, ["pergunta"]), None, lambda a: _t(phone_ask("ask", str(a.get("pergunta", ""))[:2000]) or "O celular não respondeu (está conectado ao Gênesis PC?)")),
    ]


def _shot(a):
    data, mime = screenshot(a.get("max", 1600) or 1600)
    if not data:
        return _t("não consegui capturar a tela")
    return [{"type": "image", "data": base64.b64encode(data).decode("ascii"), "mimeType": mime}]


def mcp_handle(msg):
    if not isinstance(msg, dict):
        return {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "pedido inválido"}}
    mid, m, p = msg.get("id"), msg.get("method", ""), msg.get("params") or {}
    if mid is None:
        return None  # notificacao
    ok = lambda r: {"jsonrpc": "2.0", "id": mid, "result": r}
    err = lambda c, t: {"jsonrpc": "2.0", "id": mid, "error": {"code": c, "message": t}}
    if m == "initialize":
        pv = p.get("protocolVersion") if p.get("protocolVersion") in MCP_PROTOS else MCP_PROTOS[0]
        return ok({"protocolVersion": pv, "capabilities": {"tools": {"listChanged": False}}, "serverInfo": {"name": "genesis-pc", "version": VERSION},
                   "instructions": "Ações num PC Windows/Linux/macOS pelo Gênesis PC. Ações sensíveis (energia, digitar, copiar, ler a área de transferência) só acontecem depois do “sim” por voz no Gênesis do celular."})
    if m == "ping":
        return ok({})
    if m == "tools/list":
        return ok({"tools": [{"name": n, "description": d, "inputSchema": s} for n, d, s, _, _ in _mcp_tools()]})
    if m == "tools/call":
        name, args = p.get("name", ""), p.get("arguments") or {}
        tool = next((t for t in _mcp_tools() if t[0] == name), None)
        if not tool:
            return err(-32602, "ferramenta desconhecida: %s" % name)
        try:
            gate = tool[3](args) if tool[3] else None
            if gate:
                log("MCP pede confirmação: %s" % gate[1])
                yes, why = confirm_phone(gate[0], gate[1])
                if not yes:
                    log("MCP: não confirmado (%s)" % why)
                    return ok({"content": _t("Não feito: " + why), "isError": True})
            log("MCP: %s" % name)
            return ok({"content": tool[4](args), "isError": False})
        except Exception as e:
            return ok({"content": _t("erro: %s" % str(e)[:200]), "isError": True})
    return err(-32601, "método desconhecido: %s" % m)


def mcp_key():
    if not CONF.get("mcp_key"):
        CONF["mcp_key"] = secrets.token_urlsafe(24)
        conf_save()
    return CONF["mcp_key"]


def mcp_stdio():
    """Modo MCP por stdio (para apps como o Claude Desktop): Genesis-PC.exe --mcp"""
    global log
    def log(msg):
        sys.stderr.write(time.strftime("[%H:%M:%S] ") + str(msg) + "\n")
        sys.stderr.flush()
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stdin.reconfigure(encoding="utf-8")
    except Exception:
        pass
    import urllib.request
    key, url = mcp_key(), "http://127.0.0.1:%d/mcp" % PORT
    remote = False
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/auren" % PORT, timeout=2) as r:
            remote = json.loads(r.read().decode("utf-8")).get("app") in ("genesis-pc", "auren-pc")
    except Exception:
        remote = False
    if not remote:
        log("Gênesis PC não estava aberto: abrindo o servidor aqui mesmo (porta %d)." % PORT)
        threading.Thread(target=lambda: main(quiet=True), daemon=True).start()
        time.sleep(0.6)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except Exception:
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "JSON inválido"}}) + "\n")
            sys.stdout.flush()
            continue
        resp = None
        if remote:
            try:
                rq = urllib.request.Request(url, data=json.dumps(msg).encode("utf-8"), method="POST",
                                            headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "Authorization": "Bearer " + key})
                with urllib.request.urlopen(rq, timeout=120) as r:
                    body = r.read().decode("utf-8")
                    resp = json.loads(body) if body.strip() else None
            except Exception as e:
                resp = {"jsonrpc": "2.0", "id": msg.get("id"), "error": {"code": -32000, "message": "Gênesis PC: %s" % e}} if msg.get("id") is not None else None
        else:
            resp = mcp_handle(msg)
        if resp is not None:
            sys.stdout.write(json.dumps(resp, ensure_ascii=True) + "\n")
            sys.stdout.flush()


# ---------------------------------------------------------------- servidor
class H(BaseHTTPRequestHandler):
    server_version = "GênesisPC/" + VERSION
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def _send(self, code, obj=None, ctype="application/json; charset=utf-8", body=None, cors=True):
        data = body if body is not None else json.dumps(obj if obj is not None else {}, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if cors:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "content-type, x-auren-token")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(data)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_UPLOAD * 1.4:
            raise ValueError("grande demais")
        raw = self.rfile.read(n) if n else b""
        return json.loads(raw.decode("utf-8")) if raw else {}

    def _ip_ok(self):
        return ip_private(self.client_address[0])

    def _panel_ok(self):
        """painel: so do proprio PC, com Host local, sem Origin de outro site e com a chave do painel"""
        if not ip_loop(self.client_address[0]):
            return False
        host = (self.headers.get("Host") or "").lower()
        if host not in ("localhost:%d" % PORT, "127.0.0.1:%d" % PORT, "[::1]:%d" % PORT):
            return False
        org = self.headers.get("Origin")
        if org and org.lower() not in ("http://localhost:%d" % PORT, "http://127.0.0.1:%d" % PORT, "http://[::1]:%d" % PORT):
            return False
        return True

    def _dev(self):
        return token_ok(self.headers.get("X-Auren-Token", ""))

    def do_OPTIONS(self):
        if not self._ip_ok():
            return self._send(403, {"err": "rede"})
        u = urlparse(self.path)
        if u.path.startswith("/panel"):
            return self._send(403, {"err": "painel"}, cors=False)
        self._send(204, body=b"", ctype="text/plain")

    def do_GET(self):
        try:
            self._get()
        except Exception as e:
            log("erro GET: %s" % e)
            try:
                self._send(500, {"err": str(e)[:200]})
            except Exception:
                pass

    def do_POST(self):
        try:
            self._post()
        except Exception as e:
            log("erro POST: %s" % e)
            try:
                self._send(500, {"err": str(e)[:200]})
            except Exception:
                pass

    def _get(self):
        if not self._ip_ok():
            return self._send(403, {"err": "rede"})
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path in ("/", "/index.html"):
            if not self._panel_ok():
                return self._send(403, {"err": "O painel só abre neste PC: http://localhost:%d" % PORT})
            return self._send(200, body=PANEL_HTML.replace("__KEY__", PANEL_KEY).replace("__V__", VERSION).encode("utf-8"), ctype="text/html; charset=utf-8", cors=False)
        if u.path in ("/auren", "/genesis"):
            return self._send(200, {"app": "genesis-pc", "v": VERSION, "name": socket.gethostname(), "os": os_name(), "paired": bool(CONF["devices"])})
        if u.path == "/mcp":
            return self._send(405, {"err": "use POST"}, cors=False)
        if u.path == "/panel/qr":
            if not self._panel_ok() or self.headers.get("X-Auren-Panel") != PANEL_KEY:
                return self._send(403, {"err": "painel"}, cors=False)
            pl = pair_payload()
            return self._send(200, {"svg": qr_svg(pl, 5), "payload": pl, "mcp_key": mcp_key(), "exe": sys.executable if getattr(sys, "frozen", False) else "", "script": "" if getattr(sys, "frozen", False) else os.path.abspath(__file__),
                                    "py": sys.executable, "vec": MEMDB["vec"], "mems": _mem_count()}, cors=False)
        if u.path == "/panel/poll":
            if not self._panel_ok() or self.headers.get("X-Auren-Panel") != PANEL_KEY:
                return self._send(403, {"err": "painel"}, cors=False)
            since = float((q.get("since") or ["0"])[0] or 0)
            with LOCK:
                rep = [r for r in STATE["replies"] if r["t"] > since]
                ago = time.time() - STATE["seen"] if STATE["seen"] else None
            return self._send(200, {"replies": rep, "phone": {"ago": ago, "name": STATE["seen_name"]}, "code": STATE["code"], "pair": pair_payload(),
                                    "devices": [{"name": d.get("name", ""), "t": d.get("t", 0)} for d in CONF["devices"]],
                                    "ips": lan_ips(), "port": PORT, "startup": startup_on()}, cors=False)
        dev = self._dev()
        if not dev:
            return self._send(401, {"err": "não pareado"})
        if u.path == "/inbox":
            wait = max(0.0, min(10.0, float((q.get("wait") or ["0"])[0] or 0)))
            end = time.time() + wait
            with COND:
                STATE["seen"], STATE["seen_name"] = time.time(), dev.get("name", "")
                while not STATE["inbox"] and time.time() < end:
                    COND.wait(max(0.05, end - time.time()))
                items, STATE["inbox"] = STATE["inbox"], []
                STATE["seen"] = time.time()
            return self._send(200, {"items": items})
        if u.path == "/files":
            return self._send(200, {"files": files_list()})
        if u.path == "/file":
            name = safe_name((q.get("name") or [""])[0])
            p = os.path.join(OUT, name)
            if not os.path.isfile(p):
                return self._send(404, {"err": "arquivo não encontrado"})
            if os.path.getsize(p) > 60 * 1024 * 1024:
                return self._send(413, {"err": "arquivo grande demais (máximo 60 MB)"})
            with open(p, "rb") as f:
                data = f.read()
            log("Enviando para o celular: %s" % name)
            return self._send(200, {"name": name, "mime": MIME.get(os.path.splitext(name)[1].lower(), "application/octet-stream"), "b64": base64.b64encode(data).decode("ascii")})
        return self._send(404, {"err": "caminho desconhecido"})

    def _post(self):
        if not self._ip_ok():
            return self._send(403, {"err": "rede"})
        u = urlparse(self.path)
        if u.path == "/mcp":
            return self._mcp()
        if u.path.startswith("/panel/"):
            if not self._panel_ok() or self.headers.get("X-Auren-Panel") != PANEL_KEY:
                return self._send(403, {"err": "painel"}, cors=False)
            return self._panel(u.path, self._body())
        b = self._body()
        if u.path == "/pair":
            with LOCK:
                code = re.sub(r"\D", "", str(b.get("code", "")))
                if not STATE["code"] or not secrets.compare_digest(code, STATE["code"]):
                    STATE["fails"] += 1
                    log("Código errado vindo de %s (%d)" % (self.client_address[0], STATE["fails"]))
                    if STATE["fails"] >= 5:
                        log("Muitas tentativas erradas: gerei um código novo.")
                        new_code()
                    return self._send(403, {"err": "código errado"})
                tok = secrets.token_urlsafe(24)
                name = str(b.get("device", "celular"))[:60]
                CONF["devices"].append({"h": token_hash(tok), "name": name, "t": int(time.time())})
                CONF["devices"] = CONF["devices"][-8:]
                conf_save()
                log("PAREADO com %s (%s). Novo código para o próximo aparelho:" % (name, self.client_address[0]))
                new_code()
            return self._send(200, {"token": tok, "name": socket.gethostname(), "os": os_name(), "v": VERSION})
        dev = self._dev()
        if not dev:
            return self._send(401, {"err": "não pareado"})
        with LOCK:
            STATE["seen"], STATE["seen_name"] = time.time(), dev.get("name", "")
        if u.path == "/cmd":
            a = str(b.get("a", ""))
            if a not in ("ping", "status", "list_apps"):
                log("Pedido do celular: %s %s" % (a, json.dumps({k: (v if k != "text" else str(v)[:60]) for k, v in b.items() if k not in ("a", "b64")}, ensure_ascii=False)))
            r = act(b)
            if a == "unpair":
                with LOCK:
                    CONF["devices"] = [d for d in CONF["devices"] if d is not dev]
                    conf_save()
                log("O celular %s desfez o pareamento." % dev.get("name", ""))
            return self._send(200, r)
        if u.path == "/file":
            name = safe_name(b.get("name"))
            data = base64.b64decode(str(b.get("b64", "")))
            if len(data) > MAX_UPLOAD:
                return self._send(413, {"err": "arquivo grande demais"})
            p = unique_path(name)
            with open(p, "wb") as f:
                f.write(data)
            log("Recebido do celular: %s (%d KB)" % (os.path.basename(p), len(data) // 1024))
            opened = False
            if b.get("open"):
                try:
                    open_path(p)
                    opened = True
                except Exception as e:
                    log("Não consegui abrir: %s" % e)
            return self._send(200, {"ok": True, "path": p, "name": os.path.basename(p), "opened": opened})
        if u.path == "/confirm":
            with COND:
                cid = str(b.get("id", ""))
                if cid in STATE["confirms"]:
                    STATE["confirms"][cid] = bool(b.get("ok"))
                    COND.notify_all()
            log("Celular %s: %s" % ("confirmou" if b.get("ok") else "recusou", cid))
            return self._send(200, {"ok": True})
        if u.path == "/reply":
            with COND:
                STATE["replies"].append({"id": str(b.get("id", "")), "text": str(b.get("text", ""))[:6000], "t": time.time()})
                STATE["replies"] = STATE["replies"][-100:]
                COND.notify_all()
            return self._send(200, {"ok": True})
        return self._send(404, {"err": "caminho desconhecido"})

    def _mcp(self):
        """MCP por HTTP: so deste PC (127.0.0.1), com a chave do painel e sem Origin de site."""
        if not ip_loop(self.client_address[0]):
            return self._send(403, {"err": "o MCP só atende este PC"}, cors=False)
        org = self.headers.get("Origin")
        if org and org.lower() not in ("http://localhost:%d" % PORT, "http://127.0.0.1:%d" % PORT):
            return self._send(403, {"err": "origem"}, cors=False)
        auth = self.headers.get("Authorization", "")
        if not secrets.compare_digest(auth.encode("utf-8"), ("Bearer " + mcp_key()).encode("utf-8")):
            return self._send(401, {"err": "chave do MCP errada"}, cors=False)
        msg = self._body()
        if isinstance(msg, list):
            out = [r for r in (mcp_handle(x) for x in msg) if r is not None]
            return self._send(200, out, cors=False) if out else self._send(202, body=b"", ctype="text/plain", cors=False)
        r = mcp_handle(msg)
        if r is None:
            return self._send(202, body=b"", ctype="text/plain", cors=False)
        return self._send(200, r, cors=False)

    def _panel(self, path, b):
        if path == "/panel/send":
            t = str(b.get("text", "")).strip()[:2000]
            if not t:
                return self._send(400, {"err": "vazio"}, cors=False)
            with COND:
                STATE["seq"] += 1
                item = {"id": "p%d" % STATE["seq"], "type": "ask", "text": t}
                STATE["inbox"].append(item)
                COND.notify_all()
            return self._send(200, {"ok": True, "id": item["id"]}, cors=False)
        if path == "/panel/file":
            name = safe_name(b.get("name"))
            data = base64.b64decode(str(b.get("b64", "")))
            if len(data) > 60 * 1024 * 1024:
                return self._send(413, {"err": "máximo 60 MB"}, cors=False)
            p = unique_path(name)
            with open(p, "wb") as f:
                f.write(data)
            with COND:
                STATE["seq"] += 1
                STATE["inbox"].append({"id": "f%d" % STATE["seq"], "type": "file", "name": os.path.basename(p), "size": len(data)})
                COND.notify_all()
            log("Arquivo na fila para o celular: %s" % os.path.basename(p))
            return self._send(200, {"ok": True, "name": os.path.basename(p)}, cors=False)
        if path == "/panel/unpair":
            i = int(b.get("i", -1))
            with LOCK:
                if 0 <= i < len(CONF["devices"]):
                    d = CONF["devices"].pop(i)
                    conf_save()
                    log("Aparelho removido: %s" % d.get("name", ""))
            return self._send(200, {"ok": True}, cors=False)
        if path == "/panel/newcode":
            with LOCK:
                new_code()
            return self._send(200, {"ok": True, "code": STATE["code"]}, cors=False)
        if path == "/panel/startup":
            ok = startup_set(bool(b.get("on")))
            return self._send(200, {"ok": ok, "on": startup_on()}, cors=False)
        if path == "/panel/folder":
            os.makedirs(OUT, exist_ok=True)
            open_path(OUT)
            return self._send(200, {"ok": True}, cors=False)
        return self._send(404, {"err": "caminho desconhecido"}, cors=False)


# ---------------------------------------------------------------- iniciar junto com o Windows
def startup_file():
    if not WIN:
        return None
    return os.path.join(os.environ.get("APPDATA", ""), r"Microsoft\Windows\Start Menu\Programs\Startup", "Genesis-PC.bat")


def startup_on():
    f = startup_file()
    return bool(f and os.path.exists(f))


def startup_set(on):
    f = startup_file()
    if not f:
        return False
    try:
        if on:
            if getattr(sys, "frozen", False):
                line = 'start "" /min "%s"' % sys.executable
            else:
                py = sys.executable.replace("python.exe", "pythonw.exe") if sys.executable.lower().endswith("python.exe") else sys.executable
                line = 'start "" /min "%s" "%s"' % (py, os.path.abspath(__file__))
            with open(f, "w", encoding="utf-8") as fh:
                fh.write("@echo off\r\n" + line + "\r\n")
        elif os.path.exists(f):
            os.remove(f)
        return True
    except Exception as e:
        log("início automático: %s" % e)
        return False


# ---------------------------------------------------------------- painel do navegador (so neste PC)
PANEL_HTML = r"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gênesis PC</title><style>
:root{--bg:#050d18;--card:#0b1a2c;--line:rgba(110,240,255,.25);--tx:#dff8ff;--mut:#8fb7c9;--acc:#39d7ff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.45 system-ui,Segoe UI,sans-serif}
main{max-width:860px;margin:0 auto;padding:18px 16px 40px}h1{font:600 20px/1.2 system-ui;letter-spacing:.14em;color:var(--acc);margin:4px 0 2px}
.sub{color:var(--mut);font-size:13px;margin-bottom:14px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media(max-width:700px){.grid{grid-template-columns:1fr}}.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px}
.card h2{margin:0 0 8px;font-size:13px;letter-spacing:.12em;color:var(--acc)}.code{font:700 34px/1.1 ui-monospace,Consolas,monospace;letter-spacing:.12em}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;background:#777}.on{background:#4fe08f}.off{background:#ff7a7a}
#log{height:300px;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:4px}.m{max-width:85%;padding:8px 11px;border-radius:12px;white-space:pre-wrap;word-wrap:break-word}
.u{align-self:flex-end;background:#0e6aa0}.a{align-self:flex-start;background:#14304a}.s{align-self:center;color:var(--mut);font-size:12px}
form{display:flex;gap:8px;margin-top:8px}input[type=text]{flex:1;padding:11px 12px;border-radius:10px;border:1px solid var(--line);background:#06121f;color:var(--tx);font-size:15px}
button{padding:9px 14px;border:0;border-radius:10px;background:#0e86c9;color:#fff;font-size:14px;cursor:pointer}button.g{background:transparent;border:1px solid var(--line);color:var(--tx)}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;border-top:1px solid rgba(110,240,255,.1)}.row:first-child{border-top:0}
#drop{border:1px dashed var(--line);border-radius:12px;padding:16px;text-align:center;color:var(--mut);cursor:pointer}#drop.hv{border-color:var(--acc);color:var(--tx)}
small{color:var(--mut)}label{display:flex;gap:8px;align-items:center;font-size:14px}
</style></head><body><main>
<h1>Gênesis PC</h1><div class="sub">Versão __V__ · ponte entre este computador e o Gênesis do celular · só na rede de casa</div>
<div class="grid">
<div class="card"><h2>PAREAR UM CELULAR</h2><div>No celular, diga <b>“Gênesis, conectar ao PC por QR”</b> e aponte para o QR (ou toque em <b>📷 Ler QR</b> em Configurações › PC):</div>
<div id="qr" style="margin:10px 0;background:#fff;display:inline-block;border-radius:8px;line-height:0"></div>
<div>Ou diga <b>“conectar ao PC”</b> e o código:</div><div class="code" id="code">------</div>
<div style="margin-top:6px"><small id="ips"></small></div><div style="margin-top:8px"><button class="g" id="newc">Gerar outro código</button></div></div>
<div class="card"><h2>CELULAR</h2><div id="ph"><span class="dot"></span>…</div><div id="devs" style="margin-top:8px"></div>
<div style="margin-top:8px"><label id="stl" hidden><input type="checkbox" id="st"> Abrir o Gênesis PC junto com o Windows</label></div>
<div style="margin-top:8px"><button class="g" id="fold">Abrir a pasta Downloads/Genesis</button></div></div>
</div>
<div class="card" style="margin-top:12px"><h2>CONVERSAR COM O Gênesis</h2><div id="log"><div class="m s">Escreva aqui e o Gênesis do celular responde (o celular precisa estar com o app aberto ou em segundo plano).</div></div>
<form id="f"><input type="text" id="t" placeholder="Ex.: como está a impressão?" autocomplete="off"><button>Enviar</button></form>
<div style="margin-top:6px"><label><input type="checkbox" id="spk"> Falar as respostas neste PC</label></div></div>
<div class="card" style="margin-top:12px"><h2>MCP · OUTRAS IAs USANDO O Gênesis PC</h2>
<div>Apps com MCP (ex.: Claude Desktop) podem usar as mesmas ações seguras deste PC. Energia, digitar, copiar e ler a área de transferência só acontecem depois do seu <b>“sim” por voz no celular</b>.</div>
<div style="margin-top:8px"><small>Configuração (stdio), cole no arquivo de configuração do app:</small><pre id="mcpcfg" style="white-space:pre-wrap;word-break:break-all;background:#06121f;border:1px solid var(--line);border-radius:10px;padding:10px;font-size:12px"></pre>
<small>Ou por HTTP, só neste PC: <code>http://127.0.0.1:<span id="mport"></span>/mcp</code> com o cabeçalho <code>Authorization: Bearer <span id="mkey">…</span></code></small></div>
<div style="margin-top:8px"><small id="memst"></small></div></div>
<div class="card" style="margin-top:12px"><h2>MANDAR ARQUIVO PARA O CELULAR</h2><div id="drop">Arraste um arquivo aqui ou clique para escolher (até 60 MB). Ele vai para Downloads/Genesis no celular.</div><input type="file" id="fi" hidden></div>
</main><script>
const K='__KEY__';let since=0;const $=s=>document.querySelector(s);
const api=(p,b)=>fetch(p,{method:b?'POST':'GET',headers:{'content-type':'application/json','x-auren-panel':K},body:b?JSON.stringify(b):undefined}).then(r=>r.json());
function add(t,c){const d=document.createElement('div');d.className='m '+c;d.textContent=t;$('#log').appendChild(d);$('#log').scrollTop=1e9;}
function say(t){try{if(!$('#spk').checked)return;const u=new SpeechSynthesisUtterance(t);u.lang='pt-BR';speechSynthesis.speak(u);}catch(e){}}
try{$('#spk').checked=localStorage.getItem('aurenpc_spk')==='1';}catch(e){}
$('#spk').onchange=()=>{try{localStorage.setItem('aurenpc_spk',$('#spk').checked?'1':'0');}catch(e){}};
let lastPair='';async function qr(){try{const j=await api('/panel/qr');$('#qr').innerHTML=j.svg;lastPair=j.payload;$('#mkey').textContent=j.mcp_key;$('#mport').textContent=location.port||'8765';
  const cmd=j.exe?{command:j.exe,args:['--mcp']}:{command:j.py,args:[j.script,'--mcp']};$('#mcpcfg').textContent=JSON.stringify({mcpServers:{'genesis-pc':cmd}},null,2);
  $('#memst').textContent='Memória do Gênesis copiada aqui: '+j.mems+' lembranças · busca '+(j.vec?'com sqlite-vec':'por sentido (sem sqlite-vec)');}catch(e){}}
qr();
async function poll(){try{const j=await api('/panel/poll?since='+since);if(j.pair&&j.pair!==lastPair)qr();
  $('#code').textContent=j.code.slice(0,3)+' '+j.code.slice(3);$('#ips').textContent='Este PC na rede: '+j.ips.join(', ')+' · porta '+j.port;
  const on=j.phone.ago!=null&&j.phone.ago<25;$('#ph').innerHTML='<span class="dot '+(on?'on':'off')+'"></span>'+(on?'Celular conectado'+(j.phone.name?' ('+j.phone.name+')':''):j.phone.ago==null?'Nenhum celular conectou ainda':'Celular sem contato há '+Math.round(j.phone.ago/60)+' min');
  $('#devs').innerHTML=j.devices.length?j.devices.map((d,i)=>'<div class="row"><span>'+d.name.replace(/</g,'&lt;')+' <small>pareado em '+new Date(d.t*1000).toLocaleDateString('pt-BR')+'</small></span><button class="g" data-i="'+i+'">Remover</button></div>').join(''):'<small>Nenhum celular pareado.</small>';
  if(j.startup!==undefined&&navigator.userAgent.includes('Windows')){$('#stl').hidden=false;$('#st').checked=!!j.startup;}
  for(const r of j.replies){since=Math.max(since,r.t);add(r.text,'a');say(r.text);}
}catch(e){$('#ph').innerHTML='<span class="dot off"></span>O Gênesis PC fechou?';}setTimeout(poll,1500);}
poll();
$('#devs').onclick=async e=>{const b=e.target.closest('button[data-i]');if(!b)return;if(b.dataset.c!=='1'){b.dataset.c='1';b.textContent='Confirmar';return;}await api('/panel/unpair',{i:+b.dataset.i});};
$('#newc').onclick=()=>api('/panel/newcode',{});$('#fold').onclick=()=>api('/panel/folder',{});
$('#st').onchange=()=>api('/panel/startup',{on:$('#st').checked});
$('#f').onsubmit=async e=>{e.preventDefault();const t=$('#t').value.trim();if(!t)return;$('#t').value='';add(t,'u');const j=await api('/panel/send',{text:t});if(!j.ok)add('Não consegui mandar.','s');};
const sendFile=f=>{if(!f)return;if(f.size>60*1048576){add('Arquivo grande demais (máximo 60 MB).','s');return;}const r=new FileReader();r.onload=async()=>{const b64=String(r.result).split(',')[1]||'';const j=await api('/panel/file',{name:f.name,b64});add(j.ok?'Arquivo '+j.name+' na fila para o celular.':'Falhou: '+(j.err||''),'s');};r.readAsDataURL(f);};
$('#drop').onclick=()=>$('#fi').click();$('#fi').onchange=e=>sendFile(e.target.files[0]);
['dragenter','dragover'].forEach(k=>$('#drop').addEventListener(k,e=>{e.preventDefault();$('#drop').classList.add('hv');}));
['dragleave','drop'].forEach(k=>$('#drop').addEventListener(k,e=>{e.preventDefault();$('#drop').classList.remove('hv');}));
$('#drop').addEventListener('drop',e=>sendFile(e.dataTransfer.files[0]));
</script></body></html>"""


def main(quiet=False):
    os.makedirs(OUT, exist_ok=True)
    try:
        srv = ThreadingHTTPServer(("0.0.0.0", PORT), H)
    except OSError as e:
        if quiet:
            log("Não consegui abrir a porta %d (%s)." % (PORT, e))
            return
        print("Não consegui abrir a porta %d (%s). O Gênesis PC já está aberto em outra janela?" % (PORT, e))
        try:
            input("Pressione Enter para fechar.")
        except Exception:
            pass
        return
    srv.daemon_threads = True
    try:
        mem_db()
    except Exception as e:
        log("Memória: %s" % e)
    if quiet:
        new_code()
        srv.serve_forever(poll_interval=0.5)
        return
    print("=" * 62)
    print("  Gênesis PC %s - ponte com o Gênesis do celular" % VERSION)
    print("=" * 62)
    print("  Este computador: %s (%s)" % (socket.gethostname(), os_name()))
    print("  Endereço na rede: %s  (porta %d)" % (", ".join(lan_ips()), PORT))
    print("  No celular, diga: \"Gênesis, conectar ao PC por QR\" e aponte para o QR abaixo,")
    print("  ou \"Gênesis, conectar ao PC\" e depois o código.")
    print("  Painel no navegador deste PC: http://localhost:%d" % PORT)
    print("  Arquivos ficam em: %s" % OUT)
    print("  Deixe esta janela aberta (pode minimizar). Para encerrar, feche-a.")
    print("  Outras IAs (MCP): veja o painel. Memória: %s" % ("SQLite + sqlite-vec" if MEMDB["vec"] else "SQLite (busca por sentido sem sqlite-vec)"))
    print("=" * 62)
    STATE["console"] = True
    new_code()
    if CONF["devices"]:
        log("Celulares já pareados: %s" % ", ".join(d.get("name", "?") for d in CONF["devices"]))
    elif "1" not in (os.environ.get("GENESIS_PC_NOBROWSER"), os.environ.get("Gênesis_PC_NOBROWSER")):
        threading.Timer(1.2, lambda: webbrowser.open("http://localhost:%d" % PORT)).start()
    threading.Thread(target=apps_scan, daemon=True).start()
    try:
        srv.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    if "--mcp" in sys.argv[1:]:
        mcp_stdio()
    else:
        main()
