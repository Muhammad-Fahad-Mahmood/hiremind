from fastapi.testclient import TestClient

from app import taxonomy
from app.main import app

H = {"X-Internal-Key": "dev-internal-key"}


def n(s):
    return taxonomy.normalize(s)


def test_exact_and_alias_matches():
    assert n("Docker")["status"] == "exact"
    assert (n("reactjs")["canonical"], n("reactjs")["status"]) == ("React", "alias")
    assert n("Node")["canonical"] == "Node.js"
    assert n("k8s")["canonical"] == "Kubernetes"
    assert n("  mongo db ")["canonical"] == "MongoDB"
    assert n("Postgres")["canonical"] == "PostgreSQL"


def test_fuzzy_fixes_typos_but_not_different_skills():
    assert n("Kuberntes")["canonical"] == "Kubernetes"
    assert n("Postgresql")["canonical"] == "PostgreSQL"
    assert n("Java")["canonical"] == "Java"
    assert n("Javascript")["canonical"] == "JavaScript"
    assert n("Javas")["canonical"] != "JavaScript"


def test_unmapped_and_empty():
    assert n("Underwater basket weaving")["status"] == "unmapped"
    assert n("   ")["status"] == "empty"


def test_related_skills_are_symmetric():
    assert "TypeScript" in n("JavaScript")["related"]
    assert "JavaScript" in n("TypeScript")["related"]


def test_every_prototype_skill_is_in_the_taxonomy():
    proto = ["JavaScript", "Node.js", "Express.js", "MongoDB", "React", "REST APIs", "Git", "MySQL", "Postman", "Tailwind CSS", "Python", "TypeScript",
             "PostgreSQL", "Docker", "Redis", "AWS", "Jest", "Microservices", "GraphQL", "NestJS", "Firebase", "PHP", "Laravel", "Vue.js", "Django",
             "Redux", "HTML", "CSS", "Java", "Spring Boot", "Selenium", "Cypress", "Kubernetes", "Terraform", "Linux", "CI/CD", "Prometheus", "SQL",
             "Power BI", "Excel", "Pandas", "Tableau", "Next.js", "scikit-learn", "PyTorch", "Celery", "Flutter", "Dart"]
    assert [s for s in proto if n(s)["status"] != "exact"] == []


def test_taxonomy_size():
    s = taxonomy.stats()
    assert s["skills"] >= 375 and s["aliases"] >= 350


def test_search():
    names = [r["name"] for r in taxonomy.search("reac")]
    assert names[0] == "React" and "React Native" in names


def test_endpoints():
    c = TestClient(app)
    r = c.post("/v1/skills/normalize", json={"skills": ["reactjs", "docker", "nonsense skill xyz"]}, headers=H)
    assert [x["status"] for x in r.json()["results"]] == ["alias", "exact", "unmapped"]
    assert c.get("/v1/skills/search", params={"q": "post"}, headers=H).json()["results"][0]["name"] in ("PostgreSQL", "Postman", "PostgreSQL")
    assert c.post("/v1/skills/normalize", json={"skills": []}).status_code == 401
