"""Data rights: every source is on record, and money is blocked until all of them are cleared."""

from pathlib import Path

import pytest

from spillover.ingest.config import ConfigError, load_config

ROOT = Path(__file__).resolve().parents[2]
CI_CONFIG = ROOT / "data" / "sources.ci.toml"

RIGHTS = """rights.owner = "Someone"
rights.public_results = {public}
rights.commercial = {commercial}
rights.basis = "their terms, section 1"
rights.url = "https://example.com/terms"
rights.checked = 2026-12-23
"""


def config(tmp_path: Path, *, site: bool, public: bool = True, commercial: bool = True) -> Path:
    rights = RIGHTS.format(public=str(public).lower(), commercial=str(commercial).lower())
    path = tmp_path / "sources.toml"
    path.write_text(
        f"[site]\ncommercial = {str(site).lower()}\n"
        f'[[series]]\nsymbol = "A"\nprovider = "fred"\nid = "X"\n{rights}'
    )
    return path


def test_every_source_the_site_uses_has_its_rights_recorded() -> None:
    missing = [name for name, rights in load_config(CI_CONFIG).source_rights() if rights is None]
    assert not missing, f"add `rights` in data/sources.ci.toml for: {', '.join(missing)}"


def test_turning_on_commercial_use_fails_while_the_index_series_are_uncleared(
    tmp_path: Path,
) -> None:
    text = CI_CONFIG.read_text()
    assert text.count("\ncommercial = false\n") == 1
    path = tmp_path / "sources.toml"
    path.write_text(text.replace("\ncommercial = false\n", "\ncommercial = true\n"))
    with pytest.raises(ConfigError, match="not cleared for commercial use: series SPX"):
        load_config(path)


def test_a_commercial_site_needs_every_source_cleared(tmp_path: Path) -> None:
    assert load_config(config(tmp_path, site=True)).site.commercial
    with pytest.raises(ConfigError, match="not cleared for commercial use: series A"):
        load_config(config(tmp_path, site=True, commercial=False))
    assert not load_config(config(tmp_path, site=False, commercial=False)).site.commercial


def test_unrecorded_rights_count_as_uncleared(tmp_path: Path) -> None:
    path = tmp_path / "sources.toml"
    path.write_text(
        '[site]\ncommercial = true\n[[series]]\nsymbol = "A"\nprovider = "fred"\nid = "X"\n'
    )
    with pytest.raises(ConfigError, match="not cleared for commercial use: series A"):
        load_config(path)


def test_a_source_whose_results_must_stay_private_is_refused(tmp_path: Path) -> None:
    with pytest.raises(ConfigError, match="may not be shown publicly"):
        load_config(config(tmp_path, site=False, public=False))
