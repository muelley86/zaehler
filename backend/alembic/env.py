"""Alembic-Umgebung.

DB-URL kommt aus ``meters.core.config.settings.database_url`` (entweder aus
``meters.env`` via ``METERS_DATABASE_URL`` oder Default). ``alembic.ini``
hat ``sqlalchemy.url =`` (leer) — der Wert wird hier gesetzt, damit
alembic immer dieselbe Datei verwendet wie der laufende App-Prozess.
"""

from __future__ import annotations

from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

config = context.config

if config.config_file_name is not None:
    # Migrationen laufen beim Restore im App-Prozess: vorhandene Logger nicht abschalten.
    fileConfig(config.config_file_name, disable_existing_loggers=False)

from meters import models  # noqa: E402, F401
from meters.core.config import settings  # noqa: E402
from meters.db import Base  # noqa: E402

# URL aus den Settings nehmen — alembic.ini lässt den Wert leer, hier wird
# er befüllt. So gibt es keine Stolperfalle mit relativen Default-Pfaden.
config.set_main_option("sqlalchemy.url", settings.database_url)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    # Tests können eine eigene Connection vorbeireichen
    # (cfg.attributes["connection"]); dann nicht selbst eine Engine bauen.
    existing_conn = config.attributes.get("connection")
    if existing_conn is not None:
        context.configure(
            connection=existing_conn,
            target_metadata=target_metadata,
            render_as_batch=True,
        )
        with context.begin_transaction():
            context.run_migrations()
        return

    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=True,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
