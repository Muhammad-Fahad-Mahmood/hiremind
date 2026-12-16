from fastapi.testclient import TestClient

from app.embeddings import HashingEmbedder, VectorIndex, cosine
from app.main import app


def test_hashing_embedder_ranks_related_text_higher():
    e = HashingEmbedder()
    q, near, far = e.embed(["Node.js backend developer, REST APIs, MongoDB", "Backend engineer building REST APIs in Node.js with MongoDB", "Graphic designer, Figma, branding"])
    assert len(q) == 512 and abs(cosine(q, q) - 1) < 1e-9
    assert cosine(q, near) > cosine(q, far)


def test_vector_index_returns_nearest_first():
    e, idx = HashingEmbedder(), VectorIndex()
    docs = {"j1": "React frontend developer TypeScript", "j2": "Node.js backend REST APIs MongoDB", "j3": "Data analyst SQL Power BI"}
    for k, v in docs.items():
        idx.add(k, e.embed([v])[0])
    assert idx.search(e.embed(["backend APIs in Node.js"])[0], k=2)[0][0] == "j2"


def test_embed_route():
    res = TestClient(app).post("/v1/embed", json={"texts": ["hello world", "hi"]}, headers={"x-internal-key": "dev-internal-key"}).json()
    assert res["provider"] == "hashing" and len(res["vectors"]) == 2 and res["dim"] == 512
