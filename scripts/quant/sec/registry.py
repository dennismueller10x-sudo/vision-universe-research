"""Canonical Metric Registry loader.

The registry is data, not code (quant/config/sec-metric-registry.json). Adding a
metric or accepting another XBRL concept is a config change; the pipeline is
never edited for a specific company. This module loads, validates and indexes it.
"""
import json
from pathlib import Path

from .version import METRIC_REGISTRY_MIN_VERSION

ROOT = Path(__file__).resolve().parents[3]
DEFAULT_REGISTRY_PATH = ROOT / "quant" / "config" / "sec-metric-registry.json"

KIND_DURATION = "duration"
KIND_INSTANT = "instant"


class RegistryError(ValueError):
    pass


class ConceptRule:
    __slots__ = ("taxonomy", "concept", "priority", "excluded_industries")

    def __init__(self, taxonomy, concept, priority, excluded_industries=()):
        self.taxonomy = taxonomy
        self.concept = concept
        self.priority = int(priority)
        # Industries for which the concept does not mean the metric (IFRS 15
        # revenue of a bank is its fee income, not its revenue).
        self.excluded_industries = frozenset(excluded_industries or ())

    @property
    def qualified(self):
        return f"{self.taxonomy}:{self.concept}"

    def __repr__(self):
        return f"ConceptRule({self.qualified}, p={self.priority})"


class MetricDefinition:
    __slots__ = ("name", "label", "kind", "statement", "units", "concepts", "optional", "sign",
                 "industries", "total_concepts")

    def __init__(self, name, payload):
        self.name = name
        self.label = payload.get("label", name)
        # Empty for a core metric. An industry metric names the industries it
        # is defined for and is published only for issuers in one of them.
        self.industries = tuple(payload.get("industries") or ())
        self.kind = payload.get("kind")
        if self.kind not in (KIND_DURATION, KIND_INSTANT):
            raise RegistryError(f"metric {name}: kind must be duration or instant")
        self.statement = payload.get("statement")
        self.units = tuple(payload.get("units") or ())
        if not self.units:
            raise RegistryError(f"metric {name}: at least one allowed unit is required")
        self.optional = bool(payload.get("optional", False))
        self.sign = payload.get("sign")
        rules = [ConceptRule(rule["taxonomy"], rule["concept"], rule["priority"],
                             rule.get("excluded_industries"))
                 for rule in payload.get("concepts") or []]
        if not rules:
            raise RegistryError(f"metric {name}: no accepted concepts")
        priorities = [rule.priority for rule in rules]
        if len(set(priorities)) != len(priorities):
            # Equal priority makes concept selection non-deterministic, which is
            # exactly the AMBIGUOUS_MAPPING case we refuse to guess at.
            raise RegistryError(f"metric {name}: duplicate concept priorities {priorities}")
        self.concepts = tuple(sorted(rules, key=lambda rule: rule.priority))
        # Concepts that are, by taxonomy, the TOTAL of the metric while a
        # higher-priority concept may be only a component of it (us-gaap:Revenues
        # vs. RevenueFromContractWithCustomer*). See normalize.py.
        self.total_concepts = frozenset(payload.get("total_concepts") or ())
        accepted = {rule.qualified for rule in rules}
        if not self.total_concepts <= accepted:
            raise RegistryError(f"metric {name}: total_concepts {sorted(self.total_concepts - accepted)} "
                                "are not accepted concepts")

    # EINE BILANZ IN EURO IST EINE BILANZ.
    #
    # Die Registry fuehrt 35 Kennzahlen mit `units: ["USD"]`. Fuer einen
    # 10-K-Einreicher ist das richtig. Fuer Unilever, Shell oder
    # Canadian National ist es eine Mauer: sie melden in EUR, USD oder
    # CAD, und ein korrekt gemapptes Konzept waere trotzdem an der
    # Einheit gescheitert - mit einem UNIT_MISMATCH, der aussieht wie
    # ein Datenfehler und einer ist, den wir gebaut haben.
    #
    # Akzeptiert wird deshalb JEDE ISO-Waehrung, wo USD akzeptiert wird.
    # UMGERECHNET WIRD NICHTS. Ein Kurs von heute auf eine Periode von
    # 2012 anzuwenden waere geraten und zerstoerte die
    # Point-in-Time-Eigenschaft, die diese Schicht traegt. Der Wert
    # behaelt seine Waehrung, und die Waehrung steht daneben.
    MONETARY_UNITS = {"USD"}
    PER_SHARE_UNITS = {"USD/shares"}

    @staticmethod
    def _is_currency(code):
        return len(code) == 3 and code.isalpha() and code.isupper()

    def allows_unit(self, unit):
        if unit in self.units:
            return True
        if not unit:
            return False
        # Geldbetrag: jede Waehrung, wo USD erlaubt ist.
        if self.MONETARY_UNITS & set(self.units) and self._is_currency(unit):
            return True
        # Betrag je Aktie: dasselbe, aber mit Nenner.
        if self.PER_SHARE_UNITS & set(self.units) and unit.endswith("/shares"):
            return self._is_currency(unit.split("/", 1)[0])
        return False

    def currency_of(self, unit):
        """Die Waehrung eines Werts, oder None fuer nicht-monetaere Einheiten."""
        if not unit:
            return None
        if self._is_currency(unit):
            return unit
        if unit.endswith("/shares"):
            code = unit.split("/", 1)[0]
            return code if self._is_currency(code) else None
        return None

    def priority_of(self, taxonomy, concept):
        for rule in self.concepts:
            if rule.taxonomy == taxonomy and rule.concept == concept:
                return rule.priority
        return None


class SectorRule:
    __slots__ = ("rule_id", "sic_min", "sic_max", "not_applicable", "reason", "note")

    def __init__(self, payload):
        self.rule_id = payload["id"]
        self.sic_min = int(payload["sic_min"])
        self.sic_max = int(payload["sic_max"])
        self.not_applicable = frozenset(payload.get("not_applicable") or ())
        self.reason = payload.get("reason", "UNSUPPORTED_ACCOUNTING_STRUCTURE")
        self.note = payload.get("note", "")

    def matches(self, sic):
        try:
            code = int(sic)
        except (TypeError, ValueError):
            return False
        return self.sic_min <= code <= self.sic_max


class Industry:
    """An accounting industry with its own vocabulary (§10).

    A bank earns interest, an insurer earns premiums, a REIT earns rent. None
    of them tags `Revenues`, and forcing their statements into an industrial
    income statement would invent a number. The core contract stays as it is;
    an industry gets a SEPARATE metric layer that is published alongside it.
    """
    __slots__ = ("industry_id", "label", "sic_ranges", "note")

    def __init__(self, industry_id, payload):
        self.industry_id = industry_id
        self.label = payload.get("label", industry_id)
        ranges = payload.get("sic_ranges") or []
        if not ranges:
            raise RegistryError(f"industry {industry_id}: at least one SIC range is required")
        self.sic_ranges = tuple((int(low), int(high)) for low, high in ranges)
        self.note = payload.get("note", "")

    def matches(self, sic):
        try:
            code = int(sic)
        except (TypeError, ValueError):
            return False
        return any(low <= code <= high for low, high in self.sic_ranges)


class MetricRegistry:
    def __init__(self, payload):
        schema_version = payload.get("schema_version")
        if schema_version is None or int(schema_version) < METRIC_REGISTRY_MIN_VERSION:
            raise RegistryError(
                f"registry schema_version {schema_version} is older than the "
                f"minimum supported {METRIC_REGISTRY_MIN_VERSION}"
            )
        self.schema_version = int(schema_version)
        self.mapping_version = payload.get("mapping_version", "unversioned")
        self.metrics = {
            name: MetricDefinition(name, body)
            for name, body in (payload.get("metrics") or {}).items()
        }
        if not self.metrics:
            raise RegistryError("registry contains no metrics")
        self.sector_rules = [SectorRule(rule) for rule in payload.get("sector_rules") or []]

        # Industry layer: metrics that exist only for issuers of an industry.
        # They are normalized like every other metric (a concept is a concept)
        # but never counted as core coverage and never published for an issuer
        # outside their industry.
        self.industries = {
            industry_id: Industry(industry_id, body)
            for industry_id, body in (payload.get("industries") or {}).items()
        }
        self.industry_metrics = {}
        for name, body in (payload.get("industry_metrics") or {}).items():
            if name in self.metrics:
                raise RegistryError(f"industry metric {name} collides with a core metric")
            definition = MetricDefinition(name, body)
            if not definition.industries:
                raise RegistryError(f"industry metric {name}: no industries named")
            unknown = [ind for ind in definition.industries if ind not in self.industries]
            if unknown:
                raise RegistryError(f"industry metric {name}: unknown industries {unknown}")
            self.industry_metrics[name] = definition

        # concept index: (taxonomy, concept) -> [(metric_name, priority), ...]
        self._by_concept = {}
        self._excluded = {}
        for metric in (*self.metrics.values(), *self.industry_metrics.values()):
            for rule in metric.concepts:
                if rule.excluded_industries:
                    self._excluded[(metric.name, rule.taxonomy, rule.concept)] = rule.excluded_industries
                self._by_concept.setdefault((rule.taxonomy, rule.concept), []).append(
                    (metric.name, rule.priority)
                )
        # Firmeneigene Konzepte (quant/config/sec-issuer-extensions.json): je CIK,
        # nie generisch. Siehe attach_issuer_rules.
        self._by_issuer_concept = {}
        self._issuer_not_total = {}
        self.issuer_extensions_version = None

    @classmethod
    def load(cls, path=DEFAULT_REGISTRY_PATH, issuer_extensions=True):
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
        registry = cls(payload)
        if issuer_extensions:
            from . import issuer_extensions as ext
            registry.attach_issuer_rules(ext.load(ext.DEFAULT_PATH if issuer_extensions is True else issuer_extensions))
        return registry

    @property
    def version(self):
        return {"schema_version": self.schema_version, "mapping_version": self.mapping_version}

    def metrics_for_concept(self, taxonomy, concept, cik=None):
        """All (metric_name, priority) pairs a raw concept can feed.

        With `cik`, also the reviewed issuer-specific concepts of that issuer."""
        found = list(self._by_concept.get((taxonomy, concept), ()))
        if cik is not None and self._by_issuer_concept:
            found += self._by_issuer_concept.get((str(cik).zfill(10), taxonomy, concept), ())
        return found

    def attach_issuer_rules(self, config):
        """Reviewed issuer-specific concepts (issuer_extensions.load()).

        Eine Regel gilt nur fuer ihre CIK und muss eine niedrigere Prioritaet
        (groessere Zahl) haben als jedes generische Konzept ihrer Kennzahl -
        sie schliesst eine Luecke und verdraengt nie eine Standard-Meldung.
        """
        for ext in config.get("extensions") or []:
            definition = self.get(ext["metric"])
            if definition is None:
                raise RegistryError(f"issuer extension {ext['id']}: unknown metric {ext['metric']}")
            if int(ext["priority"]) <= max(rule.priority for rule in definition.concepts):
                raise RegistryError(f"issuer extension {ext['id']}: priority {ext['priority']} must be "
                                    f"lower than every generic concept of {ext['metric']}")
            if not definition.allows_unit(ext["unit"]):
                raise RegistryError(f"issuer extension {ext['id']}: unit {ext['unit']} not allowed for {ext['metric']}")
            key = (str(ext["cik"]).zfill(10), ext["taxonomy"], ext["concept"])
            self._by_issuer_concept.setdefault(key, []).append((ext["metric"], int(ext["priority"])))
        for rule in config.get("not_total") or []:
            definition = self.get(rule["metric"])
            qualified = f"{rule['taxonomy']}:{rule['concept']}"
            if definition is None or qualified not in definition.total_concepts:
                raise RegistryError(f"issuer rule {rule['id']}: {qualified} is no total concept of {rule['metric']}")
            self._issuer_not_total.setdefault((str(rule["cik"]).zfill(10), rule["metric"]), set()).add(qualified)
        self.issuer_extensions_version = config.get("version")
        return self

    def total_concepts_for(self, metric_name, cik=None):
        """The metric's total concepts, without those a reviewed issuer rule refutes for this CIK."""
        definition = self.get(metric_name)
        totals = definition.total_concepts if definition is not None else frozenset()
        if not totals or cik is None:
            return totals
        return totals - self._issuer_not_total.get((str(cik).zfill(10), metric_name), set())

    def excluded_for(self, metric_name, taxonomy, concept, industry_id):
        """True when the concept does not mean the metric for this industry."""
        return bool(industry_id) and industry_id in self._excluded.get((metric_name, taxonomy, concept), ())

    def get(self, name):
        definition = self.metrics.get(name)
        if definition is None:
            definition = self.industry_metrics.get(name)
        return definition

    def names(self):
        """Core metric names only; the industry layer is listed separately."""
        return sorted(self.metrics)

    def is_industry_metric(self, name):
        return name in self.industry_metrics

    def industry_for(self, sic):
        """The Industry an issuer belongs to by SIC code, or None."""
        for industry in self.industries.values():
            if industry.matches(sic):
                return industry
        return None

    def industry_metric_names(self, industry_id):
        return sorted(name for name, definition in self.industry_metrics.items()
                      if industry_id in definition.industries)

    def industry_metrics_for(self, sic):
        """(Industry, [metric names]) for an issuer, or (None, [])."""
        industry = self.industry_for(sic)
        if industry is None:
            return None, []
        return industry, self.industry_metric_names(industry.industry_id)

    def not_applicable_metrics(self, sic):
        """Metrics that are structurally undefined for this issuer's sector."""
        blocked = {}
        for rule in self.sector_rules:
            if rule.matches(sic):
                for metric in rule.not_applicable:
                    blocked[metric] = rule
        return blocked
