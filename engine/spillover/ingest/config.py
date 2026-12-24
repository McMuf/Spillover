"""``data/sources.toml``: which series and events to ingest. No secrets: keys come from env."""

from __future__ import annotations

import tomllib
from datetime import date
from pathlib import Path
from typing import Annotated, Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator


class ConfigError(ValueError):
    """The sources file is missing or invalid."""


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class DataSettings(_Strict):
    out: Path = Path("data/cache")
    start: date = date(2021, 1, 1)
    # A one-day move larger than this is treated as a data error (for example an unadjusted split).
    max_abs_return: Annotated[float, Field(gt=0, le=1)] = 0.5


class SiteSettings(_Strict):
    # Ads, a paid tier, sponsorship or investment all count as commercial. While this is true, the
    # config refuses to load unless every source in use is cleared for commercial use.
    commercial: bool = False


class Rights(_Strict):
    """What a source's own terms allow. Filled in by a person who read them, never guessed."""

    owner: Annotated[str, Field(min_length=2)]
    public_results: bool  # may results derived from it be shown on a free public website?
    commercial: bool  # may that website make money? Unclear terms count as no.
    basis: Annotated[str, Field(min_length=10)]  # the clause relied on, or why it is unclear
    url: Annotated[str, Field(pattern=r"^https://")]
    checked: date  # when the terms were last read


class SeriesSpec(_Strict):
    symbol: Annotated[str, Field(pattern=r"^[A-Za-z0-9._-]+$")]
    provider: Literal["fred", "csv", "alias", "alphavantage", "tiingo", "minutes"]
    # FRED series id; the ticker for alphavantage and tiingo; "<source>/<market>" for minutes
    # (for example "hyperliquid/BTC": daily closes, every day of the week, from the minute store)
    id: str | None = None
    path: Path | None = None  # CSV file you exported yourself; for minutes, the store folder
    of: str | None = None  # alias: copy another symbol's returns (for example MKT = SPX)
    # Another symbol here whose trading days are the only real ones. Some indexes are published on
    # US market holidays too, barely changed, which would pass for very quiet trading days.
    calendar: str | None = None
    optional: bool = False  # leave it out for the day if it fails to load, rather than stop the run
    rights: Rights | None = None  # an alias has the rights of the series it copies

    @model_validator(mode="after")
    def _fields(self) -> Self:
        need = {
            "fred": self.id,
            "alphavantage": self.id,
            "tiingo": self.id,
            "minutes": self.id,
            "csv": self.path,
            "alias": self.of,
        }[self.provider]
        if need is None:
            field = {
                "fred": "id",
                "alphavantage": "id",
                "tiingo": "id",
                "minutes": "id",
                "csv": "path",
                "alias": "of",
            }[self.provider]
            raise ValueError(f"provider '{self.provider}' needs '{field}'")
        if self.provider == "minutes" and (self.id is None or self.id.count("/") != 1):
            raise ValueError(
                "provider 'minutes' needs id = '<source>/<market>', e.g. hyperliquid/BTC"
            )
        return self


class EventsSpec(_Strict):
    type: Literal["fomc", "csv", "store", "placebo", "price_moves", "fred_release"]
    # csv: the file; store: the events/ directory (default events); placebo: events/placebo
    path: Path | None = None
    confirmed: Path | None = None  # store: human-confirmed low-confidence events
    # price_moves: the configured series to watch for unusually large daily moves
    symbol: str | None = None
    # fred_release: a FRED release id (10 = CPI, 50 = the jobs report), the event type its dates
    # become, and the entity they are about. Release dates are scheduled in advance.
    release_id: int | None = None
    event_type: str | None = None
    entity: str | None = None
    rights: Rights | None = None

    @model_validator(mode="after")
    def _fields(self) -> Self:
        if self.type == "csv" and self.path is None:
            raise ValueError("events of type 'csv' need 'path'")
        if self.type == "price_moves" and not self.symbol:
            raise ValueError("events of type 'price_moves' need 'symbol' (a configured series)")
        if self.type == "fred_release" and not (
            self.release_id and self.event_type and self.entity
        ):
            raise ValueError(
                "events of type 'fred_release' need 'release_id', 'event_type', 'entity'"
            )
        return self


class FeedSpec(_Strict):
    """A headline feed. ``terms`` is required: say why you are allowed to use it."""

    name: Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$")]
    url: Annotated[str, Field(pattern=r"^https://")]
    terms: Annotated[str, Field(min_length=3)]
    rights: Rights | None = None


class FilingsSpec(_Strict):
    """SEC filings whose item numbers fix the event type (see spillover.ingest.filings)."""

    name: Literal["sec-8k"] = "sec-8k"
    form: Literal["8-K"] = "8-K"
    # Pages of 100 filings read per run, newest first. 5 pages is about two days of 8-Ks.
    max_pages: Annotated[int, Field(ge=1, le=20)] = 5
    terms: Annotated[str, Field(min_length=3)]
    rights: Rights | None = None


class OtherSource(_Strict):
    """A source the site uses that is set up in code, listed here so its rights are on record."""

    name: Annotated[str, Field(min_length=2)]
    rights: Rights


class ExtractorSettings(_Strict):
    # "rules": the free, deterministic labeler (phrase rules + a company list). "claude": the
    # Claude API (needs ANTHROPIC_API_KEY and credit). Both write the same validated answers.
    engine: Literal["claude", "rules", "embedding"] = "claude"
    companies: Path = Path("labels/companies.json")  # rules: the company name/ticker snapshot
    model: str = "claude-haiku-5-5"
    store: Path = Path("events")
    cache: Path = Path("events/extractions")
    # A cost cap: at most this many new headlines are sent to the model in one run.
    max_new_per_run: Annotated[int, Field(ge=1, le=1000)] = 100


class Config(_Strict):
    data: DataSettings = DataSettings()
    site: SiteSettings = SiteSettings()
    series: Annotated[list[SeriesSpec], Field(min_length=1)]
    events: list[EventsSpec] = Field(default_factory=lambda: list[EventsSpec]())
    headlines: list[FeedSpec] = Field(default_factory=lambda: list[FeedSpec]())
    filings: list[FilingsSpec] = Field(default_factory=lambda: list[FilingsSpec](), max_length=1)
    other_sources: list[OtherSource] = Field(default_factory=lambda: list[OtherSource]())
    extractor: ExtractorSettings = ExtractorSettings()

    def source_rights(self) -> list[tuple[str, Rights | None]]:
        """Every source in use with its rights (None: nobody has recorded them)."""
        return [
            *((f"series {s.symbol}", s.rights) for s in self.series if s.provider != "alias"),
            *((f"events {e.event_type or e.type}", e.rights) for e in self.events),
            *((f"headlines {h.name}", h.rights) for h in self.headlines),
            *((f"filings {f.name}", f.rights) for f in self.filings),
            *((o.name, o.rights) for o in self.other_sources),
        ]

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        names = [f.name for f in self.headlines]
        if len(set(names)) != len(names):
            raise ValueError("headline feed names must be unique")
        symbols = [s.symbol for s in self.series]
        if len(set(symbols)) != len(symbols):
            raise ValueError("series symbols must be unique")
        real = {s.symbol for s in self.series if s.provider != "alias"}
        if not real:
            raise ValueError("at least one series must be a real provider, not an alias")
        for s in self.series:
            if s.provider == "alias" and s.of not in real:
                raise ValueError(f"alias {s.symbol} points at '{s.of}', which is not a real series")
            if s.calendar is not None and (s.calendar not in real or s.calendar == s.symbol):
                raise ValueError(
                    f"{s.symbol} takes its trading days from '{s.calendar}', "
                    "which is not another real series"
                )
        rights = self.source_rights()
        private = [name for name, r in rights if r is not None and not r.public_results]
        if private:
            raise ValueError(
                f"results from {', '.join(private)} may not be shown publicly; remove the source"
            )
        if self.site.commercial:
            uncleared = [name for name, r in rights if r is None or not r.commercial]
            if uncleared:
                raise ValueError(
                    "site.commercial is true, but these sources are not cleared for commercial "
                    f"use: {', '.join(uncleared)}"
                )
        return self


def load_config(path: Path) -> Config:
    try:
        raw: dict[str, Any] = tomllib.loads(path.read_text(encoding="utf-8"))
    except OSError:
        raise ConfigError(
            f"{path} not found. Copy data/sources.example.toml to {path} and edit it."
        ) from None
    except tomllib.TOMLDecodeError as exc:
        raise ConfigError(f"{path}: not valid TOML: {exc}") from None
    try:
        return Config.model_validate(raw)
    except ValidationError as exc:
        lines = [f"{path}: invalid configuration"]
        for err in exc.errors():
            where = ".".join(str(p) for p in err["loc"]) or "<root>"
            lines.append(f"  - {where}: {err['msg']}")
        raise ConfigError("\n".join(lines)) from None
