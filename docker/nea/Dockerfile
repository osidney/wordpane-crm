FROM ghcr.io/kevinrivm/nea-agent:2.0.2@sha256:afff9ca086c6acd01e7689f46137bfbc89035ecd71baf1e1c264f1715908716e
USER root
COPY portal.py /app/app/portal.py
COPY response_trace.py /app/app/response_trace.py
COPY localize.py /tmp/localize.py
RUN python /tmp/localize.py && rm /tmp/localize.py
USER 10001:10001
