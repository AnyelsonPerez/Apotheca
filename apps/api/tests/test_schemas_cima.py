"""Unit tests for CIMA Pydantic schemas: validation, defaults, and optional fields."""
import pytest
from pydantic import ValidationError

from apotheca_api.schemas_cima import (
    CimaActiveIngredient,
    CimaMedicationDetail,
    CimaMedicationSummary,
    CimaPresentation,
    CimaSearchResponse,
    CimaSearchResult,
)


class TestCimaSearchResult:
    def test_minimal_with_required_fields(self):
        result = CimaSearchResult(nregistro="12345", nombre="Ibuprofeno")
        assert result.nregistro == "12345"
        assert result.nombre == "Ibuprofeno"

    def test_optional_fields_default_none(self):
        result = CimaSearchResult(nregistro="12345", nombre="Test")
        assert result.labtitular is None
        assert result.cpresc is None
        assert result.Comerc is None
        assert result.receta is None
        assert result.generico is None
        assert result.formaFarmaceuticaSimplificada is None
        assert result.dosis is None
        assert result.viasAdministracion is None

    def test_all_fields_populated(self):
        result = CimaSearchResult(
            nregistro="12345",
            nombre="Ibuprofeno",
            labtitular="Lab SA",
            cpresc="Sin Receta",
            Comerc=True,
            receta=False,
            generico=True,
            formaFarmaceuticaSimplificada={"nombre": "Comprimido"},
            dosis="400 mg",
            viasAdministracion=["Oral"],
        )
        assert result.labtitular == "Lab SA"
        assert result.Comerc is True
        assert result.formaFarmaceuticaSimplificada == {"nombre": "Comprimido"}
        assert result.viasAdministracion == ["Oral"]

    def test_missing_nregistro_raises(self):
        with pytest.raises(ValidationError):
            CimaSearchResult(nombre="Test")  # type: ignore[reportCallIssue]

    def test_missing_nombre_raises(self):
        with pytest.raises(ValidationError):
            CimaSearchResult(nregistro="12345")  # type: ignore[reportCallIssue]


class TestCimaSearchResponse:
    def test_all_fields_none_by_default(self):
        response = CimaSearchResponse()
        assert response.resultados is None
        assert response.totalResultados is None
        assert response.pagina is None
        assert response.tamPagina is None

    def test_with_resultados(self):
        result = CimaSearchResult(nregistro="12345", nombre="Test")
        response = CimaSearchResponse(
            resultados=[result],
            totalResultados=1,
            pagina=1,
            tamPagina=25,
        )
        assert response.resultados is not None
        assert len(response.resultados) == 1
        assert response.totalResultados == 1


class TestCimaPresentation:
    def test_all_fields_optional(self):
        pres = CimaPresentation()
        assert pres.cn is None
        assert pres.nombre is None
        assert pres.estado is None
        assert pres.fechaComer is None
        assert pres.fechaSusp is None

    def test_with_values(self):
        pres = CimaPresentation(
            cn="679489", nombre="Caja 30", estado="Autorizado",
            fechaComer=20200101, fechaSusp=20211231,
        )
        assert pres.cn == "679489"
        assert pres.estado == "Autorizado"


class TestCimaActiveIngredient:
    def test_all_fields_optional(self):
        ai = CimaActiveIngredient()
        assert ai.id is None
        assert ai.codigo is None
        assert ai.nombre is None
        assert ai.cantidad is None
        assert ai.unidad is None
        assert ai.orden is None

    def test_with_values(self):
        ai = CimaActiveIngredient(
            id=1, codigo="001", nombre="Ibuprofeno",
            cantidad="400", unidad="mg", orden=1,
        )
        assert ai.id == 1
        assert ai.nombre == "Ibuprofeno"


class TestCimaMedicationDetail:
    def test_minimal_with_required_fields(self):
        detail = CimaMedicationDetail(nregistro="12345", nombre="Ibuprofeno")
        assert detail.nregistro == "12345"
        assert detail.nombre == "Ibuprofeno"

    def test_optional_fields_default_none(self):
        detail = CimaMedicationDetail(nregistro="12345", nombre="Test")
        assert detail.pactivos is None
        assert detail.labtitular is None
        assert detail.cpresc is None
        assert detail.comerc is None
        assert detail.dosis is None
        assert detail.presentaciones is None
        assert detail.principiosActivos is None

    def test_with_nested_lists(self):
        detail = CimaMedicationDetail(
            nregistro="12345",
            nombre="Ibuprofeno",
            presentaciones=[CimaPresentation(cn="679489", nombre="Caja 30")],
            principiosActivos=[CimaActiveIngredient(nombre="Ibuprofeno", cantidad="400")],
            docs=["doc1.pdf"],
            fotos=["foto1.jpg"],
        )
        assert detail.presentaciones is not None
        assert len(detail.presentaciones) == 1
        assert detail.presentaciones[0].cn == "679489"
        assert detail.principiosActivos is not None
        assert len(detail.principiosActivos) == 1
        assert detail.docs == ["doc1.pdf"]
        assert detail.fotos == ["foto1.jpg"]

    def test_missing_nregistro_raises(self):
        with pytest.raises(ValidationError):
            CimaMedicationDetail(nombre="Test")  # type: ignore[reportCallIssue]

    def test_missing_nombre_raises(self):
        with pytest.raises(ValidationError):
            CimaMedicationDetail(nregistro="12345")  # type: ignore[reportCallIssue]


class TestCimaMedicationSummary:
    def test_minimal_with_required_fields(self):
        summary = CimaMedicationSummary(nregistro="12345", nombre="Ibuprofeno")
        assert summary.nregistro == "12345"
        assert summary.nombre == "Ibuprofeno"

    def test_optional_fields_default_none(self):
        summary = CimaMedicationSummary(nregistro="12345", nombre="Test")
        assert summary.active_ingredient is None
        assert summary.laboratory is None
        assert summary.prescription is None
        assert summary.dosage is None
        assert summary.form is None
        assert summary.commercialized is None

    def test_with_all_fields(self):
        summary = CimaMedicationSummary(
            nregistro="12345",
            nombre="Ibuprofeno",
            active_ingredient="Ibuprofeno",
            laboratory="Lab SA",
            prescription="Sin Receta",
            dosage="400 mg",
            form="Comprimido",
            commercialized=True,
        )
        assert summary.active_ingredient == "Ibuprofeno"
        assert summary.commercialized is True

    def test_missing_nregistro_raises(self):
        with pytest.raises(ValidationError):
            CimaMedicationSummary(nombre="Test")  # type: ignore[reportCallIssue]

    def test_missing_nombre_raises(self):
        with pytest.raises(ValidationError):
            CimaMedicationSummary(nregistro="12345")  # type: ignore[reportCallIssue]
