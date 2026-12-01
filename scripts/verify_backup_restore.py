#!/usr/bin/env python3
"""Verify a DECRYPTED SQLite backup can be restored and queried.

Read-only on the supplied backup; restores into a temporary private directory.
This does NOT prove backups run automatically or are stored encrypted/offsite.
Those must be separately confirmed by the Scouts SA server operator.
"""
import argparse
import os
from pathlib import Path
import sqlite3
import stat
import sys
import tempfile

EXPECTED_TABLES = {
    "registrations", "cmt_users", "cmt_sessions", "audit",
    "participant_identity", "expected_participants",
}

def verify(backup: Path) -> int:
    backup = backup.resolve(strict=True)
    if not backup.is_file():
        raise ValueError("Supplied path is not a file")
    if backup.stat().st_size < 4096:
        raise ValueError("Backup appears to be empty or incomplete")

    # Treat original backup as read-only; a backup that needs WAL files must
    # first be generated as an SQLite-consistent snapshot by the operator.
    source = sqlite3.connect(backup.as_uri() + "?mode=ro", uri=True, timeout=5)
    try:
        with tempfile.TemporaryDirectory(prefix="wsj-restore-verify-") as temp:
            os.chmod(temp, stat.S_IRWXU)
            restored = Path(temp) / "restored.sqlite"
            target = sqlite3.connect(restored)
            try:
                source.backup(target)
                integrity = target.execute("PRAGMA integrity_check").fetchone()[0]
                tables = {item[0] for item in target.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                )}
                missing = EXPECTED_TABLES - tables
                if integrity != "ok" or missing:
                    raise ValueError("Restore verification failed: integrity or schema check")
                # Only counts; no participant names, ID numbers or medical fields.
                count = target.execute("SELECT count(*) FROM registrations").fetchone()[0]
                print("RESTORE VERIFIED: integrity=ok")
                print("Expected schema: present")
                print("Registration row count: " + str(count))
                print("NOTE: offsite encryption, frequency and recovery of the key still need operator evidence")
                return 0
            finally:
                target.close()
    finally:
        source.close()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Read-only SQLite backup restore verification for WSJ")
    parser.add_argument("backup_file", type=Path,
        help="Path to a consistent, decrypted SQLite database backup")
    args = parser.parse_args()
    try:
        sys.exit(verify(args.backup_file))
    except (OSError, sqlite3.DatabaseError, ValueError) as exc:
        print("RESTORE FAILED: " + str(exc), file=sys.stderr)
        sys.exit(1)
