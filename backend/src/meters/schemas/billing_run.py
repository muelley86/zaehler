from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any

from pydantic import AfterValidator, BaseModel, Field

from meters.models import BillingPositionKind, BillingRunStatus, BillTo
from meters.schemas.common import APIModel, DecimalStr

MAX_NACHKOMMASTELLEN = 20


def zu_viele_nachkommastellen(wert: Decimal) -> bool:
    """Schutz vor Eingaben wie ``1e-3000000`` (ausgeschrieben Millionen Zeichen). Die Grenze laesst
    die Gleitkomma-Reste einer Excel-Datei (17 Stellen) durch. ``decimal_places`` von Pydantic
    genuegt nicht: es laesst ``0e-3000000`` zu."""
    exponent = wert.as_tuple().exponent
    return isinstance(exponent, int) and exponent < -MAX_NACHKOMMASTELLEN


def _begrenzt(wert: Decimal) -> Decimal:
    if zu_viele_nachkommastellen(wert):
        raise ValueError(f"hoechstens {MAX_NACHKOMMASTELLEN} Nachkommastellen")
    return wert


EingabeDecimal = Annotated[Decimal, AfterValidator(_begrenzt)]

_MONAT = r"^(19|20)\d{2}-(0[1-9]|1[0-2])$"


class BillingRunCreate(BaseModel):
    monat: str = Field(pattern=_MONAT)
    zusatzkosten: EingabeDecimal = Field(default=Decimal("0"), ge=-1_000_000, le=1_000_000)
    aufschlag_prozent: EingabeDecimal = Field(default=Decimal("0"), ge=0, le=1)  # 0.05 = 5 %
    aufschlag_ct: EingabeDecimal = Field(default=Decimal("0"), ge=-100, le=100)
    begruendung: str | None = Field(default=None, max_length=500)


class BillingRunUpdate(BaseModel):
    """Nur gesendete Felder; nur im Entwurf."""

    zusatzkosten: EingabeDecimal | None = Field(default=None, ge=-1_000_000, le=1_000_000)
    aufschlag_prozent: EingabeDecimal | None = Field(default=None, ge=0, le=1)
    aufschlag_ct: EingabeDecimal | None = Field(default=None, ge=-100, le=100)
    begruendung: str | None = Field(default=None, max_length=500)


class BillingRunLineUpdate(BaseModel):
    """Manuelle Werte einer Zeile; ``null`` entfernt einen manuellen Wert. Begruendung Pflicht,
    solange ein manueller Wert gesetzt ist."""

    manual_stand_alt: EingabeDecimal | None = Field(default=None, ge=0, le=Decimal("1e12"))
    manual_stand_neu: EingabeDecimal | None = Field(default=None, ge=0, le=Decimal("1e12"))
    manual_korrektur_kwh: EingabeDecimal | None = Field(
        default=None, ge=Decimal("-1e12"), le=Decimal("1e12")
    )
    manual_note: str | None = Field(default=None, max_length=500)


class BillingRunFinding(BaseModel):
    position_id: int | None
    label: str
    code: str
    message: str
    blocking: bool


class BillingRunLineRead(APIModel):
    id: int
    sort_order: int
    position_id: int | None
    label: str
    kind: BillingPositionKind
    parent_label: str | None
    owner_id: int | None
    owner_name: str | None  # Empfaenger (Eigentuemer oder Mieter)
    recipient_kind: BillTo
    internal_allocation: bool
    kostenstelle: int | None
    mieter_name: str | None
    invoice_line: str | None
    measuring_point_id: int | None
    measuring_point_name: str | None
    serial_numbers: str
    transformer_factor: int | None
    stand_alt: DecimalStr | None
    stand_alt_art: str | None
    stand_alt_abstand: int | None
    stand_neu: DecimalStr | None
    stand_neu_art: str | None
    stand_neu_abstand: int | None
    korrektur_kwh: DecimalStr | None
    korrektur_note: str | None
    manual_stand_alt: DecimalStr | None
    manual_stand_neu: DecimalStr | None
    manual_korrektur_kwh: DecimalStr | None
    manual_note: str | None
    kwh: DecimalStr | None
    eur: DecimalStr | None
    pruefung: str | None


class BillingRunTotals(APIModel):
    """Kennzahlen des Ergebnisses, beim Ausliefern aus dem Snapshot ``result`` abgeleitet.

    ``differenz_eur`` = Summe Betraege - Gesamtkosten (= -Saldo; positiv = mehr weiterberechnet),
    ``differenz_prozent`` = Differenz in Prozent der Gesamtkosten; ``differenz_kwh`` =
    Zaehlersumme - Bezugsmenge (positiv = mehr weiterberechnet als bezogen),
    ``differenz_kwh_prozent`` in Prozent der Bezugsmenge. Prozentwerte sind ``None``, wenn die
    Bezugsgroesse 0 ist.
    ``rahmen_eur`` = Saldo-Grenze (Cent-Aufrundung des Preises), ``im_rahmen`` wie Befund
    ``saldo_grenze``. Extern = Empfaenger mit Rechnung, intern = interne Umlage (KOST).
    """

    rechnungsbetrag_eur: DecimalStr
    zusatzkosten_eur: DecimalStr
    gesamtkosten_eur: DecimalStr
    extern_kwh: DecimalStr
    extern_eur: DecimalStr
    intern_kwh: DecimalStr
    intern_eur: DecimalStr
    gesamt_kwh: DecimalStr
    gesamt_eur: DecimalStr
    differenz_eur: DecimalStr
    differenz_prozent: DecimalStr | None
    differenz_kwh: DecimalStr | None
    differenz_kwh_prozent: DecimalStr | None
    rahmen_eur: DecimalStr
    im_rahmen: bool


class BillingRunSummary(APIModel):
    id: int
    circle_id: int
    monat: str
    version: int
    status: BillingRunStatus
    invoice_id: int
    begruendung: str | None
    created_at: datetime
    created_by: int | None
    finalized_at: datetime | None
    finalized_by: int | None
    preis_eur: str | None = None
    gesamt_eur: str | None = None
    saldo_eur: str | None = None
    differenz_eur: str | None = None
    # Wie in ``BillingRunTotals``: Prozent der Gesamtkosten, kWh = Zaehlersumme - Bezugsmenge.
    differenz_prozent: str | None = None
    differenz_kwh: str | None = None
    differenz_kwh_prozent: str | None = None
    blocking_count: int = 0


class BillingRunRead(BillingRunSummary):
    zusatzkosten: DecimalStr
    aufschlag_prozent: DecimalStr
    aufschlag_ct: DecimalStr
    result: dict[str, Any] | None
    totals: BillingRunTotals | None = None
    befunde: list[BillingRunFinding]
    lines: list[BillingRunLineRead]
