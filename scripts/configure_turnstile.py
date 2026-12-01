#!/usr/bin/env python3
"""Configure Cloudflare Turnstile in a private systemd EnvironmentFile.

Run on the VPS with an interactive TTY:
    sudo python3 scripts/configure_turnstile.py

The public site key may be supplied or accepted from the previous user-provided
widget. The secret is always entered interactively, never passed on a command
line or committed to Git. No secrets are printed.
"""
from __future__ import annotations

from getpass import getpass
import os
from pathlib import Path
import re
import shlex
import stat
import sys
import tempfile

ENV_PATH = Path("/etc/wsj-registration.env")
SITE_KEY = "0x4AAAAAAGZ6NGCJ2JtFlV4u"
HOSTNAME = "wsj.theforgeza.co.za"
KEY_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def main() -> int:
    if os.geteuid() != 0:
        print("Run with sudo so the private environment file stays root-owned.", file=sys.stderr)
        return 1
    if not sys.stdin.isatty():
        print("An interactive terminal is required; credentials are never accepted from command arguments.", file=sys.stderr)
        return 1
    if not ENV_PATH.is_file():
        print("Missing /etc/wsj-registration.env. Nothing changed.", file=sys.stderr)
        return 1

    site = input("Cloudflare Turnstile public site key [existing widget]: ").strip() or SITE_KEY
    if not site.startswith("0x") or len(site) < 15 or "\n" in site:
        print("Invalid site key; nothing changed.", file=sys.stderr)
        return 1

    secret = getpass("Rotated Turnstile secret key (hidden): ").strip()
    if not secret.startswith("0x") or len(secret) < 20 or secret == site or any(x in secret for x in "\r\n\x00"):
        print("Invalid secret key; nothing changed.", file=sys.stderr)
        return 1

    data = ENV_PATH.read_text(encoding="utf-8")
    replacements = {
        "TURNSTILE_SITE_KEY": site,
        "TURNSTILE_SECRET_KEY": secret,
        "TURNSTILE_ALLOWED_HOSTNAME": HOSTNAME,
    }

    output = []
    replaced = set()
    for line in data.splitlines(keepends=True):
        match = KEY_PATTERN.match(line.lstrip())
        if match:
            key = match.group(0)[:-1]
            if key in replacements:
                if key not in replaced:
                    output.append(key + "=" + shlex.quote(replacements[key]) + "\n")
                    replaced.add(key)
                continue
        output.append(line)
    for key, value in replacements.items():
        if key not in replaced:
            output.append(key + "=" + shlex.quote(value) + "\n")

    original = ENV_PATH.stat()
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", dir=str(ENV_PATH.parent),
            prefix=".wsj-turnstile-", delete=False
        ) as temp:
            tmp_path = Path(temp.name)
            temp.write("".join(output))
            temp.flush()
            os.fsync(temp.fileno())
        os.chown(tmp_path, original.st_uid, original.st_gid)
        os.chmod(tmp_path, stat.S_IMODE(original.st_mode) & 0o600)
        os.replace(tmp_path, ENV_PATH)
    finally:
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink()

    print("Updated private Turnstile environment for " + HOSTNAME)
    print("Site key configured. Secret is stored only in the private environment file.")
    print("IMPORTANT: Confirm this hostname is allowed for the widget in the Cloudflare dashboard.")
    print("Now restart: sudo systemctl restart wsj-registration")
    return 0


if __name__ == "__main__":
    sys.exit(main())
