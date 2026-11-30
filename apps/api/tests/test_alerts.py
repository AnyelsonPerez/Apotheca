"""Integration tests for the alerts router: expiry and depletion calculation."""
from datetime import date, datetime, timedelta, timezone

import pytest
import respx
from httpx import Response
from sqlalchemy.orm import sessionmaker

from apotheca_api.app import app
from apotheca_api.models import Lot, Medication, NotificationLog, User, Settings
from apotheca_api.routers import alerts as alerts_router


def _create_med_and_lot(db_session, user_id, quantity=10, expiry_date=None, daily_dose=None,
                        treatment_days=None, dose_start_date=None):
    """Create a medication + lot directly in the DB."""
    med = Medication(
        national_code="TEST001",
        name="Test Medication",
        barcode=None,
        laboratory="TestLab",
        dosage="100mg",
        prescription=False,
        active_ingredient_id=None,
        presentation_id=None,
    )
    # Need active ingredient and presentation due to FK
    from apotheca_api.models import ActiveIngredient, Presentation
    ai = ActiveIngredient(name="TestAI")
    pres = Presentation(name="TestPres")
    db_session.add_all([ai, pres])
    db_session.flush()
    med.active_ingredient_id = ai.id
    med.presentation_id = pres.id
    db_session.add(med)
    db_session.flush()

    lot = Lot(
        medication_id=med.id,
        user_id=user_id,
        quantity=quantity,
        expiry_date=expiry_date,
        daily_dose=daily_dose,
        treatment_days=treatment_days,
        dose_start_date=dose_start_date,
    )
    db_session.add(lot)
    db_session.commit()
    return med, lot


def _get_user_id(db_session):
    return db_session.query(User).filter(User.email == "test@example.com").first().id


@pytest.fixture
def background_db(monkeypatch, db_engine):
    """Background tasks use their own session; bind it to the test database."""
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    monkeypatch.setattr(alerts_router, "SessionLocal", TestingSessionLocal)


class TestAlertsAccess:
    def test_alerts_requires_auth(self, client):
        res = client.get("/api/alerts")
        assert res.status_code == 401


class TestExpiryAlerts:
    def test_no_alerts_when_no_lots(self, seeded_client, auth_headers):
        res = seeded_client.get("/api/alerts", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["expiry"] == []
        assert body["depletion"] == []

    def test_expiry_alert_within_warning_period(self, seeded_client, auth_headers, db_session):
        user_id = _get_user_id(db_session)
        expiry = datetime.now(timezone.utc) + timedelta(days=10)  # within 30-day warning
        _create_med_and_lot(db_session, user_id, quantity=5, expiry_date=expiry)
        res = seeded_client.get("/api/alerts", headers=auth_headers)
        body = res.json()
        assert len(body["expiry"]) == 1
        assert body["expiry"][0]["medication_name"] == "Test Medication"
        assert body["expiry"][0]["alert_type"] == "expiry"
        assert body["expiry"][0]["days_until_expiry"] <= 10
        assert body["expiry"][0]["days_until_expiry"] >= 9

    def test_no_expiry_alert_when_far_future(self, seeded_client, auth_headers, db_session):
        user_id = _get_user_id(db_session)
        expiry = datetime.now(timezone.utc) + timedelta(days=365)
        _create_med_and_lot(db_session, user_id, quantity=5, expiry_date=expiry)
        res = seeded_client.get("/api/alerts", headers=auth_headers)
        body = res.json()
        assert len(body["expiry"]) == 0

    def test_expired_lot_shows_alert(self, seeded_client, auth_headers, db_session):
        user_id = _get_user_id(db_session)
        expiry = datetime.now(timezone.utc) - timedelta(days=5)
        _create_med_and_lot(db_session, user_id, quantity=5, expiry_date=expiry)
        res = seeded_client.get("/api/alerts", headers=auth_headers)
        body = res.json()
        assert len(body["expiry"]) == 1
        assert body["expiry"][0]["days_until_expiry"] <= 0


class TestDepletionAlerts:
    def test_depletion_alert_when_low_days_left(self, seeded_client, auth_headers, db_session):
        user_id = _get_user_id(db_session)
        # 5 units / 1.0 daily dose, started today = 5 days left (< 7-day threshold)
        _create_med_and_lot(
            db_session, user_id,
            quantity=5, daily_dose=1.0,
            dose_start_date=date.today(),
        )
        res = seeded_client.get("/api/alerts", headers=auth_headers)
        body = res.json()
        assert len(body["depletion"]) == 1
        assert body["depletion"][0]["alert_type"] == "depletion"
        assert body["depletion"][0]["days_until_depleted"] == 5.0

    def test_no_depletion_alert_when_plenty_of_stock(self, seeded_client, auth_headers, db_session):
        user_id = _get_user_id(db_session)
        # 100 units / 1.0 = 100 days left (> 7-day threshold)
        _create_med_and_lot(
            db_session, user_id,
            quantity=100, daily_dose=1.0,
            dose_start_date=date.today(),
        )
        res = seeded_client.get("/api/alerts", headers=auth_headers)
        body = res.json()
        assert len(body["depletion"]) == 0

    def test_no_depletion_alert_when_no_daily_dose(self, seeded_client, auth_headers, db_session):
        user_id = _get_user_id(db_session)
        _create_med_and_lot(db_session, user_id, quantity=1, daily_dose=None)
        res = seeded_client.get("/api/alerts", headers=auth_headers)
        body = res.json()
        assert len(body["depletion"]) == 0

    def test_no_depletion_alert_when_zero_quantity(self, seeded_client, auth_headers, db_session):
        user_id = _get_user_id(db_session)
        _create_med_and_lot(
            db_session, user_id,
            quantity=0, daily_dose=1.0,
            dose_start_date=date.today(),
        )
        res = seeded_client.get("/api/alerts", headers=auth_headers)
        body = res.json()
        assert len(body["depletion"]) == 0


@pytest.mark.usefixtures("background_db")
class TestNtfyNotifications:
    def test_expired_lot_sends_ntfy_notification(self, seeded_client, auth_headers, db_session):
        """Expired lot with ntfy_url set → NotificationLog with status 'sent'."""
        # Enable ntfy by setting ntfy_url
        ntfy_row = db_session.query(Settings).filter(Settings.key == "ntfy_url").first()
        ntfy_row.value = "https://ntfy.example.com"
        db_session.commit()

        user_id = _get_user_id(db_session)
        expiry = datetime.now(timezone.utc) - timedelta(days=5)
        _med, lot = _create_med_and_lot(db_session, user_id, quantity=5, expiry_date=expiry)
        message = f" caducado: Test Medication (lote {lot.id[:8]})"

        with respx.mock:
            route = respx.post("https://ntfy.example.com/apotheca").mock(
                return_value=Response(200, json={"event": "up"})
            )
            res = seeded_client.get("/api/alerts", headers=auth_headers)

        assert res.status_code == 200
        assert route.called
        request = route.calls[0].request
        assert request.headers["Title"] == "Apotheca - expiry"
        assert request.headers["Tags"] == "pill,warning"
        assert request.content == message.encode()
        logs = db_session.query(NotificationLog).all()
        assert len(logs) == 1
        assert logs[0].status == "sent"
        assert logs[0].notification_type == "expiry"
        assert logs[0].message == message
        assert logs[0].lot_id == lot.id

    def test_low_stock_sends_depletion_notification(self, seeded_client, auth_headers, db_session):
        """A lot with <= 2 days left sends a depletion notification in the background."""
        ntfy_row = db_session.query(Settings).filter(Settings.key == "ntfy_url").first()
        ntfy_row.value = "https://ntfy.example.com"
        db_session.commit()

        user_id = _get_user_id(db_session)
        _med, lot = _create_med_and_lot(
            db_session, user_id,
            quantity=2, daily_dose=1.0,
            dose_start_date=date.today(),
        )
        message = " agotándose: Test Medication — 2.0 días restantes (2.0 u)"

        with respx.mock:
            route = respx.post("https://ntfy.example.com/apotheca").mock(
                return_value=Response(200, json={"event": "up"})
            )
            res = seeded_client.get("/api/alerts", headers=auth_headers)

        assert res.status_code == 200
        assert route.called
        request = route.calls[0].request
        assert request.headers["Title"] == "Apotheca - depletion"
        assert request.headers["Tags"] == "pill,warning"
        assert request.content == message.encode()
        logs = db_session.query(NotificationLog).all()
        assert len(logs) == 1
        assert logs[0].status == "sent"
        assert logs[0].notification_type == "depletion"
        assert logs[0].message == message
        assert logs[0].lot_id == lot.id

    def test_ntfy_disabled_when_no_url(self, seeded_client, auth_headers, db_session):
        """When ntfy_url is empty, no notification is sent."""
        # ntfy_url is empty by default from seed_settings
        user_id = _get_user_id(db_session)
        expiry = datetime.now(timezone.utc) - timedelta(days=5)
        _create_med_and_lot(db_session, user_id, quantity=5, expiry_date=expiry)

        res = seeded_client.get("/api/alerts", headers=auth_headers)
        assert res.status_code == 200
        logs = db_session.query(NotificationLog).all()
        assert len(logs) == 0

    def test_ntfy_failure_logs_failed_status(self, seeded_client, auth_headers, db_session):
        """When ntfy HTTP call fails, NotificationLog has status 'failed'."""
        from httpx import ConnectError

        ntfy_row = db_session.query(Settings).filter(Settings.key == "ntfy_url").first()
        ntfy_row.value = "https://ntfy.example.com"
        db_session.commit()

        user_id = _get_user_id(db_session)
        expiry = datetime.now(timezone.utc) - timedelta(days=5)
        _med, lot = _create_med_and_lot(db_session, user_id, quantity=5, expiry_date=expiry)

        with respx.mock:
            route = respx.post("https://ntfy.example.com/apotheca").mock(side_effect=ConnectError("connection refused"))
            res = seeded_client.get("/api/alerts", headers=auth_headers)

        assert res.status_code == 200
        assert route.called
        logs = db_session.query(NotificationLog).all()
        assert len(logs) == 1
        assert logs[0].status == "failed"
        assert logs[0].notification_type == "expiry"
        assert logs[0].lot_id == lot.id

    def test_ntfy_http_error_logs_failed_status(self, seeded_client, auth_headers, db_session):
        """A 5xx ntfy response is logged as 'failed' without raising out of the task."""
        ntfy_row = db_session.query(Settings).filter(Settings.key == "ntfy_url").first()
        ntfy_row.value = "https://ntfy.example.com"
        db_session.commit()

        user_id = _get_user_id(db_session)
        expiry = datetime.now(timezone.utc) - timedelta(days=5)
        _med, lot = _create_med_and_lot(db_session, user_id, quantity=5, expiry_date=expiry)

        with respx.mock:
            route = respx.post("https://ntfy.example.com/apotheca").mock(
                return_value=Response(500, text="Internal Server Error")
            )
            res = seeded_client.get("/api/alerts", headers=auth_headers)

        assert res.status_code == 200
        assert route.called
        logs = db_session.query(NotificationLog).all()
        assert len(logs) == 1
        assert logs[0].status == "failed"
        assert logs[0].notification_type == "expiry"
        assert logs[0].lot_id == lot.id
