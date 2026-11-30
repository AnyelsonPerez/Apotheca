"""Integration tests for the CIMA router: search, barcode lookup, and medication detail."""
import json
import logging

import httpx

from apotheca_api.models import ActiveIngredient, Lot, Medication, Presentation, User


def _get_user_id(db_session):
    return db_session.query(User).filter(User.email == "test@example.com").first().id


def _create_med_and_lot(db_session, user_id, national_code="TEST001", name="Test Medication",
                        active_ingredient="TestAI", quantity=10):
    """Create a medication + lot directly in the DB for local inventory tests."""
    ai = ActiveIngredient(name=active_ingredient)
    pres = Presentation(name="Comprimido")
    db_session.add_all([ai, pres])
    db_session.flush()
    med = Medication(
        national_code=national_code,
        name=name,
        laboratory="TestLab SA",
        dosage="400 mg",
        prescription=False,
        active_ingredient_id=ai.id,
        presentation_id=pres.id,
    )
    db_session.add(med)
    db_session.flush()
    lot = Lot(
        medication_id=med.id,
        user_id=user_id,
        quantity=quantity,
    )
    db_session.add(lot)
    db_session.commit()
    return med, lot


class TestCimaSearchAccess:
    def test_search_requires_auth(self, client):
        res = client.get("/api/cima/search?nombre=test")
        assert res.status_code == 401


class TestCimaSearch:
    def test_search_by_nombre_with_results(self, seeded_client, auth_headers, patch_cima, mock_cima_search_response):
        patch_cima._search = mock_cima_search_response
        res = seeded_client.get("/api/cima/search?nombre=Ibuprofeno", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert len(body["cima"]) == 1
        assert body["cima"][0]["nombre"] == "Ibuprofeno Test 400mg"
        assert body["cima"][0]["nregistro"] == "12345"
        assert body["total_cima"] == 1

    def test_search_by_pactivos(self, seeded_client, auth_headers, patch_cima, mock_cima_search_response):
        patch_cima._search = mock_cima_search_response
        res = seeded_client.get("/api/cima/search?pactivos=Ibuprofeno", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert len(body["cima"]) == 1
        assert body["cima"][0]["pactivos"] == "Ibuprofeno"

    def test_search_requires_nombre_or_pactivos(self, seeded_client, auth_headers, patch_cima):
        res = seeded_client.get("/api/cima/search", headers=auth_headers)
        assert res.status_code == 400
        assert "nombre" in res.json()["detail"].lower() or "pactivos" in res.json()["detail"].lower()

    def test_search_with_local_inventory_results(self, seeded_client, auth_headers, db_session, patch_cima):
        user_id = _get_user_id(db_session)
        _create_med_and_lot(
            db_session, user_id,
            national_code="LOCAL001",
            name="Ibuprofeno Local 200mg",
            active_ingredient="Ibuprofeno",
        )
        res = seeded_client.get("/api/cima/search?nombre=Ibuprofeno", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert len(body["inventory"]) == 1
        assert body["inventory"][0]["nombre"] == "Ibuprofeno Local 200mg"
        assert body["inventory"][0]["in_inventory"] is True
        assert "medication_id" in body["inventory"][0]

    def test_multi_word_search_filters_cima(self, seeded_client, auth_headers, patch_cima):
        patch_cima._search = {
            "resultados": [
                {"nregistro": "111", "nombre": "Ibuprofeno Test 400mg", "pactivos": "Ibuprofeno"},
                {"nregistro": "222", "nombre": "Ibuprofeno Other", "pactivos": "Paracetamol"},
            ],
            "totalResultados": 2,
            "pagina": 1,
            "tamPagina": 25,
        }
        res = seeded_client.get("/api/cima/search?nombre=ibuprofeno%20test", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert len(body["cima"]) == 1
        assert body["cima"][0]["nregistro"] == "111"

    def test_search_cima_in_inventory_flag(self, seeded_client, auth_headers, db_session, patch_cima, mock_cima_search_response):
        """When a CIMA result matches a local inventory med, in_inventory should be True."""
        user_id = _get_user_id(db_session)
        _create_med_and_lot(
            db_session, user_id,
            national_code="12345",
            name="Ibuprofeno Local",
            active_ingredient="Ibuprofeno",
        )
        patch_cima._search = mock_cima_search_response
        res = seeded_client.get("/api/cima/search?nombre=Ibuprofeno", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        cima_results = body["cima"]
        assert len(cima_results) == 1
        assert cima_results[0]["nregistro"] == "12345"
        assert cima_results[0]["in_inventory"] is True

    def test_search_cima_error_returns_502(self, seeded_client, auth_headers, patch_cima):
        """When the CIMA client raises, the API returns 502."""
        async def raise_error(nombre, page=1, page_size=25):
            raise RuntimeError("connection refused")
        patch_cima.search_by_name = raise_error
        res = seeded_client.get("/api/cima/search?nombre=test", headers=auth_headers)
        assert res.status_code == 502


class TestCimaBarcode:
    def test_barcode_requires_auth(self, client):
        res = client.get("/api/cima/barcode/123456")
        assert res.status_code == 401

    def test_barcode_ean13_extracts_cn(self, seeded_client, auth_headers, patch_cima, mock_cima_search_response):
        recorded_cn = []

        async def recording_search_by_cn(cn):
            recorded_cn.append(cn)
            return mock_cima_search_response

        patch_cima.search_by_cn = recording_search_by_cn

        # 8470006794890 — EAN-13: CN = digits[6:12] = "679489"
        res = seeded_client.get("/api/cima/barcode/8470006794890", headers=auth_headers)
        assert res.status_code == 200
        assert recorded_cn == ["679489"]
        body = res.json()
        assert body["nregistro"] == "12345"

    def test_barcode_6digit_cn(self, seeded_client, auth_headers, patch_cima, mock_cima_search_response):
        recorded_cn = []

        async def recording_search_by_cn(cn):
            recorded_cn.append(cn)
            return mock_cima_search_response

        patch_cima.search_by_cn = recording_search_by_cn

        res = seeded_client.get("/api/cima/barcode/679489", headers=auth_headers)
        assert res.status_code == 200
        assert recorded_cn == ["679489"]

    def test_barcode_not_found(self, seeded_client, auth_headers, patch_cima):
        patch_cima._med = {"error": "Not found"}
        res = seeded_client.get("/api/cima/barcode/999999", headers=auth_headers)
        assert res.status_code == 404

    def test_barcode_in_inventory(self, seeded_client, auth_headers, db_session, patch_cima, mock_cima_search_response):
        user_id = _get_user_id(db_session)
        _create_med_and_lot(db_session, user_id, national_code="12345", quantity=15)
        patch_cima._search = mock_cima_search_response
        res = seeded_client.get("/api/cima/barcode/679489", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["in_inventory"] is True
        assert body["medication_id"] is not None
        assert body["total_quantity"] == 15

    def test_barcode_nregistro_fallback(self, seeded_client, auth_headers, patch_cima):
        """When search_by_cn returns nothing, fall back to get_medication with raw digits."""
        res = seeded_client.get("/api/cima/barcode/12345", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["nregistro"] == "12345"
        assert body["in_inventory"] is False

    def test_barcode_cn_success_does_not_fall_back(
        self, seeded_client, auth_headers, patch_cima, mock_cima_search_response
    ):
        """A successful CN lookup uses the first result without an nregistro fallback."""
        cn_calls = []
        fallback_calls = []

        async def recording_search_by_cn(cn):
            cn_calls.append(cn)
            return mock_cima_search_response

        async def unexpected_fallback(nregistro):
            fallback_calls.append(nregistro)
            return {"error": "should not be called"}

        patch_cima.search_by_cn = recording_search_by_cn
        patch_cima.get_medication = unexpected_fallback

        # EAN-13: CN is digits[6:12] -> "679489".
        res = seeded_client.get("/api/cima/barcode/8470006794890", headers=auth_headers)

        assert res.status_code == 200
        assert cn_calls == ["679489"]
        assert fallback_calls == []
        body = res.json()
        assert body["nregistro"] == "12345"
        assert body["nombre"] == "Ibuprofeno Test 400mg"
        assert body["in_inventory"] is False

    def test_barcode_nregistro_fallback_uses_raw_digits(self, seeded_client, auth_headers, patch_cima):
        """Empty CN results fall back to /medicamento with the unmodified input."""
        patch_cima._search = {"resultados": [], "totalResultados": 0, "pagina": 1, "tamPagina": 25}
        looked_up = []

        async def recording_get_medication(nregistro):
            looked_up.append(nregistro)
            return {"nregistro": "12345", "nombre": "Fallback Med"}

        patch_cima.get_medication = recording_get_medication

        res = seeded_client.get("/api/cima/barcode/12345", headers=auth_headers)

        assert res.status_code == 200
        assert looked_up == ["12345"]
        body = res.json()
        assert body["nregistro"] == "12345"
        assert body["nombre"] == "Fallback Med"

    def test_barcode_404_when_cn_and_fallback_have_no_results(self, seeded_client, auth_headers, patch_cima):
        patch_cima._search = {"resultados": [], "totalResultados": 0, "pagina": 1, "tamPagina": 25}
        patch_cima._med = {"error": "Not found"}

        res = seeded_client.get("/api/cima/barcode/999999", headers=auth_headers)

        assert res.status_code == 404
        assert "999999" in res.json()["detail"]

    def test_barcode_without_digits_returns_404_without_upstream_calls(
        self, seeded_client, auth_headers, patch_cima
    ):
        calls = []

        async def recording_search_by_cn(cn):
            calls.append(("cn", cn))
            return {}

        async def recording_get_medication(nregistro):
            calls.append(("detail", nregistro))
            return {}

        patch_cima.search_by_cn = recording_search_by_cn
        patch_cima.get_medication = recording_get_medication

        res = seeded_client.get("/api/cima/barcode/no-digits", headers=auth_headers)

        assert res.status_code == 404
        assert calls == []


class TestCimaMedicationDetail:
    def test_detail_requires_auth(self, client):
        res = client.get("/api/cima/12345")
        assert res.status_code == 401

    def test_detail_cached_in_db(self, seeded_client, auth_headers, db_session, patch_cima):
        user_id = _get_user_id(db_session)
        med, _ = _create_med_and_lot(db_session, user_id, national_code="12345")
        cached_data = {"nregistro": "12345", "nombre": "Cached Med", "pactivos": "Ibuprofeno"}
        med.CIMA_data = json.dumps(cached_data)
        db_session.commit()

        res = seeded_client.get("/api/cima/12345", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["nombre"] == "Cached Med"

    def test_detail_fetched_from_cima(self, seeded_client, auth_headers, patch_cima):
        """No cached medication — fetches from CIMA."""
        res = seeded_client.get("/api/cima/12345", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["nregistro"] == "12345"
        assert body["nombre"] == "Ibuprofeno Test 400mg"

    def test_detail_not_found_in_cima(self, seeded_client, auth_headers, patch_cima):
        patch_cima._med = {"error": "Not found"}
        res = seeded_client.get("/api/cima/nonexistent", headers=auth_headers)
        assert res.status_code == 404


SECRET_DETAIL = "SUPER-SECRET-CIMA-UPSTREAM-DETAIL-9f3a"


class TestCimaErrorResponseSanitization:
    """502 responses stay stable and never echo upstream exception text."""

    def test_search_error_hides_exception_message(self, seeded_client, auth_headers, patch_cima, caplog):
        async def raise_error(nombre, page=1, page_size=25):
            raise RuntimeError(SECRET_DETAIL)

        patch_cima.search_by_name = raise_error
        with caplog.at_level(logging.WARNING, logger="apotheca_api.routers.cima"):
            res = seeded_client.get("/api/cima/search?nombre=test", headers=auth_headers)

        assert res.status_code == 502
        assert res.json() == {"detail": "Error consultando CIMA"}
        assert SECRET_DETAIL not in res.text
        assert "CIMA request failed" in caplog.text
        assert SECRET_DETAIL in caplog.text

    def test_barcode_cn_error_hides_exception_message(self, seeded_client, auth_headers, patch_cima):
        async def raise_error(cn):
            raise RuntimeError(SECRET_DETAIL)

        patch_cima.search_by_cn = raise_error
        res = seeded_client.get("/api/cima/barcode/679489", headers=auth_headers)

        assert res.status_code == 502
        assert res.json() == {"detail": "Error consultando CIMA"}
        assert SECRET_DETAIL not in res.text

    def test_barcode_fallback_error_hides_exception_message(self, seeded_client, auth_headers, patch_cima):
        patch_cima._search = {"resultados": [], "totalResultados": 0, "pagina": 1, "tamPagina": 25}

        async def raise_error(nregistro):
            raise RuntimeError(SECRET_DETAIL)

        patch_cima.get_medication = raise_error
        res = seeded_client.get("/api/cima/barcode/12345", headers=auth_headers)

        assert res.status_code == 502
        assert res.json() == {"detail": "Error consultando CIMA"}
        assert SECRET_DETAIL not in res.text

    def test_detail_error_hides_exception_message(self, seeded_client, auth_headers, patch_cima):
        async def raise_error(nregistro):
            raise RuntimeError(SECRET_DETAIL)

        patch_cima.get_medication = raise_error
        res = seeded_client.get("/api/cima/12345", headers=auth_headers)

        assert res.status_code == 502
        assert res.json() == {"detail": "Error consultando CIMA"}
        assert SECRET_DETAIL not in res.text

    def test_detail_http_status_error_hides_exception_message(self, seeded_client, auth_headers, patch_cima):
        async def raise_error(nregistro):
            raise httpx.HTTPStatusError(
                SECRET_DETAIL,
                request=httpx.Request("GET", "https://cima.example/medicamento"),
                response=httpx.Response(502),
            )

        patch_cima.get_medication = raise_error
        res = seeded_client.get("/api/cima/12345", headers=auth_headers)

        assert res.status_code == 502
        assert res.json() == {"detail": "Error consultando CIMA"}
        assert SECRET_DETAIL not in res.text

    def test_barcode_cn_http_status_error_returns_sanitized_502(self, seeded_client, auth_headers, patch_cima):
        async def raise_error(cn):
            raise httpx.HTTPStatusError(
                SECRET_DETAIL,
                request=httpx.Request("GET", "https://cima.example/medicamentos"),
                response=httpx.Response(503),
            )

        patch_cima.search_by_cn = raise_error
        res = seeded_client.get("/api/cima/barcode/679489", headers=auth_headers)

        assert res.status_code == 502
        assert res.json() == {"detail": "Error consultando CIMA"}
        assert SECRET_DETAIL not in res.text

    def test_barcode_fallback_http_status_error_returns_sanitized_502(
        self, seeded_client, auth_headers, patch_cima
    ):
        patch_cima._search = {"resultados": [], "totalResultados": 0, "pagina": 1, "tamPagina": 25}

        async def raise_error(nregistro):
            raise httpx.HTTPStatusError(
                SECRET_DETAIL,
                request=httpx.Request("GET", "https://cima.example/medicamento"),
                response=httpx.Response(500),
            )

        patch_cima.get_medication = raise_error
        res = seeded_client.get("/api/cima/barcode/12345", headers=auth_headers)

        assert res.status_code == 502
        assert res.json() == {"detail": "Error consultando CIMA"}
        assert SECRET_DETAIL not in res.text

    def test_detail_http_status_error_maps_any_upstream_status_to_sanitized_502(
        self, seeded_client, auth_headers, patch_cima
    ):
        async def raise_error(nregistro):
            raise httpx.HTTPStatusError(
                SECRET_DETAIL,
                request=httpx.Request("GET", "https://cima.example/medicamento"),
                response=httpx.Response(503),
            )

        patch_cima.get_medication = raise_error
        res = seeded_client.get("/api/cima/12345", headers=auth_headers)

        assert res.status_code == 502
        assert res.json() == {"detail": "Error consultando CIMA"}
        assert SECRET_DETAIL not in res.text
