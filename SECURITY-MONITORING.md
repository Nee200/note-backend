# Sicherheitsübersicht

Die Adminansicht trennt Betriebszustand, bekannte Schwachstellen, Versionsupdates und ungeprüfte Einstellungen. Es gibt keine pauschale Sicherheitsfreigabe. Jeder Datensatz enthält den Zeitpunkt der tatsächlichen Prüfung. Nach 36 Stunden gilt er als veraltet. Bei einem Quellfehler bleiben der letzte erfolgreiche Stand und seine Befunde erhalten.

## Automatische Serverprüfung

`services/securitySources.js` gleicht das tatsächlich gestartete Backend-Lockfile und das veröffentlichte Frontend mit npm-Advisories und OSV ab, einschließlich Build-/Testpaketen. Der Frontend-Build veröffentlicht ausschließlich Commit, Lockfile-SHA256, Buildzeit und Node-Version; der Scanner prüft den Hash gegen die Lockdatei dieses unveränderlichen GitHub-Commits. Ein unbekannter oder abweichender Build wird nicht als geprüft ausgewiesen.

Node wird mit dem offiziellen Release- und Supportindex verglichen, MongoDB mit dem Herstellerindex und NVD. NVD-Treffer sind Hinweise zur Betroffenheitsprüfung. Reine Plattformvoraussetzungen mit `vulnerable:false` sind keine Lücke in Node selbst. Die dokumentierte historische Ausnahme CVE-2014-8180 gilt nur für die konkret geprüften Atlas-Versionen 8.0.34 (21.10.2026) und 8.0.36 (30.10.2026); ihr Red-Hat-Satellite-6-Szenario trifft dort nicht zu. Nach dem Atlas-Update wurde die Voraussetzung erneut anhand von NVD und der Red-Hat-Sicherheitsmeldung geprüft. Andere Versionen oder ein geänderter NVD-Plattformbezug bleiben zur Bewertung sichtbar. Quellen: https://nvd.nist.gov/vuln/detail/CVE-2014-8180 und https://access.redhat.com/security/cve/CVE-2014-8180.

Die tatsächlichen MongoDB-Benutzerrollen und öffentliche HTTPS-/Header-Konfiguration werden zusätzlich geprüft. Die internen Host-Patches bei Cloudflare/Render und Atlas-Konto-, Backup- und Netzwerkregeln sind damit nicht nachgewiesen.

Eine verteilte MongoDB-Lease schützt den täglichen Hintergrundscan. Er läuft unabhängig von Zahlungs- und Mailjobs; Test-/Safe-Modus führt keine externen Scans aus. GET liest nur gespeicherte Ergebnisse. Der manuelle POST benötigt Adminsession, vertrauenswürdigen Origin, CSRF und Rate Limit und reiht ausschließlich den Serverabgleich ein. Wiederholungen sind 15 Minuten gesperrt. Es werden keine Pakete im laufenden Server installiert.

## GitHub und Anbieter

Auf dem Wartungsrechner mit vorhandenem `gh`-Login:

```powershell
node scripts/refresh-github-security.js
node scripts/refresh-github-security.js --write
```

Ohne `--write` erfolgt nur ein lesender GitHub-Abgleich. Mit `--write` wird ausschließlich die Sammlung `securitystatuses` über den konfigurierten Datenbankzugang aktualisiert. Kein GitHub-Token wird auf Render kopiert. Secret-Werte werden bereits durch die `gh`-Feldauswahl ausgeschlossen. Offene Dependabot-, CodeQL- und Secret-Scanning-Befunde sowie Aktivierungszustände werden erfasst; Fehler dürfen sie nicht löschen. CodeQL-Befunde werden fachlich bewertet, echte Schwachstellen korrigiert und nach erneuter Analyse geschlossen. Falschmeldungen benötigen eine konkrete Begründung.

Die CodeQL-Abdeckung benötigt erfolgreiche Analysen für JavaScript/TypeScript und GitHub Actions auf demselben aktuellen `main`-Commit. Ein einzelner erfolgreicher Teilscan reicht nicht; ein später fehlgeschlagener Scan bleibt sichtbar. Noch offene GitHub-Meldungen aus älteren Analysen werden bis zum bestätigten neuen Ergebnis beibehalten, auch wenn der geprüfte PR die Korrektur bereits enthält.

Manuelle Anbieterprüfungen können als JSON-Array mit `key`, tatsächlichem `checkedAt` und `data` importiert werden: `--write --provider-review ABSOLUTER_PFAD`. Zulässige Schlüssel: `cloudflare-config`, `render-config`, `mongodb-config`. `data` enthält `summary`, `checks`, `findings`, `gaps`, `links` und optional `target`. Keine Zugangsdaten oder Kundendaten eintragen. Ungeprüfte Aspekte unter `gaps` belassen; ein erneuter Import darf den ursprünglichen Prüfzeitpunkt nicht erneuern.

Der lokale Wartungsauftrag aktualisiert GitHub-Berichte täglich und prüft Anbieterzugänge. Er benötigt den eingeschalteten/verfügbaren Wartungsrechner und gültige Sitzungen. Bei Ausfall wird der Stand sichtbar veraltet. Serverseitiger Scanner, tägliche CI und Dependabot laufen unabhängig davon weiter.

## Patchablauf

Dependabot prüft täglich; beide CI-Workflows laufen bei PRs, Pushes und täglich inklusive vollständigem npm-Audit. Sicherheitskorrekturen und kompatible Updates werden im Branch vorgenommen, mit passenden Tests geprüft, als PR veröffentlicht und erst nach erfolgreichen Prüfungen ausgerollt. Anschließend tatsächliche Deployment-Revision und Laufzeit prüfen und erneut scannen. Größere API-/Framework-Wechsel gesondert planen. Schlüsselwiderrufe, MFA, Netzwerkzugänge und Datenbankmigrationen benötigen eine koordinierte Umstellung; offene Punkte nicht als behoben ausgeben.

## Mitgelieferte Werkzeugbibliotheken

Ein Shop-Lockfile-Audit erfasst nicht alle Bibliotheken, die bereits in npm, Wrangler oder Miniflare eingebaut sind. Deren Herstellerhinweise und tatsächlich installierte Pakete bzw. gebündelte Versionskennungen zusätzlich prüfen. Wrangler 4.158.0 und Miniflare 5.20261104.0-beta enthalten die am 05.11. veröffentlichten Korrekturen für mehrere gebündelte Bibliotheken.

Für npm 11.21.2 installiert `node scripts/patch-npm-glob.cjs` vor CI-Installationen und im privaten Cloudflare-Bootstrap die Herstellerpakete glob 13.0.7, tar 7.5.24 und postcss-selector-parser 7.1.8. Das Skript ermittelt die npm-Installation anhand des laufenden Node-Programms. Es prüft für jedes Archiv den festgelegten SHA-512-Hash und die Abhängigkeiten. In einem neuen Prozess testet es den Abbruch einer glob-Suche und das Schreiben und Lesen eines tar-Archivs. Schlägt die Prüfung eines Pakets fehl, stellt das Skript dessen vorherige Kopie wieder her. Im npm-Paketordner dokumentiert `note-security-patches.json` den glob-Stand und `note-security-tar.json` den tar-Stand. Bei einer neuen npm-Version alle Backports neu bewerten.

Der tar-Backport behebt CVE-2026-140242. Weitere Meldungen für tar 7.x, für die der Hersteller einen anderen Fixstand nennt, bleiben einzeln zur Bewertung offen. [Herstellerhinweis zu CVE-2026-140242](https://github.com/advisories/GHSA-ph3c-p786-j4rp)

Der glob-Backport ist durch den [Herstellervergleich 13.0.6 zu 13.0.7](https://github.com/isaacs/node-glob/compare/v13.0.6...v13.0.7) belegt. Ein Scanner kann ihn wegen eines noch zu weit gefassten Advisory-Versionsbereichs weiterhin melden; diesen Hinweis mit installiertem Backport und Verhaltenstest abgleichen. Der getrennte minimatch-10-Befund in npm und Wrangler bleibt offen, solange kein bewerteter passender Patch angewendet wurde. Die Build-Werkzeuge belegen nicht die internen Host-Patches von Render oder Cloudflare.

Die weitergehende Bundle-Prüfung vom 06.11. erfasst zudem Hinweise in Browser-Download-/FTP-/Archiv-/Proxy-Hilfsbibliotheken von Miniflare sowie XMLBuilder in Wrangler/Miniflare. Die aktuelle Shop-Konfiguration hat keine Browser-, R2-, D1-, Pipeline- oder Artifacts-Bindings. Das begrenzt die nachgewiesene Nutzung, entfernt aber keine betroffenen Komponenten aus dem Werkzeug. Diese Hinweise offen bzw. mit ihrer konkreten Betroffenheitsbewertung im Tagesbericht behalten; Änderungen an den verwendeten Funktionen erfordern eine neue Bewertung. Versionskennungen aus Quellkommentaren liefern nur ein Teilinventar und keinen vollständigen SBOM-Nachweis.

Für CVE-2026-144684 prüft der Installer den Wegfall von cssesc und testet gültige und ungültige Selektoren. note-security-parser.json dokumentiert das Ergebnis.
