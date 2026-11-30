"""Issue #6 — Medicamentos sin Receta.

Verifies that the backend maps CIMA's ``receta`` and ``cpresc`` fields faithfully
to the local model, with no filtering or restriction by prescription type.

Test data mirrors the real CIMA API:
  - OTC drug:      receta=False, cpresc="Sin Receta"
  - Prescription:  receta=True,  cpresc="Medicamento Sujeto A Prescripción Médica..."
"""
import json

from apotheca_api.models import Medication


class TestAddOTCMedication:
    """Adding an OTC medication (sin receta) must work and map fields correctly."""

    def test_add_otc_medication_prescription_false(
        self, seeded_client, db_session, patch_cima, auth_headers
    ):
        """receta=False from CIMA → prescription=False in the local model."""
        res = seeded_client.post(
            "/api/inventory/medications",
            json={"nregistro": "12345"},
            headers=auth_headers,
        )
        assert res.status_code == 201
        assert res.json()["prescription"] is False

    def test_add_otc_medication_stores_cpresc(
        self, seeded_client, db_session, patch_cima, auth_headers
    ):
        """The cpresc value from CIMA must be stored as a column on Medication."""
        seeded_client.post(
            "/api/inventory/medications",
            json={"nregistro": "12345"},
            headers=auth_headers,
        )
        med = db_session.query(Medication).filter(Medication.national_code == "12345").first()
        assert med is not None
        assert med.cpresc == "Sin Receta"

    def test_add_otc_medication_stores_receta_as_prescription(
        self, seeded_client, db_session, patch_cima, auth_headers
    ):
        """prescription must come from receta, not from cpresc string comparison."""
        med = db_session.query(Medication).filter(Medication.national_code == "12345").first()
        # Not yet created
        assert med is None

        seeded_client.post(
            "/api/inventory/medications",
            json={"nregistro": "12345"},
            headers=auth_headers,
        )

        med = db_session.query(Medication).filter(Medication.national_code == "12345").first()
        assert med is not None
        assert med.prescription is False


class TestAddPrescriptionMedication:
    """Adding a prescription medication (con receta) must also work."""

    def test_add_prescription_medication_prescription_true(
        self, seeded_client, db_session, patch_cima, mock_cima_medication_prescription, auth_headers
    ):
        """receta=True from CIMA → prescription=True in the local model."""
        patch_cima._med = mock_cima_medication_prescription
        res = seeded_client.post(
            "/api/inventory/medications",
            json={"nregistro": "80699"},
            headers=auth_headers,
        )
        assert res.status_code == 201
        assert res.json()["prescription"] is True

    def test_add_prescription_medication_stores_cpresc(
        self, seeded_client, db_session, patch_cima, mock_cima_medication_prescription, auth_headers
    ):
        """The full cpresc string must be stored, not just a boolean derivation."""
        patch_cima._med = mock_cima_medication_prescription
        seeded_client.post(
            "/api/inventory/medications",
            json={"nregistro": "80699"},
            headers=auth_headers,
        )
        med = db_session.query(Medication).filter(Medication.national_code == "80699").first()
        assert med is not None
        assert med.cpresc == "Medicamento Sujeto A Prescripción Médica. Psicótropos"


class TestCimaSearchResponseFields:
    """The /cima/search response must include receta and cpresc from CIMA."""

    def test_search_response_includes_receta(
        self, seeded_client, auth_headers, patch_cima, mock_cima_search_response
    ):
        patch_cima._search = mock_cima_search_response
        res = seeded_client.get("/api/cima/search?nombre=Ibuprofeno", headers=auth_headers)
        assert res.status_code == 200
        cima_results = res.json()["cima"]
        assert len(cima_results) == 1
        assert cima_results[0]["receta"] is False

    def test_search_response_includes_cpresc(
        self, seeded_client, auth_headers, patch_cima, mock_cima_search_response
    ):
        patch_cima._search = mock_cima_search_response
        res = seeded_client.get("/api/cima/search?nombre=Ibuprofeno", headers=auth_headers)
        assert res.status_code == 200
        cima_results = res.json()["cima"]
        assert len(cima_results) == 1
        assert cima_results[0]["cpresc"] == "Sin Receta"

    def test_search_response_includes_receta_for_prescription(
        self, seeded_client, auth_headers, patch_cima
    ):
        """When CIMA returns receta=True, the search response must reflect it."""
        patch_cima._search = {
            "resultados": [
                {
                    "nregistro": "80699",
                    "nombre": "Diazepam Test 10mg",
                    "pactivos": "Diazepam",
                    "labtitular": "Cinfa",
                    "dosis": "10 mg",
                    "cpresc": "Medicamento Sujeto A Prescripción Médica. Psicótropos",
                    "receta": True,
                    "comerc": True,
                }
            ],
            "totalResultados": 1,
            "pagina": 1,
            "tamPagina": 25,
        }
        res = seeded_client.get("/api/cima/search?nombre=Diazepam", headers=auth_headers)
        assert res.status_code == 200
        cima_results = res.json()["cima"]
        assert len(cima_results) == 1
        assert cima_results[0]["receta"] is True


class TestCimaBarcodeResponseFields:
    """The /cima/barcode/{cn} response must include receta from CIMA."""

    def test_barcode_response_includes_receta(
        self, seeded_client, auth_headers, patch_cima, mock_cima_search_response
    ):
        patch_cima._search = mock_cima_search_response
        res = seeded_client.get("/api/cima/barcode/679489", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["receta"] is False

    def test_barcode_response_includes_receta_prescription(
        self, seeded_client, auth_headers, patch_cima, mock_cima_medication_prescription
    ):
        """When barcode lookup returns a prescription drug, receta=True."""
        patch_cima._med = mock_cima_medication_prescription
        patch_cima._search = {
            "resultados": [],
            "totalResultados": 0,
            "pagina": 1,
            "tamPagina": 25,
        }
        res = seeded_client.get("/api/cima/barcode/80699", headers=auth_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["receta"] is True


class TestMedicationResponseSchema:
    """MedicationResponse must expose cpresc."""

    def test_medication_response_includes_cpresc(
        self, seeded_client, db_session, patch_cima, auth_headers
    ):
        seeded_client.post(
            "/api/inventory/medications",
            json={"nregistro": "12345"},
            headers=auth_headers,
        )
        res = seeded_client.get("/api/inventory/medications", headers=auth_headers)
        assert res.status_code == 200
        meds = res.json()
        assert len(meds) >= 1
        assert meds[0]["cpresc"] == "Sin Receta"
