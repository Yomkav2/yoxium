#!/usr/bin/env python3
"""Prevent shipping a standalone EXE that needs missing app-local DLLs (refs #48)."""
import re
import subprocess
import sys
from pathlib import Path

binary = Path(sys.argv[1])
output = subprocess.check_output(["objdump", "-p", str(binary)], text=True)
imports = re.findall(r"DLL Name:\s*(\S+)", output, re.IGNORECASE)
if not imports:
    raise SystemExit("No PE imports found; cannot validate Windows build")
blocked = [name for name in imports if name.lower() in {"webview2loader.dll", "vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll", "libgcc_s_seh-1.dll", "libstdc++-6.dll", "libwinpthread-1.dll"}]
if blocked:
    raise SystemExit("Standalone Windows build requires external DLLs: " + ", ".join(blocked))
print("Windows imports verified: embedded WebView2 loader and C/C++ runtime")
