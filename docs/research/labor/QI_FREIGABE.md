# Freigabe Studie Q+I (Holdout 2008–2015)

Bestätigung der Steuerung (Nachricht an Quant, 30.11.2026, 04:32 UTC) für `QI_PROTOKOLL.md`, unter vier Bedingungen:

1. **XBRL-Lücke 2008–2011:**
   - Zuerst den Rauchtest zur Abdeckung abwarten (`runs/qi-smoke-public.json`).
   - Danach, ohne Blick auf Renditen, schriftlich festlegen und committen: entweder einen Mindestanteil an Titeln mit
     Qualitätsdaten je Stichtag (darunter fällt der Stichtag aus) oder ein verkürztes Fenster.
   - Danach keine Änderung mehr.
2. **Datenregeln:** Das Universum ist zu jedem Zeitpunkt frei von Survivorship-Verzerrung, delistete Titel sind enthalten.
   Insider-Käufe zählen erst ab dem Einreichungsdatum der Form 4.
3. **Kosten:** wie im Protokoll, keine Nachjustierung.
4. **Genau ein Lauf:** Scheitert er technisch, wird nur die Technik repariert, ohne Ergebnisse anzusehen.

Die Festlegung zu Bedingung 1 steht in `QI_PROTOKOLL.md` §3. Erst danach wird `QI_PROTOCOL_SHA256` gesetzt.
