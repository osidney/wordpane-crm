import importlib.util
import io
import json
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, mock_open, patch

module_path = Path(__file__).resolve().parents[2] / "scripts" / "deploy-wordpane-dokploy.py"
spec = importlib.util.spec_from_file_location("wordpane_deploy", module_path)
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


class DeployRecoveryTest(unittest.TestCase):
    old_image = "wordpane-crm:abcdef0"
    new_image = "wordpane-crm:1234567"
    old = f"services:\n  app:\n    image: {old_image}\n"
    new = f"services:\n  app:\n    image: {new_image}\n"
    previous = {"version": "2.12.1-br.6", "commit": "abcdef0"}

    def setUp(self):
        self.operations = Mock()
        mocks = {
            "current_image": Mock(return_value=self.old_image),
            "command": Mock(),
            "backup_database": self.operations.backup,
            "replace_compose": self.operations.replace,
            "request_deploy": self.operations.request,
            "wait_for_release": self.operations.wait,
        }
        patcher = patch.multiple(deploy, **mocks)
        patcher.start()
        self.addCleanup(patcher.stop)

    def release(self):
        deploy.deploy_with_recovery("pg", "where", self.old, self.new, "hook", self.previous,
                                    "2.12.1-br.45", "1234567" + "0" * 33)

    def test_backup_precedes_deployment(self):
        self.operations.wait.return_value = True
        self.release()
        calls = [call[0] for call in self.operations.mock_calls]
        self.assertEqual(calls, ["backup", "replace", "request", "wait"])

    def test_backup_failure_preserves_compose(self):
        self.operations.backup.side_effect = OSError("backup indisponível")
        with self.assertRaises(OSError):
            self.release()
        self.operations.replace.assert_not_called()
        self.operations.request.assert_not_called()

    def test_timeout_restores_previous_image_and_reports_failed_rollout(self):
        self.operations.wait.side_effect = [False, True]
        with self.assertRaisesRegex(ValueError, "anterior voltou a responder"):
            self.release()
        self.operations.replace.assert_called_with("pg", "where", self.new, self.old)
        self.operations.wait.assert_called_with("2.12.1-br.6", "abcdef0", self.old_image, timeout=180)
        self.assertEqual(self.operations.request.call_count, 2)

    def test_rollback_failure_reports_healthy_state_as_unknown(self):
        self.operations.request.side_effect = [ValueError("deploy rejeitado"), ValueError("rollback rejeitado")]
        with self.assertRaisesRegex(ValueError, "recuperação automática falhou"):
            self.release()
        self.operations.wait.assert_not_called()


class DeployCredentialTest(unittest.TestCase):
    def call_receiver(self, token):
        request = {
            "version": "2.12.1-br.45",
            "commit": "a" * 40,
            "digest": "sha256:" + "b" * 64,
            "token": token,
        }
        stdin = SimpleNamespace(buffer=io.BytesIO(json.dumps(request).encode()))
        with patch.dict(deploy.os.environ, {"SSH_ORIGINAL_COMMAND": "publicar"}), \
             patch.object(deploy.sys, "stdin", stdin), \
             patch.object(deploy.fcntl, "flock"), patch("builtins.open", mock_open()), \
             patch.object(deploy, "deploy") as run:
            deploy.main()
            return run

    def test_passes_opaque_credential_with_punctuation(self):
        token = "fake-token.example_123"
        self.call_receiver(token).assert_called_once_with(
            "2.12.1-br.45", "a" * 40, "sha256:" + "b" * 64, token
        )

    def test_refuses_multiline_credential(self):
        with self.assertRaisesRegex(ValueError, "Credencial do registro inválida"):
            self.call_receiver("fake-token\nextra")
