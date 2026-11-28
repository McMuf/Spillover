"""Second-order links: who supplies, buys from or competes with whom (``labels/relations.csv``).

"News about one company moves another" is the oldest spillover there is: Nvidia's results moving
TSMC, a cloud price cut moving rivals. The list does not decide anything by itself. It suggests
related instruments on the claim form and shows, on a claim page, whether the link a claim
relies on is on the reviewed list and where it comes from. Each row cites a public source and
is added by pull request, like the listing calendar in ``labels/mega_tech_ipos.csv``.

A row reads "``related`` is ``entity``'s ``kind``": ``NVDA,TSM,supplier`` means TSMC supplies
Nvidia. ``cross_asset`` links a macro entity (FED, BLS) to a market it is expected to move.
"""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Annotated, get_args

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from spillover.models import RelationKind

RELATIONS_FILE = Path("labels/relations.csv")
_NAME = r"^[A-Za-z0-9._-]+$"
KINDS: tuple[str, ...] = get_args(RelationKind)


class RelationError(ValueError):
    """The relations file has an invalid or duplicated row."""


class Relation(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    entity: Annotated[str, Field(min_length=1, max_length=32, pattern=_NAME)]
    related: Annotated[str, Field(min_length=1, max_length=32, pattern=_NAME)]
    kind: RelationKind
    source: Annotated[str, Field(pattern=r"^https://", max_length=300)]
    note: Annotated[str, Field(min_length=10, max_length=200)]


def load_relations(path: Path = RELATIONS_FILE) -> list[Relation]:
    """Every reviewed link, in file order. A missing file means no links yet."""
    if not path.exists():
        return []
    out: list[Relation] = []
    seen: set[tuple[str, str, str]] = set()
    with path.open(newline="", encoding="utf-8") as fh:
        for line_no, row in enumerate(csv.DictReader(fh), start=2):
            try:
                rel = Relation.model_validate({k: (v or "").strip() for k, v in row.items()})
            except ValidationError as exc:
                err = exc.errors()[0]
                where = ".".join(str(p) for p in err["loc"])
                raise RelationError(f"{path} line {line_no}: {where}: {err['msg']}") from None
            if rel.entity == rel.related:
                raise RelationError(f"{path} line {line_no}: an entity cannot relate to itself")
            key = (rel.entity, rel.related, rel.kind)
            if key in seen:
                raise RelationError(f"{path} line {line_no}: duplicate link {key}")
            seen.add(key)
            out.append(rel)
    return out


def related_to(relations: list[Relation], entity: str) -> list[Relation]:
    """Links from this entity to others (what its news may move)."""
    return [r for r in relations if r.entity == entity]


def supporting(
    relations: list[Relation], triggers: list[str], instrument: list[str], kind: str
) -> Relation | None:
    """The reviewed row behind a second-order claim, or None when the link is not listed."""
    for r in relations:
        if r.kind == kind and r.entity in triggers and r.related in instrument:
            return r
    return None
