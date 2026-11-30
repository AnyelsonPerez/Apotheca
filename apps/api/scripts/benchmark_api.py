"""Micro-benchmark of read endpoints with an in-memory SQLite database.

Run from apps/api:
    $env:PYTHONPATH='src'; uv run python scripts/benchmark_api.py

Measures in-process latency (TestClient), so it excludes network and uvicorn overhead.
"""
from __future__ import annotations
from datetime import date, datetime, timedelta
import statistics, time
from contextlib import asynccontextmanager
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from apotheca_api.app import app
from apotheca_api.database import Base, get_db
from apotheca_api.models import ActiveIngredient, Lot, Medication, Presentation, Settings, User
from apotheca_api.seed import seed_settings
from apotheca_api.security import create_access_token

@asynccontextmanager
async def noop(app):
    yield

engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
Base.metadata.create_all(bind=engine)
Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
db = Session()
seed_settings(db)
user = User(email="bench@example.com", name="Bench", password_hash="x")
db.add(user); db.flush()
ai = ActiveIngredient(name="Ibuprofeno"); db.add(ai); db.flush()
pres = Presentation(name="Comprimido"); db.add(pres); db.flush()
for i in range(20):
    m = Medication(national_code=f"n{i:05d}", name=f"Medicamento {i}", active_ingredient_id=ai.id, presentation_id=pres.id)
    db.add(m); db.flush()
    for j in range(10):
        db.add(Lot(medication_id=m.id, user_id=user.id, quantity=10, daily_dose=1, treatment_days=30, dose_start_date=date.today() - timedelta(days=5)))
db.commit()
token = create_access_token(user.id, extra={"email": user.email, "admin": False})
headers = {"Authorization": f"Bearer {token}"}
def override_db():
    yield db

app.dependency_overrides[get_db] = override_db
app.router.lifespan_context = noop
with TestClient(app) as client:
    for path in ["/api/health", "/api/inventory", "/api/alerts", "/api/inventory/lots"]:
        client.get(path, headers=headers)
        samples = []
        for _ in range(30):
            t0 = time.perf_counter()
            r = client.get(path, headers=headers)
            samples.append((time.perf_counter() - t0) * 1000)
            assert r.status_code == 200, (path, r.status_code, r.text[:200])
        samples.sort()
        print(f"{path} p50={statistics.median(samples):.2f}ms p95={samples[int(len(samples)*0.95)-1]:.2f}ms max={max(samples):.2f}ms")
