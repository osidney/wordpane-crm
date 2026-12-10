#!/usr/bin/python3
"""Receive a verified WordPane release over the Dokploy deployment SSH key."""

import fcntl
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from urllib.parse import quote

APP = "vocero-crm-vocero-rrb8op"
CONTAINER = f"{APP}-app-1"
REGISTRY = "ghcr.io"
PACKAGE = f"{REGISTRY}/osidney/wordpane-crm"
HEALTH_URL = "https://crm.wordpane.com/api/health"
LEGACY_VERSION = r"([0-9]{1,4})\.([0-9]{1,4})\.([0-9]{1,4})-br\.([0-9]{1,6})"
VERSION = r"(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,5})"
APP_IMAGE = re.compile(r"(?m)^( +image: )(wordpane-crm:[0-9a-f]{7})$")
BACKUP_DIR = Path("/var/backups/wordpane-crm")
COMPOSE_QUOTE = "$wordpane$"


def command(*args, **kwargs):
    return subprocess.check_output(args, text=True, timeout=30, **kwargs).strip()


def sql(database, statement):
    return command(
        "docker", "exec", "-i", database, "psql", "-XAtq",
        "-v", "ON_ERROR_STOP=1", "-U", "dokploy", "-d", "dokploy",
        input=statement,
    )


def health():
    request = urllib.request.Request(HEALTH_URL, headers={"Cache-Control": "no-cache"})
    with urllib.request.urlopen(request, timeout=5) as response:
        return json.load(response)


def verified(status, version, commit):
    return (
        status["ok"] and status["commitVerified"]
        and status["version"] == version and status["commit"] == commit[:7]
    )


def release_number(version):
    stable = re.fullmatch(VERSION, version)
    if stable:
        return (1, *map(int, stable.groups()), 0)
    legacy = re.fullmatch(LEGACY_VERSION, version)
    if legacy:
        return (0, *map(int, legacy.groups()))
    raise ValueError("Versão do WordPane inválida.")


def current_image():
    return command("docker", "inspect", "--format", "{{.Config.Image}}", CONTAINER)


def backup_database(commit):
    project = command("docker", "inspect", "--format",
                      '{{index .Config.Labels "com.docker.compose.project"}}', CONTAINER)
    if not project or project == "<no value>":
        raise ValueError("O projeto Compose do CRM não pôde ser identificado.")
    services = command("docker", "ps", "-q",
                       "--filter", f"label=com.docker.compose.project={project}",
                       "--filter", "label=com.docker.compose.service=postgres").splitlines()
    if len(services) != 1:
        raise ValueError("Não foi possível identificar o PostgreSQL do CRM para o backup.")
    database = services[0]
    host, name = json.loads(command(
        "docker", "exec", CONTAINER, "node", "-e",
        "const u = new URL(process.env.DATABASE_URL); "
        "console.log(JSON.stringify([u.hostname, decodeURIComponent(u.pathname.slice(1))]));",
    ))
    networks = json.loads(command("docker", "inspect", "--format", "{{json .NetworkSettings.Networks}}", database))
    addresses = {value for network in networks.values()
                 for value in [*(network.get("Aliases") or []), network.get("IPAddress")]}
    if not name or host not in addresses:
        raise ValueError("O banco usado pelo CRM não corresponde ao PostgreSQL do projeto.")

    BACKUP_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=BACKUP_DIR, prefix=f"{commit[:7]}-", suffix=".tmp") as output:
        subprocess.run(
            ["docker", "exec", database, "sh", "-ec",
             'export PGPASSWORD="${POSTGRES_PASSWORD:-}"; '
             'pg_dump --no-password --host=127.0.0.1 --username="${POSTGRES_USER:-postgres}" --format=custom --dbname="$1"',
             "backup", name],
            stdout=output, check=True, timeout=420,
        )
        output.flush()
        os.fsync(output.fileno())
        with open(output.name, "rb") as archive:
            subprocess.run(
                ["docker", "exec", "-i", database, "pg_restore", "--list"],
                stdin=archive, stdout=subprocess.DEVNULL, check=True, timeout=30,
            )
        backup = Path(output.name).with_suffix(".dump")
        os.link(output.name, backup)
        print(f"Backup do banco verificado em {backup}.", flush=True)


def replace_compose(database, where, expected, desired):
    if COMPOSE_QUOTE in expected or COMPOSE_QUOTE in desired:
        raise ValueError("A configuração atual não pode ser atualizada com segurança.")
    updated = sql(database, f"""
        UPDATE compose SET "composeFile"={COMPOSE_QUOTE}{desired}{COMPOSE_QUOTE}
        WHERE {where} AND "composeFile"={COMPOSE_QUOTE}{expected}{COMPOSE_QUOTE} RETURNING 1;
    """)
    if updated != "1":
        raise ValueError("A configuração do Dokploy mudou durante a publicação.")


def request_deploy(webhook):
    request = urllib.request.Request(
        f"http://127.0.0.1:3000/api/deploy/compose/{quote(webhook, safe='')}",
        data=b"{}", headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        result = json.load(response)
    if result.get("success") is False or result.get("error"):
        raise ValueError("O Dokploy rejeitou a solicitação de deploy.")


def wait_for_release(version, commit, image, timeout=300):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            if verified(health(), version, commit) and current_image() == image:
                return True
        except (OSError, subprocess.SubprocessError, ValueError, KeyError):
            pass
        time.sleep(5)
    return False


def ensure_rollback_image(old_image):
    running_id = command("docker", "inspect", "--format", "{{.Image}}", CONTAINER)
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", running_id):
        raise ValueError("Não foi possível identificar a imagem ativa para recuperação.")
    try:
        tagged_id = command("docker", "image", "inspect", "--format", "{{.Id}}",
                            old_image, stderr=subprocess.DEVNULL)
    except subprocess.CalledProcessError:
        # Docker retains the image used by the running container even if its tag was removed.
        command("docker", "tag", running_id, old_image)
        return
    if tagged_id != running_id:
        raise ValueError("A tag de recuperação aponta para uma imagem diferente da ativa.")


def deploy_with_recovery(database, where, old, new, webhook, previous, version, commit):
    matches = list(APP_IMAGE.finditer(old))
    if len(matches) != 1 or matches[0][2] != current_image():
        raise ValueError("A configuração e o contêiner em execução apontam para imagens diferentes.")
    old_image = matches[0][2]
    target = f"wordpane-crm:{commit[:7]}"
    ensure_rollback_image(old_image)
    backup_database(commit)
    replace_compose(database, where, old, new)

    try:
        request_deploy(webhook)
        print(f"Deploy de {version} solicitado ao Dokploy.", flush=True)
        if wait_for_release(version, commit, target):
            print(f"WordPane CRM {version} ({commit[:7]}) em produção.")
            return
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as error:
        print(f"Falha ao implantar a nova imagem ({type(error).__name__}).", file=sys.stderr)
    try:
        replace_compose(database, where, new, old)
        request_deploy(webhook)
        restored = wait_for_release(previous["version"], previous["commit"], old_image, timeout=180)
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
        raise ValueError("A recuperação automática falhou. Confira o Dokploy e o backup indicado no log.") from None
    if restored:
        raise ValueError("A nova versão falhou. A versão anterior voltou a responder.")
    raise ValueError("A recuperação foi solicitada ao Dokploy, mas a versão anterior ainda não foi confirmada.")



def deploy(version, commit, digest, token):
    current = health()
    if release_number(version) < release_number(current["version"]):
        raise ValueError("Já existe uma versão mais recente em produção.")
    if verified(current, version, commit):
        print(f"WordPane CRM {version} já está em produção.")
        return

    image = f"{PACKAGE}@{digest}"
    with tempfile.TemporaryDirectory(prefix="wordpane-registry-") as config:
        command("docker", "--config", config, "login", REGISTRY, "-u", "osidney",
                "--password-stdin", input=token + "\n", stderr=subprocess.DEVNULL)
        subprocess.run(["docker", "--config", config, "pull", "--platform",
                        "linux/amd64", image], check=True, timeout=360)
    revision = command("docker", "image", "inspect", "--format",
                       '{{index .Config.Labels "org.opencontainers.image.revision"}}', image)
    if revision != commit:
        raise ValueError("A imagem publicada pertence a outro commit.")

    target = f"wordpane-crm:{commit[:7]}"
    command("docker", "tag", image, target)
    database = command("docker", "ps", "-q", "--filter", "name=dokploy-postgres")
    where = f'''"appName"='{APP}' AND "sourceType"='raw' AND "autoDeploy" AND NOT "pullImages"'''
    row = sql(database, f'''SELECT json_build_array("composeFile", "refreshToken")
        FROM compose WHERE {where};''')
    if not row:
        raise ValueError("O serviço do Dokploy não está configurado para receber releases.")
    old, webhook = json.loads(row)
    new, replacements = APP_IMAGE.subn(lambda match: match[1] + target, old)
    if replacements != 1:
        raise ValueError("A imagem no Compose do Dokploy não pôde ser identificada.")
    if not verified(current, current["version"], current["commit"]):
        raise ValueError("A versão atual precisa estar saudável e identificada antes do deploy.")
    deploy_with_recovery(database, where, old, new, webhook, current, version, commit)


def main():
    if os.environ.get("SSH_ORIGINAL_COMMAND") == "verificar":
        print(f"Canal de deploy do WordPane pronto. Versão atual {health()['version']}.")
        return
    if os.environ.get("SSH_ORIGINAL_COMMAND") != "publicar":
        raise ValueError("Comando inválido.")
    request = json.loads(sys.stdin.buffer.readline(8192))
    version, commit, digest, token = (request[key] for key in ("version", "commit", "digest", "token"))
    release_number(version)
    if not re.fullmatch(r"[0-9a-f]{40}", commit) or not re.fullmatch(r"sha256:[0-9a-f]{64}", digest):
        raise ValueError("Identificação inválida da imagem.")
    # O token é opaco e chega ao Docker exclusivamente por stdin.
    if not isinstance(token, str) or not re.fullmatch(r"[!-~]{1,4096}", token):
        raise ValueError("Credencial do registro inválida.")
    with open("/run/lock/wordpane-crm-deploy.lock", "w", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        deploy(version, commit, digest, token)


if __name__ == "__main__":
    os.umask(0o077)
    try:
        main()
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError) as error:
        if type(error) is ValueError:
            print(str(error), file=sys.stderr)
        else:
            print(f"Falha na implantação ({type(error).__name__}).", file=sys.stderr)
        sys.exit(1)
