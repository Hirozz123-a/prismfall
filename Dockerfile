FROM python:3.12-slim
WORKDIR /app
COPY server.py .
COPY docs ./docs
USER nobody
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
CMD ["python", "server.py", "--public"]
