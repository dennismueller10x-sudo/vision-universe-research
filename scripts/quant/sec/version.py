"""Version stamps for everything that can change the meaning of a stored number.

Every normalized fact carries these versions so that a later change to a concept
mapping or a formula is detectable in already-persisted data (Phase 4 § 21).
Bump the matching constant whenever the behaviour it names changes.
"""

# Shape of the persisted normalized fact records.
NORMALIZATION_SCHEMA_VERSION = "1.0.0"

# Semantics of period assignment, YTD de-accumulation and PIT resolution.
#
# 1.1.0 — cover-date instants (dei:EntityCommonStockSharesOutstanding) are
#         assigned to the last CLOSED reporting period instead of the period
#         their cover date falls into; a standalone quarter is no longer
#         reconstructed from cumulative periods that are out of order.
#
# 1.2.0 — a cover-date instant no longer publishes its cover date as the cell's
#         period end. The end date comes from what the company itself reported
#         for the same fiscal period.
#
# 1.3.0 — a borrowed period end must not fall after the cover date. Version
#         1.2.0 shipped without that guard, and in the early years the fiscal
#         calendar cannot place unambiguously it borrowed a date a full year
#         later, so a filing appeared to know a balance sheet that had not
#         happened yet.
#
# 1.4.0 — availability reduced to a date never moves earlier than the official
#         filing date (an acceptance timestamp legitimately falls on the
#         previous day), and a derived fact cites the filing that made it
#         knowable rather than the first of its inputs.
#
# 1.5.0 — a fiscal-year label taken from an annual filing's own `fy` field is
#         refused when it would repeat or precede the previous fiscal year.
#         NVDA's 10-Ks for the years ending January 2011 to January 2014 tag it
#         one year low, which produced two fiscal years labelled 2010, no 2014,
#         and four years off by one.
#
# 1.6.0 — EBITDA ist ableitbar. Die Metrikregistry 1.1.0 mappt
#         depreciation_and_amortization; damit faellt der Eintrag aus
#         UNSUPPORTED_METRICS weg und der Wert wird gerechnet statt
#         weggelassen. Fuer jeden bereits gespeicherten Factbook heisst
#         das: neu normalisieren, sonst fehlt EBITDA dort weiter und
#         niemand merkt es.
# 1.7.0 — Fremdwaehrungen und die IFRS-Taxonomie.
#
#         Zwei Mauern fielen gleichzeitig, und beide standen vor
#         denselben Emittenten. 35 Kennzahlen akzeptierten nur `USD`;
#         Unilever meldet in EUR, Canadian National in CAD, und ein
#         korrekt gemapptes Konzept scheiterte trotzdem an der Einheit.
#         Und die Registry kannte ausschliesslich us-gaap - fuer einen
#         20-F-Einreicher gab es also gar nichts zu mappen.
#
#         Jetzt gilt: jede ISO-Waehrung dort, wo USD galt, UMGERECHNET
#         WIRD NICHTS (ein Kurs von heute auf eine Periode von 2012
#         waere geraten und zerstoerte die Point-in-Time-Eigenschaft),
#         die Waehrung steht am Wert, und die Registry 1.2.0 mappt 31
#         gemessene ifrs-full-Konzepte plus die Bilanzidentitaet
#         LiabilitiesAndStockholdersEquity.
#
#         Fuer jeden gespeicherten Factbook heisst das: neu
#         normalisieren. Ohne diesen Versionssprung wuerden die 5.437
#         zwischengespeicherten Emittenten als aktuell gelten, der Lauf
#         meldete Erfolg, und von der ganzen Mapping-Arbeit kaeme nichts
#         an.
# 1.8.0 — Perioden vor dem ersten und ohne ein volles Geschaeftsjahr.
#
#         Zwei Luecken im Kalender, beide gemessen an Emittenten, die
#         trotz gemappter Taxonomie keinen einzigen Wert lieferten
#         (UNPLACEABLE_PERIOD ohne UNKNOWN_CONCEPT):
#
#         (a) Die Eroeffnungsbilanz im ersten Jahresabschluss ist genau
#             ein Jahr vor dem ersten Geschaeftsjahresende datiert, ein
#             40-F traegt drei Vergleichsjahre. Der Kalender projizierte
#             nur nach vorn; alles vor dem ersten bekannten Jahresende
#             war unplatzierbar. Jetzt wird - spiegelbildlich zur
#             Vorwaertsprojektion - rueckwaerts auf Jahrestage
#             projiziert, das Label relativ zum naechsten verankerten
#             Jahr vergeben. Projektionen laufen ueber Kalender-
#             Jahrestage statt ueber 365 Tage, damit ein Schaltjahr
#             das Jahresende nicht in das Nachbarjahr driften laesst.
#
#         (b) Ein Rumpf-Erstgeschaeftsjahr (Mai bis Dezember) erzeugt
#             keine FY-Dauer; ohne eine solche kannte der Kalender kein
#             Jahresende, und JEDER Fakt des Emittenten war
#             unplatzierbar - auch die Bilanz, deren Stichtag der
#             Jahresabschluss selbst nennt. Fehlt jede FY-Dauer, gilt
#             jetzt der Bilanzstichtag des Jahresabschlusses (Formular
#             10-K/20-F/40-F, fp=FY) als Jahresende, ersatzweise das
#             bei der SEC registrierte Jahresende (MMDD) auf den
#             tatsaechlich gemeldeten Stichtagen - auch ueber die
#             Kalendergrenze hinweg (0101, 0103). Gemessen an Lauf 16:
#             ALLE 69 verbliebenen Emittenten ohne Wert hatten einen
#             leeren Kalender; 35 davon hatten nur 10-Qs eingereicht,
#             deren Q1-Bericht die Vorjahresbilanz als Vergleich traegt.
#             Erfunden wird kein Datum; die Herkunft steht als
#             anchor_source am Kalender.
#             Die Rumpfperiode selbst bleibt UNEXPECTED_DURATION - ein
#             Siebenmonatsumsatz ist kein Jahresumsatz.
#
#         (c) Die Branchenschicht (§10). Banken, Versicherer und REITs
#             bekommen im kanonischen Buendel einen EIGENEN Block
#             `industrySpecificMetrics` mit eigenen metricIds; der
#             Kernvertrag in `facts` bleibt unveraendert. Welche
#             Konzepte die Schicht traegt, sagt die Registry - gemessen
#             am Vokabular der Emittenten ohne `revenue`, nicht aus dem
#             Gedaechtnis.
# 1.9.0 — Das registrierte Jahresende traegt auch ohne einen Bericht
#         auf dem Jahresende. Gemessen an Lauf 34766155710: die letzten
#         drei Emittenten ohne Wert waren im Fruehjahr gegruendete
#         Gesellschaften mit 10-Qs fuer Q2 und Q3 und noch keiner
#         Vorjahresbilanz - nichts war auf einem Jahresende datiert, und
#         der Kalender blieb leer. Die bei der SEC registrierten
#         Jahresenden, die die gemeldeten Stichtage einrahmen, sind
#         die eigene Erklaerung des Emittenten; sie werden auf die
#         Jahre projiziert, in denen er gemeldet hat. Rumpfperioden ab
#         Gruendung bleiben UNEXPECTED_DURATION.
# 1.10.0 — Geschaeftsjahresgrenzen nur aus Jahresberichten (10-K, 20-F, 40-F,
#          10-KT, auch /A), und eine Zwoelfmonatsperiode, die nicht auf einem
#          Geschaeftsjahresende endet, wird nicht als FY gefuehrt. Amazon
#          meldet in jedem 10-Q Zwoelfmonatswerte; die Kalendergrenzen aus
#          allen FY-Dauern zerlegten das Jahr in Halbjahre, Q2 hiess Q1 und
#          FY2025 trug den Juni-Wert. Gemessen im Bulk-Archiv: ~250 von 5 066
#          Emittenten mit mindestens einem solchen Jahr.
#
# 1.11.0 — a metric's TOTAL concept (registry `total_concepts`, revenue:
#          us-gaap:Revenues) replaces a higher-priority COMPONENT concept
#          (RevenueFromContractWithCustomer*) when the same filing reports both
#          for the same cell and the total is larger. United Rentals Q3 2026
#          carried 1.068 bn (ASC 606 only) instead of 4.893 bn total revenue.
#          A concept rule can exclude registry industries (`excluded_industries`):
#          IFRS 15 revenue is the fallback revenue, but not for banks/insurers.
# 1.12.0 — fiscal year ends are learned only from periods that end on or
#          before the annual filing's filing date. Forward-looking durations
#          (next year's commitments in Nutrien's 40-F) shifted every fiscal
#          year label from 2020 on and added a phantom year 2026.
# 1.13.0 — reviewed issuer-specific concepts (quant/config/sec-issuer-extensions.json)
#          map onto a metric for their own CIK only, ranked below every generic
#          concept. companyfacts carries no extension taxonomy, so without a
#          merged instance document nothing changes; with one, a cell that had
#          no generic concept gets the issuer's own value (NVDA capex FY2013-2021).
# 1.14.0 — V9 SEC/PIT (docs/quant-recovery/v9/secpit).
#          (a) Das `fy` eines Jahresberichts benennt sein Geschaeftsjahr nur,
#              wenn es hoechstens ein Jahr vom Kalenderjahr des Periodenendes
#              abweicht. Sonst ist es ein Fehler im Filing (PRTH 43465/43830,
#              WTBA 2107, STX 2027 fuer das Jahr bis 2025-06-27, PLD/TRU mit
#              Jahresdauern zwei Jahre vor dem DocumentPeriodEndDate): kein
#              Label, keine Stimme fuer den Offset, sichtbar als
#              rejected_anchors[reason=IMPLAUSIBLE_FILING_FY].
#          (b) Ein gemappter Fakt, dessen Periode nach seiner Verfuegbarkeit
#              (Annahme, nie vor dem Einreichungsdatum) endet, ist keine
#              berichtete Periode (Faelligkeitsplan, fuer das Folgequartal
#              erklaerte Dividende, Deckblattdatum nach Annahme). Er wird als
#              FUTURE_PERIOD_END quarantaeniert, nicht umdatiert. Nachbau mit
#              companyfacts 27.10.2026: 1.084 (Fakt, Kennzahl) bei 398 Emittenten.
# 1.15.0 — derived.py: die Nettoverschuldung zieht kurzfristige Wertpapiere desselben
#          Stichtags ab, wo der Emittent sie meldet (Befund c, 16.11.2026; Formel 1.3.0).
# 1.16.0 — derived.py: Gesamtschulden aus EINER gemeldeten Seite, wenn die andere kein Konzept hat
#          (Owner 05.12.2026, Methodik fundamentals-debt-v1.1.0; Formel 1.4.0, Marke ONE_SIDE_REPORTED).
# 1.17.0 — derived.py: EBITDA ohne operatives Ergebnis aus Ergebnis vor Steuern + Zinsaufwand + Abschreibungen
#          (Marke EBIT_FROM_PRETAX; Formel 1.5.0).
# 1.18.0 — derived.py: nicht fuer Banken und Versicherer (Zinsaufwand ist dort operativ; Formel 1.5.1).
#          Die Factbook kennt dafuer die Registry-Branche (normalize.py).
# 1.19.0 — derived.py: ebenso nicht fuer SIC 6199 (Kreditgeber), 6211 (Broker-Haendler) und
#          6726 (Investmentgesellschaften, BDCs); die Factbook kennt dafuer den SIC-Code (Formel 1.5.2).
# 1.20.0 — derived.py: Banken-Nettokredite aus brutto minus Risikovorsorge, wenn netto fehlt (Formel 1.6.0).
# 1.21.0 — Umsatz (02.01.2027): (a) Steht derselbe Betrag in EINER Zelle derselben Meldung zweimal, um den Faktor
#          1.000 oder 1 Mio. versetzt, und bestaetigen Bruttogewinn + Umsatzkosten einen davon, entfaellt der andere
#          (Plexus-10-Q in Tausend, Tigo-Energy-10-K mit 103,5 Mrd.). Umgerechnet wird nichts. (b) Emittenten, deren
#          Revenues belegt der Bruttoumsatz vor interner Verrechnung ist, behalten die Prioritaet
#          (sec-issuer-extensions.json `not_total`: Republic Services, Hasbro).
NORMALIZATION_LOGIC_VERSION = "1.21.0"

# Bumped by quant/config/sec-metric-registry.json itself; this is the minimum the
# code understands.
METRIC_REGISTRY_MIN_VERSION = 1

# Derived-metric formulas. Bump on any change to derived.py's arithmetic.
# 1.2.0 — abgeleitete Groessen vermischen keine Waehrungen mehr und
#         tragen die Waehrung ihrer Eingangsgroessen statt pauschal USD.
# 1.3.0 — Nettoverschuldung zieht kurzfristige Wertpapiere desselben Stichtags ab
#         (Befund c, 16.11.2026), wo der Emittent sie meldet.
# 1.4.0 — total_debt: fehlt einer Seite jedes Konzept, zaehlt sie als 0 (Owner 05.12.2026).
# 1.5.0 — EBITDA: ohne operatives Ergebnis pretax_income + interest_expense + D&A (05.12.2026).
# 1.5.1 — ... ausser fuer Banken und Versicherer (BANK, INSURER).
# 1.5.2 — ... und ausser fuer SIC 6199, 6211, 6726 (Zinsaufwand operativ, INTEREST_OPERATING_SIC).
# 1.6.0 — Banken: loans_and_leases_net = brutto - Risikovorsorge, wenn netto nicht gemeldet (11.12.2026).
FORMULA_VERSION = "1.6.0"

# The SEC access adapter (endpoints, fair-access behaviour).
PROVIDER_ADAPTER_VERSION = "sec-edgar-1.0.0"

# Data quality rule set.
# 1.1.0 — IMPLAUSIBLE_FILING_FY (abgelehnter Jahresanker) und
#         FUTURE_PERIOD_END (quarantaenierte Zukunftsperiode) als WARNING.
QUALITY_RULES_VERSION = "1.1.0"


# Files whose content defines NORMALIZATION_LOGIC_VERSION. Changing any of them
# changes the meaning of stored facts, so the version above has to move with
# them — otherwise `pipeline._is_current` treats a cached factbook as current
# and the new logic never runs. That happened once: a cover-date fix was
# deployed, every run reported success, and nothing was re-normalized.
# test_version_discipline.py turns that into a failing test instead.
NORMALIZATION_SOURCES = (
    "normalize.py", "fiscal.py", "periods.py", "derived.py", "canonical.py",
)

# sha256 over NORMALIZATION_SOURCES, recorded when the version above was last
# bumped. Update BOTH together.
NORMALIZATION_SOURCE_DIGEST = (
    "e0f7f892a085abb9fa078acd53f91a763c15c404fd94e74c6b4ba45ecec847f6"
)


def normalization_source_digest():
    """Hash of the modules that define normalization semantics.

    Git stores these Python sources with LF. A Windows checkout may expose the
    identical blobs as CRLF through core.autocrlf; line-ending conversion does
    not change Python semantics and must not look like a normalization change.
    """
    import hashlib
    from pathlib import Path

    here = Path(__file__).resolve().parent
    digest = hashlib.sha256()
    for name in NORMALIZATION_SOURCES:
        digest.update(name.encode("utf-8"))
        digest.update((here / name).read_bytes().replace(b"\r\n", b"\n"))
    return digest.hexdigest()


def version_stamp(metric_registry_version=None):
    """Return the full version block embedded in every generated artifact."""
    stamp = {
        "normalization_schema": NORMALIZATION_SCHEMA_VERSION,
        "normalization_logic": NORMALIZATION_LOGIC_VERSION,
        "formula": FORMULA_VERSION,
        "provider_adapter": PROVIDER_ADAPTER_VERSION,
        "quality_rules": QUALITY_RULES_VERSION,
    }
    if metric_registry_version is not None:
        stamp["metric_registry"] = metric_registry_version
    return stamp
