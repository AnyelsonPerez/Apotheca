from datetime import date, datetime, timezone
from typing import Annotated

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.orm import Session

from apotheca_api.config import settings
from apotheca_api.database import SessionLocal, get_db
from apotheca_api.deps import get_current_user
from apotheca_api.models import (
    Lot,
    Medication,
    NotificationLog,
    Settings as SettingsModel,
    User,
    compute_dose_consumption,
)
from apotheca_api.schemas_inventory import AlertItem, AlertsResponse

router = APIRouter(prefix="/alerts", tags=["alerts"], dependencies=[Depends(get_current_user)])


def _get_settings(db: Session, defaults: dict[str, str]) -> dict[str, str]:
    """Read several settings in one query, falling back to per-key defaults."""
    rows = db.query(SettingsModel).filter(SettingsModel.key.in_(tuple(defaults))).all()
    values = {row.key: row.value for row in rows}
    return {key: values.get(key, default) for key, default in defaults.items()}


async def _send_ntfy_notification(lot_id: str, message: str, alert_type: str):
    """Send an ntfy notification after the response, logging the outcome."""
    with SessionLocal() as bg_db:
        ntfy_settings = _get_settings(
            bg_db,
            {"ntfy_url": settings.ntfy_url, "ntfy_topic": settings.ntfy_topic},
        )
        ntfy_url = ntfy_settings["ntfy_url"]
        if not ntfy_url:
            return

        status = "sent"
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                resp = await client.post(
                    f"{ntfy_url.rstrip('/')}/{ntfy_settings['ntfy_topic']}",
                    content=message,
                    headers={"Title": f"Apotheca - {alert_type}", "Tags": "pill,warning"},
                )
                resp.raise_for_status()
        except Exception:
            status = "failed"

        bg_db.add(
            NotificationLog(
                lot_id=lot_id,
                notification_type=alert_type,
                message=message,
                status=status,
            )
        )
        bg_db.commit()


def _check_expiry_alert(lot, med_name, med_code, now, expiry_warning_days, background_tasks):
    """Build an expiry alert for a lot if it's within the warning window.

    Returns the AlertItem or None, and schedules a notification if urgent.
    """
    if not lot.expiry_date:
        return None
    expiry_aware = lot.expiry_date.replace(tzinfo=timezone.utc) if lot.expiry_date.tzinfo is None else lot.expiry_date
    days_until = (expiry_aware - now).days
    if days_until > expiry_warning_days:
        return None

    alert = AlertItem(
        lot_id=lot.id,
        medication_name=med_name,
        national_code=med_code,
        quantity=lot.quantity,
        expiry_date=lot.expiry_date,
        days_until_expiry=days_until,
        alert_type="expiry",
    )
    if days_until <= 0:
        background_tasks.add_task(
            _send_ntfy_notification,
            lot.id,
            f" caducado: {med_name} (lote {lot.id[:8]})",
            "expiry",
        )
    return alert


def _check_depletion_alert(lot, med_name, med_code, today_local, depletion_threshold_days, background_tasks):
    """Build a depletion alert for a lot if stock runs out soon.

    Returns the AlertItem or None, and schedules a notification if urgent.
    """
    if not (lot.daily_dose and lot.daily_dose > 0 and lot.quantity > 0):
        return None

    effective_qty, days_left, is_consuming = compute_dose_consumption(
        lot.quantity,
        lot.daily_dose,
        lot.treatment_days,
        lot.dose_start_date,
        today_local,
    )
    if days_left is None or days_left > depletion_threshold_days:
        return None

    alert = AlertItem(
        lot_id=lot.id,
        medication_name=med_name,
        national_code=med_code,
        quantity=lot.quantity,
        daily_dose=lot.daily_dose,
        treatment_days=lot.treatment_days,
        dose_start_date=lot.dose_start_date,
        effective_quantity=round(effective_qty, 1),
        days_until_depleted=round(days_left, 1),
        alert_type="depletion",
    )
    if is_consuming and days_left <= 2:
        background_tasks.add_task(
            _send_ntfy_notification,
            lot.id,
            f" agotándose: {med_name} — {round(days_left, 1)} días restantes ({round(effective_qty, 1)} u)",
            "depletion",
        )
    return alert


@router.get("", response_model=AlertsResponse)
async def get_alerts(
    background_tasks: BackgroundTasks,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
):
    alert_settings = _get_settings(
        db,
        {"expiry_warning_days": "30", "depletion_threshold_days": "7"},
    )
    expiry_warning_days = int(alert_settings["expiry_warning_days"])
    depletion_threshold_days = int(alert_settings["depletion_threshold_days"])

    now = datetime.now(timezone.utc)
    today_local = datetime.now().date()

    lots = (
        db.query(Lot)
        .join(Medication, Lot.medication_id == Medication.id)
        .add_columns(Medication.name, Medication.national_code)
        .filter(Lot.user_id == user.id)
        .all()
    )
    expiry_alerts: list[AlertItem] = []
    depletion_alerts: list[AlertItem] = []

    for lot, med_name, med_code in lots:
        expiry_alert = _check_expiry_alert(lot, med_name, med_code, now, expiry_warning_days, background_tasks)
        if expiry_alert:
            expiry_alerts.append(expiry_alert)

        depletion_alert = _check_depletion_alert(lot, med_name, med_code, today_local, depletion_threshold_days, background_tasks)
        if depletion_alert:
            depletion_alerts.append(depletion_alert)

    return AlertsResponse(expiry=expiry_alerts, depletion=depletion_alerts)
