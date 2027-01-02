# Backup: Stand und nächste Schritte (02.01.2027)

## Stand

- **Bisher wurde nichts gesichert.** Die 66 täglichen Läufe seit dem 30.10.2026 haben nur den Freigabeschalter geprüft (`VU_BACKUP_ENABLED` ist nicht gesetzt). Das ist so gewollt, bis die Einrichtung fertig ist.
- Werkzeuge im privaten Repo `vision-universe-backup` sind aktuell, der Selbsttest läuft bei jeder Änderung.
- Das Research-Repo ist auf rund 60 GB gewachsen. Die Git-Sicherung streamt deshalb ohne lokalen Klon (`docs/GIT_STORAGE.md`).
- Jeder Lauf meldet per E-Mail, wenn im R2-Bucket ein Präfix auftaucht, der weder gesichert noch bewusst ausgenommen ist.
- Supabase: die Leserolle `vu_backup_ro` ist unverändert (nur lesend, **noch ohne Passwort**). Die Datenbank hat 73 Tabellen (38 MB); neue Tabellen deckt die Rolle automatisch ab.

## Deine Schritte, in dieser Reihenfolge (Laptop, ca. 75 min)

Am Laptop geht alles im Browser und in der Google Cloud Shell (`shell.cloud.google.com`, ⋮ → Ephemeral Mode).

1. **Backblaze: Zahlungsart hinterlegen.** Ohne sie bleibt das Konto bei 10 GB, die erste Git-Sicherung hat rund 60 GB. Kosten: rund 0,50 USD im Monat für 75 GB, danach mit dem Wachstum. Direkt danach unter **Caps & Alerts** eine Obergrenze setzen, z. B. 5 USD im Monat.
2. **Backblaze: Lifecycle des Buckets** `vu-backup-production-2026` auf „Keep all versions“ lassen. Das ist sicher.
3. **Schlüssel anlegen** (Cloud Shell, ein Befehl; führt durch alles und rotiert am Ende den Master-Key):
   ```bash
   git clone -q --depth 1 -b claude/vu-backup-tooling https://github.com/dennismueller10x-sudo/vision-universe-research.git ~/vu && ~/vu/scripts/backup/bin/vu-b2-setup-keys.sh vu-backup-production-2026
   ```
   Vorher im Browser einen neuen Master-Key erzeugen; falls schon `vu-backup-*`-Schlüssel existieren, bricht das Skript ohne Änderung ab.
4. **age-Schlüssel und restic-Passwort** (gleiche Cloud Shell):
   ```bash
   umask 077; age-keygen -o /dev/shm/k.txt 2>/dev/null; age-keygen -y /dev/shm/k.txt; cat /dev/shm/k.txt; shred -u /dev/shm/k.txt
   python3 -c 'import secrets; print(secrets.token_urlsafe(32))'
   ```
   Privaten Teil und restic-Passwort: Passwortmanager **und** Papier.
5. **Passwort der Leserolle** (Supabase → Connect → Session pooler für die postgres-URI):
   ```bash
   sudo apt-get install -y -qq postgresql-client >/dev/null
   read -rs PGURL; psql "$PGURL"     # darin: \password vu_backup_ro   dann \q
   unset PGURL
   ```
6. **Lesetokens** (Browser): healthchecks.io-Check (Period 1 day, Grace 2 h), GitHub Fine-grained Token `vu-backup-read` (90 Tage, Repo `vision-universe-research`, nur Read), Cloudflare R2-Token „Object Read only“ für `vision-universe-history`, Cloudflare API-Token `vu-backup-read` (KV Read, Workers Scripts Read, DNS Read).
7. **GitHub → `vision-universe-backup` → Settings → Environments → `backup`**: Secrets und Variablen nach [SECRETS.md](SECRETS.md).
8. **In den Passwortmanager übernehmen** (liegt heute nur in GitHub-Secrets): `V13_ARCHIVE_PRIVATE_KEY` und Android-Upload-Keystore samt Passwort. Ohne den Archivschlüssel sind die Supertrader-Archive auch aus dem Backup nicht lesbar.
9. Mir „Einrichtung fertig“ schreiben. Ich starte dann die Läufe (Konten-DB `synthetic` → `real`, `init`, `backup-tier2`, `drill`), werte sie aus und sage dir, wann du `VU_BACKUP_ENABLED = true` setzt.

## Noch offen, braucht deine Entscheidung

- **Audit-Branch** `claude/vision-universe-backup-audit-12qhuw` im öffentlichen Repo: Über ihn sind die vertraulichen Audit-Commits erreichbar. Löschen erst, wenn du bestätigst, dass alle vier vertraulichen Berichte privat gesichert sind.
- **Prüftiefe im Streaming-Modus:** jedes Git-Objekt wird erst bei der Wiederherstellung einzeln geprüft (siehe `GIT_STORAGE.md`). Die Alternative wäre ein kostenpflichtiger Runner mit mehr Platz.
