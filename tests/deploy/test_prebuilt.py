"""Verifica os perfis resolvidos pelo Compose sem iniciar contêineres."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[2]
PROFILES = ("auto", "tenant", "release")
CRM = "ghcr.io/osidney/wordpane-crm@sha256:" + "a" * 64
ELO = "ghcr.io/osidney/wordpane-elo@sha256:" + "b" * 64
LOADER = "/run/wordpane-load-secrets.sh"


class PrebuiltComposeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not shutil.which("docker") or subprocess.run(
            ["docker", "compose", "version"], capture_output=True, timeout=15
        ).returncode:
            raise unittest.SkipTest("Docker Compose não instalado")

    def config(self, filename, **overrides):
        # O ambiente do operador e o .env local não devem escolher as imagens.
        env = {key: os.environ[key] for key in ("PATH", "HOME", "DOCKER_CONFIG") if key in os.environ}
        env.update(APP_BASE_URL="https://crm.example.test", DOMAIN="crm.example.test",
                   POSTGRES_PASSWORD="test", ENCRYPTION_KEY="test", BETTER_AUTH_SECRET="test",
                   META_WEBHOOK_VERIFY_TOKEN="test", UAZ_SIM_TOKEN="test", ASAAS_SIM_TOKEN="test",
                   ASAAS_HOOK_TOKEN="test")
        result = subprocess.run(
            ["docker", "compose", "--env-file", os.devnull, "-f", filename, "config", "--format", "json"],
            cwd=ROOT, env={**env, **overrides}, text=True, capture_output=True, timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)["services"]

    def dokploy(self, profile, **overrides):
        services = self.config(f"docker-compose.dokploy-{profile}.yml", WORDPANE_CRM_IMAGE=CRM, **overrides)
        for name in ("app", "nea"):
            self.assertNotIn("build", list(services[name]), name)
            self.assertNotEqual(services[name].get("pull_policy"), "build", name)
        self.assertEqual(services["app"]["image"], CRM)
        return services

    def test_explicit_images(self):
        for profile in PROFILES:
            with self.subTest(profile=profile):
                services = self.dokploy(profile, WORDPANE_ELO_IMAGE=ELO)
                self.assertEqual(services["nea"]["image"], ELO)

    def test_pinned_elo_fallback(self):
        for profile in PROFILES:
            with self.subTest(profile=profile):
                services = self.dokploy(profile)
                self.assertRegex(services["nea"]["image"], r"^ghcr\.io/osidney/wordpane-elo@sha256:[a-f0-9]{64}$")

    def test_data_and_startup(self):
        for profile in PROFILES:
            with self.subTest(profile=profile):
                services = self.config(f"docker-compose.dokploy-{profile}.yml", WORDPANE_CRM_IMAGE=CRM)
                for name, args in (("app", ["wordpanecrm-entrypoint.sh"]), ("nea", []),
                                   ("postgres", ["docker-entrypoint.sh"])):
                    service = services[name]
                    self.assertEqual(service["entrypoint"], ["/bin/sh", LOADER, name, *args])
                    mounts = {v["target"]: v for v in service["volumes"]}
                    self.assertEqual(mounts[LOADER]["type"], "bind")
                    self.assertEqual(Path(mounts[LOADER]["source"]), ROOT / "docker/dokploy/load-secrets.sh")
                    self.assertTrue(mounts[LOADER]["read_only"])
                init = services["secrets"]
                self.assertEqual(init["command"], ["node", "--experimental-strip-types", "/run/wordpane-init-secrets.mjs"])
                self.assertEqual({v["target"]: (Path(v["source"]), v.get("read_only", False))
                                  for v in init["volumes"] if v["type"] == "bind"}, {
                    "/run/wordpane-init-secrets.mjs": (ROOT / "docker/dokploy/init-secrets.mjs", True),
                    "/run/wordpane-init-env.ts": (ROOT / "src/server/doctor/init-env.ts", True),
                })
                volumes = {
                    (name, v["target"]): (v["source"], v.get("read_only", False))
                    for name, service in services.items()
                    for v in service.get("volumes", []) if v["type"] == "volume"
                }
                self.assertEqual(volumes, {
                    ("app", "/data"): ("vocero_app_data", False),
                    ("postgres", "/var/lib/postgresql/data"): ("vocero_pg", False),
                    ("secrets", "/var/lib/postgresql/data"): ("vocero_pg", True),
                    ("secrets", "/run/wordpane-secrets"): ("vocero_secrets", False),
                    **{(name, "/run/wordpane-secrets"): ("vocero_secrets", True)
                       for name in ("app", "nea", "postgres")},
                })
                self.assertEqual(services["app"]["command"], ["sh", "-c", "node migrate.mjs && node server.js"])
                self.assertEqual(services["nea"]["command"],
                                 ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port 8000"])
                self.assertEqual(services["postgres"]["command"], ["postgres"])

    def test_local_builds(self):
        services = self.config("docker-compose.yml")
        self.assertEqual(Path(services["app"]["build"]["context"]), ROOT)
        self.assertEqual(Path(services["nea"]["build"]["context"]), ROOT / "docker/nea")
        local = self.config("docker-compose.local.yml")
        self.assertEqual(Path(local["app"]["build"]["context"]), ROOT)


if __name__ == "__main__":
    unittest.main()
