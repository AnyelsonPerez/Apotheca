"""Integration tests for inventory, lots, and CIMA-medication creation.

CIMA HTTP calls are mocked via patch_cima fixture — no real network calls.
"""
import logging
from datetime import date, timedelta

import pytest

from apotheca_api.models import ActiveIngredient, Lot, Medication, Presentation, User
from apotheca_api.security import create_access_token, hash_password


class TestMedicationCRUD:
    def test_add_medication_from_cima(self, seeded_client, db_session, patch_cima, auth_headers):
        res = seeded_client.post(
            "/api/inventory/medications",
            json={"nregistro": "12345"},
            headers=auth_headers,
        )
        assert res.status_code == 201
        body = res.json()
        assert body["national_code"] == "12345"
        assert body["name"] == "Ibuprofeno Test 400mg"
        assert body["laboratory"] == "TestLab SA"
        assert body["active_ingredient_name"] == "Ibuprofeno"
        assert body["presentation_name"] == "Comprimido"

    def test_add_duplicate_medication_returns_existing(self, seeded_client, db_session, patch_cima, auth_headers):
        first = seeded_client.post("/api/inventory/medications", json={"nregistro": "12345"}, headers=auth_headers)
        second = seeded_client.post("/api/inventory/medications", json={"nregistro": "12345"}, headers=auth_headers)
        assert first.status_code == 201
        assert second.status_code == 201
        assert first.json()["id"] == second.json()["id"]

    def test_list_medications(self, seeded_client, db_session, patch_cima, auth_headers):
        seeded_client.post("/api/inventory/medications", json={"nregistro": "12345"}, headers=auth_headers)
        res = seeded_client.get("/api/inventory/medications", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert len(body) >= 1
        assert body[0]["name"] == "Ibuprofeno Test 400mg"

    def test_get_medication_by_id(self, seeded_client, db_session, patch_cima, auth_headers):
        create_res = seeded_client.post("/api/inventory/medications", json={"nregistro": "12345"}, headers=auth_headers)
        med_id = create_res.json()["id"]
        res = seeded_client.get(f"/api/inventory/medications/{med_id}", headers=auth_headers)
        assert res.status_code == 200
        assert res.json()["id"] == med_id

    def test_get_medication_not_found(self, seeded_client, auth_headers):
        res = seeded_client.get("/api/inventory/medications/nonexistent", headers=auth_headers)
        assert res.status_code == 404

    def test_delete_medication(self, seeded_client, db_session, patch_cima, auth_headers):
        create_res = seeded_client.post("/api/inventory/medications", json={"nregistro": "12345"}, headers=auth_headers)
        med_id = create_res.json()["id"]
        del_res = seeded_client.delete(f"/api/inventory/medications/{med_id}", headers=auth_headers)
        assert del_res.status_code == 204
        get_res = seeded_client.get(f"/api/inventory/medications/{med_id}", headers=auth_headers)
        assert get_res.status_code == 404


def _create_medication(seeded_client, patch_cima, auth_headers):
    """Helper: create a medication via the API and return its ID."""
    res = seeded_client.post("/api/inventory/medications", json={"nregistro": "12345"}, headers=auth_headers)
    assert res.status_code == 201, f"Failed to create medication: {res.json()}"
    return res.json()["id"]


def _create_extra_medication(db_session, code="54321"):
    """Add another catalog row directly (the CIMA mock has a single record)."""
    template = db_session.query(Medication).first()
    med = Medication(
        national_code=code,
        name="Segundo Medicamento",
        prescription=False,
        active_ingredient_id=template.active_ingredient_id,
        presentation_id=template.presentation_id,
    )
    db_session.add(med)
    db_session.commit()
    db_session.refresh(med)
    return med.id


def _create_other_user(db_session):
    """Return (user, auth headers) for a second authenticated user."""
    user = User(
        email="other@example.com",
        name="Other User",
        password_hash=hash_password("otherpassword123"),
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    token = create_access_token(user.id, extra={"email": user.email, "admin": user.is_admin})
    return user, {"Authorization": f"Bearer {token}"}


class TestLots:
    def test_create_lot(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        res = seeded_client.post("/api/inventory/lots", json={
            "medication_id": med_id,
            "quantity": 10,
            "expiry_date": "2027-12-31T00:00:00",
            "daily_dose": 2.0,
        }, headers=auth_headers)
        assert res.status_code == 201
        body = res.json()
        assert body["medication_id"] == med_id
        assert body["quantity"] == 10
        assert body["daily_dose"] == 2.0

    def test_create_lot_unknown_medication(self, seeded_client, auth_headers):
        res = seeded_client.post("/api/inventory/lots", json={
            "medication_id": "nonexistent",
            "quantity": 5,
        }, headers=auth_headers)
        assert res.status_code == 404

    def test_list_lots(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        seeded_client.post("/api/inventory/lots", json={
            "medication_id": med_id, "quantity": 10,
        }, headers=auth_headers)
        seeded_client.post("/api/inventory/lots", json={
            "medication_id": med_id, "quantity": 20,
        }, headers=auth_headers)
        res = seeded_client.get("/api/inventory/lots", headers=auth_headers)
        assert res.status_code == 200
        assert len(res.json()) == 2

    def test_list_lots_only_returns_current_user(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        seeded_client.post(
            "/api/inventory/lots", json={"medication_id": med_id, "quantity": 10}, headers=auth_headers
        )
        other_user, other_headers = _create_other_user(db_session)
        db_session.add(Lot(medication_id=med_id, user_id=other_user.id, quantity=999))
        db_session.commit()

        own = seeded_client.get("/api/inventory/lots", headers=auth_headers)
        assert own.status_code == 200
        assert len(own.json()) == 1
        assert all(lot["user_id"] != other_user.id for lot in own.json())

        other = seeded_client.get("/api/inventory/lots", headers=other_headers)
        assert other.status_code == 200
        assert [lot["quantity"] for lot in other.json()] == [999]

    def test_list_lots_pagination(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        for quantity in (10, 20, 30):
            seeded_client.post(
                "/api/inventory/lots",
                json={"medication_id": med_id, "quantity": quantity},
                headers=auth_headers,
            )

        all_ids = {lot["id"] for lot in seeded_client.get("/api/inventory/lots", headers=auth_headers).json()}
        assert len(all_ids) == 3

        first = seeded_client.get("/api/inventory/lots?limit=2", headers=auth_headers)
        second = seeded_client.get("/api/inventory/lots?limit=2&offset=2", headers=auth_headers)
        assert first.status_code == 200
        assert second.status_code == 200
        assert len(first.json()) == 2
        assert len(second.json()) == 1
        assert {lot["id"] for lot in first.json()} | {lot["id"] for lot in second.json()} == all_ids
        assert seeded_client.get("/api/inventory/lots?offset=3", headers=auth_headers).json() == []

    def test_list_lots_pagination_validation(self, seeded_client, auth_headers):
        assert seeded_client.get("/api/inventory/lots?limit=0", headers=auth_headers).status_code == 422
        assert seeded_client.get("/api/inventory/lots?offset=-1", headers=auth_headers).status_code == 422

    def test_update_lot(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        create_res = seeded_client.post("/api/inventory/lots", json={
            "medication_id": med_id, "quantity": 10,
        }, headers=auth_headers)
        lot_id = create_res.json()["id"]
        res = seeded_client.put(f"/api/inventory/lots/{lot_id}", json={"quantity": 50}, headers=auth_headers)
        assert res.status_code == 200
        assert res.json()["quantity"] == 50

    def test_update_lot_not_found(self, seeded_client, auth_headers):
        res = seeded_client.put("/api/inventory/lots/nonexistent", json={"quantity": 1}, headers=auth_headers)
        assert res.status_code == 404

    def test_delete_lot(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        create_res = seeded_client.post("/api/inventory/lots", json={
            "medication_id": med_id, "quantity": 10,
        }, headers=auth_headers)
        lot_id = create_res.json()["id"]
        del_res = seeded_client.delete(f"/api/inventory/lots/{lot_id}", headers=auth_headers)
        assert del_res.status_code == 204

    def test_delete_lot_not_found(self, seeded_client, auth_headers):
        res = seeded_client.delete("/api/inventory/lots/nonexistent", headers=auth_headers)
        assert res.status_code == 404


class TestInventory:
    def test_get_inventory_empty(self, seeded_client, auth_headers):
        res = seeded_client.get("/api/inventory", headers=auth_headers)
        assert res.status_code == 200
        assert res.json() == []

    def test_get_inventory_with_lots(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        seeded_client.post("/api/inventory/lots", json={
            "medication_id": med_id, "quantity": 10,
        }, headers=auth_headers)
        seeded_client.post("/api/inventory/lots", json={
            "medication_id": med_id, "quantity": 20,
        }, headers=auth_headers)
        res = seeded_client.get("/api/inventory", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert len(body) == 1
        assert body[0]["total_quantity"] == 30
        assert len(body[0]["lots"]) == 2

    def test_get_inventory_preserves_response_fields(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        seeded_client.post(
            "/api/inventory/lots",
            json={
                "medication_id": med_id,
                "quantity": 10,
                "daily_dose": 2.0,
                "dose_start_date": (date.today() - timedelta(days=1)).isoformat(),
            },
            headers=auth_headers,
        )

        body = seeded_client.get("/api/inventory", headers=auth_headers).json()
        assert len(body) == 1
        item = body[0]
        assert item["id"] == med_id
        assert item["active_ingredient_name"] == "Ibuprofeno"
        assert item["presentation_name"] == "Comprimido"
        assert item["total_quantity"] == 10
        assert item["lots"][0]["effective_quantity"] == 8.0

    def test_get_inventory_only_returns_current_user(self, seeded_client, db_session, patch_cima, auth_headers):
        med_id = _create_medication(seeded_client, patch_cima, auth_headers)
        seeded_client.post(
            "/api/inventory/lots", json={"medication_id": med_id, "quantity": 10}, headers=auth_headers
        )
        seeded_client.post(
            "/api/inventory/lots", json={"medication_id": med_id, "quantity": 20}, headers=auth_headers
        )
        other_user, other_headers = _create_other_user(db_session)
        db_session.add(Lot(medication_id=med_id, user_id=other_user.id, quantity=999))
        db_session.commit()

        own = seeded_client.get("/api/inventory", headers=auth_headers).json()
        assert len(own) == 1
        assert own[0]["total_quantity"] == 30
        assert len(own[0]["lots"]) == 2

        other = seeded_client.get("/api/inventory", headers=other_headers).json()
        assert len(other) == 1
        assert other[0]["total_quantity"] == 999
        assert [lot["quantity"] for lot in other[0]["lots"]] == [999]

    def test_get_inventory_pagination(self, seeded_client, db_session, patch_cima, auth_headers):
        first_med = _create_medication(seeded_client, patch_cima, auth_headers)
        seeded_client.post(
            "/api/inventory/lots",
            json={"medication_id": first_med, "quantity": 10},
            headers=auth_headers,
        )
        second_med = _create_extra_medication(db_session)
        seeded_client.post(
            "/api/inventory/lots",
            json={"medication_id": second_med, "quantity": 25},
            headers=auth_headers,
        )

        all_ids = {item["id"] for item in seeded_client.get("/api/inventory", headers=auth_headers).json()}
        assert all_ids == {first_med, second_med}

        page = seeded_client.get("/api/inventory?limit=1", headers=auth_headers)
        assert page.status_code == 200
        assert len(page.json()) == 1
        page_id = page.json()[0]["id"]
        assert page_id in all_ids
        assert len(page.json()[0]["lots"]) == 1

        next_page = seeded_client.get("/api/inventory?limit=1&offset=1", headers=auth_headers)
        assert next_page.status_code == 200
        assert len(next_page.json()) == 1
        assert next_page.json()[0]["id"] in all_ids - {page_id}
        assert seeded_client.get("/api/inventory?offset=2", headers=auth_headers).json() == []

    def test_get_inventory_pagination_validation(self, seeded_client, auth_headers):
        assert seeded_client.get("/api/inventory?limit=0", headers=auth_headers).status_code == 422
        assert seeded_client.get("/api/inventory?offset=-1", headers=auth_headers).status_code == 422


class TestPaginationDeterminism:
    @pytest.mark.parametrize("endpoint", ["/api/inventory/lots", "/api/inventory"])
    def test_pages_are_disjoint_complete_and_stable(
        self, seeded_client, db_session, patch_cima, auth_headers, endpoint
    ):
        first_med = _create_medication(seeded_client, patch_cima, auth_headers)
        if endpoint == "/api/inventory":
            medication_ids = [first_med] + [
                _create_extra_medication(db_session, code=code) for code in ("54321", "54322", "54323")
            ]
        else:
            medication_ids = [first_med] * 4
        for med_id in medication_ids:
            seeded_client.post(
                "/api/inventory/lots",
                json={"medication_id": med_id, "quantity": 1},
                headers=auth_headers,
            )

        def ids(query_string):
            res = seeded_client.get(f"{endpoint}?{query_string}", headers=auth_headers)
            assert res.status_code == 200
            return [item["id"] for item in res.json()]

        all_ids = ids("")
        assert len(all_ids) == 4
        page_one = ids("limit=2")
        page_two = ids("limit=2&offset=2")
        assert len(page_one) == 2
        assert len(page_two) == 2
        assert not set(page_one) & set(page_two)
        assert set(page_one) | set(page_two) == set(all_ids)
        assert page_one == all_ids[:2]
        assert page_two == all_ids[2:]
        assert ids("") == all_ids
        assert ids("limit=2") == page_one
        assert ids("limit=2&offset=2") == page_two


class TestUnauthenticatedAccess:
    def test_inventory_requires_auth(self, client):
        res = client.get("/api/inventory")
        assert res.status_code == 401

    def test_lots_requires_auth(self, client):
        res = client.get("/api/inventory/lots")
        assert res.status_code == 401

    def test_alerts_requires_auth(self, client):
        res = client.get("/api/alerts")
        assert res.status_code == 401


SECRET_DETAIL = "SUPER-SECRET-CIMA-UPSTREAM-DETAIL-9f3a"


class TestCimaErrorResponseSanitization:
    """Inventory CIMA failures return a stable 502 without upstream details."""

    def test_add_medication_from_cima_error_hides_exception_message(
        self, seeded_client, auth_headers, patch_cima, caplog
    ):
        async def raise_error(nregistro):
            raise RuntimeError(SECRET_DETAIL)

        patch_cima.get_medication = raise_error
        with caplog.at_level(logging.WARNING, logger="apotheca_api.routers.inventory"):
            res = seeded_client.post(
                "/api/inventory/medications",
                json={"nregistro": "99999"},
                headers=auth_headers,
            )

        assert res.status_code == 502
        assert res.json() == {"detail": "Error CIMA"}
        assert SECRET_DETAIL not in res.text
        assert "CIMA request failed" in caplog.text
        assert SECRET_DETAIL in caplog.text
