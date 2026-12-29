# Auftrag: inhaltliche Prüfung
Datei sinn-<N>.txt in /tmp/claude-0/s/826460634426/scratchpad/netz/alle/ ganz lesen (in Abschnitten). Je Zeile: id | Mitte (Ticker) | Firma | Art, evtl. Anteil | deutscher Satz | Zitat (Quelle).
Arten: lieferant = Firma verkauft/liefert an Mitte (Mitte bezahlt Firma). kunde = Firma kauft, mietet oder nutzt bezahlt bei Mitte. beteiligung = Mitte hält Anteile, Rechte auf Aktien oder hat Geld zugesagt. gehalten = Firma hält Anteile an Mitte. gemeinsam = Mitte und Firma besitzen zusammen ein Unternehmen oder eine Anlage. Anteil bei lieferant = Prozent des Umsatzes der FIRMA mit der Mitte; bei kunde = Prozent des Umsatzes der MITTE mit der Firma.
Nur mit dem Text urteilen (das Zitat stammt aus der genannten Quelle; ist es der Bericht der Mitte oder der Firma, ergibt sich "wir" daraus). Selbst lesen und urteilen, nicht per Skript klassifizieren. Kein Web, keine Unteragenten. Beanstanden nur bei echtem Mangel:
- "raus": Zitat trägt die Beziehung nicht (z. B. nur Standort, Integration, Absicht ohne Vertrag, reine Marken-/Entwicklungspartnerschaft, einmaliger Kauf/Verkauf, beendet, Fonds-/Finanzanlage ohne Bezug, Zahlungsrichtung offen). Kundenlisten ("customers include X") tragen "kunde". Übliche Markenzuordnung (Pratt & Whitney = RTX) ist in Ordnung.
- "art": Richtung oder Art falsch, richtige Art ist aus dem Zitat klar (neue Art angeben).
- "satz": der Satz sagt mehr als das Zitat oder ist unverständlich (neuen kurzen einfachen Satz angeben, ohne Fachwörter).
- "anteil": Zahl bezieht sich nicht auf den Umsatz wie definiert (Anteil soll weg; Satz ggf. neu).
Im Zweifel zwischen ok und raus: raus nur, wenn ein kritischer Leser das Zitat nicht als Beleg akzeptieren würde.
Ausgabe: sinn-aus-<N>.json, Liste nur der Beanstandungen {"id","urteil","art_neu"(oder null),"satz_neu"(oder null),"grund"(kurz)}. Schlussbericht: ein Satz mit Anzahl gelesen und Anzahl je Urteil.
