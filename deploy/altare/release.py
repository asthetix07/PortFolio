"""Print the current master SHA only when it differs from the live release."""
import re
import subprocess
import sys

URL = "https://github.com/asthetix07/PortFolio.git"
REF = "refs/heads/master"


def main(current):
    remote = subprocess.check_output(
        ["git", "ls-remote", "--exit-code", URL, REF],
        timeout=30, text=True,
    )
    sha, ref = remote.split()
    if not re.fullmatch("[a-f0-9]{40}", sha) or ref != REF:
        raise ValueError("Invalid master reference")
    if current != sha:
        print(sha)


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        sys.exit(f"Release check failed: {exc}")
