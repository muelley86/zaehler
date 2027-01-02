from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, PlainSerializer

from meters.core.config import settings
from meters.core.security import MAX_PASSWORD_BYTES
from meters.core.timeutil import to_local

DecimalStr = Annotated[
    Decimal,
    PlainSerializer(lambda v: format(v, "f"), return_type=str, when_used="json"),
]


# Grenzen gegen Tippfehler wie das Jahr 0026 oder 2062. Ohne sie verteilt die App den
# Verbrauch ueber Jahrhunderte oder scheitert am Ende des Kalenders mit HTTP 500.
EARLIEST_DATE = date(1900, 1, 1)
LATEST_DATE = date(2199, 12, 31)
MAX_METER_VALUE = Decimal(10) ** 12


def today_local() -> date:
    """Heutiges Datum in der App-Zeitzone."""
    return to_local(datetime.now(UTC), settings.timezone).date()


def _not_in_future(value: date) -> date:
    if value > today_local():
        raise ValueError("Das Datum darf nicht in der Zukunft liegen.")
    return value


#: Grenze eines abgefragten Zeitraums (darf in der Zukunft liegen: laufender Monat).
RangeDate = Annotated[date, Field(ge=EARLIEST_DATE, le=LATEST_DATE)]

#: Ein- oder Ausbau eines Zaehlers.
MeterDate = Annotated[date, Field(ge=EARLIEST_DATE), AfterValidator(_not_in_future)]

#: Abgelesener Stand.
MeterValue = Annotated[Decimal, Field(ge=0, lt=MAX_METER_VALUE)]

#: End- und Anfangsstand beim Zaehlertausch, nur nach oben begrenzt.
SwapValue = Annotated[DecimalStr, Field(lt=MAX_METER_VALUE)]


# Ohne diese Validierung quittiert die API eine lange Passphrase mit HTTP 500
# statt einer feldbezogenen 422 — ausgerechnet die stärksten Passwörter wären
# die einzigen, die nicht funktionieren. Die Grenze selbst kommt aus bcrypt,
# siehe ``core.security.MAX_PASSWORD_BYTES``.


def _fits_bcrypt(value: str) -> str:
    if len(value.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise ValueError(
            f"Passwort darf höchstens {MAX_PASSWORD_BYTES} Bytes lang sein "
            "(Umlaute zählen doppelt)."
        )
    return value


#: Neues Passwort (Anlage, Wechsel, Admin-Reset). Mindestlänge 12 Zeichen,
#: Obergrenze durch bcrypt. Für die *Eingabe* bestehender Passwörter beim
#: Login bewusst nicht verwenden — dort darf keine Längenregel Nutzer
#: aussperren, deren Hash vor dieser Validierung entstanden ist.
NewPassword = Annotated[
    str,
    Field(min_length=12, max_length=256),
    AfterValidator(_fits_bcrypt),
]


def format_decimal_de(value: Decimal) -> str:
    """Decimal als deutscher Dezimalstring: Komma statt Punkt, kein Tausender-
    Trennzeichen. Für CSV-Exporte (Excel/LibreOffice, DE-Locale).

    ``format(value, "f")`` erzeugt nie Tausender-Trennzeichen und nie
    wissenschaftliche Notation — es muss nur der Dezimalpunkt zum Komma werden.
    JSON-Dumps bleiben bewusst Punkt-Dezimal (Maschinen-Format, siehe
    :data:`DecimalStr`).
    """
    return format(value, "f").replace(".", ",")


# Führende Zeichen, die Excel/LibreOffice als Formelbeginn werten.
# TAB und CR gehören dazu, obwohl sie harmlos aussehen: die Tabellen-
# programme strippen sie beim Parsen und interpretieren das *danach*
# folgende ``=`` wieder als Formel. Ein Wert wie ``"\t=HYPERLINK(...)"``
# umgeht einen Guard, der nur ``= + - @`` kennt.
_CSV_FORMULA_PREFIXES = frozenset({"=", "+", "-", "@", "\t", "\r"})


def csv_guard_formula(value: str) -> str:
    """Schutz vor CSV-Formel-Injection in Excel/LibreOffice: Werte, die mit
    ``=`` ``+`` ``-`` ``@`` ``TAB`` oder ``CR`` beginnen, werden mit einem
    Apostroph geprefixt, damit Tabellen sie als Text statt als Formel
    interpretieren. Spiegelt den Frontend-``csvField``-Helper.

    **Nur auf freie Textfelder anwenden** — NICHT auf formatierte Zahlen
    (führendes Minus!) oder Datumswerte.
    """
    if value[:1] in _CSV_FORMULA_PREFIXES:
        return "'" + value
    return value


def to_utc_iso(dt: datetime | None) -> str | None:
    """Naive UTC-``datetime`` → ISO-8601-String mit ``Z``. ``None`` → ``None``.

    Pendant zu ``UtcDateTime``-Serializer, aber als reine Funktion fuer
    Stellen, die nicht durch Pydantic laufen (Audit-Diffs, Plausibility-
    Antworten, CSV/JSON-Exports). Idempotent.
    """
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _serialize_utc(dt: datetime) -> str:
    """Serialisiere ``datetime`` als ISO-8601 mit explizitem ``Z``.

    SQLite kennt keine Zeitzonen; DB-Zeilen kommen daher als naive ``datetime``
    zurück, obwohl wir intern konsequent ``datetime.now(UTC)`` nutzen. Ohne
    ``Z`` interpretiert JavaScripts ``new Date(...)`` (per ES2017) einen ISO-
    String mit Zeitanteil als **lokale** Zeit — die Anzeige wäre damit um den
    UTC-Offset verschoben. Wir markieren die Ausgabe deshalb beim Serialisieren
    konsequent als UTC.
    """
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


UtcDateTime = Annotated[
    datetime,
    PlainSerializer(_serialize_utc, return_type=str, when_used="json"),
]


class APIModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class ProblemDetails(BaseModel):
    """RFC 7807."""

    type: str = "about:blank"
    title: str
    status: int
    detail: str | None = None
    instance: str | None = None


class BulkDeleteRequest(BaseModel):
    """Sammel-Löschung über eine konkrete Liste von Entity-IDs."""

    ids: list[int] = Field(min_length=1, max_length=5000)


class BulkDeleteSkipped(BaseModel):
    """Ein nicht gelöschter Eintrag samt Grund.

    ``reason``: ``not_found`` (existiert nicht, bereits entfernt, **oder**
    Recorder ohne Zugriff auf die zugehörige Messstelle — bewusst nicht
    unterscheidbar, sonst wäre die Antwort ein Existenz-Orakel) oder
    ``forbidden`` (keine Edit-Berechtigung, z. B. 24h-Fenster abgelaufen).
    """

    id: int
    reason: str


class BulkDeleteResult(BaseModel):
    """Ergebnis einer Best-Effort-Sammel-Löschung."""

    deleted: int
    skipped: list[BulkDeleteSkipped]
