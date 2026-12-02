"""Metadados por tarefa assíncrona. Não armazena conteúdo do perfil ou do cliente."""
from contextvars import ContextVar
from hashlib import sha256
import json

turn = ContextVar("response_trace", default=None)
model = ContextVar("response_model", default=None)


def start(conversation_id, profile):
    fields = (profile.agent_name, profile.tone, profile.instructions, profile.escalation_rules,
              profile.greeting, profile.role, sorted(profile.tools or ()), profile.kb_text)
    revision = sha256(json.dumps(fields, ensure_ascii=False).encode()).hexdigest()[:12]
    turn.set((conversation_id, profile.agent_name, revision))
    model.set(None)


def payload(conversation_id):
    current = turn.get()
    if not current or current[0] != conversation_id or not model.get():
        return {}
    return {"trace": {"agent": current[1], "profile": current[2], "model": model.get()}}
