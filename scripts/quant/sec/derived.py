"""Reconstruction of canonical metrics that SEC does not report as a line item.

Scope note (Phase 4 integration): this module used to compute margins, returns,
growth rates and CAGRs. It no longer does. Those are factor inputs and the
Vision Universe quant engine already owns them (`quant/engines/factors.js`,
`quant-score.js`). Computing them here a second time would be exactly the
parallel architecture the integration audit forbids.

What remains is the narrow job SEC ingestion actually has: producing the
canonical metrics of `quant/engines/schema.js` (`METRIC_UNITS`) that no filer
reports directly, from ones they do report. Each result is a
`VISION_UNIVERSE_DERIVED` value with its formula version and inputs, and its
availability is the LATEST of its inputs' — a reconstructed number is only known
once its last ingredient has been published.
"""
import logging

from .model import (
    NormalizedFact, Provenance, SOURCE_DERIVED, TRANSFORM_FORMULA,
    QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_LOW,
    MISSING_INPUT, DIVISION_BY_ZERO, MIXED_CURRENCY, NOT_APPLICABLE_FOR_SECTOR,
    MISSING_XBRL_CONCEPT,
)
from .restatements import POLICY_AS_OF_LATEST, to_instant
from .version import FORMULA_VERSION

LOGGER = logging.getLogger("vu.sec.derived")

# Canonical metrics this module reconstructs, in dependency order.
RECONSTRUCTED = ("gross_profit", "ebitda", "free_cash_flow", "total_debt", "net_debt",
                 "invested_capital", "accruals", "loans_and_leases_net")

FORMULAS = {
    "gross_profit": "revenue - cost_of_revenue",
    # EBITDA war bis hierher als UNSUPPORTED gefuehrt, und der Grund stand
    # ehrlich dabei: die Abschreibungen fehlten in der Metrikregistry. Sie
    # stehen fast nie in der GuV, sondern in der Kapitalflussrechnung, und
    # ohne sie ist EBITDA nicht ableitbar. Mit der Registry-Version 1.1.0
    # ist depreciation_and_amortization gemappt - erst deshalb steht die
    # Formel hier und nicht als Annahme.
    "ebitda": "operating_income + depreciation_and_amortization (ohne operatives Ergebnis: pretax_income + interest_expense + depreciation_and_amortization)",
    "free_cash_flow": "operating_cash_flow - capital_expenditures",
    "total_debt": "long_term_debt + short_term_debt",
    # Befund c (16.11.2026): kurzfristige Wertpapiere zaehlen wie Bargeld, wenn der Emittent sie fuer DENSELBEN Stichtag
    # meldet (quant-v2.json netDebtToAssets: totalDebt - cash - shortTermInvestments). Ohne gemeldete Wertpapiere
    # bleibt es bei Schulden minus Bargeld.
    "net_debt": "total_debt - cash_and_equivalents - short_term_investments (falls gemeldet)",
    "invested_capital": "total_debt + stockholders_equity - cash_and_equivalents",
    "accruals": "(net_income - operating_cash_flow) / total_assets",
    # Formel 1.6.0 (11.12.2026): Manche Banken melden in einzelnen Jahren nur die Kredite brutto und die Risikovorsorge
    # getrennt (JPMorgan 2019: LoansAndLeasesReceivableNetOfDeferredIncome und LoansAndLeasesReceivableAllowance).
    # Netto ist dann exakt brutto minus Vorsorge, beides gemeldet; nur Banken, nur wenn netto fehlt.
    "loans_and_leases_net": "loans_and_leases_gross - allowance_for_loan_losses (nur Banken, nur ohne gemeldeten Nettowert)",
}

# Canonical metrics a filer may report directly. `reconstruct` prefers the
# reported line for these and computes only when it is absent, so a fact for one
# of them may legitimately carry source SEC_EDGAR_XBRL. Every other metric here
# exists only as a computation, and an SEC label on one would be a false claim
# about where the number came from -- which is what DERIVED_SEPARATION checks.
PASS_THROUGH_METRICS = ("gross_profit", "total_debt", "loans_and_leases_net")


# Registry-Branchen, deren Zinsaufwand operativ ist (kein EBIT aus dem Vorsteuerergebnis).
FINANCIAL_INDUSTRIES = ("BANK", "INSURER")
# Formel 1.5.2: Kreditgeber (SIC 6199), Broker-Haendler (6211) und Investmentgesellschaften/BDCs (6726)
# haben Zinsaufwand im operativen Geschaeft wie Banken; kein EBITDA aus "Vorsteuerergebnis + Zinsen".
INTEREST_OPERATING_SIC = ((6199, 6199), (6211, 6211), (6726, 6726))


def interest_is_operating(factbook):
    """Bank, Versicherer oder SIC mit operativem Zinsaufwand (INTEREST_OPERATING_SIC)."""
    if getattr(factbook, "industry", None) in FINANCIAL_INDUSTRIES:
        return True
    try:
        code = int(str(getattr(factbook, "sic", None) or "").strip())
    except ValueError:
        return False
    return any(low <= code <= high for low, high in INTEREST_OPERATING_SIC)


def _quality(inputs):
    order = (QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_LOW)
    worst = QUALITY_HIGH
    for fact in inputs:
        state = getattr(fact, "quality", QUALITY_HIGH)
        if state in order and order.index(state) > order.index(worst):
            worst = state
    return worst


def _determining_input(inputs):
    """The input whose filing made this derived value knowable.

    A derived value becomes available when its LAST input does, so that input
    is also the one its provenance must point at. Taking availability from the
    latest input but the accession from the first produced canonical facts that
    cited a filing predating their own value: 77 cells across the five
    validation companies carried two revisions under one accession, because a
    later restatement of one input changed the result while the accession stayed
    on the original filing.
    """
    determining = None
    for fact in inputs:
        stamp = fact.provenance.available_from or fact.provenance.filed
        if stamp is None:
            continue
        if determining is None:
            determining = fact
            continue
        current = (determining.provenance.available_from
                   or determining.provenance.filed)
        if to_instant(stamp) > to_instant(current):
            determining = fact
    return determining or (inputs[0] if inputs else None)


def _latest_availability(inputs):
    determining = _determining_input(inputs)
    if determining is None:
        return None
    return determining.provenance.available_from or determining.provenance.filed


def _derived_fact(cik, metric, value, unit, inputs, fiscal_year, fiscal_period,
                  reference):
    # Provenance follows availability: the filing that made this value knowable
    # is the one the canonical fact cites. `reference` still supplies the period
    # shape, which is a property of the cell rather than of any one input.
    anchor = _determining_input(inputs) or reference
    available_from = _latest_availability(inputs)
    provenance = Provenance(
        source=SOURCE_DERIVED,
        transformation=TRANSFORM_FORMULA,
        inputs=[f"{fact.metric}@FY{fact.fiscal_year}{fact.fiscal_period}" for fact in inputs],
        formula_version=FORMULA_VERSION,
        available_from=available_from,
        filed=anchor.provenance.filed or available_from,
        form=anchor.provenance.form,
        accession=anchor.provenance.accession,
        retrieved_at=anchor.provenance.retrieved_at,
        registry_version=reference.provenance.registry_version,
        normalization_version=reference.provenance.normalization_version,
    )
    return NormalizedFact(
        cik=cik, metric=metric, value=value, unit=unit,
        fiscal_year=fiscal_year, fiscal_period=fiscal_period,
        period_start=reference.period_start, period_end=reference.period_end,
        period_kind=reference.period_kind, available=True,
        quality=_quality(inputs), flags=[f"FORMULA:{FORMULAS[metric]}"],
        provenance=provenance,
    )


def _unavailable(cik, metric, reason, detail, fiscal_year, fiscal_period):
    return NormalizedFact(
        cik=cik, metric=metric, value=None, unit=None,
        fiscal_year=fiscal_year, fiscal_period=fiscal_period,
        period_start=None, period_end=None, available=False, reason=reason,
        quality="UNKNOWN", flags=[detail] if detail else [],
        provenance=Provenance(source=SOURCE_DERIVED, transformation=TRANSFORM_FORMULA,
                              formula_version=FORMULA_VERSION),
    )


def reconstruct(resolver, fiscal_year, fiscal_period, as_of,
                policy=POLICY_AS_OF_LATEST, lag_days=0):
    """Canonical derived metrics for one company and one fiscal period.

    Returns {metric: NormalizedFact}. Every entry is either available with a
    value, or explicitly unavailable with a reason — never a zero stand-in.
    """
    cik = resolver.factbook.cik

    def read(metric):
        if fiscal_period == "FY":
            return resolver.annual(metric, fiscal_year, as_of, policy=policy,
                                   lag_days=lag_days)
        index = int(fiscal_period[1])
        return resolver.quarter(metric, fiscal_year, index, as_of, policy=policy,
                                lag_days=lag_days)

    out = {}

    def _waehrung(unit):
        """Die Waehrung einer Einheit, oder None wenn sie keine ist."""
        if not unit:
            return None
        if len(unit) == 3 and unit.isalpha() and unit.isupper():
            return unit
        if unit.endswith("/shares"):
            code = unit.split("/", 1)[0]
            return code if len(code) == 3 and code.isalpha() and code.isupper() else None
        return None

    def emit(metric, operands, compute, unit=None):
        """Eine abgeleitete Groesse aus ihren Eingangsgroessen.

        WAEHRUNGEN WERDEN NICHT VERMISCHT.

        Seit Fremdwaehrungen zugelassen sind, koennen die Operanden in
        verschiedenen Waehrungen stehen - ein Emittent, der die Bilanz
        in EUR und eine Einzelangabe in USD meldet, ist keine
        Seltenheit. `operating_cash_flow` minus `capital_expenditures`
        waere dann eine Subtraktion zweier Waehrungen: eine Zahl, die
        entsteht, und eine Aussage, die falsch ist.
        Umzurechnen kommt nicht in Frage - dafuer braeuchte es einen
        Kurs zum Stichtag, und den zu schaetzen zerstoerte die
        Point-in-Time-Eigenschaft. Also bleibt die Groesse unavailable
        mit Grund.

        Die Einheit des Ergebnisses ist die der Eingangsgroessen, nicht
        pauschal USD.
        """
        blocked = resolver.sector_block(metric)
        if blocked:
            out[metric] = _unavailable(cik, metric, NOT_APPLICABLE_FOR_SECTOR,
                                       f"SECTOR_RULE_{blocked.rule_id}",
                                       fiscal_year, fiscal_period)
            return None
        facts = []
        for name in operands:
            fact = out.get(name) if name in out else read(name)
            if fact is None or not fact.available:
                reason = (fact.reason if fact is not None
                          and fact.reason == NOT_APPLICABLE_FOR_SECTOR else MISSING_INPUT)
                out[metric] = _unavailable(cik, metric, reason, f"MISSING:{name}",
                                           fiscal_year, fiscal_period)
                return None
            facts.append(fact)
        # Alle monetaeren Operanden muessen dieselbe Waehrung tragen.
        waehrungen = {w for w in (_waehrung(f.unit) for f in facts) if w}
        if len(waehrungen) > 1:
            out[metric] = _unavailable(
                cik, metric, MIXED_CURRENCY,
                "MIXED:" + "+".join(sorted(waehrungen)), fiscal_year, fiscal_period)
            return None
        try:
            value = compute(*[fact.value for fact in facts])
        except ZeroDivisionError:
            out[metric] = _unavailable(cik, metric, DIVISION_BY_ZERO, "ZERO_DENOMINATOR",
                                       fiscal_year, fiscal_period)
            return None
        ergebnis_einheit = unit if unit is not None else (
            waehrungen.pop() if waehrungen else "USD")
        fact = _derived_fact(cik, metric, value, ergebnis_einheit, facts, fiscal_year,
                             fiscal_period, facts[0])
        out[metric] = fact
        return fact

    # Gross profit: prefer the reported line, reconstruct only when absent.
    reported_gross = read("gross_profit")
    if reported_gross.available:
        out["gross_profit"] = reported_gross
    else:
        emit("gross_profit", ("revenue", "cost_of_revenue"), lambda r, c: r - c)

    # EBITDA. Die Abschreibungen stehen in der Kapitalflussrechnung, nicht in
    # der GuV - genau deshalb war diese Kennzahl bis zur Registry-Version 1.1.0
    # nicht ableitbar. Wo ein Emittent sie nicht meldet, bleibt EBITDA
    # unavailable mit Grund; das operative Ergebnis als EBITDA auszugeben waere
    # eine Behauptung ueber eine Groesse, die nie gemessen wurde.
    # EBIT aus dem Ergebnis vor Steuern (05.12.2026, Formel 1.5.0): Viele grosse Emittenten weisen keine Zeile
    # "operatives Ergebnis" aus (Eli Lilly, J&J, Merck, IBM, Chevron, Deere, Schlumberger ...), nur das Ergebnis vor
    # Steuern. Dann ist EBIT = Ergebnis vor Steuern + Zinsaufwand (hat der Emittent kein Zinsaufwand-Konzept, ist
    # er 0 - wie bei den Schulden, Owner 05.12.2026) und EBITDA = EBIT + Abschreibungen, markiert EBIT_FROM_PRETAX.
    # Das operative Ergebnis selbst wird NICHT ersetzt (keine operative Marge aus dem Vorsteuerergebnis).
    # Nicht fuer Banken und Versicherer (Formel 1.5.1): Dort ist der Zinsaufwand Kosten des Kerngeschaefts
    # (Einlagen, Policen), ein EBIT "vor Zinsen" waere kein operatives Ergebnis, und EV/EBITDA ist fuer sie
    # nicht definiert. Ihr EBITDA bleibt ohne gemeldetes operatives Ergebnis unavailable.
    financial = interest_is_operating(resolver.factbook)
    if read("operating_income").available or financial:
        emit("ebitda", ("operating_income", "depreciation_and_amortization"),
             lambda op, da: op + da)
    else:
        interest = read("interest_expense")
        if interest.available:
            fact = emit("ebitda", ("pretax_income", "interest_expense", "depreciation_and_amortization"),
                        lambda pt, ie, da: pt + abs(ie) + da)
        elif interest.reason == MISSING_XBRL_CONCEPT:
            fact = emit("ebitda", ("pretax_income", "depreciation_and_amortization"),
                        lambda pt, da: pt + da)
        else:  # Zinsaufwand gemeldet, aber nicht verwendbar (Einheit, Periode): Luecke mit Grund
            fact = emit("ebitda", ("operating_income", "depreciation_and_amortization"),
                        lambda op, da: op + da)
        if fact is not None:
            fact.flags.append("EBIT_FROM_PRETAX")

    emit("free_cash_flow", ("operating_cash_flow", "capital_expenditures"),
         lambda ocf, capex: ocf - capex)

    reported_debt = read("total_debt")
    if reported_debt.available:
        out["total_debt"] = reported_debt
    else:
        # Eine Seite als 0 (Owner 05.12.2026, Methodik fundamentals-debt-v1.1.0): Meldet der Emittent fuer diesen
        # Stichtag nur die lang- ODER nur die kurzfristige Schuld und kennt die andere Seite ueberhaupt kein Konzept
        # (MISSING_XBRL_CONCEPT), ist sie leer und zaehlt als 0 - Firmen lassen einen leeren Posten weg (Snowflake,
        # CrowdStrike). Jeder andere Grund (Einheit, Periode, Branche) bleibt eine Luecke. Der Wert traegt die Marke
        # ONE_SIDE_REPORTED:<seite>, damit er von einer vollstaendigen Summe unterscheidbar bleibt.
        sides = {name: read(name) for name in ("long_term_debt", "short_term_debt")}
        present = [name for name, fact in sides.items() if fact.available]
        absent = [name for name, fact in sides.items() if not fact.available]
        if len(present) == 1 and sides[absent[0]].reason == MISSING_XBRL_CONCEPT:
            fact = emit("total_debt", (present[0],), lambda debt: debt)
            if fact is not None:
                fact.flags.append(f"ONE_SIDE_REPORTED:{present[0]}")
        else:
            emit("total_debt", ("long_term_debt", "short_term_debt"),
                 lambda lt, st: lt + st)

    if read("short_term_investments").available:
        emit("net_debt", ("total_debt", "cash_and_equivalents", "short_term_investments"),
             lambda debt, cash, sti: debt - cash - sti)
    else:
        emit("net_debt", ("total_debt", "cash_and_equivalents"), lambda debt, cash: debt - cash)
    emit("invested_capital", ("total_debt", "stockholders_equity", "cash_and_equivalents"),
         lambda debt, equity, cash: debt + equity - cash)

    # Nettokredite der Banken (Formel 1.6.0): gemeldet bevorzugt, sonst brutto minus Risikovorsorge desselben Stichtags.
    if getattr(resolver.factbook, "industry", None) == "BANK":
        reported_loans = read("loans_and_leases_net")
        if reported_loans.available:
            out["loans_and_leases_net"] = reported_loans
        else:
            emit("loans_and_leases_net", ("loans_and_leases_gross", "allowance_for_loan_losses"),
                 lambda gross, allowance: gross - allowance)

    accrual_inputs = ("net_income", "operating_cash_flow", "total_assets")
    assets = read("total_assets")
    if assets.available and assets.value == 0:
        out["accruals"] = _unavailable(cik, "accruals", DIVISION_BY_ZERO,
                                       "ZERO:total_assets", fiscal_year, fiscal_period)
    else:
        emit("accruals", accrual_inputs,
             lambda ni, ocf, ta: (ni - ocf) / ta, unit="ratio")

    return out
