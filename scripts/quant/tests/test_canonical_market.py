"""Der Anschluss an die kanonische Marktdatenquelle.

Bis hierher wurde der Overlap gegen die alten Gate-Laeufe gerechnet:
5.397 statt 6.997 Titel mit Kurshistorie, 5.378 statt 5.963 technisch
geeignet. Die Gate-Laeufe endeten VOR der Erweiterung des
Wertpapierstamms - das Ergebnis sah nach Deckung aus und war eine
Stichprobe.

Diese Tests halten drei Dinge fest:

  1. Der Identitaetsjoin trifft: securityId == masterMemberId, 7.004 von
     7.004, kein abweichendes Kuerzel.
  2. Die eigene Rechnung REPRODUZIERT den abgenommenen Stand exakt -
     nicht ungefaehr.
  3. Die kanonische Quelle bleibt die Quelle. Faellt sie weg, sagt das
     Artefakt es, statt still auf die Stichprobe zurueckzufallen.
"""
import json
import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

ROOT = Path(__file__).resolve().parents[3]
ABNAHME = json.loads((ROOT / "quant" / "config" / "product-universe-acceptance.json").read_text(encoding="utf-8"))
# Datenstand-Abnahme (13.11.2026, Strang AK): Pruefungen, die die Zahlen des LIVE-Produktuniversums festschreiben, werden bei
# jedem Eignungslauf rot und blockierten bisher jeden Code-PR (11.11.: 3 PRs und main). Sie laufen jetzt taeglich im
# Quant-Produktionscheck (quant-produktionscheck.yml, VU_DATENSTAND_ABNAHME=1); Abweichung = Alarm-Issue.
nur_datenstand = unittest.skipUnless(
    os.environ.get("VU_DATENSTAND_ABNAHME") == "1",
    "Datenstand-Abnahme: laeuft taeglich im Quant-Produktionscheck (VU_DATENSTAND_ABNAHME=1), blockiert keinen Code-PR")
METRIKEN = ROOT / "quant" / "data" / "market" / "history" / "coverage-metrics.json"
TECHNIK = (ROOT / "quant" / "data" / "technical" / "scale" /
           "technical-coverage-ELIGIBLE_US_EQUITY.json")
KANON_UNIVERSUM = (ROOT / "quant" / "data" / "market" / "scale" /
                   "universe-ELIGIBLE_US_EQUITY.json")
HERKUNFT = ROOT / "quant" / "data" / "market" / "history" / "CANONICAL_SOURCE.json"
MARKTFAEHIGKEIT = ROOT / "quant" / "data" / "universe" / "market-capability.json"

# Der am 20.09.2026 gemessene Stand - historischer Bezug. PR #366 hat am
# 03.10.2026 22 belegte Schuldverschreibungen aus der Produktpolicy
# genommen; die Herleitung dagegen bleibt unten exakt geprueft.
HISTORISCH_ABGENOMMEN = {
    "PRODUCT_TITLES": 6875,
    "R2_SERIES_AVAILABLE": 7802,
    "HISTORICAL_CHART_AVAILABLE": 6871,
    "TECHNICAL_HISTORY_ELIGIBLE": 5884,
}
# Stand 20.09.2026 nach Abzug der 22 DEBT-Titel (nur Mitgliedschaft, keine
# neue Messung): 6875-22 / 6871-22 / 5884-8.
STAND_0920_OHNE_DEBT = {
    "PRODUCT_TITLES": 6853,
    "HISTORICAL_CHART_AVAILABLE": 6849,
    "TECHNICAL_HISTORY_ELIGIBLE": 5876,
}
# Neuabnahme 04.10.2026 (coverage-metrics.yml gegen das aktuelle
# Produktuniversum). Jede Abweichung zum 20.09. ist je Titel erklaert
# (scripts/diagnose/coverage-delta.mjs, laeuft vor jedem Commit):
#   Charts  6871 -22 DEBT +1 BRTM (neues Listing vom 10.09., nachgeladen) = 6850
#   Technik 5884  -8 DEBT -139 Listing-Kuerzung (#367) +43 junge Reihen   = 5780
ABGENOMMEN_0410 = {
    "PRODUCT_TITLES": 6853,
    "R2_SERIES_AVAILABLE": 7802,
    "HISTORICAL_CHART_AVAILABLE": 6850,
    "TECHNICAL_HISTORY_ELIGIBLE": 5780,
}
# Neuabnahme 10.10.2026 (coverage-metrics.yml gegen das Produktuniversum nach dem
# Gattungsbeleg aus dem Boersenverzeichnis, Lauf 38040675307). Gegen den Stand vom
# 04.10.2026 ist jede Abweichung je Titel erklaert (coverage-delta.mjs, "GEHT AUF"):
#   Titel   6853 -167 (127 Schuldverschreibungen, 32 ETN, 8 Rights/Warrants)       = 6686
#   Charts  6850 -167 (alle 167 waren darstellbar, keiner stand in den Ausnahmen)  = 6683
#   Technik 5780 -137 (technisch bereit, jetzt nicht mehr im Produktuniversum)
#                +  1 (TBHC: 299 Bars am Bezug, 301 heute - normales Altern ueber
#                      die 300-Bar-Schwelle, unabhaengig von der Korrektur)        = 5644
# Die uebrigen 30 der 167 waren am Bezug schon technisch zu kurz (kein Abgang aus
# der Zahl). Die 85 neu zugelassenen Titel standen als REVIEW schon im
# Produktuniversum: Nenner und Zaehler aendern sich durch sie nicht.
ABGENOMMEN_1010 = {
    "PRODUCT_TITLES": 6686,
    "R2_SERIES_AVAILABLE": 7802,
    "HISTORICAL_CHART_AVAILABLE": 6683,
    "TECHNICAL_HISTORY_ELIGIBLE": 5644,
}
# Neuabnahme 06.11.2026 (coverage-metrics.yml gegen das Produktuniversum nach der
# Eignungs-Bereinigung, #1508/#1414). Gegen den Stand vom 10.10.2026 ist jede
# Abweichung je Titel erklaert (coverage-delta.mjs, "GEHT AUF", Lauf 42201411281;
# Entscheidung Steuerung 06.11. nach dokumentierter Empfehlung: Grenzfaelle ueber
# den letzten Datentag der Messung, hier 06.10.2026):
#   Titel   6686 -396 belegte ETFs (CONFIRMED_NON_EQUITY:ETF) +18 neu zugelassen = 6308
#   Charts  6683 -396 (alle darstellbar)                         +18 darstellbar = 6305
#   Technik 5644  -42 (technisch bereite ETFs) +53 gealtert ueber 300 Bars       = 5655
#           (die 18 neuen waren am Stichtag nicht technisch bereit)
ETF_RAUS_0611, NEU_0611, ETF_TECHNISCH_BEREIT_0611, GEALTERT_0611 = 396, 18, 42, 53
# Stand 11.11.2026 (Neuabnahme nach der Eignung vom 11.11., Herleitung unten bei AKTUELLER_POLICY_STAND).
ABGENOMMEN = ABNAHME["abgenommen"]  # Werte: quant/config/product-universe-acceptance.json
# Stand der Mitgliedschaft nach dem Gattungsbeleg aus dem Boersenverzeichnis
# (scripts/market/apply-exchange-directory.mjs, 09.10.2026): 167 Titel belegt
# keine Stammaktie (127 Schuldverschreibungen, 32 ETN, 8 bestaetigte
# Rights/Warrants) - nur Mitgliedschaft, keine neue Messung, wie #366:
#   Titel   6853 - 167 = 6686
#   Charts  6850 - 167 = 6683   (keiner der 167 steht in den Chart-Ausnahmen)
#   Technik 5780 - 137 + 1 = 5644   (137 der 167 waren technisch bereit, laut
#                                tooShortSymbols der abgenommenen Messung; +1 TBHC
#                                altert mit 301 Bars ueber die Schwelle - Messung
#                                10.10.2026, kein Teil der Korrektur)
POLICY_STAND_1010 = {
    "PRODUCT_TITLES": 6686,
    "HISTORICAL_CHART_AVAILABLE": 6683,
    "TECHNICAL_HISTORY_ELIGIBLE": 5644,
}
AKTUELLER_POLICY_STAND = ABNAHME["aktuellerPolicyStand"]
VERZEICHNIS_AUSGESCHLOSSEN = 167
# Verzeichnisbelege im Abgleich heute (06.11.2026, jede Eignung rechnet den Abgleich
# vollstaendig neu): 167 vom 10.10. - 2 wieder Stammaktie (GREEL, SWKHL) + 269 ETFs
# der Bereinigung (eligibility-cleanup-2026-11-06) + 1 Optionsschein (BNCWW) = 435.
VERZEICHNIS_WIEDER_STAMMAKTIE = {"GREEL", "SWKHL"}
VERZEICHNIS_ETF_0611, VERZEICHNIS_WARRANT_0611 = 269, {"BNCWW"}
# 11.11.2026 (Eignung nach dem Stamm-Lauf, eligibility-catchup-2026-11-11, Lauf 42981455555): WTIB, einer der 269 ETFs der
# Bereinigung, ist wieder Stammaktie (EXCLUDED -> ELIGIBLE, US_COMMON_EQUITY_ON_PRIMARY_VENUE) und der Verzeichnisbeleg entfaellt:
# 435 - 1 = 434 Verzeichnisbelege, Produkt 6308 + 1 = 6309, darstellbar 6305 + 1 = 6306. Technisch bereit 5655 + 6 = 5661: WTIB ist
# neu im Produkt, aber noch zu kurz (SHORT, kein Zugewinn); sechs Titel (ABTC, ELVR, NMP, PLT, PMI, TONX) sind ueber 300 Bars
# gealtert (AGED_PAST_THRESHOLD, Deckungsabweichung je Titel, deckung-Lauf 42987197248).
# Die 200 Wechsel ELIGIBLE -> REVIEW desselben Laufs aendern den Umfang nicht (REVIEW gehoert zum Produkt).
# 16.11.2026 (Deckungslauf 43683449015, 15.11.): Technisch bereit 5661 + 5 = 5666. AGNCZ, FCHL, SOCA, SSM, UMBFP sind ueber
# 300 Bars gealtert (AGED_PAST_THRESHOLD: am 11.09. 255/256 Bars, am 11.11. noch in tooShortSymbols, am 15.11. nicht mehr);
# kein Titel neu zu kurz, Produkt (6309) und Charts (6306) unveraendert, Abgleich reconciliation.json Delta 0.
# 19.11.2026 (Deckungslauf 44466448235, pipeline-weekly Teil deckung; coverage-delta.mjs "GEHT AUF"): 31 Titel neu im Produkt.
#   30 freigegebene Zugaenge (eligibility-expansion-2026-11-17: AZR, FGC, IRLA, SRTM; -2026-11-18-txcp: TXCP;
#      -2026-11-18-neuzugaenge-1: 25 Titel der Dauerregel) und MEMY: einer der 269 ETFs der Bereinigung vom 06.11., wieder
#      Stammaktie (EXCLUDED -> ELIGIBLE, Rest der am 17.11. zurueckgenommenen Bereinigung; der Verzeichnisbeleg entfaellt wie bei WTIB).
#   Titel   6309 + 31 = 6340;  Verzeichnisbelege 434 - 1 (MEMY) = 433
#   Charts  6306 + 30 = 6336   (FFTT ist neu, aber noch nicht darstellbar: < 2 Bars)
#   Technik 5666 + 7 gealtert (ANGX, BRKRP, KLAR, LBRX, ORIQ, PAII, SPEG) + 21 technisch bereite Zugaenge = 5694
#           (10 Zugaenge noch zu kurz: AUXX, AXNX, CATL, FFTT, MEMY, MTAK, OCLT, RNAQ, SVIA, TXCP)
#   R2-Ablage 7802 + 29 = 7831 (Ablagedeckung gegen den Wertpapierstamm, keine Produktkennzahl)
# Danach (19.11., Freigabe eligibility-exclusion-2026-11-19-memy, Register quant/config/confirmed-non-equity.json): MEMY ist ein
# ETF und geht wieder aus dem Produkt (Steuerung). Titel 6340 - 1 = 6339, Charts 6336 - 1 = 6335 (MEMY war darstellbar),
# Technik 5694 unveraendert (MEMY war zu kurz); der Verzeichnisbeleg bleibt entfallen (Beleg jetzt aus dem Register).
ZUGANG_1911 = 31
ETF_RAUS_1911 = {"MEMY"}
# 20.11.2026 (Deckungslauf 44694414000; coverage-delta.mjs "GEHT AUF"): ANT neu im Produkt (eligibility-expansion-2026-11-19-ant,
#   AX), noch ohne Reihe: weder darstellbar noch technisch bereit. Sechs Titel ueber 300 Bars gealtert.
#   Titel 6339 + 1 = 6340;  Charts 6335 + 0 = 6335 (ANT nicht darstellbar);  Technik 5694 + 6 = 5700
ZUGANG_2011 = {"ANT"}
GEALTERT_2011 = {"BRCB", "FOFO", "GEMI", "LGN", "MLCI", "ONCH"}
VERZEICHNIS_WIEDER_STAMMAKTIE_1911 = {"MEMY"}
ZUGANG_NICHT_DARSTELLBAR_1911 = {"FFTT"}
ZUGANG_ZU_KURZ_1911 = {"AUXX", "AXNX", "CATL", "FFTT", "MEMY", "MTAK", "OCLT", "RNAQ", "SVIA", "TXCP"}
GEALTERT_1911 = {"ANGX", "BRKRP", "KLAR", "LBRX", "ORIQ", "PAII", "SPEG"}
VERZEICHNIS_WIEDER_STAMMAKTIE_1111 = {"WTIB"}
GEALTERT_1611 = {"AGNCZ", "FCHL", "SOCA", "SSM", "UMBFP"}
VERZEICHNIS_AUSGESCHLOSSEN_0611 = ABNAHME["verzeichnisAusgeschlossen"]
WTIB_1111, GEALTERT_1111 = 1, 6
ENTFERNTE_DEBT_TITEL = {
    "ADAMH", "BNH", "CICB", "CIMN", "CTGG", "CTHH", "DCOMG", "MFAN",
    "MFICL", "MHNC", "PRHIZ", "RWTN", "SAX", "SRJN", "SSSSL", "TMUSI",
    "TMUSL", "TMUSZ", "TPTS", "TRINI", "TRINZ", "UNMA",
}
CHART_AUSNAHMEN_2011 = {"GLMD", "BNRG", "JAB"} | ZUGANG_NICHT_DARSTELLBAR_1911 | ZUGANG_2011
# BRTM stand am 20.09. hier (Listing 10.09., < 2 Bars abgelegt); heute 17 Bars.
CHART_AUSNAHMEN_0920 = CHART_AUSNAHMEN_2011 | {"BRTM"}
# Stand 20.11.2026 als Ende der bisherigen Kette (Abnahme #2152). Die Neuabnahme 06.12.2026 setzt hier an; ihre Herleitung je Titel
# steht in quant/config/product-universe-acceptance.json#herleitung und wird in NeuabnahmeTests geprueft.
STAND_2011 = {"PRODUCT_TITLES": 6340, "HISTORICAL_CHART_AVAILABLE": 6335, "TECHNICAL_HISTORY_ELIGIBLE": 5700}
VERZEICHNIS_2011 = 433
HERLEITUNG = ABNAHME.get("herleitung") or {}
CHART_AUSNAHMEN = set(ABNAHME.get("chartAusnahmen") or CHART_AUSNAHMEN_2011)



def lade(path):
    return json.loads(path.read_text(encoding="utf-8"))


def erklaerte_alterung(abnahme, metriken, produkt_tickers):
    """Erklaerte Klasse AGED_PAST_THRESHOLD (Steuerung 16.11.2026): junge Titel wachsen ueber die 300-Bar-Schwelle.

    Gibt (gealtert, befund) zurueck. gealtert ist die Menge, die die taegliche Abnahme automatisch annimmt; befund ist None
    oder der Grund, warum NICHT angenommen wird (dann vergleicht die Abnahme streng und wird rot). Angenommen nur, wenn
      (1) jeder Titel am Abnahmetag in technischZuKurz stand, jetzt nicht mehr in tooShortSymbols steht und weiter im
          Produktuniversum ist (die Ausnahmeliste ist vollstaendig, also hat er laut Messung >= technicalMinBars Bars),
      (2) keine Gegenbewegung: kein Titel neu zu kurz, Produkt- und Chart-Zahl gleich der Abnahme,
      (3) die Summe genau aufgeht: technisch bereit = abgenommen + Zahl der gealterten Titel.
    """
    abg = abnahme["abgenommen"]
    bezug = set(abnahme.get("technischZuKurz") or [])
    t, c = metriken["TECHNICAL_HISTORY_ELIGIBILITY"], metriken["CHART_AVAILABILITY"]
    jetzt = set(t["tooShortSymbols"])
    gealtert = bezug - jetzt
    if not gealtert:
        return set(), None
    if metriken.get("thresholds", {}).get("technicalMinBars") != 300:
        return set(), "Schwelle technicalMinBars ist nicht 300"
    if len(bezug) != abg["PRODUCT_TITLES"] - abg["TECHNICAL_HISTORY_ELIGIBLE"]:
        return set(), "technischZuKurz passt nicht zum abgenommenen Stand"
    if gealtert - produkt_tickers:
        return set(), "nicht mehr im Produkt: " + ", ".join(sorted(gealtert - produkt_tickers))
    if jetzt - bezug:
        return set(), "neu zu kurz: " + ", ".join(sorted(jetzt - bezug))
    if (c["denominator"], t["denominator"], c["renderable"]) != (abg["PRODUCT_TITLES"], abg["PRODUCT_TITLES"],
                                                                 abg["HISTORICAL_CHART_AVAILABLE"]):
        return set(), "Produkt- oder Chart-Zahl weicht ab"
    if t["eligible"] != abg["TECHNICAL_HISTORY_ELIGIBLE"] + len(gealtert):
        return set(), "Summe geht nicht auf"
    return gealtert, None


BELEGTE_GRUENDE = ("CONFIRMED_LISTING_ENDED:", "CONFIRMED_NON_EQUITY:", "DORMANT_LISTING:")


def belegte_abgaenge(abnahme, produkt_ids, entscheidungen):
    """Erklaerte Klasse BELEGTER_ABGANG (Steuerung 09.12.2026): Titel verlassen das Produkt mit Grund aus dem Register.

    Die Eignungskette schliesst Titel fachlich richtig aus (Nicht-Aktien-Register, Notierungsende, ruhende Listings). Bisher
    wurde die taegliche Abnahme dann rot, bis jemand die Konfig von Hand nachzog (WTIB 08.12., HAIN/INV 09.12.). Jetzt nimmt
    sie solche Abgaenge automatisch an, wie gealterte Titel, und nennt sie je Titel als Hinweis.

    Gibt (wirksam, abgaenge, befund) zurueck: wirksam ist die Abnahme ohne die belegten Abgaenge (Zahlen, technischZuKurz,
    chartAusnahmen), abgaenge die Liste (securityId, ticker, grund). Angenommen nur, wenn
      (1) die Abnahme ihren Bezug je Titel nennt (produktSecurityIds, Laenge = PRODUCT_TITLES),
      (2) kein Titel dazugekommen ist (ein Zugang braucht eine Abnahme per PR),
      (3) jeder Abgang in eligibility.json EXCLUDED ist und sein Grund mit einem belegten Praefix beginnt.
    Sonst bleibt die Abnahme unveraendert (befund nennt den Grund) und vergleicht streng.
    """
    bezug = abnahme.get("produktSecurityIds")
    if not bezug:
        return abnahme, [], None
    abg = abnahme["abgenommen"]
    if len(bezug) != abg["PRODUCT_TITLES"] or len(set(bezug)) != len(bezug):
        return abnahme, [], "produktSecurityIds passt nicht zum abgenommenen Stand"
    bezug, jetzt = set(bezug), set(produkt_ids)
    if jetzt - bezug:
        return abnahme, [], "unbelegter Zugang: " + ", ".join(sorted(jetzt - bezug))
    weg = sorted(bezug - jetzt)
    if not weg:
        return abnahme, [], None
    abgaenge, offen = [], []
    for sid in weg:
        e = entscheidungen.get(sid)
        grund = e and e.get("product_eligibility_reason") or ""
        if not e or e.get("product_eligibility") != "EXCLUDED" or not grund.startswith(BELEGTE_GRUENDE):
            offen.append(sid + (" (" + grund + ")" if grund else ""))
        else:
            abgaenge.append((sid, e["ticker"], grund))
    if offen:
        return abnahme, [], "Abgang ohne belegten Grund: " + ", ".join(offen)
    ticker = {t for _, t, _ in abgaenge}
    zu_kurz = set(abnahme.get("technischZuKurz") or [])
    ausnahmen = set(abnahme.get("chartAusnahmen") or [])
    darstellbar = len(ticker - ausnahmen)
    bereit = len(ticker - zu_kurz)
    zahlen = {"PRODUCT_TITLES": abg["PRODUCT_TITLES"] - len(abgaenge),
              "HISTORICAL_CHART_AVAILABLE": abg["HISTORICAL_CHART_AVAILABLE"] - darstellbar,
              "TECHNICAL_HISTORY_ELIGIBLE": abg["TECHNICAL_HISTORY_ELIGIBLE"] - bereit}
    wirksam = {**abnahme,
               "abgenommen": {**abg, **zahlen},
               "aktuellerPolicyStand": {**abnahme["aktuellerPolicyStand"], **zahlen},
               "technischZuKurz": sorted(zu_kurz - ticker),
               "chartAusnahmen": sorted(ausnahmen - ticker),
               "produktSecurityIds": sorted(jetzt)}
    return wirksam, abgaenge, None


def verzeichnis_beleg_gewechselt(abnahme, heute_ids, entscheidungen):
    """Erklaerte Klasse VERZEICHNIS_BELEG_GEWECHSELT (Quant 25.12.2026): das Boersenverzeichnis aendert sich taeglich.

    Der Abgleich zaehlt, wie viele Titel NUR die Wertpapierbezeichnung der Boerse aus dem Produkt haelt (ETF, Anleihen, ETN).
    Diese Menge wandert ohne jede Aenderung am Produkt: ein eingestellter ETF faellt aus dem Verzeichnis und bleibt ueber
    LISTING_ABSENT oder das Register ausgeschlossen (18. bis 24.12.: PCHI, AMPU, ASTY, OSSL, WYFL), ein neu gelisteter kommt
    dazu. Bisher wurde die taegliche Abnahme dann rot, bis jemand die Zahl von Hand nachzog. Jetzt nimmt sie die Bewegung an.

    Gibt (weg, neu, befund) zurueck: weg und neu sind Listen (securityId, ticker, grund) gegenueber dem Bezug je Titel
    (verzeichnisAusgeschlosseneIds); befund ist None oder der Grund, warum NICHT angenommen wird (dann rot). Angenommen nur, wenn
      (1) die Abnahme ihren Bezug je Titel nennt und er zur abgenommenen Zahl passt (verzeichnisAusgeschlossen),
      (2) jeder Titel, der die Menge verlassen hat oder neu in ihr steht, in eligibility.json EXCLUDED ist und sein Grund mit
          einem belegten Praefix beginnt (dieselben wie BELEGTER_ABGANG).
    Rot bleibt damit genau der Fall, den die Pruefung fangen soll: ein Titel, den bisher das Verzeichnis ausschloss, ist nicht
    mehr ausgeschlossen (zurueck im Produkt, in der Pruefung oder in einer eigenen Klasse) oder traegt keinen belegten Grund.
    Verlaesst ein Produkt-Titel das Produkt ueber das Verzeichnis, prueft das zusaetzlich BELEGTER_ABGANG.
    """
    bezug = abnahme.get("verzeichnisAusgeschlosseneIds")
    if not bezug:
        return [], [], "die Abnahme nennt keinen Bezug je Titel (verzeichnisAusgeschlosseneIds)"
    if len(bezug) != abnahme["verzeichnisAusgeschlossen"] or len(set(bezug)) != len(bezug):
        return [], [], "verzeichnisAusgeschlosseneIds passt nicht zu verzeichnisAusgeschlossen"
    bezug, heute = set(bezug), set(heute_ids)
    offen = []

    def belegt(ids, richtung):
        liste = []
        for sid in sorted(ids):
            e = entscheidungen.get(sid)
            grund = e and e.get("product_eligibility_reason") or ""
            if not e:
                offen.append(f"{sid} ({richtung}, ohne Eignungsentscheidung)")
            elif e.get("product_eligibility") != "EXCLUDED":
                offen.append(f"{sid} ({richtung}, nicht mehr ausgeschlossen: {e.get('product_eligibility')} {grund})")
            elif not grund.startswith(BELEGTE_GRUENDE):
                offen.append(f"{sid} ({richtung}, ohne belegten Grund: {grund})")
            else:
                liste.append((sid, e["ticker"], grund))
        return liste

    weg, neu = belegt(bezug - heute, "nicht mehr im Verzeichnisbeleg"), belegt(heute - bezug, "neu im Verzeichnisbeleg")
    if offen:
        return [], [], "Verzeichnisbeleg nicht erklaert: " + ", ".join(offen)
    return weg, neu, None


_WIRKSAM = []


def wirksame_abnahme():
    """Abgenommener Stand nach belegten Abgaengen (nur Datenstand-Abnahme); meldet die Abgaenge als Hinweis."""
    if not _WIRKSAM:
        produkt = [x["securityId"] for x in lade(KANON_UNIVERSUM)["securities"]]
        entscheidungen = {d["securityId"]: d for d in lade(ROOT / "quant/data/market/security-master/eligibility.json")["decisions"]}
        wirksam, abgaenge, befund = belegte_abgaenge(ABNAHME, produkt, entscheidungen)
        if abgaenge:
            print(f"HINWEIS BELEGTER_ABGANG: {len(abgaenge)} Titel seit der Abnahme mit belegtem Grund ausgeschlossen, automatisch "
                  f"angenommen: {', '.join(t + ' ' + g for _, t, g in abgaenge)}", file=sys.stderr)
        elif befund:
            print(f"KEINE AUTOMATISCHE ANNAHME (Abgaenge): {befund}", file=sys.stderr)
        _WIRKSAM.append(wirksam)
    return _WIRKSAM[0]


def abnahme_der_messung(abnahme, metriken, entscheidungen):
    """Abnahme mit genau den belegten Abgaengen, die im namentlich gemessenen Produkt schon fehlen; (abnahme, befund).
    Liste und Nenner der Messung muessen zusammenpassen, sonst bleibt die Abnahme unveraendert (und der Vergleich rot)."""
    ids = metriken["measuredProduct"]["securityIds"]
    if len(ids) != len(set(ids)) or len(ids) != metriken["CHART_AVAILABILITY"]["denominator"]:
        return abnahme, "measuredProduct passt nicht zum Nenner der Messung"
    wirksam, _, befund = belegte_abgaenge(abnahme, ids, entscheidungen)
    return wirksam, befund


def messungs_abnahme(metriken=None):
    """Die Abnahme, gegen die die DECKUNGSMESSUNG (coverage-metrics.json) zu pruefen ist (Quant 18.12./20.12.2026).

    Die Messung laeuft seltener als die Eignung und kennt nur die belegten Abgaenge bis zu ihrem Lauf. Sie fuehrt ihr Produkt
    namentlich (measuredProduct.securityIds); dann gilt die Abnahme mit genau den belegten Abgaengen, die in diesem Produkt
    schon fehlen (20.12.: TRNR bekannt, MIRA noch nicht). Ohne Namensliste wie bisher: Nenner = Abnahme -> die Abnahme selbst,
    sonst die wirksame Abnahme. Ein Abgang ohne belegten Grund oder ein Zugang in der Messung bleibt rot."""
    m = metriken or lade(METRIKEN)
    if (m.get("measuredProduct") or {}).get("securityIds"):
        key = id(m)
        if key not in _MESSUNG:
            entscheidungen = {d["securityId"]: d for d in
                              lade(ROOT / "quant/data/market/security-master/eligibility.json")["decisions"]}
            wirksam, befund = abnahme_der_messung(ABNAHME, m, entscheidungen)
            if befund:
                print(f"KEINE AUTOMATISCHE ANNAHME (Messung): {befund}", file=sys.stderr)
            _MESSUNG[key] = (m, wirksam)
        return _MESSUNG[key][1]
    nenner = m["CHART_AVAILABILITY"]["denominator"]
    if nenner == ABNAHME["abgenommen"]["PRODUCT_TITLES"] and nenner != wirksame_abnahme()["abgenommen"]["PRODUCT_TITLES"]:
        return ABNAHME
    return wirksame_abnahme()


_MESSUNG = {}


def technisch_bereit_erwartet(metriken=None, abnahme=None):
    """Abgenommener Stand plus erklaerte Alterung; meldet die gealterten Titel als Hinweis im Abnahme-Bericht."""
    m = metriken or lade(METRIKEN)
    produkt = {x["ticker"] for x in lade(KANON_UNIVERSUM)["securities"]}
    abnahme = abnahme or wirksame_abnahme()
    # Die Alterung ist eine Aussage der Messung und wird gegen deren Abnahme geprueft (Nenner, Summe); sie gilt dann auch fuer
    # den heutigen Umfang, weil gealterte Titel noch im Produkt stehen muessen.
    gealtert, befund = erklaerte_alterung(messungs_abnahme(m), m, produkt)
    if gealtert:
        print(f"HINWEIS AGED_PAST_THRESHOLD: {len(gealtert)} Titel seit der Abnahme ueber 300 Bars gealtert, automatisch "
              f"angenommen: {', '.join(sorted(gealtert))}", file=sys.stderr)
    elif befund:
        print(f"KEINE AUTOMATISCHE ANNAHME: {befund}", file=sys.stderr)
    return abnahme["abgenommen"]["TECHNICAL_HISTORY_ELIGIBLE"] + len(gealtert)


class QuelleVorhandenTests(unittest.TestCase):
    def test_die_kanonischen_artefakte_liegen_vor(self):
        for path in (METRIKEN, TECHNIK, KANON_UNIVERSUM, HERKUNFT):
            self.assertTrue(path.exists(), f"{path.name} fehlt")

    def test_die_herkunft_ist_festgehalten(self):
        """Ein uebernommenes Artefakt ohne Herkunft ist ein Fundstueck."""
        h = lade(HERKUNFT)
        self.assertEqual(h["sourceCommit"], "0b7d09a56e362e955880660e721a4bfc1de64a53")
        self.assertEqual(h["readOnly"]["priceRequests"], 0)
        self.assertEqual(h["readOnly"]["r2Writes"], 0)
        # Seit der Neuabnahme (15.09.2026) rechnet coverage-metrics.yml die
        # Kennzahlen gegen das aktuelle Produktuniversum neu; auch dieser
        # Lauf muss seine Herkunft nennen.
        if "regenerated" in h:
            r = h["regenerated"]
            self.assertEqual(r["workflow"], "coverage-metrics.yml")
            self.assertTrue(r.get("runId") and r.get("commit"), "Neurechnung ohne Lauf-ID oder Commit")

    @nur_datenstand
    def test_die_quelle_traegt_den_abgenommenen_stand(self):
        m = lade(METRIKEN)
        mabn = messungs_abnahme(m)
        abg = mabn["abgenommen"]
        self.assertEqual(m["STORAGE_COVERAGE"]["stored"],
                         abg["R2_SERIES_AVAILABLE"])
        self.assertEqual(m["CHART_AVAILABILITY"]["renderable"],
                         abg["HISTORICAL_CHART_AVAILABLE"])
        self.assertEqual(m["TECHNICAL_HISTORY_ELIGIBILITY"]["eligible"], technisch_bereit_erwartet(m, mabn))
        self.assertEqual(m["CHART_AVAILABILITY"]["denominator"],
                         abg["PRODUCT_TITLES"])
        # Die technischen Ausnahmen stehen vollstaendig und namentlich da.
        t = m["TECHNICAL_HISTORY_ELIGIBILITY"]
        self.assertEqual(len(t["tooShortSymbols"]), t["tooShort"])


class AusnahmelistenSindVollstaendigTests(unittest.TestCase):
    """Der Grund, warum sich aus Summen eine Aussage je Titel gewinnen laesst.

    Beide Berichte fuehren ihre Ausnahmen NAMENTLICH. Wer im
    Produktuniversum steht und in keiner Liste, ist gedeckt - das ist die
    Umkehrung einer vollstaendigen Aufzaehlung, keine Schaetzung. Sind
    die Listen unvollstaendig, faellt die ganze Konstruktion, und zwar
    still. Deshalb hier.
    """

    def test_die_chart_ausnahmen_gehen_genau_auf(self):
        m = lade(METRIKEN)["CHART_AVAILABILITY"]
        self.assertEqual(len(m["notRenderableSymbols"]), m["notRenderable"])
        self.assertEqual(m["renderable"] + m["notRenderable"], m["denominator"])

    def test_die_technischen_befunde_gehen_genau_auf(self):
        t = lade(TECHNIK)
        befunde = [r for r in t["perSymbol"].values()
                   if r.get("technical") != "TECHNICAL_READY"]
        nicht_ready = t["requested"] - t["coverage"]["TECHNICAL_READY"]
        self.assertEqual(len(befunde), nicht_ready,
                         "Die Befundliste deckt nicht alle nicht-READY Titel ab - "
                         "dann waere die Umkehrung falsch und die Deckung zu hoch.")

    @nur_datenstand
    def test_die_chart_ausnahmen_bleiben_im_aktuellen_universum(self):
        w = wirksame_abnahme()
        ausnahmen = set(w.get("chartAusnahmen") or CHART_AUSNAHMEN)
        self.assertEqual(set(lade(METRIKEN)["CHART_AVAILABILITY"]["notRenderableSymbols"]), ausnahmen)
        aktuell = {s["ticker"] for s in lade(KANON_UNIVERSUM)["securities"]}
        self.assertTrue(ausnahmen <= aktuell)
        self.assertEqual({r["s"] for r in lade(MARKTFAEHIGKEIT)["members"] if not r["ph"]}, ausnahmen)
        self.assertEqual(len(aktuell) - len(ausnahmen), w["aktuellerPolicyStand"]["HISTORICAL_CHART_AVAILABLE"])

    def test_der_aktuelle_nennerunterschied_ist_vollstaendig_durch_belegte_debt_erklaert(self):
        entscheidungen = lade(ROOT / "quant/data/market/security-master/eligibility.json")["decisions"]
        nach_id = {r["securityId"]: r for r in entscheidungen}
        # #366: die 22 Schuldverschreibungen aus dem Firmennamen bleiben ausgeschlossen
        debt = {t: nach_id["ref_" + t] for t in ENTFERNTE_DEBT_TITEL}
        aktuell = {s["securityId"]: s["ticker"] for s in lade(KANON_UNIVERSUM)["securities"]}
        for ticker, row in debt.items():
            self.assertEqual(row["instrument_type"], "DEBT")
            self.assertEqual(row["product_eligibility"], "EXCLUDED")
            self.assertEqual(row["product_eligibility_reason"], "CONFIRMED_NON_EQUITY:DEBT")
            self.assertNotIn(row["securityId"], aktuell)
        self.assertEqual(aktuell, {r["securityId"]: r["ticker"] for r in entscheidungen
                                   if r["product_eligibility"] != "EXCLUDED"})
        self.assertEqual(STAND_0920_OHNE_DEBT["PRODUCT_TITLES"], HISTORISCH_ABGENOMMEN["PRODUCT_TITLES"] - len(debt))
        self.assertFalse(ENTFERNTE_DEBT_TITEL & CHART_AUSNAHMEN_0920)
        befund = lade(TECHNIK)["perSymbol"]
        technisch_ready_entfernt = {ticker for ticker in debt
                                   if befund.get(ticker, {}).get("technical", "TECHNICAL_READY") == "TECHNICAL_READY"}
        self.assertEqual(len(technisch_ready_entfernt), 8)
        self.assertEqual(HISTORISCH_ABGENOMMEN["TECHNICAL_HISTORY_ELIGIBLE"] - len(technisch_ready_entfernt),
                         STAND_0920_OHNE_DEBT["TECHNICAL_HISTORY_ELIGIBLE"])
        self.assertEqual(HISTORISCH_ABGENOMMEN["HISTORICAL_CHART_AVAILABLE"] - len(debt),
                         STAND_0920_OHNE_DEBT["HISTORICAL_CHART_AVAILABLE"])

    @nur_datenstand
    def test_der_verzeichnisbeleg_erklaert_den_rest_je_titel(self):
        """apply-exchange-directory.mjs: jeder seit der Abnahme ausgeschlossene Titel steht mit
        Wertpapierbezeichnung und Regel im Abgleich. Die Kennzahlen des Stands vom 04.10.
        folgen daraus mit den Zaehlungen des Deltaberichts (coverage-delta.mjs, Lauf
        38040675307): 137 der 167 waren technisch bereit, alle 167 darstellbar, TBHC altert
        ueber die 300-Bar-Schwelle. Die neue Messung fuehrt keinen der 167 mehr."""
        abgleich = lade(ROOT / "quant/data/market/security-master/eligibility-reconciliation.json")
        zeilen = [c for c in abgleich["changes"]
                  if c.get("source") == "NASDAQ_TRADER_SYMBOL_DIRECTORY" and c["to"]["productEligibility"] == "EXCLUDED"
                  and c["from"]["productEligibility"] != "EXCLUDED"]
        raus = {c["ticker"] for c in zeilen}
        # Die Menge wandert taeglich mit dem Boersenverzeichnis. Statt der festen Zahl gilt der Bezug je Titel: jede Bewegung
        # muss belegt ausgeschlossen bleiben (VERZEICHNIS_BELEG_GEWECHSELT), dann geht die Zahl je Titel auf.
        eignung_id = {d["securityId"]: d for d in lade(ROOT / "quant/data/market/security-master/eligibility.json")["decisions"]}
        gewechselt, dazu, befund = verzeichnis_beleg_gewechselt(ABNAHME, {c["securityId"] for c in zeilen}, eignung_id)
        self.assertIsNone(befund, befund)
        if gewechselt or dazu:
            print(f"HINWEIS VERZEICHNIS_BELEG_GEWECHSELT: seit der Abnahme {len(gewechselt)} Titel nicht mehr ueber das "
                  f"Boersenverzeichnis ausgeschlossen, {len(dazu)} neu; alle bleiben belegt ausgeschlossen, automatisch angenommen: "
                  f"{', '.join('-' + t + ' ' + g for _, t, g in gewechselt)}"
                  f"{' ' if gewechselt and dazu else ''}{', '.join('+' + t + ' ' + g for _, t, g in dazu)}", file=sys.stderr)
        self.assertEqual(len(raus), VERZEICHNIS_AUSGESCHLOSSEN_0611 - len(gewechselt) + len(dazu))
        heute_bezug_tickers = raus - {t for _, t, _ in dazu}
        self.assertEqual(VERZEICHNIS_AUSGESCHLOSSEN - len(VERZEICHNIS_WIEDER_STAMMAKTIE) + VERZEICHNIS_ETF_0611
                         + len(VERZEICHNIS_WARRANT_0611) - len(VERZEICHNIS_WIEDER_STAMMAKTIE_1111)
                         - len(VERZEICHNIS_WIEDER_STAMMAKTIE_1911), VERZEICHNIS_2011)
        # Seit dem 20.11. fuehrt jede Abnahme ihren Verzeichnisbezug in herleitung.verzeichnis (bezug - weg + neu = heute).
        v = HERLEITUNG.get("verzeichnis") or {"bezug": VERZEICHNIS_2011, "wegJetztAndererBeleg": [], "neu": []}
        weg = v.get("wegJetztAndererBeleg", v.get("wegJetztRegister", []))
        self.assertEqual(v["bezug"] - len(weg) + len(v["neu"]), VERZEICHNIS_AUSGESCHLOSSEN_0611)
        # Die Herleitung beschreibt den Abnahmetag; ein Titel aus "neu" darf seither nur belegt gewechselt sein.
        self.assertFalse(set(weg) & raus)
        self.assertTrue(set(v["neu"]) <= heute_bezug_tickers | {t for _, t, _ in gewechselt})
        eignung_t = {d["ticker"]: d for d in lade(ROOT / "quant/data/market/security-master/eligibility.json")["decisions"]}
        for t in list(weg) + list(v.get("frueherAndererBeleg", [])):
            self.assertEqual(eignung_t[t]["product_eligibility"], "EXCLUDED", t + " ist nicht mehr ausgeschlossen")
        self.assertFalse((VERZEICHNIS_WIEDER_STAMMAKTIE | VERZEICHNIS_WIEDER_STAMMAKTIE_1111
                          | VERZEICHNIS_WIEDER_STAMMAKTIE_1911) & raus)
        self.assertTrue(VERZEICHNIS_WARRANT_0611 <= raus)
        bereinigung = lade(ROOT / "docs/data/security-master/eligibility-cleanup-2026-11-06.json")
        etf = {x["ticker"] for x in bereinigung["leave"]}
        self.assertEqual(len(etf), VERZEICHNIS_ETF_0611)
        anderer_beleg = set((HERLEITUNG.get("verzeichnis") or {}).get("wegJetztAndererBeleg", []))
        anderer_beleg |= set((HERLEITUNG.get("verzeichnis") or {}).get("frueherAndererBeleg", []))  # fruehere Abnahmen (29.12.2026)
        anderer_beleg |= {t for _, t, _ in gewechselt}  # seit der Abnahme belegt gewechselt (oben geprueft)
        self.assertTrue(etf - VERZEICHNIS_WIEDER_STAMMAKTIE_1111 - VERZEICHNIS_WIEDER_STAMMAKTIE_1911 - anderer_beleg <= raus,
                        "ETF der Bereinigung ohne Verzeichnisbeleg im Abgleich")
        for c in abgleich["changes"]:
            if c.get("source") == "NASDAQ_TRADER_SYMBOL_DIRECTORY":
                self.assertTrue(c.get("securityName") and c.get("rule"), c["ticker"] + " ohne Beleg")
        m = lade(METRIKEN)
        # Die Titel sind aus Nenner UND Ausnahmelisten verschwunden - nicht nur aus der Summe.
        self.assertFalse(raus & set(m["CHART_AVAILABILITY"]["notRenderableSymbols"]))
        self.assertFalse(raus & set(m["TECHNICAL_HISTORY_ELIGIBILITY"]["tooShortSymbols"]))
        self.assertNotIn("TBHC", m["TECHNICAL_HISTORY_ELIGIBILITY"]["tooShortSymbols"])
        self.assertFalse((GEALTERT_1611 | GEALTERT_1911 | GEALTERT_2011) & set(m["TECHNICAL_HISTORY_ELIGIBILITY"]["tooShortSymbols"]))
        self.assertTrue(ZUGANG_2011 <= set(m["TECHNICAL_HISTORY_ELIGIBILITY"]["tooShortSymbols"]), "ANT ist noch zu kurz")
        technisch_bereit_raus, gealtert = 137, 1
        self.assertEqual(VERZEICHNIS_AUSGESCHLOSSEN - technisch_bereit_raus, 30)  # schon am Bezug zu kurz
        # Uebergang 04.10. -> 10.10. (167 Verzeichnisbelege), unveraendert als Rechnung festgehalten
        self.assertEqual(ABGENOMMEN_0410["PRODUCT_TITLES"] - VERZEICHNIS_AUSGESCHLOSSEN, POLICY_STAND_1010["PRODUCT_TITLES"])
        self.assertEqual(ABGENOMMEN_0410["HISTORICAL_CHART_AVAILABLE"] - VERZEICHNIS_AUSGESCHLOSSEN, POLICY_STAND_1010["HISTORICAL_CHART_AVAILABLE"])
        self.assertEqual(ABGENOMMEN_0410["TECHNICAL_HISTORY_ELIGIBLE"] - technisch_bereit_raus + gealtert,
                         POLICY_STAND_1010["TECHNICAL_HISTORY_ELIGIBLE"])
        self.assertEqual(POLICY_STAND_1010, {k: ABGENOMMEN_1010[k] for k in POLICY_STAND_1010})
        # Uebergang 10.10. -> 06.11. (Eignungs-Bereinigung, Deltabericht Lauf 42201411281)
        self.assertEqual(POLICY_STAND_1010["PRODUCT_TITLES"] - ETF_RAUS_0611 + NEU_0611 + WTIB_1111 + ZUGANG_1911 - len(ETF_RAUS_1911)
                         + len(ZUGANG_2011), STAND_2011["PRODUCT_TITLES"])
        self.assertEqual(POLICY_STAND_1010["HISTORICAL_CHART_AVAILABLE"] - ETF_RAUS_0611 + NEU_0611 + WTIB_1111
                         + ZUGANG_1911 - len(ZUGANG_NICHT_DARSTELLBAR_1911) - len(ETF_RAUS_1911),
                         STAND_2011["HISTORICAL_CHART_AVAILABLE"])
        self.assertTrue(ETF_RAUS_1911 <= ZUGANG_ZU_KURZ_1911, "MEMY war technisch zu kurz: kein Abgang aus der Technik-Zahl")
        self.assertEqual(POLICY_STAND_1010["TECHNICAL_HISTORY_ELIGIBLE"] - ETF_TECHNISCH_BEREIT_0611 + GEALTERT_0611 + GEALTERT_1111
                         + len(GEALTERT_1611) + len(GEALTERT_1911) + ZUGANG_1911 - len(ZUGANG_ZU_KURZ_1911) + len(GEALTERT_2011),
                         STAND_2011["TECHNICAL_HISTORY_ELIGIBLE"])
        eignung = lade(ROOT / "quant/data/market/security-master/eligibility.json")
        etf_raus = [d for d in eignung["decisions"] if d["product_eligibility"] == "EXCLUDED"
                    and d.get("product_eligibility_reason") == "CONFIRMED_NON_EQUITY:ETF"]
        self.assertGreaterEqual(len(etf_raus), ETF_RAUS_0611)
        self.assertEqual(AKTUELLER_POLICY_STAND, {k: ABGENOMMEN[k] for k in AKTUELLER_POLICY_STAND})

    def test_der_bericht_erklaert_selbst_dass_er_nur_befunde_fuehrt(self):
        t = lade(TECHNIK)
        self.assertIn("alles ausser TECHNICAL_READY",
                      t["perSymbolDetail"]["reason"])


class ErklaerteAlterungTests(unittest.TestCase):
    """Die automatische Annahme AGED_PAST_THRESHOLD (16.11.2026) auf erfundenen Zahlen: laeuft in jedem Code-PR."""

    def setUp(self):
        self.abn = {"abgenommen": {"PRODUCT_TITLES": 10, "HISTORICAL_CHART_AVAILABLE": 9, "TECHNICAL_HISTORY_ELIGIBLE": 7},
                    "technischZuKurz": ["A", "B", "C"]}
        self.produkt = set("ABCDEFGHIJ")

    def messung(self, zu_kurz, eligible, titel=10, charts=9):
        return {"thresholds": {"technicalMinBars": 300},
                "CHART_AVAILABILITY": {"denominator": titel, "renderable": charts},
                "TECHNICAL_HISTORY_ELIGIBILITY": {"denominator": titel, "eligible": eligible, "tooShortSymbols": zu_kurz}}

    def test_gealterte_titel_werden_angenommen(self):
        self.assertEqual(erklaerte_alterung(self.abn, self.messung(["C"], 9), self.produkt), ({"A", "B"}, None))

    def test_unveraendert_ist_nichts_anzunehmen(self):
        self.assertEqual(erklaerte_alterung(self.abn, self.messung(["A", "B", "C"], 7), self.produkt), (set(), None))

    def test_gegenbewegung_bleibt_rot(self):
        g, befund = erklaerte_alterung(self.abn, self.messung(["C", "D"], 8), self.produkt)
        self.assertEqual(g, set()); self.assertIn("neu zu kurz: D", befund)

    def test_geaenderte_produkt_oder_chartzahl_bleibt_rot(self):
        for m in (self.messung(["C"], 9, titel=11), self.messung(["C"], 9, charts=8)):
            g, befund = erklaerte_alterung(self.abn, m, self.produkt)
            self.assertEqual(g, set()); self.assertIn("Produkt- oder Chart-Zahl", befund)

    def test_titel_der_das_produkt_verlaesst_ist_keine_alterung(self):
        g, befund = erklaerte_alterung(self.abn, self.messung(["C"], 9), self.produkt - {"A"})
        self.assertEqual(g, set()); self.assertIn("nicht mehr im Produkt: A", befund)

    def test_summe_muss_aufgehen(self):
        g, befund = erklaerte_alterung(self.abn, self.messung(["C"], 8), self.produkt)
        self.assertEqual(g, set()); self.assertIn("Summe", befund)

    def test_der_bezug_passt_zur_abnahme(self):
        abg = ABNAHME["abgenommen"]
        self.assertEqual(len(ABNAHME["technischZuKurz"]), abg["PRODUCT_TITLES"] - abg["TECHNICAL_HISTORY_ELIGIBLE"])
        self.assertEqual(ABNAHME["technischZuKurz"], sorted(set(ABNAHME["technischZuKurz"])))


class BelegteAbgaengeTests(unittest.TestCase):
    """Die automatische Annahme BELEGTER_ABGANG (09.12.2026) auf erfundenen Zahlen: laeuft in jedem Code-PR."""

    def setUp(self):
        self.abn = {"abgenommen": {"PRODUCT_TITLES": 5, "R2_SERIES_AVAILABLE": 9, "HISTORICAL_CHART_AVAILABLE": 4,
                                   "TECHNICAL_HISTORY_ELIGIBLE": 3},
                    "aktuellerPolicyStand": {"PRODUCT_TITLES": 5, "HISTORICAL_CHART_AVAILABLE": 4, "TECHNICAL_HISTORY_ELIGIBLE": 3},
                    "technischZuKurz": ["D", "E"], "chartAusnahmen": ["E"],
                    "produktSecurityIds": ["ref_A", "ref_B", "ref_C", "ref_D", "ref_E"]}
        self.e = {"ref_" + t: {"securityId": "ref_" + t, "ticker": t, "product_eligibility": "ELIGIBLE",
                               "product_eligibility_reason": "US_COMMON_EQUITY_ON_PRIMARY_VENUE"} for t in "ABCDEF"}

    def raus(self, t, grund):
        self.e["ref_" + t].update(product_eligibility="EXCLUDED", product_eligibility_reason=grund)

    def test_belegte_abgaenge_werden_je_titel_abgezogen(self):
        self.raus("A", "DORMANT_LISTING:PENNY_PRICE"); self.raus("E", "CONFIRMED_NON_EQUITY:ETF")
        w, abg, befund = belegte_abgaenge(self.abn, ["ref_B", "ref_C", "ref_D"], self.e)
        self.assertIsNone(befund)
        self.assertEqual([t for _, t, _ in abg], ["A", "E"])
        # A war darstellbar und bereit; E weder darstellbar noch bereit
        self.assertEqual(w["abgenommen"], {"PRODUCT_TITLES": 3, "R2_SERIES_AVAILABLE": 9, "HISTORICAL_CHART_AVAILABLE": 3,
                                           "TECHNICAL_HISTORY_ELIGIBLE": 2})
        self.assertEqual(w["aktuellerPolicyStand"]["PRODUCT_TITLES"], 3)
        self.assertEqual((w["technischZuKurz"], w["chartAusnahmen"]), (["D"], []))
        self.assertEqual(len(w["technischZuKurz"]), w["abgenommen"]["PRODUCT_TITLES"] - w["abgenommen"]["TECHNICAL_HISTORY_ELIGIBLE"])

    def test_unbelegter_abgang_bleibt_rot(self):
        self.raus("A", "UNKNOWN_EXCHANGE")
        w, abg, befund = belegte_abgaenge(self.abn, ["ref_B", "ref_C", "ref_D", "ref_E"], self.e)
        self.assertIs(w, self.abn); self.assertEqual(abg, []); self.assertIn("ohne belegten Grund: ref_A", befund)

    def test_abgang_der_nicht_ausgeschlossen_ist_bleibt_rot(self):
        w, abg, befund = belegte_abgaenge(self.abn, ["ref_B", "ref_C", "ref_D", "ref_E"], self.e)
        self.assertIs(w, self.abn); self.assertIn("ref_A", befund)

    def test_zugang_bleibt_rot(self):
        self.raus("A", "DORMANT_LISTING:PENNY_PRICE")
        w, abg, befund = belegte_abgaenge(self.abn, ["ref_B", "ref_C", "ref_D", "ref_E", "ref_F"], self.e)
        self.assertIs(w, self.abn); self.assertIn("unbelegter Zugang: ref_F", befund)

    def test_ohne_bezug_je_titel_keine_annahme(self):
        abn = {k: v for k, v in self.abn.items() if k != "produktSecurityIds"}
        self.assertEqual(belegte_abgaenge(abn, ["ref_B"], self.e), (abn, [], None))
        abn["produktSecurityIds"] = ["ref_A"]
        self.assertIn("passt nicht", belegte_abgaenge(abn, ["ref_A"], self.e)[2])

    def test_unveraendert_ist_nichts_anzunehmen(self):
        self.assertEqual(belegte_abgaenge(self.abn, self.abn["produktSecurityIds"], self.e), (self.abn, [], None))

    def test_messung_zwischen_zwei_abgaengen_kennt_nur_den_ersten(self):
        # 20.12.2026: Messung vom 18.12. kennt TRNR (raus 18.12.), noch nicht MIRA (raus 19.12.)
        self.raus("A", "DORMANT_LISTING:PENNY_PRICE"); self.raus("B", "DORMANT_LISTING:PENNY_PRICE")
        m = {"measuredProduct": {"securityIds": ["ref_B", "ref_C", "ref_D", "ref_E"]},
             "CHART_AVAILABILITY": {"denominator": 4}}
        w, befund = abnahme_der_messung(self.abn, m, self.e)
        self.assertIsNone(befund)
        self.assertEqual(w["abgenommen"]["PRODUCT_TITLES"], 4)
        self.assertEqual(w["produktSecurityIds"], ["ref_B", "ref_C", "ref_D", "ref_E"])

    def test_messung_mit_unbelegtem_abgang_oder_falschem_nenner_bleibt_rot(self):
        m = {"measuredProduct": {"securityIds": ["ref_B", "ref_C", "ref_D", "ref_E"]},
             "CHART_AVAILABILITY": {"denominator": 4}}
        w, befund = abnahme_der_messung(self.abn, m, self.e)
        self.assertIs(w, self.abn); self.assertIn("ref_A", befund)
        self.raus("A", "DORMANT_LISTING:PENNY_PRICE")
        m["CHART_AVAILABILITY"]["denominator"] = 5
        w, befund = abnahme_der_messung(self.abn, m, self.e)
        self.assertIs(w, self.abn); self.assertIn("Nenner", befund)

    def test_die_konfig_nennt_ihren_bezug_je_titel(self):
        ids = ABNAHME["produktSecurityIds"]
        self.assertEqual(len(ids), ABNAHME["abgenommen"]["PRODUCT_TITLES"])
        self.assertEqual(ids, sorted(set(ids)))


class IdentitaetsjoinTests(unittest.TestCase):
    """§3: der Join muss auditierbar sein."""

    @nur_datenstand
    def test_securityid_und_mastermemberid_sind_dieselbe_menge(self):
        kanon = {s["securityId"]: s["ticker"] for s in lade(KANON_UNIVERSUM)["securities"]}
        self.assertEqual(len(kanon), wirksame_abnahme()["aktuellerPolicyStand"]["PRODUCT_TITLES"])

        base = ROOT / "quant" / "data" / "universe" / "instruments"
        if not base.exists():
            self.skipTest("kein Company Master")
        IN_PRODUCT = {"ELIGIBLE", "SEPARATE_CLASS", "REVIEW"}
        meine = {}
        for path in sorted(base.glob("*.json")):
            for row in lade(path)["instruments"]:
                if row.get("productEligibility") in IN_PRODUCT:
                    key = row.get("masterMemberId") or row["instrumentId"]
                    meine.setdefault(key, set()).add(row["symbol"])

        self.assertEqual(set(kanon), set(meine),
                         "Das Produktuniversum hier ist nicht dasselbe, gegen das die "
                         "kanonischen Kennzahlen gerechnet wurden.")
        abweichend = [k for k, t in kanon.items() if t not in meine[k]]
        self.assertEqual(abweichend, [], f"Kuerzel weichen ab: {abweichend[:5]}")


class DieRechnungTrifftDenStandTests(unittest.TestCase):

    def setUp(self):
        if not MARKTFAEHIGKEIT.exists():
            self.skipTest("market-capability.json fehlt - erst der Node-Indexlauf")
        self.mc = lade(MARKTFAEHIGKEIT)

    def test_die_kanonische_quelle_hat_entschieden(self):
        self.assertEqual(self.mc["source"]["kind"], "CANONICAL",
                         "Es wurde aus den alten Gate-Laeufen gerechnet - das ist eine "
                         "Stichprobe und keine Deckung.")

    @nur_datenstand
    def test_kurshistorie_und_technik_reproduzieren_den_stand(self):
        t, stand = self.mc["totals"], wirksame_abnahme()["aktuellerPolicyStand"]
        self.assertEqual(t["MEMBERS"], stand["PRODUCT_TITLES"])
        self.assertEqual(t["WITH_PRICE_HISTORY"], stand["HISTORICAL_CHART_AVAILABLE"])
        self.assertEqual(t["TECHNICAL_READY"], technisch_bereit_erwartet())

    @nur_datenstand
    def test_der_abgleich_trifft_den_neu_abgenommenen_stand(self):
        path = ROOT / "quant" / "data" / "fundamentals" / "reconciliation.json"
        if not path.exists():
            self.skipTest("kein Abgleich - erst cli.py reconcile")
        a = lade(path)["overlap"]["acceptedMarketDataState"]
        self.assertTrue(a["reconciled"], a.get("explanation"))
        self.assertEqual(a["status"], "CANONICAL_PER_INSTRUMENT")
        w, mabn = wirksame_abnahme(), messungs_abnahme()
        erwartet = {**w["aktuellerPolicyStand"], "TECHNICAL_HISTORY_ELIGIBLE": technisch_bereit_erwartet()}
        # accepted stammt aus der Messung (market-capability source.accepted), computed aus dem heutigen Umfang.
        gemessen = {**mabn["abgenommen"], "TECHNICAL_HISTORY_ELIGIBLE": technisch_bereit_erwartet(None, mabn)}
        for key, value in gemessen.items():
            self.assertEqual(a["accepted"][key], value)
        self.assertEqual(a["computed"], erwartet)
        # Delta = heutiger Umfang gegen die Messung. Ohne Abgang seit der Messung 0; sonst genau die belegten Abgaenge, die der
        # Abgleich selbst als APPROVED_UNIVERSE_EXIT erklaert (reconciliation.py, #2503) - dieselben Titel wie BELEGTER_ABGANG.
        soll = {k: erwartet[k] - gemessen[k] for k in ("HISTORICAL_CHART_AVAILABLE", "TECHNICAL_HISTORY_ELIGIBLE")}
        self.assertEqual(a["delta"], soll)
        if any(soll.values()):
            erkl = a.get("explainedDelta") or {}
            self.assertEqual(erkl.get("class"), "APPROVED_UNIVERSE_EXIT")
            abgang = set(mabn["produktSecurityIds"]) - set(w["produktSecurityIds"])
            self.assertEqual(set(erkl.get("members") or []), abgang)

    def test_die_technische_deckung_kommt_aus_der_aktuellen_messung(self):
        """Der Skalierungsbericht vom 11.09. kennt die Listing-Kuerzungen
        aus #367 nicht; er ist nur noch Rueckfall (Abgleich 04.10.2026)."""
        herkunft = lade(HERKUNFT).get("regenerated") or {}
        self.assertEqual(self.mc["source"]["runId"], herkunft.get("runId"),
                         "Der Abgleich nennt einen anderen Lauf als den, der gerechnet hat")
        self.assertEqual(self.mc["source"]["technicalSource"],
                         "quant/data/market/history/coverage-metrics.json"
                         "#TECHNICAL_HISTORY_ELIGIBILITY.tooShortSymbols")

    @nur_datenstand
    def test_die_ablagedeckung_wird_nicht_in_die_schnittmengen_gerechnet(self):
        """7.802 zaehlt gegen den Wertpapierstamm, nicht gegen das Produktuniversum."""
        path = ROOT / "quant" / "data" / "fundamentals" / "reconciliation.json"
        if not path.exists():
            self.skipTest("kein Abgleich")
        o = lade(path)["overlap"]
        for schluessel, wert in o.items():
            if isinstance(wert, int):
                self.assertLessEqual(wert, AKTUELLER_POLICY_STAND["PRODUCT_TITLES"],
                                     f"{schluessel} ist groesser als das Produktuniversum")


class VerzeichnisBelegTests(unittest.TestCase):
    """Die automatische Annahme VERZEICHNIS_BELEG_GEWECHSELT (25.12.2026) auf erfundenen Zahlen: laeuft in jedem Code-PR."""

    def setUp(self):
        self.abn = {"verzeichnisAusgeschlossen": 3, "verzeichnisAusgeschlosseneIds": ["ref_A", "ref_B", "ref_C"]}
        self.e = {"ref_" + t: {"securityId": "ref_" + t, "ticker": t, "product_eligibility": "EXCLUDED",
                               "product_eligibility_reason": "CONFIRMED_NON_EQUITY:ETF"} for t in "ABCD"}

    def test_unveraendert_ist_nichts_anzunehmen(self):
        self.assertEqual(verzeichnis_beleg_gewechselt(self.abn, ["ref_A", "ref_B", "ref_C"], self.e), ([], [], None))

    def test_eingestellter_und_neuer_etf_werden_angenommen(self):
        # A faellt aus dem Verzeichnis und bleibt belegt ausgeschlossen; D ist neu gelistet
        weg, neu, befund = verzeichnis_beleg_gewechselt(self.abn, ["ref_B", "ref_C", "ref_D"], self.e)
        self.assertIsNone(befund)
        self.assertEqual(([t for _, t, _ in weg], [t for _, t, _ in neu]), (["A"], ["D"]))

    def test_titel_zurueck_im_produkt_bleibt_rot(self):
        # MEMY 19.11., WTIB 11.11.: das Verzeichnis fuehrt den Titel wieder als Stammaktie
        self.e["ref_A"].update(product_eligibility="ELIGIBLE", product_eligibility_reason="US_COMMON_EQUITY_ON_PRIMARY_VENUE")
        weg, neu, befund = verzeichnis_beleg_gewechselt(self.abn, ["ref_B", "ref_C"], self.e)
        self.assertEqual((weg, neu), ([], [])); self.assertIn("ref_A", befund); self.assertIn("nicht mehr ausgeschlossen", befund)

    def test_ausschluss_ohne_belegten_grund_bleibt_rot(self):
        self.e["ref_A"]["product_eligibility_reason"] = "UNKNOWN_EXCHANGE"
        self.assertIn("ohne belegten Grund", verzeichnis_beleg_gewechselt(self.abn, ["ref_B", "ref_C"], self.e)[2])
        self.e["ref_D"]["product_eligibility_reason"] = "UNKNOWN_EXCHANGE"
        self.e["ref_A"]["product_eligibility_reason"] = "CONFIRMED_NON_EQUITY:ETF"
        self.assertIn("ref_D (neu", verzeichnis_beleg_gewechselt(self.abn, ["ref_A", "ref_B", "ref_C", "ref_D"], self.e)[2])

    def test_titel_ohne_entscheidung_bleibt_rot(self):
        del self.e["ref_A"]
        self.assertIn("ohne Eignungsentscheidung", verzeichnis_beleg_gewechselt(self.abn, ["ref_B", "ref_C"], self.e)[2])

    def test_ohne_oder_mit_falschem_bezug_keine_annahme(self):
        self.assertIn("keinen Bezug", verzeichnis_beleg_gewechselt({"verzeichnisAusgeschlossen": 3}, ["ref_A"], self.e)[2])
        self.abn["verzeichnisAusgeschlossen"] = 4
        self.assertIn("passt nicht", verzeichnis_beleg_gewechselt(self.abn, ["ref_A", "ref_B", "ref_C"], self.e)[2])

    def test_der_bezug_der_abnahme_passt_zur_zahl(self):
        ids = ABNAHME["verzeichnisAusgeschlosseneIds"]
        self.assertEqual(ids, sorted(set(ids)))
        self.assertEqual(len(ids), ABNAHME["verzeichnisAusgeschlossen"])
        self.assertFalse(set(ids) & set(ABNAHME["produktSecurityIds"]), "vom Verzeichnis ausgeschlossen und zugleich im Produkt")


class NeuabnahmeTests(unittest.TestCase):
    """Neuabnahme 06.12.2026: vom Stand 20.11. (STAND_2011) zum heutigen Stand, je Titel erklaert
    (quant/config/product-universe-acceptance.json#herleitung). Die Rechnung laeuft in jedem PR; die Pruefung gegen die
    Eignung und die Messung nur in der Datenstand-Abnahme."""

    def test_die_herleitung_geht_auf(self):
        h, a = HERLEITUNG, ABNAHME["aktuellerPolicyStand"]
        bz = h["bezug"]
        raus = [i for ids in h["abgaengeNachGrund"].values() for i in ids]
        self.assertEqual(len(raus), len(set(raus)), "Abgang doppelt gezaehlt")
        self.assertFalse(set(raus) & set(h["zugaenge"]))
        self.assertEqual(bz["PRODUCT_TITLES"] - len(raus) + len(h["zugaenge"]), a["PRODUCT_TITLES"])
        darstellbar_raus = len(raus) - len(h["abgaengeNichtDarstellbar"])
        self.assertEqual(bz["HISTORICAL_CHART_AVAILABLE"] - darstellbar_raus + len(h["neuDarstellbar"])
                         + len(h["zugaengeDarstellbar"]), a["HISTORICAL_CHART_AVAILABLE"])
        self.assertEqual(bz["TECHNICAL_HISTORY_ELIGIBLE"] - h["abgaengeTechnischBereit"] + len(h["gealtert"])
                         - len(h["neuZuKurz"]) + len(h["zugaengeTechnischBereit"]), a["TECHNICAL_HISTORY_ELIGIBLE"])
        self.assertEqual(bz["R2_SERIES_AVAILABLE"] + len(h["ablageNeu"]), ABGENOMMEN["R2_SERIES_AVAILABLE"])
        self.assertEqual(sorted(ABNAHME["produktSecurityIds"]), ABNAHME["produktSecurityIds"])
        self.assertEqual(len(ABNAHME["produktSecurityIds"]), a["PRODUCT_TITLES"])
        self.assertFalse(set(raus) & set(ABNAHME["produktSecurityIds"]), "Abgang steht noch im Bezug")
        self.assertTrue(set(h["zugaenge"]) <= set(ABNAHME["produktSecurityIds"]), "Zugang fehlt im Bezug")
        self.assertTrue(set(h["abgaengeNichtDarstellbar"]) <= set(h["bezug"]["chartAusnahmen"]))
        # Alle Zugaenge sind darstellbar (zugaengeDarstellbar == zugaenge): die Ausnahmen sind der Bezug ohne Abgaenge und neu Darstellbare.
        self.assertEqual(len(h["zugaengeDarstellbar"]), len(h["zugaenge"]))
        self.assertEqual(set(h["bezug"]["chartAusnahmen"]) - set(h["abgaengeNichtDarstellbar"]) - set(h["neuDarstellbar"]),
                         CHART_AUSNAHMEN)
        self.assertEqual(len(ABNAHME["technischZuKurz"]), a["PRODUCT_TITLES"] - a["TECHNICAL_HISTORY_ELIGIBLE"])

    def test_nur_belegte_abgangsgruende(self):
        belegt = ("CONFIRMED_LISTING_ENDED:", "CONFIRMED_NON_EQUITY:", "DORMANT_LISTING:")
        for grund in HERLEITUNG["abgaengeNachGrund"]:
            self.assertTrue(grund.startswith(belegt), "unbelegter Abgangsgrund " + grund)

    def test_zugaenge_sind_erklaert(self):
        """Jeder Zugang der Abnahme traegt eine Lesart (Freigabe, Wiederaufnahme): kein stiller Zugang."""
        for i in HERLEITUNG["zugaenge"]:
            self.assertIn(i, HERLEITUNG.get("zugaengeLesart", {}), i + " ohne Lesart")

if __name__ == "__main__":
    unittest.main()
