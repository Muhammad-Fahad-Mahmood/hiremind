FROM python:3.12-slim
WORKDIR /srv
# Tesseract for OCR of scanned resumes
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app app
COPY eval/results eval/results
EXPOSE 8000
RUN useradd -m ai && chown -R ai /srv
USER ai
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
