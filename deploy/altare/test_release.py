import unittest
from unittest.mock import patch

import release


@patch("release.subprocess.check_output")
class TestRelease(unittest.TestCase):
    def test_changed_master(self, remote):
        sha = "a" * 40
        remote.return_value = sha + "\trefs/heads/master\n"
        with patch("builtins.print") as output:
            release.main("bootstrap")
            output.assert_called_once_with(sha)
        remote.assert_called_once_with(
            ["git", "ls-remote", "--exit-code", "https://github.com/asthetix07/PortFolio.git", "refs/heads/master"],
            timeout=30, text=True,
        )

    def test_already_live(self, remote):
        sha = "b" * 40
        remote.return_value = sha + "\trefs/heads/master\n"
        with patch("builtins.print") as output:
            release.main(sha)
            output.assert_not_called()

    def test_invalid_reference(self, remote):
        sha = "a" * 40
        for reply in (
            "",
            "invalid\trefs/heads/master",
            sha + "\trefs/heads/feature",
            sha + "\trefs/heads/master\n" + sha + "\trefs/heads/other",
        ):
            with self.subTest(reply=reply), self.assertRaises(ValueError):
                remote.return_value = reply
                release.main("bootstrap")
