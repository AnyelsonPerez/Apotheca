import json
import logging

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload

from apotheca_api.cima import get_cima_client
from apotheca_api.database import get_db
from apotheca_api.deps import get_current_user
from apotheca_api.models import Lot, Medication, User

logger = logging.getLogger(__name__)

_CIMA_ERROR_MSG = "Error consultando CIMA"
_CIMA_REQUEST_LOG = "CIMA request failed"

router = APIRouter(prefix="/cima", tags=["cima"], dependencies=[Depends(get_current_user)])


def _search_local_meds(
    db: Session, user_med_ids: set[str], query_term: str, extra_words: list[str]
) -> list[Medication]:
    """Search local inventory by name, national_code, or active ingredient."""
    local_meds = (
        db.query(Medication)
        .outerjoin(Medication.active_ingredient)
        .filter(
            Medication.id.in_(user_med_ids),
            (
                (Medication.name.ilike(f"%{query_term}%"))
                | (Medication.national_code.ilike(f"%{query_term}%"))
                | (Medication.active_ingredient.has(Medication.active_ingredient.property.mapper.class_.name.ilike(f"%{query_term}%")))
            ),
        )
        .options(selectinload(Medication.active_ingredient))
        .all()
    )
    for w in extra_words:
        extra = (
            db.query(Medication)
            .outerjoin(Medication.active_ingredient)
            .filter(
                Medication.id.in_(user_med_ids),
                (
                    (Medication.name.ilike(f"%{w}%"))
                    | (Medication.active_ingredient.has(Medication.active_ingredient.property.mapper.class_.name.ilike(f"%{w}%")))
                ),
            )
            .options(selectinload(Medication.active_ingredient))
            .all()
        )
        existing_ids = {m.id for m in local_meds}
        for m in extra:
            if m.id not in existing_ids:
                local_meds.append(m)
    return local_meds


def _format_local_results(meds: list[Medication]) -> list[dict]:
    return [
        {
            "nregistro": m.national_code,
            "nombre": m.name,
            "pactivos": m.active_ingredient.name if m.active_ingredient else None,
            "labtitular": m.laboratory,
            "dosis": m.dosage,
            "in_inventory": True,
            "medication_id": m.id,
        }
        for m in meds
    ]


def _filter_cima_multiword(resultados: list[dict], words: list[str]) -> list[dict]:
    """Filter CIMA results to match all search words."""
    if len(words) <= 1:
        return resultados
    filtered = []
    for m in resultados:
        combined = f"{(m.get('nombre') or '').lower()} {(m.get('pactivos') or '').lower()}"
        if all(w in combined for w in words):
            filtered.append(m)
    return filtered


def _format_cima_results(resultados: list[dict], local_nregistros: set[str]) -> list[dict]:
    return [
        {
            "nregistro": m.get("nregistro"),
            "nombre": m.get("nombre"),
            "pactivos": m.get("pactivos"),
            "labtitular": m.get("labtitular"),
            "cpresc": m.get("cpresc"),
            "receta": m.get("receta"),
            "comerc": m.get("comerc"),
            "dosis": m.get("dosis"),
            "in_inventory": m.get("nregistro") in local_nregistros,
        }
        for m in resultados
    ]


@router.get("/search")
async def search_medications(
    nombre: str | None = Query(None, description="Buscar por nombre comercial"),
    pactivos: str | None = Query(None, description="Buscar por principio activo"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not nombre and not pactivos:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Debe indicar 'nombre' o 'pactivos'",
        )

    query_term = nombre or pactivos
    # nombre or pactivos is guaranteed non-None because we raised above if both are falsy,
    # but the type checker cannot infer that from the `or` expression alone.
    if query_term is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Debe indicar 'nombre' o 'pactivos'")
    words = query_term.lower().split()
    cima_term = words[0]  # CIMA only supports single-word search

    user_med_ids = {lot.medication_id for lot in db.query(Lot).filter(Lot.user_id == user.id).all()}

    local_meds = _search_local_meds(db, user_med_ids, query_term, words[1:])
    local_results = _format_local_results(local_meds)

    client = get_cima_client()
    try:
        if nombre:
            data = await client.search_by_name(cima_term, page, page_size)
        else:
            data = await client.search_by_active_ingredient(cima_term, page, page_size)
    except Exception:
        logger.warning(_CIMA_REQUEST_LOG, exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=_CIMA_ERROR_MSG,
        )

    local_nregistros = {r["nregistro"] for r in local_results}
    resultados = data.get("resultados", []) or []
    resultados = _filter_cima_multiword(resultados, words)
    cima_results = _format_cima_results(resultados, local_nregistros)

    return {
        "inventory": local_results,
        "cima": cima_results,
        "total_cima": data.get("totalResultados"),
        "page": data.get("pagina"),
        "page_size": data.get("tamPagina"),
    }


def _normalize_barcode(cn: str) -> str:
    """Extract the CN (codigo nacional) from an EAN-13 barcode or raw input.

    Spanish medication barcodes are EAN-13 with this structure::

        8470006794890
        ||          |
        |└─ CN (6) ─┘  codigo nacional de la presentacion
        └─ 84 = Spain GS1 prefix (+ company padding)

    Position 13 is the EAN-13 check digit.
    The 6-digit CN lives in positions 7-12, **not** the first 6 digits.
    """
    digits = ''.join(c for c in cn if c.isdigit())

    if len(digits) == 13:
        return digits[6:12]
    return digits


async def _cima_search_or_raise(client, search_fn, *args) -> dict:
    """Call a CIMA client method, raising HTTPException on failure."""
    try:
        return await search_fn(*args)
    except Exception:
        logger.warning(_CIMA_REQUEST_LOG, exc_info=True)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=_CIMA_ERROR_MSG)


def _lookup_user_inventory(db: Session, nregistro: str | None, user_id: str) -> tuple[bool, str | None, int]:
    """Check whether the user has lots for a medication matching nregistro."""
    if not nregistro:
        return False, None, 0
    cached = (
        db.query(Medication)
        .options(selectinload(Medication.lots))
        .filter(Medication.national_code == nregistro)
        .first()
    )
    if not cached:
        return False, None, 0
    user_lots = [lot for lot in cached.lots if lot.user_id == user_id]
    if not user_lots:
        return False, None, 0
    return True, cached.id, sum(lot.quantity for lot in user_lots)


@router.get("/barcode/{cn}")
async def search_by_cn(cn: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    cn_clean = _normalize_barcode(cn)
    digits = ''.join(c for c in cn if c.isdigit())

    client = get_cima_client()
    resultados: list = []

    if cn_clean:
        data = await _cima_search_or_raise(client, client.search_by_cn, cn_clean)
        resultados = data.get("resultados", []) or []

    # Fallback: if nothing found by CN, try the raw input as an nregistro
    # via /medicamento (covers scanned/typed nregistros of any length).
    if not resultados and digits:
        detail = await _cima_search_or_raise(client, client.get_medication, digits)
        if detail and "error" not in detail:
            resultados = [detail]

    if not resultados:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontro medicamento para el codigo de barras {cn}",
        )

    med = resultados[0]
    nregistro = str(med.get("nregistro")) if med.get("nregistro") else None
    in_inventory, medication_id, total_quantity = _lookup_user_inventory(db, nregistro, user.id)

    return {
        "nregistro": med.get("nregistro"),
        "nombre": med.get("nombre"),
        "pactivos": med.get("pactivos"),
        "labtitular": med.get("labtitular"),
        "cpresc": med.get("cpresc"),
        "receta": med.get("receta"),
        "comerc": med.get("comerc"),
        "dosis": med.get("dosis"),
        "in_inventory": in_inventory,
        "medication_id": medication_id,
        "total_quantity": total_quantity,
    }


@router.get("/{nregistro}")
async def get_medication_detail(nregistro: str, db: Session = Depends(get_db)):
    cached = db.query(Medication).filter(Medication.national_code == nregistro).first()
    if cached and cached.CIMA_data:
        return json.loads(cached.CIMA_data)

    client = get_cima_client()
    data = await _cima_search_or_raise(client, client.get_medication, nregistro)

    if "error" in data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medicamento no encontrado")

    return data