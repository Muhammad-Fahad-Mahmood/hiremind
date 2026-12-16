import os

# Tests never download models or call real LLMs.
os.environ.setdefault("EMBEDDINGS_PROVIDER", "hashing")
os.environ.setdefault("LLM_PROVIDER", "mock")
