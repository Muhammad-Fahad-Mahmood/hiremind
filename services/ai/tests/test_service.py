from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_is_public():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    assert r.headers["x-request-id"]


def test_internal_key_required():
    assert client.get("/v1/ping").status_code == 401
    r = client.get("/v1/ping", headers={"X-Internal-Key": "dev-internal-key", "X-Request-Id": "req-12345678"})
    assert r.status_code == 200
    assert r.headers["x-request-id"] == "req-12345678"
