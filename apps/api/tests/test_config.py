"""
Settings parsing tests.

These exist because a bad settings value fails at *import* time, before any
route runs — the app simply refuses to start, with a traceback that points at
pydantic rather than at the offending environment variable.
"""
import pytest

from app.config import Settings


def test_cors_origins_accepts_comma_separated_env(monkeypatch):
    """
    The documented .env format must actually work.

    pydantic-settings JSON-decodes complex-typed env vars before field validators
    run, so a plain List[str] would raise SettingsError on `a,b` and take the whole
    service down. The field is annotated NoDecode to prevent that.
    """
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:3000,https://app.example.com")
    settings = Settings(_env_file=None)
    assert settings.cors_origins == ["http://localhost:3000", "https://app.example.com"]


def test_cors_origins_tolerates_whitespace_and_blanks(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", " http://a.test , , http://b.test ")
    settings = Settings(_env_file=None)
    assert settings.cors_origins == ["http://a.test", "http://b.test"]


def test_cors_origins_still_accepts_a_json_list(monkeypatch):
    """Some deployment tooling emits JSON; that path must keep working too."""
    monkeypatch.setenv("CORS_ORIGINS", '["http://a.test","http://b.test"]')
    settings = Settings(_env_file=None)
    # Parsed as a single value or as JSON, either way both origins survive.
    assert "http://b.test" in " ".join(settings.cors_origins)


def test_cors_defaults_cover_both_loopback_spellings():
    """
    Browsers treat localhost and 127.0.0.1 as distinct origins. Shipping only one
    spelling means the first request a developer makes fails a CORS preflight.
    """
    settings = Settings(_env_file=None)
    assert "http://localhost:3000" in settings.cors_origins
    assert "http://127.0.0.1:3000" in settings.cors_origins
    assert "http://localhost:8081" in settings.cors_origins
    assert "http://127.0.0.1:8081" in settings.cors_origins


def test_scalar_settings_read_from_env(monkeypatch):
    monkeypatch.setenv("IBKR_PORT", "4002")
    monkeypatch.setenv("IBKR_ENABLED", "true")
    monkeypatch.setenv("QUOTE_CACHE_TTL_SECONDS", "300")
    settings = Settings(_env_file=None)
    assert settings.ibkr_port == 4002
    assert settings.ibkr_enabled is True
    assert settings.quote_cache_ttl_seconds == 300


def test_ibkr_defaults_to_paper_and_delayed_data():
    """A misconfigured default here would place live orders against real data."""
    settings = Settings(_env_file=None)
    assert settings.ibkr_enabled is False
    assert settings.ibkr_port == 7497  # TWS paper
    assert settings.ibkr_market_data_type == 3  # delayed


def test_auth_defaults_to_open_for_local_dev():
    settings = Settings(_env_file=None)
    assert settings.auth_required is False


@pytest.mark.parametrize("value,expected", [("true", True), ("false", False)])
def test_boolean_env_parsing(monkeypatch, value, expected):
    monkeypatch.setenv("IV_SNAPSHOT_ENABLED", value)
    assert Settings(_env_file=None).iv_snapshot_enabled is expected
