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

APP = "vocero-crm-vocero-rrb8op"
CONTAINER = f"{APP}-app-1"
REGISTRY = "ghcr.io"
PACKAGE = f"{REGISTRY}/osidney/wordpane-crm"
HEALTH_URL = "https://crm.wordpane.com/api/health"
VERSION = r"([0-9]+)\.([0-9]+)\.([0-9]+)-br\.([0-9]+)"
APP_IMAGE = re.compile(r"(?m)^( +image: )wordpane-crm:[0-9a-f]{7}$")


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
    matched = re.fullmatch(VERSION, version)
    if not matched:
        raise ValueError("Versão do WordPane inválida.")
    return tuple(map(int, matched.groups()))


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
    if replacements != 1 or "$wordpane$" in old:
        raise ValueError("A imagem no Compose do Dokploy não pôde ser identificada.")
    if old != new:
        updated = sql(database, f'''UPDATE compose SET "composeFile"=$wordpane${new}$wordpane$
            WHERE {where} AND "composeFile"=$wordpane${old}$wordpane$ RETURNING 1;''')
        if updated != "1":
            raise ValueError("A configuração do Dokploy mudou durante a publicação.")

    request = urllib.request.Request(
        f"http://127.0.0.1:3000/api/deploy/compose/{webhook}",
        data=b"{}", headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        result = json.load(response)
    if result.get("success") is False or result.get("error"):
        raise ValueError("O Dokploy rejeitou a solicitação de deploy.")

    print(f"Deploy de {version} solicitado ao Dokploy.", flush=True)
    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        try:
            if verified(health(), version, commit):
                running = command("docker", "inspect", "--format", "{{.Config.Image}}", CONTAINER)
                if running == target:
                    print(f"WordPane CRM {version} ({commit[:7]}) em produção.")
                    return
        except (OSError, subprocess.SubprocessError, ValueError, KeyError):
            pass
        time.sleep(5)
    raise ValueError("O CRM não confirmou a nova versão no tempo de verificação.")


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
    if not re.fullmatch(r"[A-Za-z0-9_]+", token):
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
