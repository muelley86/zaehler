# Changelog

Alle nennenswerten Änderungen an der Zählerstand-App. Format folgt
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/) und
[Semantic Versioning](https://semver.org/lang/de/).

Ab v1.0.0 wird dieses File **automatisch** von
[release-please](https://github.com/googleapis/release-please) aus
[Conventional-Commits](https://www.conventionalcommits.org/de/v1.0.0/)
generiert. Manuelle Einträge bitte oberhalb der nächsten Tag-Zeile
ergänzen, sonst werden sie beim nächsten Lauf überschrieben.

## [2.104.0](https://github.com/muelley86/zaehler/compare/v2.103.0...v2.104.0) (2027-01-02)


### Funktionen

* **frontend:** Summenspalte in der Monatstabelle ([8452122](https://github.com/muelley86/zaehler/commit/84521228a850539dee2f9e9dc7fca0968b5126eb))
* **frontend:** Summenspalte in der Monatstabelle über den ganzen Zeitraum ([85e92d5](https://github.com/muelley86/zaehler/commit/85e92d5ca1ed3fe43e44b0fd2ba52bf6282f8369))

## [2.103.0](https://github.com/muelley86/zaehler/compare/v2.102.6...v2.103.0) (2027-01-02)


### Funktionen

* **frontend:** Zeitraum wieder zentral im Menü, Monatstabelle folgt ihm ([5a3eae8](https://github.com/muelley86/zaehler/commit/5a3eae81082bd1d5419bf7972df7a47cd9f96bca))
* **frontend:** Zeitraum wieder zentral im Menü, Monatstabelle folgt ihm ([3d79472](https://github.com/muelley86/zaehler/commit/3d7947298852a1ffb37a67fd1635c4f04b7ebbc0))

## [2.102.6](https://github.com/muelley86/zaehler/compare/v2.102.5...v2.102.6) (2027-01-02)


### Performance

* **backend:** Übersicht rechnet je Monat statt je Tag und lädt Stände als Spalten ([db5779f](https://github.com/muelley86/zaehler/commit/db5779f553613900bf50b355996f1b30611c8dae))
* **frontend:** Diagramme und Karten laden erst bei Bedarf ([2cdd49b](https://github.com/muelley86/zaehler/commit/2cdd49b21a99b1382d0d2314e6c0777385f3c239))
* Schnellerer Start und schnellere Übersicht ([d072747](https://github.com/muelley86/zaehler/commit/d07274765f6e8d1a913d15e72c9d17dea5d73eb9))

## [2.102.5](https://github.com/muelley86/zaehler/compare/v2.102.4...v2.102.5) (2027-01-02)


### Fehlerbehebungen

* **frontend:** Suche vergrößert am iPhone nicht mehr die Seite ([eeae39e](https://github.com/muelley86/zaehler/commit/eeae39edf521af7d873508e2beb82a07780111e1))
* **frontend:** Suche vergrößert am iPhone nicht mehr die Seite ([aebf324](https://github.com/muelley86/zaehler/commit/aebf324f621ac975cfc6163fb0302666d909cdb6))

## [2.102.4](https://github.com/muelley86/zaehler/compare/v2.102.3...v2.102.4) (2027-01-02)


### Fehlerbehebungen

* **frontend:** Seite springt beim Scrollen mit offener Tastatur nicht mehr ([c93cd7c](https://github.com/muelley86/zaehler/commit/c93cd7cb869b85f4196c3e3343cf8b367c4c41f2))
* **frontend:** Seite springt beim Scrollen mit offener Tastatur nicht mehr ([12134ae](https://github.com/muelley86/zaehler/commit/12134aea5b6c483561e8c4e9f2e3514e7d695744))

## [2.102.3](https://github.com/muelley86/zaehler/compare/v2.102.2...v2.102.3) (2027-01-02)


### Fehlerbehebungen

* **frontend:** Speichern in der installierten App nicht mehr von der Tastaturleiste verdeckt ([f8f2b75](https://github.com/muelley86/zaehler/commit/f8f2b75f8fc1693cc9d5432abc19eba0749fd02d))
* **frontend:** Speichern in der installierten App nicht mehr von der Tastaturleiste verdeckt ([fc51ddf](https://github.com/muelley86/zaehler/commit/fc51ddf5a683e51445b379621221ac2c0d2f6016))

## [2.102.2](https://github.com/muelley86/zaehler/compare/v2.102.1...v2.102.2) (2027-01-02)


### Fehlerbehebungen

* **frontend:** Abrechnungsblatt am Handy seitlich verschiebbar statt abgeschnitten ([b54c2fc](https://github.com/muelley86/zaehler/commit/b54c2fc06ec18964db2b7250009f56d774cae5f0))
* **frontend:** Fehlermeldung statt weißer Seite bei Darstellungsfehlern ([60a505a](https://github.com/muelley86/zaehler/commit/60a505a971760552b6817355cad45ab13009d14e))
* **frontend:** Fehlerseite, aktuelle Übersicht und Reste aus dem Rundgang ([ac646d7](https://github.com/muelley86/zaehler/commit/ac646d72a091439d48a2f7d379fbcb7e2bde852a))
* **frontend:** Rückfragen nennen die Folgen, Abrechnungskreis im Bearbeiten-Dialog löschen ([b682643](https://github.com/muelley86/zaehler/commit/b6826436a70b26fac198d175d562c2d403ca4cf6))
* **frontend:** Übersicht nach Änderungen in der Verwaltung sofort auffrischen ([5556ca9](https://github.com/muelley86/zaehler/commit/5556ca9315b8dfbcfecead439ef3ecf899313f0f))


### Dokumentation

* Fehlerseite, Auffrischung und Abrechnungsblatt beschreiben ([ba11e3f](https://github.com/muelley86/zaehler/commit/ba11e3f5ed7b95d265b0f3ea3f50dbbcd32f7788))

## [2.102.1](https://github.com/muelley86/zaehler/compare/v2.102.0...v2.102.1) (2027-01-02)


### Fehlerbehebungen

* **backend:** Zählerüberlauf bei Ständen über dem Höchstwert richtig berechnen ([ee28099](https://github.com/muelley86/zaehler/commit/ee280999eb03de61c3c5ab82056914a7227882db))
* Zählerüberlauf bei Ständen über dem Höchstwert ([2e6f676](https://github.com/muelley86/zaehler/commit/2e6f6768c547aaf6053725ab084623e97ac8d4bc))

## [2.102.0](https://github.com/muelley86/zaehler/compare/v2.101.0...v2.102.0) (2027-01-02)


### Funktionen

* ältere Einträge im Änderungsprotokoll nachladen ([4af5f0d](https://github.com/muelley86/zaehler/commit/4af5f0d8d7bc61578a145aded8f221477f46d04e))
* **frontend:** App-Version in der Leiste unter dem Namen ([69d0975](https://github.com/muelley86/zaehler/commit/69d0975ffe737f12dff8da99819fc55d166eb25f))
* **frontend:** Auswertungen mit Monaten, Verbrauch und Bericht ([fbf722f](https://github.com/muelley86/zaehler/commit/fbf722f1695efc17a8f6a92c78d6f926381c3d5e))
* **frontend:** Bericht fragt mit eigenen Dialogen nach ([de9c118](https://github.com/muelley86/zaehler/commit/de9c11831de0c7fcbd3a4eafde6ff960f42f95de))
* **frontend:** Erfassen neben der Monatstabelle ([2a95409](https://github.com/muelley86/zaehler/commit/2a95409d998d4811079f0f9790e20e4e3ce61b61))
* **frontend:** Erfassungen als Zeilen am Handy, Tabelle und Detailspalte am Rechner ([6cfdfe3](https://github.com/muelley86/zaehler/commit/6cfdfe3ff977a7623a2c034849665370fbb7c3e2))
* **frontend:** gemeinsame Rückfragen statt Browserfenster ([7befc8b](https://github.com/muelley86/zaehler/commit/7befc8bb51581d4deba82514dcad7dac66ba515e))
* **frontend:** gemeinsame Übersichtsdaten und Anzahl Fälliger ([a9916ff](https://github.com/muelley86/zaehler/commit/a9916ff76ade5135277be895a687ab2f03ab720d))
* **frontend:** gespeicherte Stände lassen sich zurücknehmen ([1cd8412](https://github.com/muelley86/zaehler/commit/1cd84124f5dd15f98129a0024a5441f7ed3e7927))
* **frontend:** Gruppe „Zähler und Standorte“ statt „Haus“ in der Verwaltung ([caa3a64](https://github.com/muelley86/zaehler/commit/caa3a6411fe1185b76ffa0c9500e59d0be66ac0e))
* **frontend:** Mehr und Anmeldung im neuen Aussehen ([e655a0c](https://github.com/muelley86/zaehler/commit/e655a0c6673278beda4dfac59c1d5e5b398045df))
* **frontend:** Monatstabelle ([67d32aa](https://github.com/muelley86/zaehler/commit/67d32aab75ab98ceb56d791cec51ff32cc02fd85))
* **frontend:** neues Erfassungsformular mit Warnungen im Formular ([576f3b6](https://github.com/muelley86/zaehler/commit/576f3b654985a3cbfcaa9727351638fa474cb819))
* **frontend:** Regeln für Monatstabelle und Rundgangsfolge ([5ec8a80](https://github.com/muelley86/zaehler/commit/5ec8a8065ed5ef424d393aa5e45a8be5d184466f))
* **frontend:** Rückfragen als Dialog, anlegen neben dem Titel, löschen im Bearbeiten-Dialog ([ececf4b](https://github.com/muelley86/zaehler/commit/ececf4bfe18170bbb8c445a9d8a0858cd2e5407e))
* **frontend:** Rundgang durch die fälligen Zähler ([9cf5534](https://github.com/muelley86/zaehler/commit/9cf5534122d477cc78eb617f11bb54ae2628bf76))
* **frontend:** Übersicht mit Fälligen und Monatstabelle ([f7c62ea](https://github.com/muelley86/zaehler/commit/f7c62ea2b6ea0d217d46cc72025b4d988c94eef8))
* **frontend:** Verwaltung in Gruppen statt Reiterleiste ([4feb252](https://github.com/muelley86/zaehler/commit/4feb252b1b7829f88df6fc043429002961fa60c6))
* neue Oberfläche, Etappen 2 bis 4 ([6f8d358](https://github.com/muelley86/zaehler/commit/6f8d358d539b0838834f7f42edb1628ef7b066d4))


### Fehlerbehebungen

* **backend:** Import meldet Reste früherer Importe und verwechselt keine Heizungsregister ([1df54d7](https://github.com/muelley86/zaehler/commit/1df54d7c5ce24e1161f840f735d98be25dd7a9ef))
* **backend:** Import nach Zählerwechsel, Anfangsstände beim Tausch, Grenzen für Datum und Stand ([2115a47](https://github.com/muelley86/zaehler/commit/2115a470f8fe372ecabde38e07fdd6e9557d23ca))
* **backend:** Obergrenze für Stände auch beim Anlegen und Tauschen, Tausch ohne aktives Heizungsregister ([b1fe923](https://github.com/muelley86/zaehler/commit/b1fe923949d2991a062171bbc4e755349c143111))
* **frontend:** „Fällig“, „nicht geladen“ und Fehlergründe überall einheitlich ([3a137cd](https://github.com/muelley86/zaehler/commit/3a137cdae584f55ebfe3563440e87569258add06))
* **frontend:** „Rückgängig“ nach abgebrochenem Senden meldet keinen Erfolg ([4f0577f](https://github.com/muelley86/zaehler/commit/4f0577f4b879153639f2d1f6bceffb4e1c2e9b43))
* **frontend:** „Verbrauch“ nennt den Grund, wenn das Laden scheitert ([1e201c2](https://github.com/muelley86/zaehler/commit/1e201c20dc241373fbb94818834d765ae780721c))
* **frontend:** Ändern und Löschen unter „Erfassungen“ frischt die Übersicht auf ([f5d3645](https://github.com/muelley86/zaehler/commit/f5d3645de3d347a5faaf1cf3e157cfb73f57829f))
* **frontend:** Auswertung mit vielen Messstellen friert nicht mehr ein und kennzeichnet alte Zahlen ([87a734d](https://github.com/muelley86/zaehler/commit/87a734d0ef1ac3c441e8e45e3bc9948a2cb73611))
* **frontend:** Befunde aus dem Review der Erfassungen ([46d8b2d](https://github.com/muelley86/zaehler/commit/46d8b2d7c072050740cfd670c79f09044167a38f))
* **frontend:** Befunde aus dem Review der Etappe 4 ([548df07](https://github.com/muelley86/zaehler/commit/548df073cc264adb0787ea518278c975c46f013e))
* **frontend:** Befunde aus Sichtprüfung und Sicherheits-Review ([41dfd38](https://github.com/muelley86/zaehler/commit/41dfd3816fbebc0496f8444640efe2e504c6cfc5))
* **frontend:** ein gescheitertes Rückgängig bleibt bis zum Schließen stehen ([67119d0](https://github.com/muelley86/zaehler/commit/67119d0d72bd2c7c8f1fe1d0513c2fe0c284da6e))
* **frontend:** Erfassen endet am selben Tag, Gestriges zählt nicht mit ([cb68735](https://github.com/muelley86/zaehler/commit/cb6873542fd92ad758d72bd77a06140bb643cad8))
* **frontend:** frischer Zeitpunkt nach unbeobachtetem Speichern, Abmelden bricht es ab ([41681d5](https://github.com/muelley86/zaehler/commit/41681d5f17fed3d4cf78b289a167896bd1a411b6))
* **frontend:** gescannter Zähler bleibt auch offen, wenn er von vorher noch speichert ([7a121df](https://github.com/muelley86/zaehler/commit/7a121df124cb86ad123896a0673aa44e2bcf6d35))
* **frontend:** gescannter Zähler bleibt offen, Zuordnungsdialog hält die Seite nicht auf ([11f0b80](https://github.com/muelley86/zaehler/commit/11f0b801ceb2ba2abbf745258d0101cb1f034c48))
* **frontend:** größere Tippflächen am Handy, lesbare Läufe-Tabelle, Protokoll eingeklappt, Fehler für Vorleseprogramme ([1c5e629](https://github.com/muelley86/zaehler/commit/1c5e62967313891c3dbe7fad8336d396e5befcdd))
* **frontend:** Importvorschau, QR-Auswahldruck, Kartenkoordinaten und Datumseingabe ([d758109](https://github.com/muelley86/zaehler/commit/d7581099720b6ff847158553fc8b0b2ea02b806d))
* **frontend:** keine Lücken in Zeilen ausgebauter Zähler, Rundung der Monatswerte ([6088dc1](https://github.com/muelley86/zaehler/commit/6088dc133ea4434c453a5a0634241cf10c212ab2))
* **frontend:** Kopieren geht auch ohne HTTPS und meldet, ob es geklappt hat ([157cbe6](https://github.com/muelley86/zaehler/commit/157cbe6e737321525f71211c3487908bb0f9dcce))
* **frontend:** laufendes Speichern übersteht das Verlassen, offline Bestätigtes prüft der Server ([d33b279](https://github.com/muelley86/zaehler/commit/d33b279bf404a93f2d14ac77858a3d528fa5ce14))
* **frontend:** Messstellen-Detailseite zeigt beim Wechsel nie Daten der vorigen Messstelle, Tausch fragt die neuen Register ab ([29a98c7](https://github.com/muelley86/zaehler/commit/29a98c7ce77530b44d081e14595ba6351721200f))
* **frontend:** Monatswerte nur einmal runden, offene Monate beim Vorlesen benennen ([98382a8](https://github.com/muelley86/zaehler/commit/98382a8663f898272b029c0d4ea715165065c85f))
* **frontend:** nach geleertem Feld geht es auch nach einem Code weiter ([fd58b0b](https://github.com/muelley86/zaehler/commit/fd58b0be9b5ef66f658ac6a1a442a19e70668f59))
* **frontend:** QR-Scanner erklärt fehlende Kamera und liegt über der ganzen Seite ([c91382e](https://github.com/muelley86/zaehler/commit/c91382e72691d3662e0d929db32bad0d125f90bb))
* **frontend:** Rückgängig meldet sein Ergebnis auch nach neuem Speichern ([6752ac9](https://github.com/muelley86/zaehler/commit/6752ac9be5f3e884ce402289b80bec7ee2a895b5))
* **frontend:** Scan und Speichern im Rundgang kommen sich nicht mehr in die Quere ([73b3967](https://github.com/muelley86/zaehler/commit/73b396748887aaa013780dff847478b064c99f93))
* **frontend:** Scrollen bei offener Tastatur wird nicht mehr zurückgezogen ([571861e](https://github.com/muelley86/zaehler/commit/571861e544a2ee22d6d8f5a55914d6fc69429f45))
* **frontend:** Spalte bleibt erfassbar, Gespeichertes und Lieferungen überstehen jeden Wechsel ([7f535da](https://github.com/muelley86/zaehler/commit/7f535dad7e3753de0d6ff7afa5f521aa90142203))
* **frontend:** Spalte zum Erfassen rollt für sich, „Speichern“ bleibt sichtbar ([d3e9e08](https://github.com/muelley86/zaehler/commit/d3e9e08b8ffc1c74d2a4e9274293e28b95a35efc))
* **frontend:** Symbol auf der Standortkarte, „vor 1 Tag“ statt „vor 1 Tagen“ ([6d22ab3](https://github.com/muelley86/zaehler/commit/6d22ab33465337a290da3c1fb5107ff0c7cea03c))
* **frontend:** Übersicht rechnet mit einem Zeitpunkt, laufender Rundgang bleibt erreichbar ([1519fd6](https://github.com/muelley86/zaehler/commit/1519fd6618230e4e10937a7c304312b9ebe518f6))
* **frontend:** übertragene Stände bleiben abgelesen, partial je Rolle richtig ([54af21a](https://github.com/muelley86/zaehler/commit/54af21a1601bc8e3adcd59160350a86a61f8565a))
* **frontend:** Weitergehen geht bei gleichzeitigem Scan nicht mehr verloren ([a7461b1](https://github.com/muelley86/zaehler/commit/a7461b17eaa09b8de9ebe5cfaba50a86827cd3d6))
* **frontend:** Zähler bearbeiten sendet nur geänderte Daten, Berichte warten höchstens 30 s auf den Server ([a554ee3](https://github.com/muelley86/zaehler/commit/a554ee30610bdf8c3272f301c98ce3a8ae02d301))
* **frontend:** zurückgenommene Offline-Einträge werden nicht mehr gesendet ([992f985](https://github.com/muelley86/zaehler/commit/992f985afbd238509f24fa1c5655504f22a99672))


### Performance

* Stände für das Offline-Abbild mit einer Anfrage statt einer je Messstelle ([3866dbe](https://github.com/muelley86/zaehler/commit/3866dbeefd43664654b7274a9a4e3b7323e25988))


### Refactoring

* **frontend:** Erfassen zerlegt, angefangene Eingaben bleiben erhalten ([d6f7bbf](https://github.com/muelley86/zaehler/commit/d6f7bbf907cbf7e0f187ee4f33bb64820f6f99bb))


### Dokumentation

* „Rückgängig“ nach abgebrochenem Senden, Anzeigen ohne Übersicht, Zusatz „ausstehend“ ([b2944de](https://github.com/muelley86/zaehler/commit/b2944deb9b9863660b9f614bc82bc6c51eaf15d6))
* Erfassungen und Rückfragen in den Designregeln ([2e413bc](https://github.com/muelley86/zaehler/commit/2e413bc6ab695da2bc6e16c5050466887b743f5f))
* neue Oberfläche, Etappe 2 ([56aa507](https://github.com/muelley86/zaehler/commit/56aa5072f7af49f6c33eedd802380aa66799e171))
* Plan für Etappe 3 der neuen Oberfläche ([9506c35](https://github.com/muelley86/zaehler/commit/9506c3593a01015073bd299db6c84a980c22e066))
* Plan für Etappe 4 der neuen Oberfläche ([9a5d8cf](https://github.com/muelley86/zaehler/commit/9a5d8cf545770014a0c7dd20b979715e4ee6c7db))
* Regeln aus dem Lasttest mit 200 Messstellen ([13ca7ab](https://github.com/muelley86/zaehler/commit/13ca7ab66a12785948e6f79730a2446f587e5605))
* Umsetzungsplan für Etappe 2 der neuen Oberfläche ([b039b79](https://github.com/muelley86/zaehler/commit/b039b793e464083fc9952e3ef9cb490cd08c0baa))
* Verwaltung und Anmeldung in den Designregeln ([1f58a6b](https://github.com/muelley86/zaehler/commit/1f58a6bec04349f39482a417874897236a3903d8))

## [2.101.0](https://github.com/muelley86/zaehler/compare/v2.100.1...v2.101.0) (2027-01-01)


### Funktionen

* **frontend:** App-Symbole und Startbildschirm in Tannengrün ([ce688d2](https://github.com/muelley86/zaehler/commit/ce688d2ff54815cdf1131bb13f2e1bcd2d9168b2))
* **frontend:** Dialoge lassen sich nach unten wegziehen ([d16fb4a](https://github.com/muelley86/zaehler/commit/d16fb4a31253c8958560e452678808ed0b6f7622))
* **frontend:** Erfassungsliste bleibt beim Zurückgehen stehen ([e3b46e1](https://github.com/muelley86/zaehler/commit/e3b46e1d4e98a211c067b4989a63e1ac8f9c5920))
* **frontend:** neue Farben und Schrift ([9d1ae7e](https://github.com/muelley86/zaehler/commit/9d1ae7ebbe3a60142f3713a43ce3623f65addb77))
* **frontend:** neuer Rahmen mit Kopfzeile, Tab-Leiste und Seitenleiste ([5394aba](https://github.com/muelley86/zaehler/commit/5394aba79b20d158a82fff16df69836dfd53fbe8))
* **frontend:** schlichte Grundbausteine ohne Glas und Glanz ([6305c38](https://github.com/muelley86/zaehler/commit/6305c38814196383fc5de969208b62cadc0f1648))
* **frontend:** Scrollposition bleibt beim Zurückgehen erhalten ([596dbef](https://github.com/muelley86/zaehler/commit/596dbef926957da57fe8b0c22766654abeb1cb78))
* **frontend:** Seitentitel und Zurück für die Kopfzeile ([d461d40](https://github.com/muelley86/zaehler/commit/d461d4004fa8963405dd199485282e757e8220fc))
* **frontend:** Speichern sitzt über der Bildschirmtastatur ([cb90776](https://github.com/muelley86/zaehler/commit/cb90776c78c2f6e454aef7122e105b0fc46515e6))
* **frontend:** Zeitraum steht bei den Filtern der Seiten ([f4d80b1](https://github.com/muelley86/zaehler/commit/f4d80b19691ee88d2df6859f94ae655d70146099))
* neue Oberfläche, Etappe 1, und Sicherheitskorrekturen ([36d811f](https://github.com/muelley86/zaehler/commit/36d811fd7d1b736ce2c92a72908a4e8722223ed7))


### Fehlerbehebungen

* **backend:** Sitzungen enden fest, Passwortabfragen sind begrenzt ([3d97c3c](https://github.com/muelley86/zaehler/commit/3d97c3c19cfc29ef5ccffa6ba4a774c2f3be8e3a))
* **backend:** Suche durchsucht Eigentümer-Notizen nur für Admins ([8aa539d](https://github.com/muelley86/zaehler/commit/8aa539dc89df02bb9e12273e032679c6e0ac7d2d))
* **backend:** Wiederherstellung belebt keine beendeten Sitzungen ([a82f7c2](https://github.com/muelley86/zaehler/commit/a82f7c21a3976562e73a6bdad4417432b4672304))
* **frontend:** Befunde aus dem Review der neuen Oberfläche ([6430524](https://github.com/muelley86/zaehler/commit/6430524208558a470244afd51b53674baf464e3d))
* **frontend:** Dialoge schließen beim Speichern nicht aus Versehen ([b92229d](https://github.com/muelley86/zaehler/commit/b92229db164b17415d2a44440e7bcf27a88eca5f))
* **frontend:** gewählte Messstelle übersteht ein App-Update ([756874d](https://github.com/muelley86/zaehler/commit/756874d39e5ca041efb4db384436f88022835879))
* **frontend:** größere Bedienflächen am Handy ([21930a9](https://github.com/muelley86/zaehler/commit/21930a9aacb0e866b6bc080d8fb606c2b4695e8e))
* **frontend:** Links heißen für Hilfstechnik wie sichtbar beschriftet ([0fad5ec](https://github.com/muelley86/zaehler/commit/0fad5ecd18a1f08ac96c716588572d7f287d8442))
* **frontend:** Scrollposition bleibt beim Öffnen von Dialogen erhalten ([69a7118](https://github.com/muelley86/zaehler/commit/69a7118b049c02cbd09a35f19ff05c10ff43ea86))
* **frontend:** Seitentitel beim Umbenennen und Fokusrahmen der Felder ([b8a49ae](https://github.com/muelley86/zaehler/commit/b8a49ae3aa18d1f5015894413eea2885e607d3dc))
* **frontend:** Seitentitel steht schon beim Laden einer Messstelle ([4dccc69](https://github.com/muelley86/zaehler/commit/4dccc696f129150e10f0f22ede0342a69ef23e45))


### Dokumentation

* Entwurf für die neue Oberfläche Rundgang mit Monatstabelle ([f5eefb7](https://github.com/muelley86/zaehler/commit/f5eefb7f91b9429ed3c511a63f4e6f6296eb7cb8))
* neue Oberfläche, Etappe 1 ([7b42a62](https://github.com/muelley86/zaehler/commit/7b42a6257631c1afe1f71737abae27cda3b1985a))
* Umsetzungsplan für Etappe 1 der neuen Oberfläche ([dea1f8d](https://github.com/muelley86/zaehler/commit/dea1f8d63965394380653515b6fac8871b30d8f9))

## [2.100.1](https://github.com/muelley86/zaehler/compare/v2.100.0...v2.100.1) (2027-01-01)


### Dokumentation

* Heizungsregister, Verbrauchskurve und Release-Ablauf beschrieben ([#432](https://github.com/muelley86/zaehler/issues/432)) ([9d04855](https://github.com/muelley86/zaehler/commit/9d04855fd01af8f633f39689e67d03124d273a55))

## [2.100.0](https://github.com/muelley86/zaehler/compare/v2.99.0...v2.100.0) (2027-01-01)


### Funktionen

* Browser-Tab nennt die geoeffnete Seite ([81c3f56](https://github.com/muelley86/zaehler/commit/81c3f5631388530e7cf91dbe8cfdb6ea89475737))
* Erfassungen lassen sich ueber einen stabilen Cursor weiterblaettern ([b90b833](https://github.com/muelley86/zaehler/commit/b90b833448a61ff631b16807d05db8aab04dd329))
* Nachfuellbar laesst sich an bestehenden Heizungsregistern umschalten ([d2def1d](https://github.com/muelley86/zaehler/commit/d2def1d4543f22022eddf0054079f986d11d8ad8))


### Fehlerbehebungen

* Abmelden loescht nur die eigenen Offline-Eintraege des Geraets ([3c0cb3c](https://github.com/muelley86/zaehler/commit/3c0cb3ca08fb199d4d155f0a61a8898149d69cd1))
* Abrechnungsassistent zeigt und bearbeitet nur den gewaehlten Monat ([8a73f7c](https://github.com/muelley86/zaehler/commit/8a73f7c6a787d984b8462f81514230e10b2a60d5))
* Abrechnungseingaben ohne Vorzeichen- und Rundungsverlust, alte Lademeldung ausblenden ([6a240b8](https://github.com/muelley86/zaehler/commit/6a240b8a0fc88780d31e1f1a3bbd25ac4eaae9af))
* Audit-Massnahmen und Korrekturen an der Heizungsanzeige ([f1870f6](https://github.com/muelley86/zaehler/commit/f1870f6033fc88bdbd92173057a9d19db26d48bf))
* Auswertungen rechnen angebrochene Tage, Monate und Jahre taggenau ([7178ec5](https://github.com/muelley86/zaehler/commit/7178ec5088f3a737684a6c9571d881fb92635bc3))
* automatisches Backup sichert die Fotos mit ([08d912e](https://github.com/muelley86/zaehler/commit/08d912eb785819c96b5275da3944684f0b0f52c2))
* Dashboard nennt die gekuerzte Vorperiode in der Fusszeile ([5a9a4da](https://github.com/muelley86/zaehler/commit/5a9a4da39ea788ec683bf1afefd52c631bb4f980))
* Dashboard vergleicht nur so viele Tage der Vorperiode, wie schon abgelesen sind ([6e3f78d](https://github.com/muelley86/zaehler/commit/6e3f78dcb26f698beec73e4639f21ef3ba4fb015))
* Daten aus dem Browser-Cache werden als alter Stand gekennzeichnet ([de5c325](https://github.com/muelley86/zaehler/commit/de5c32515ecdbc48a3d6bea33941797617a19f64))
* Deaktivieren beendet Sitzungen, Benutzer mit QR-Codes ergibt 409 ([5ebbc3c](https://github.com/muelley86/zaehler/commit/5ebbc3cf5a779f64533a6a28a80b8be609030eda))
* doppelte Lieferung und zweiter aktiver Zähler ergeben 409 statt 500 ([e5d54a0](https://github.com/muelley86/zaehler/commit/e5d54a0c94b673da6561585742334f8f85854ad8))
* Durchschnitt der Verbrauchskurve zaehlt HT und NT als eine Periode ([a344fc6](https://github.com/muelley86/zaehler/commit/a344fc6bd22236e68b6d61eb7523be3ee0a7f4da))
* Empfaengerauswahl der Restposition ohne Verwaltungsrecht laden und Ladefehler zeigen ([58a9cd2](https://github.com/muelley86/zaehler/commit/58a9cd23d31a37d6a395ae48b1b777fccdc9f2d4))
* Endstand am Ausbautag und Sonderwerte in Excel-Importen richtig pruefen ([e834c89](https://github.com/muelley86/zaehler/commit/e834c89e6b46af3054ae1d8fa61387db78d73e20))
* Erfassung bleibt nach Teilfehlern und mit Zukunftsdatum bedienbar ([a35c0c8](https://github.com/muelley86/zaehler/commit/a35c0c893f60ee32b9d8799ec831b324643f1c70))
* Erfassungs-CSV enthält Ortszeit statt UTC ([b542180](https://github.com/muelley86/zaehler/commit/b542180460448f87ea61eaf786ec0cbbef0e1c0e))
* Erfassungsliste - Nachladen, Zeitraum, Auswahl und Bearbeiten ([1d9ed51](https://github.com/muelley86/zaehler/commit/1d9ed5142dd696b8629047d9122f505c01fb4960))
* Erfassungsliste laedt weitere Eintraege lueckenlos nach ([b215005](https://github.com/muelley86/zaehler/commit/b21500546e5fccbb3662513fbbb3f8f9d7181c5c))
* extreme Nachkommastellen ablehnen und Ueberlauf-Korrektur bei manuellem Stand melden ([49a5d85](https://github.com/muelley86/zaehler/commit/49a5d8542209eee9e29d935a54b4eceecf6686a7))
* festgeschriebenen Abrechnungslauf gegen gleichzeitige Aenderungen sperren ([38f5303](https://github.com/muelley86/zaehler/commit/38f5303e572edcbaf0d4cc6713eb79f354ef3863))
* geleerte Notizen werden gelöscht ([569f483](https://github.com/muelley86/zaehler/commit/569f483985589b94778917c9811a96e832f23930))
* Hinweis, wenn eine Abrechnungsposition im laufenden Monat endet ([dcabb75](https://github.com/muelley86/zaehler/commit/dcabb757b97cf3aa85581641368d42af8e98c43b))
* Import meldet mehrdeutige Zahlen und zeigt die Werte in der Vorschau ([9bb6299](https://github.com/muelley86/zaehler/commit/9bb62999169508cd3f8c14159ce127994cb6e8dc))
* Kopfdaten des Rechnungsanhangs beim Festschreiben einfrieren ([326a8c4](https://github.com/muelley86/zaehler/commit/326a8c455b1e37f54c449e2277e7b8de5d0b389a))
* Meldungen der Erfassung stehen an der Speichern-Leiste ([b15bf0a](https://github.com/muelley86/zaehler/commit/b15bf0a1f896a0640cf573d292816a27fff437c1))
* Messstelle mit Lieferungen lässt sich nicht mehr löschen ([9e5cbfe](https://github.com/muelley86/zaehler/commit/9e5cbfefc740afed0bacccbf524a1d0f8cfecb5d))
* Migrationen schalten vorhandene Logger nicht mehr ab ([4b1fba9](https://github.com/muelley86/zaehler/commit/4b1fba95054acbfa7a342dbf0f4b7f3ef0cb2abe))
* Monatswerte bleiben bei gleichzeitigem Speichern richtig ([a081794](https://github.com/muelley86/zaehler/commit/a0817944ac699e7f050f6141ced7edc9f665d807))
* Netzabbruch beim Aktualisieren leert die Offline-Staende nicht mehr ([7d57c6b](https://github.com/muelley86/zaehler/commit/7d57c6b52d6699c43a9e5dc6075009d5b699ce92))
* Netzfehler beim Laden, Loeschen und Abmelden werden angezeigt ([67c4e24](https://github.com/muelley86/zaehler/commit/67c4e24daa52a58eb436afe7c481a30c1ca2780f))
* Offline-Eintraege ueberstehen voruebergehende Serverfehler ([d630c27](https://github.com/muelley86/zaehler/commit/d630c27ea3db3532556f9af484c0010d1a7e46b8))
* Optionale Stammdatenfelder von Eigentuemer, Lieferant und Mieter lassen sich leeren ([7bd8c87](https://github.com/muelley86/zaehler/commit/7bd8c87cf7035e646c248dfd2090a967bd6a3c69))
* Protokoll langsamer Abfragen ohne Parameterwerte ([3d8c438](https://github.com/muelley86/zaehler/commit/3d8c4383e094a3f91200fb985c3d3010f2ef32d8))
* Proxy-Fehlerseiten gelten als Serverausfall statt als leere Liste ([7ddcff0](https://github.com/muelley86/zaehler/commit/7ddcff0b83a73f14ef1f07501dc934eebcd79339))
* Proxy-IP pruefen und Folge des Schluesselwechsels richtig benennen ([ce6797c](https://github.com/muelley86/zaehler/commit/ce6797c81fa69524d3cbae4dfd458a74332f3509))
* Punkt als Dezimaltrenner wird abgelehnt statt den Wert zu verzehnfachen ([2cafe64](https://github.com/muelley86/zaehler/commit/2cafe6447f67327ff4825d632092b66dc74a9ea1))
* reset-password beendet bestehende Anmeldungen ([44e1f13](https://github.com/muelley86/zaehler/commit/44e1f1359d49af7aa1cee84fd0807b1711d9f10c))
* restore prueft das Archiv vor dem Stopp und zieht das Schema nach ([8389c4f](https://github.com/muelley86/zaehler/commit/8389c4fd5064f74a4c5b14cd37d573501f8558ab))
* Restore-Skript ergaenzt fehlenden Datenbankpfad vor der Migration ([0f03451](https://github.com/muelley86/zaehler/commit/0f03451036e5905d3c08a77cf00cdd2cf17dabd4))
* Serverfehler-Zaehlung beginnt nach jedem Erfolg neu ([581e1e0](https://github.com/muelley86/zaehler/commit/581e1e0b9c3d6797bd9c1da4fa64b65e08085244))
* Service Worker speichert nur noch JSON-Lesedaten der App ([7e91f44](https://github.com/muelley86/zaehler/commit/7e91f445c29e33fdd2c7ec44e3333374f3443d58))
* Sicherheitskopie bleibt erhalten, wenn Restore und Rollback scheitern ([81d3661](https://github.com/muelley86/zaehler/commit/81d3661afaa012eee01fb9a94b1beff5604ef45f))
* Stammdaten-Import tauscht Unterzaehler auch ueber Kreuz ([c060a8b](https://github.com/muelley86/zaehler/commit/c060a8b0792365e787280446048164397836424d))
* Suche findet Umlaute unabhängig von Groß- und Kleinschreibung ([5c0a724](https://github.com/muelley86/zaehler/commit/5c0a72445fddae6e595467101da469461b4caa30))
* Tausch nennt belegten Zeitpunkt und lehnt negative Stände ab ([102792a](https://github.com/muelley86/zaehler/commit/102792a41f21d49f0443a7703c2a646bfca53bd4))
* Uebertragung und Versionsvergleich nach jeder Aenderung des Laufs neu laden ([5b87cde](https://github.com/muelley86/zaehler/commit/5b87cde75aedc845f91c210d6fdc98d2a1633955))
* Update, Rollback und Reparatur brechen bei gescheitertem Backup ab ([74a7912](https://github.com/muelley86/zaehler/commit/74a79122dc3829bfc7d4a78f2bddb31ce8088bcd))
* Verbrauch des alten Zaehlers nach Tausch ohne Anfangsstand als Korrektur behalten ([13046b5](https://github.com/muelley86/zaehler/commit/13046b5b48180eff2a719a57de5725e75e47a862))
* Verbrauchskurve summiert je Einheit statt Stunden und Liter zusammen ([6f89fff](https://github.com/muelley86/zaehler/commit/6f89fffa1e2814c79d36b7ed2e31eed0aaaebe08))
* Verbrauchskurve trennt Einspeisung vom Bezug ([c5e5472](https://github.com/muelley86/zaehler/commit/c5e54722a5eb38955b8a241b6ced137ceca8705b))
* Vergleichs-CSV schreibt negative Differenzen als Zahl, 'heute' gilt in Ortszeit ([08b172a](https://github.com/muelley86/zaehler/commit/08b172a6f2da048ffdcd11c72555fcb5a737430f))
* Wechsel von Eigentümer, Mieter und Lieferant ohne überlappende Zeiträume ([748c515](https://github.com/muelley86/zaehler/commit/748c51549bd2f3f23a7988303105e23afe5ebb6c))
* Zählertausch prüft Endstand und Ausbaudatum ([6f12603](https://github.com/muelley86/zaehler/commit/6f1260336af3f76ac8f41d0aeb22090b26993998))
* Zählertausch übernimmt nur aktive Register und den Maximalwert ([ab757b2](https://github.com/muelley86/zaehler/commit/ab757b2e5e64e2bee9adb39d18169905e0ce5077))
* Zeitzonen-Offset wird umgerechnet, Zukunft und negative Stände abgelehnt ([5f7e9ff](https://github.com/muelley86/zaehler/commit/5f7e9ffbbcea08d235b9623ab7d03caa301a1faf))
* zweiten Unterzaehler am selben Hauptzaehler schon beim Speichern ablehnen ([7eb7c36](https://github.com/muelley86/zaehler/commit/7eb7c369b091f6a45bcb78b3d44febf3d9ea2351))


### Refactoring

* ungenutzte Funktionen entfernt ([363e2da](https://github.com/muelley86/zaehler/commit/363e2da797f135f1c5c70f5f48c2f60ca3912e4e))


### Dokumentation

* CLAUDE.md an den neuen Stand angepasst ([d4bd3b5](https://github.com/muelley86/zaehler/commit/d4bd3b5d83ee59e90ebd12a00c5a19640b75be04))
* Designregeln und geaendertes Verhalten nachgetragen ([a21613b](https://github.com/muelley86/zaehler/commit/a21613ba6845a3065b9b1bd5ec489ba5bc2d373f))
* Messstellentypen, API-Uebersicht, Einstellungen und Rollen auf aktuellen Stand ([fb4aff7](https://github.com/muelley86/zaehler/commit/fb4aff7df9d5a6ef61ad8405f3a5bf15779cd9ce))
* Scroll-Modell und Fallstricke der fixierten Sidebar und Seitenueberschrift ([#426](https://github.com/muelley86/zaehler/issues/426)) ([80d870b](https://github.com/muelley86/zaehler/commit/80d870bfd6fec8f86adb8322b61043135d4a1756))
* Zeitraum-Zuschnitt, Vergleich, Cursor und Cache-Kennzeichen beschrieben ([c67640b](https://github.com/muelley86/zaehler/commit/c67640bb7d83db0745683cbc367d66526e620450))

## [2.99.0](https://github.com/muelley86/zaehler/compare/v2.98.0...v2.99.0) (2026-12-09)


### Funktionen

* Auswertung zusaetzlich als XLSX exportieren ([#427](https://github.com/muelley86/zaehler/issues/427)) ([96ddc09](https://github.com/muelley86/zaehler/commit/96ddc0916fb8fb0e798ac909648bb7b0c93a5524))

## [2.98.0](https://github.com/muelley86/zaehler/compare/v2.97.0...v2.98.0) (2026-12-08)


### Funktionen

* Sidebar und Seitenueberschrift bleiben am Desktop stehen, Version unter dem App-Namen ([#424](https://github.com/muelley86/zaehler/issues/424)) ([b67db0f](https://github.com/muelley86/zaehler/commit/b67db0f32a3fafb399a40f27cd18ea191bf9656b))

## [2.97.0](https://github.com/muelley86/zaehler/compare/v2.96.0...v2.97.0) (2026-12-07)


### Funktionen

* QR-Etikett fuehrt reader zu den Erfassungen der Messstelle ([#422](https://github.com/muelley86/zaehler/issues/422)) ([147c7f3](https://github.com/muelley86/zaehler/commit/147c7f318264b7ef9cfdf9732580475241efffd6))

## [2.96.0](https://github.com/muelley86/zaehler/compare/v2.95.0...v2.96.0) (2026-12-07)


### Funktionen

* Menueeintrag zur Abrechnung fuer Nicht-Admins mit dem Merkmal ([#420](https://github.com/muelley86/zaehler/issues/420)) ([587f433](https://github.com/muelley86/zaehler/commit/587f433d837165c5ee89f65199ce44c34ac92933))

## [2.95.0](https://github.com/muelley86/zaehler/compare/v2.94.2...v2.95.0) (2026-12-07)


### Funktionen

* Benutzerrolle reader (lesen, auswerten, exportieren) ([#418](https://github.com/muelley86/zaehler/issues/418)) ([eb149da](https://github.com/muelley86/zaehler/commit/eb149da10f5543c6596836b2bf80c6696ef4729c))

## [2.94.2](https://github.com/muelley86/zaehler/compare/v2.94.1...v2.94.2) (2026-11-20)


### Dokumentation

* QR-Etiketten hinter HTTPS-Proxy und HTTP-Weiterleitung beschreiben ([#416](https://github.com/muelley86/zaehler/issues/416)) ([a7f51dc](https://github.com/muelley86/zaehler/commit/a7f51dc3c2ddb9a88f9a4669fd6829801c3133c8))

## [2.94.1](https://github.com/muelley86/zaehler/compare/v2.94.0...v2.94.1) (2026-11-20)


### Fehlerbehebungen

* **deploy:** METERS_PUBLIC_BASE_URL auch bei proxy-other und Erstinstallation setzen ([#415](https://github.com/muelley86/zaehler/issues/415)) ([379e1a8](https://github.com/muelley86/zaehler/commit/379e1a89f8aed26a88d9d55c00e7b990b0fae494))


### Dokumentation

* verlorene Sitzung, Restore ueber die App und lokales Setup beschreiben ([#413](https://github.com/muelley86/zaehler/issues/413)) ([72ca3ff](https://github.com/muelley86/zaehler/commit/72ca3ff51460bccae90fe58bbe3b984c65136bd7))

## [2.94.0](https://github.com/muelley86/zaehler/compare/v2.93.0...v2.94.0) (2026-11-13)


### Funktionen

* **billing:** frei gewaehlte Abrechnungslaeufe eines Kreises vergleichen ([#412](https://github.com/muelley86/zaehler/issues/412)) ([38e95cf](https://github.com/muelley86/zaehler/commit/38e95cf43ba07f8bfacce69097970caa5c48eac8))


### Fehlerbehebungen

* **security:** 401 statt 64-KiB-Meldung bei grossen Anfragen ohne gueltige Sitzung ([#410](https://github.com/muelley86/zaehler/issues/410)) ([a44f660](https://github.com/muelley86/zaehler/commit/a44f66085b5c0a09ed4b46b23915f310bda9ffbd))

## [2.93.0](https://github.com/muelley86/zaehler/compare/v2.92.0...v2.93.0) (2026-11-13)


### Funktionen

* **billing:** Tabelle der Abrechnungsläufe zeigt Differenz in Prozent und kWh ([#408](https://github.com/muelley86/zaehler/issues/408)) ([52f36ba](https://github.com/muelley86/zaehler/commit/52f36ba81b502a368b3a9e0993f85f5bc7fe2470))

## [2.92.0](https://github.com/muelley86/zaehler/compare/v2.91.1...v2.92.0) (2026-11-13)


### Funktionen

* **billing:** Differenz in Prozent und kWh-Differenz im Abrechnungsergebnis ([#406](https://github.com/muelley86/zaehler/issues/406)) ([3368409](https://github.com/muelley86/zaehler/commit/3368409bffdd0cb6f4b0797d440d184e8f546b57))

## [2.91.1](https://github.com/muelley86/zaehler/compare/v2.91.0...v2.91.1) (2026-11-13)


### Fehlerbehebungen

* **ui:** Rechnungs-Upload als sichtbarer Button, Kopfzeile bricht mobil um ([#404](https://github.com/muelley86/zaehler/issues/404)) ([90112d8](https://github.com/muelley86/zaehler/commit/90112d80e22242490880f6da2173eb4a87f80228))

## [2.91.0](https://github.com/muelley86/zaehler/compare/v2.90.4...v2.91.0) (2026-11-11)


### Funktionen

* **ui:** Mobile-Feedback – Version unter Mehr, Foto schließen, Standort inline anlegen, größerer Zeitraum ([#402](https://github.com/muelley86/zaehler/issues/402)) ([7475958](https://github.com/muelley86/zaehler/commit/74759589c6eb505238aaca7015d1d9710bef077c))

## [2.90.4](https://github.com/muelley86/zaehler/compare/v2.90.3...v2.90.4) (2026-11-08)


### Dokumentation

* Security-Audit 2026-11-08 und geänderte Sicherheits-Verhaltensweisen ([#400](https://github.com/muelley86/zaehler/issues/400)) ([56c92fc](https://github.com/muelley86/zaehler/commit/56c92fc1f469c976864377bebed5480a38a06d67))

## [2.90.3](https://github.com/muelley86/zaehler/compare/v2.90.2...v2.90.3) (2026-11-08)


### Fehlerbehebungen

* **ui:** Sheet überschreibt keinen bereits gesetzten Fokus ([#398](https://github.com/muelley86/zaehler/issues/398)) ([586e0dd](https://github.com/muelley86/zaehler/commit/586e0dd1ccd4ce42d279eb709e7863e9bc96f287))

## [2.90.2](https://github.com/muelley86/zaehler/compare/v2.90.1...v2.90.2) (2026-11-08)


### Fehlerbehebungen

* **security:** 2FA-Fehlversuche nicht durch Passwort-Schritt zurücksetzen ([#390](https://github.com/muelley86/zaehler/issues/390)) ([0ee3740](https://github.com/muelley86/zaehler/commit/0ee374073c2f36fb6f48360210cbffbc5a7c0ab7))
* **security:** Backup-Codes nur mit Re-Auth, QR-Assign leakt keine fremde MP ([#391](https://github.com/muelley86/zaehler/issues/391)) ([a2789ce](https://github.com/muelley86/zaehler/commit/a2789ce4806d062ff3289a641f408960c4d60a7f))
* **security:** Body-Limit vor Auth und Pixel-Limit vor Foto-Decode ([#392](https://github.com/muelley86/zaehler/issues/392)) ([d557b0e](https://github.com/muelley86/zaehler/commit/d557b0edd64869ffc5dd0f198c8d6572f77e8690))
* **security:** Client-IP aus rechtestem X-Forwarded-For-Element, Proxy-Pinning in proxy-other ([#395](https://github.com/muelley86/zaehler/issues/395)) ([db66949](https://github.com/muelley86/zaehler/commit/db6694944d5c5432d9cc18478572323d14981f27))
* **security:** Dienst darf Repo nicht beschreiben, root ruft backup.sh nur per as_user ([#394](https://github.com/muelley86/zaehler/issues/394)) ([f5c881e](https://github.com/muelley86/zaehler/commit/f5c881eeb31e1f36e40d973d8a509881b6d5318e))
* **security:** Logout nur mit Server-Bestätigung, SW-Cache bei User-Wechsel leeren ([#393](https://github.com/muelley86/zaehler/issues/393)) ([1b43cf7](https://github.com/muelley86/zaehler/commit/1b43cf7b0232d01876bb7753954021c4d1ee00a2))

## [2.90.1](https://github.com/muelley86/zaehler/compare/v2.90.0...v2.90.1) (2026-10-26)


### Fehlerbehebungen

* **security:** Abhängigkeiten aktualisiert, Foto-Decoder auf JPEG/PNG/WebP beschränkt ([#388](https://github.com/muelley86/zaehler/issues/388)) ([a5c6b0c](https://github.com/muelley86/zaehler/commit/a5c6b0c285cffd2147edc2670d30ebc16e5471a3))

## [2.90.0](https://github.com/muelley86/zaehler/compare/v2.89.0...v2.90.0) (2026-10-14)


### Funktionen

* **abrechnung:** Messstellen-Suche bei Positionen auch nach Zählernummer ([#386](https://github.com/muelley86/zaehler/issues/386)) ([52395b3](https://github.com/muelley86/zaehler/commit/52395b3883c6e7331dd88e71812fcd6551044b9a))

## [2.89.0](https://github.com/muelley86/zaehler/compare/v2.88.1...v2.89.0) (2026-10-14)


### Funktionen

* **abrechnung:** Unterzähler-Abzug im Lauf sichtbar, Abrechnungskreise-Seite umsortiert ([#383](https://github.com/muelley86/zaehler/issues/383)) ([d1499a3](https://github.com/muelley86/zaehler/commit/d1499a3cc5452bacfe047e4491c63665b988d63d))

## [2.88.1](https://github.com/muelley86/zaehler/compare/v2.88.0...v2.88.1) (2026-09-25)


### Fehlerbehebungen

* **auswertungen:** Speichern mit Zeitraum „Aktueller Zeitraum“ nicht mehr mit 422 abgelehnt ([#381](https://github.com/muelley86/zaehler/issues/381)) ([738e560](https://github.com/muelley86/zaehler/commit/738e560946e5d170d8b15d6c446bb7d2e5a4e700))

## [2.88.0](https://github.com/muelley86/zaehler/compare/v2.87.0...v2.88.0) (2026-09-25)


### Funktionen

* **auswertungen:** verrechnete Messstellen im Messstellen-Filter, lange Namen umbrechen ([#379](https://github.com/muelley86/zaehler/issues/379)) ([d6e9ba2](https://github.com/muelley86/zaehler/commit/d6e9ba241396cdee6ce06f9f3fe8306de49fb526))

## [2.87.0](https://github.com/muelley86/zaehler/compare/v2.86.0...v2.87.0) (2026-09-25)


### Funktionen

* **abrechnung:** Kennzahlen und Summenzeilen im Ergebnis des Abrechnungslaufs ([#377](https://github.com/muelley86/zaehler/issues/377)) ([f972433](https://github.com/muelley86/zaehler/commit/f972433ba05694b05738749936c7c9ca25c296de))

## [2.86.0](https://github.com/muelley86/zaehler/compare/v2.85.0...v2.86.0) (2026-09-25)


### Funktionen

* **abrechnung:** Kreis-Detailseite neu geordnet, Prüfabschnitte und Empfänger einklappbar ([#375](https://github.com/muelley86/zaehler/issues/375)) ([716e1f9](https://github.com/muelley86/zaehler/commit/716e1f925ed12b8db0902ebd5bd61aa0c2a3ec1f))

## [2.85.0](https://github.com/muelley86/zaehler/compare/v2.84.0...v2.85.0) (2026-09-25)


### Funktionen

* **abrechnung:** Kreise unter der Neuanlage, offene Messstellen eingeklappt, Messstellen-Suche in Positionen ([#372](https://github.com/muelley86/zaehler/issues/372)) ([d8e592d](https://github.com/muelley86/zaehler/commit/d8e592daf2501d7a70411009e6c8347fbfa78ebb))

## [2.84.0](https://github.com/muelley86/zaehler/compare/v2.83.0...v2.84.0) (2026-09-24)


### Funktionen

* **abrechnung:** Bänderung im ganzen Abrechnungsmodul und im Rechnungsanhang ([#370](https://github.com/muelley86/zaehler/issues/370)) ([d02ac7c](https://github.com/muelley86/zaehler/commit/d02ac7ce8722e4024395970c9ddc91cf2356ba9c))

## [2.83.0](https://github.com/muelley86/zaehler/compare/v2.82.1...v2.83.0) (2026-09-24)


### Funktionen

* **abrechnung:** Positionsliste gebändert, Empfänger farbig abgesetzt ([#368](https://github.com/muelley86/zaehler/issues/368)) ([6588069](https://github.com/muelley86/zaehler/commit/658806931f376993556583e0968463cc1ed5ab32))

## [2.82.1](https://github.com/muelley86/zaehler/compare/v2.82.0...v2.82.1) (2026-09-24)


### Fehlerbehebungen

* **abrechnung:** gleichnamige Empfänger erhalten eine gemeinsame Rechnung ([#366](https://github.com/muelley86/zaehler/issues/366)) ([36dc8a0](https://github.com/muelley86/zaehler/commit/36dc8a035a888e969b42796e663f42a822c14b22))

## [2.82.0](https://github.com/muelley86/zaehler/compare/v2.81.0...v2.82.0) (2026-09-24)


### Funktionen

* **abrechnung:** je Messstelle an Eigentümer oder Mieter abrechnen ([#364](https://github.com/muelley86/zaehler/issues/364)) ([5e2bc49](https://github.com/muelley86/zaehler/commit/5e2bc49d3aefdefd43407ef04db7191de596dbe2))

## [2.81.0](https://github.com/muelley86/zaehler/compare/v2.80.0...v2.81.0) (2026-09-23)


### Funktionen

* **abrechnung:** Positionen nach Empfänger gruppiert per Drag & Drop sortieren ([#362](https://github.com/muelley86/zaehler/issues/362)) ([c3ab0b6](https://github.com/muelley86/zaehler/commit/c3ab0b6edafd447a97f013d2247027b2252b1c2a))

## [2.80.0](https://github.com/muelley86/zaehler/compare/v2.79.0...v2.80.0) (2026-09-22)


### Funktionen

* **messstellen:** Filter nach Standort auf der Messstellen-Seite ([#360](https://github.com/muelley86/zaehler/issues/360)) ([2782e7b](https://github.com/muelley86/zaehler/commit/2782e7bb078a4445978efb43be4193b04e12f92c))

## [2.79.0](https://github.com/muelley86/zaehler/compare/v2.78.0...v2.79.0) (2026-09-22)


### Funktionen

* **mieter:** Firmen als Mieter, Neuanlage beim Mieterwechsel, durchsuchbare Auswahl ([#358](https://github.com/muelley86/zaehler/issues/358)) ([6dcb989](https://github.com/muelley86/zaehler/commit/6dcb989758fd691cd31ce549cd181e2b8aa4b9ac))

## [2.78.0](https://github.com/muelley86/zaehler/compare/v2.77.1...v2.78.0) (2026-09-22)


### Funktionen

* **messstellen:** Notizen je Messstelle mit Ersteller und Zeitstempel ([#356](https://github.com/muelley86/zaehler/issues/356)) ([96dd8da](https://github.com/muelley86/zaehler/commit/96dd8da3218272da722ab474834b06e0b6b1d6af))

## [2.77.1](https://github.com/muelley86/zaehler/compare/v2.77.0...v2.77.1) (2026-09-22)


### Fehlerbehebungen

* **deploy:** auf pnpm 12 umstellen ([#354](https://github.com/muelley86/zaehler/issues/354)) ([a9d9a3d](https://github.com/muelley86/zaehler/commit/a9d9a3d7660508ad1be6a1eea74f4274f0c7cb51))

## [2.77.0](https://github.com/muelley86/zaehler/compare/v2.76.0...v2.77.0) (2026-09-22)


### Funktionen

* **dashboard:** Kacheln klapp- und sortierbar, Layout je Benutzer gespeichert ([#352](https://github.com/muelley86/zaehler/issues/352)) ([b3a0b17](https://github.com/muelley86/zaehler/commit/b3a0b175a3f8751bd261791bac76dbb672c03646))

## [2.76.0](https://github.com/muelley86/zaehler/compare/v2.75.1...v2.76.0) (2026-09-21)


### Funktionen

* **measuring-points:** Ableseintervall je Messstelle mit Fälligkeit ([#350](https://github.com/muelley86/zaehler/issues/350)) ([03a965e](https://github.com/muelley86/zaehler/commit/03a965e297b552b674dcd18e1f79da60ed4db34f))

## [2.75.1](https://github.com/muelley86/zaehler/compare/v2.75.0...v2.75.1) (2026-09-20)


### Fehlerbehebungen

* **security:** Path Traversal, Existenz-Orakel und Auth-Härtung ([#348](https://github.com/muelley86/zaehler/issues/348)) ([84e5693](https://github.com/muelley86/zaehler/commit/84e5693f83ee75cca45e5e8aacffb2ce9a3ef465))

## [2.75.0](https://github.com/muelley86/zaehler/compare/v2.74.1...v2.75.0) (2026-09-18)


### Funktionen

* **billing:** Abrechnungsmodul Strom mit Excel-Brücke ([#346](https://github.com/muelley86/zaehler/issues/346)) ([38bb850](https://github.com/muelley86/zaehler/commit/38bb85098ddd339e187c6c17c9875e45249b125e))

## [2.74.1](https://github.com/muelley86/zaehler/compare/v2.74.0...v2.74.1) (2026-09-17)


### Dokumentation

* CLAUDE.md verschlanken, Details nach docs/ verschieben ([#344](https://github.com/muelley86/zaehler/issues/344)) ([a0c2729](https://github.com/muelley86/zaehler/commit/a0c2729cc8c82f97f979372733ed6a729b5d1c43))

## [2.74.0](https://github.com/muelley86/zaehler/compare/v2.73.0...v2.74.0) (2026-09-15)


### Funktionen

* **reports:** Zählerstand Beginn/Ende und Seriennummer im Auswertungs-CSV ([#341](https://github.com/muelley86/zaehler/issues/341)) ([cf5e37b](https://github.com/muelley86/zaehler/commit/cf5e37bca32ed1da87cbf5a5eff9d41dfac7936f))

## [2.73.0](https://github.com/muelley86/zaehler/compare/v2.72.0...v2.73.0) (2026-09-09)


### Funktionen

* **virtual-mps:** Standort für verrechnete Messstellen, Hauptstandort in den Stammdaten ([#339](https://github.com/muelley86/zaehler/issues/339)) ([c567284](https://github.com/muelley86/zaehler/commit/c5672842f462c2a2cb82419b744627e5eca1b6b6))

## [2.72.0](https://github.com/muelley86/zaehler/compare/v2.71.1...v2.72.0) (2026-09-08)


### Funktionen

* **dashboard:** Dashboard v3 — ein Request, KPI-Vergleich, Hinweise, Top-Verbraucher, responsiv ([#336](https://github.com/muelley86/zaehler/issues/336)) ([86f1fce](https://github.com/muelley86/zaehler/commit/86f1fce492eff6fec3158fbbdfee03802c3e2fdb))
* **reports:** Auswerten-Button, Perioden-Vergleich mit Zeitraum-Spalten, Messstellen-Filter, Testdaten-Seed; Dashboard ohne Diagramme ([#338](https://github.com/muelley86/zaehler/issues/338)) ([ac3fd60](https://github.com/muelley86/zaehler/commit/ac3fd606fd6cf83fad4c98fdb20d663a95358e3c))

## [2.71.1](https://github.com/muelley86/zaehler/compare/v2.71.0...v2.71.1) (2026-07-13)


### Dokumentation

* Standard-Datumsbereich v2.71.0 dokumentieren ([#334](https://github.com/muelley86/zaehler/issues/334)) ([fb794be](https://github.com/muelley86/zaehler/commit/fb794be1bf6fcc397a2cb0bfc5a3a5038fd088f9))

## [2.71.0](https://github.com/muelley86/zaehler/compare/v2.70.1...v2.71.0) (2026-07-13)


### Funktionen

* **frontend:** Standard-Datumsbereich auf letzten + laufenden Monat umstellen ([#332](https://github.com/muelley86/zaehler/issues/332)) ([47626a8](https://github.com/muelley86/zaehler/commit/47626a84ca158b5914576270e75d1656cff2fa39))

## [2.70.1](https://github.com/muelley86/zaehler/compare/v2.70.0...v2.70.1) (2026-07-11)


### Dokumentation

* Offline-Härtung v2.70.0 dokumentieren ([#330](https://github.com/muelley86/zaehler/issues/330)) ([30c8868](https://github.com/muelley86/zaehler/commit/30c886818239be97e20978df043c7bf28ebd2363))

## [2.70.0](https://github.com/muelley86/zaehler/compare/v2.69.0...v2.70.0) (2026-07-11)


### Funktionen

* **frontend:** Offline-Datensicherheit — Install-Hinweis, Alters-Warnung, Speicher-Anzeige ([#327](https://github.com/muelley86/zaehler/issues/327)) ([0980d4d](https://github.com/muelley86/zaehler/commit/0980d4db1333451c804d9ce19208a49e0a66c186))
* **frontend:** Offline-Einträge sichtbar machen (Client-Merge light) ([#329](https://github.com/muelley86/zaehler/issues/329)) ([2d6f486](https://github.com/muelley86/zaehler/commit/2d6f48651721bd19002ed77a1b480a1f45a2ada4))
* **frontend:** Sync-Retry mit Backoff nach Netzfehlern ([#328](https://github.com/muelley86/zaehler/issues/328)) ([b07f4ae](https://github.com/muelley86/zaehler/commit/b07f4ae084c9f2df4976d2718fb6dd05e2db0230))


### Dokumentation

* Offline-Modus dokumentieren (v2.69.0) ([#325](https://github.com/muelley86/zaehler/issues/325)) ([7215c7c](https://github.com/muelley86/zaehler/commit/7215c7c47d7fd71656e11dbd87adc5e63d8f2d13))

## [2.69.0](https://github.com/muelley86/zaehler/compare/v2.68.6...v2.69.0) (2026-07-11)


### Funktionen

* **frontend:** Offline-Erfassung mit Sync-Warteschlange ([#324](https://github.com/muelley86/zaehler/issues/324)) ([80113c5](https://github.com/muelley86/zaehler/commit/80113c55c7d7d2b7fb971b04f8b2e282a5f10c08))
* **frontend:** Offline-Lesemodus — Cache, Kaltstart, Offline-Banner ([#321](https://github.com/muelley86/zaehler/issues/321)) ([3d215a7](https://github.com/muelley86/zaehler/commit/3d215a75c5c19b616bf918c147c5141672941069))

## [2.68.6](https://github.com/muelley86/zaehler/compare/v2.68.5...v2.68.6) (2026-07-06)


### Fehlerbehebungen

* **deploy:** pnpm-Upgrade via npm-Reinstall statt self-update ([21cbb04](https://github.com/muelley86/zaehler/commit/21cbb04a450b93bfcc6469d12cd4670b70a8a692))

## [2.68.5](https://github.com/muelley86/zaehler/compare/v2.68.4...v2.68.5) (2026-07-06)


### Fehlerbehebungen

* **deploy:** pnpm 11.10.0 pinnen + upgrade-app warnt bei veraltetem pnpm ([1a5fce7](https://github.com/muelley86/zaehler/commit/1a5fce7611a08836ca1e6a0f1b816ff2e1d79510))

## [2.68.4](https://github.com/muelley86/zaehler/compare/v2.68.3...v2.68.4) (2026-07-05)


### Fehlerbehebungen

* **readings:** Foto-Vorschau via CSP img-src blob: freigeben ([#318](https://github.com/muelley86/zaehler/issues/318)) ([39bcf6e](https://github.com/muelley86/zaehler/commit/39bcf6e845194cd5397b44a116e87487842977df))


### Dokumentation

* AUDIT.md §G Umsetzungs-Nachtrag (Backlog 04.07. vollstaendig) ([#316](https://github.com/muelley86/zaehler/issues/316)) ([1cda417](https://github.com/muelley86/zaehler/commit/1cda417e3d90658064a31948fab898aaac532392))

## [2.68.3](https://github.com/muelley86/zaehler/compare/v2.68.2...v2.68.3) (2026-07-05)


### Performance

* **measuring-points:** gezielte Refetches + RegisterTable-Memo (Q-2, Q-3) ([#314](https://github.com/muelley86/zaehler/issues/314)) ([8fcef5c](https://github.com/muelley86/zaehler/commit/8fcef5cb38c7d4387970f06e1db581df54dc1a43))

## [2.68.2](https://github.com/muelley86/zaehler/compare/v2.68.1...v2.68.2) (2026-07-05)


### Fehlerbehebungen

* **deploy:** Code+venv read-only via ReadOnlyPaths (N-11, Teil 2) ([#312](https://github.com/muelley86/zaehler/issues/312)) ([bfcd8d0](https://github.com/muelley86/zaehler/commit/bfcd8d0ef12318354f1375f8f1731bce90dbf264))

## [2.68.1](https://github.com/muelley86/zaehler/compare/v2.68.0...v2.68.1) (2026-07-05)


### Fehlerbehebungen

* **deploy:** systemd-Start mit uv run --no-sync (N-11, Teil 1) ([#310](https://github.com/muelley86/zaehler/issues/310)) ([5f27358](https://github.com/muelley86/zaehler/commit/5f27358ea907bc8457d2bef58f36eeaf21094b9d))
* **imports:** Background-Recompute + chunked Upload-Read (P-7, N-12) ([#309](https://github.com/muelley86/zaehler/issues/309)) ([54275c1](https://github.com/muelley86/zaehler/commit/54275c1f32047a5d342d31523e135c2a0bfbdd75))
* **search:** SQL-Hard-Cap gegen unbegrenzte Treffer-Materialisierung (P-6) ([#308](https://github.com/muelley86/zaehler/issues/308)) ([0dd0a40](https://github.com/muelley86/zaehler/commit/0dd0a40017004c88343f3ed5376a6cbdebec6236))

## [2.68.0](https://github.com/muelley86/zaehler/compare/v2.67.3...v2.68.0) (2026-07-05)


### Funktionen

* **lists:** Cap/Hinweis fuer grosse Listen (Q-5) ([#306](https://github.com/muelley86/zaehler/issues/306)) ([c423808](https://github.com/muelley86/zaehler/commit/c4238083a61db1e6e7a8542f8603cb79a3750ace))


### Refactoring

* **api:** parseJsonResponse aus request/upload extrahieren (Q-4) ([#304](https://github.com/muelley86/zaehler/issues/304)) ([cca27d8](https://github.com/muelley86/zaehler/commit/cca27d84619a8987b92c2f2ff34b3a93174fbd76))
* **measuring-points:** generische AssignmentHistoryCard (Q-1) ([#305](https://github.com/muelley86/zaehler/issues/305)) ([c20fb81](https://github.com/muelley86/zaehler/commit/c20fb81819f27997d025fdbe7184d5b02e32a31f))

## [2.67.3](https://github.com/muelley86/zaehler/compare/v2.67.2...v2.67.3) (2026-07-05)


### Performance

* **scaling:** Bulk-Loading + Request-Cache gegen N+1 (P-1..P-4) ([#302](https://github.com/muelley86/zaehler/issues/302)) ([43f55ab](https://github.com/muelley86/zaehler/commit/43f55ab26b3c041374ae90fc9417e5cefa044bd6))

## [2.67.2](https://github.com/muelley86/zaehler/compare/v2.67.1...v2.67.2) (2026-07-05)


### Fehlerbehebungen

* **csv:** Formel-Injection-Schutz im Dashboard-Export vereinheitlichen (N-6) ([#298](https://github.com/muelley86/zaehler/issues/298)) ([f537511](https://github.com/muelley86/zaehler/commit/f5375113bd2c3acc925d3f1d317ac3a8a9665c02))
* **db:** Partial-Unique-Index gegen ueberlappende offene Zuordnungen (P-5) ([#300](https://github.com/muelley86/zaehler/issues/300)) ([9797515](https://github.com/muelley86/zaehler/commit/9797515dad8cde0f7fd22b3a9994ada50fb83b18))
* **deploy:** Command-Injection-Schutz + /tmp-Race + SC2155 in zaehler.sh ([#296](https://github.com/muelley86/zaehler/issues/296)) ([8141bec](https://github.com/muelley86/zaehler/commit/8141becffedc59188e8c6c19e2b0a9ddd46fb96d))
* **deps:** starlette 1.3.1 + python-multipart 0.0.32 (DoS-CVEs) ([#294](https://github.com/muelley86/zaehler/issues/294)) ([094bb39](https://github.com/muelley86/zaehler/commit/094bb396a8b684e79d05a5f6ba883ba69465cd1c))
* **frontend:** Token-Format-Gate + localStorage-Validierung (N-8, N-9) ([#299](https://github.com/muelley86/zaehler/issues/299)) ([e6843b0](https://github.com/muelley86/zaehler/commit/e6843b03ad2133b117c8d4018b595b27a02e7a1f))
* **restore:** Zip-Bomb-Deckel, Staging-Race-Schutz, Upload-Cap ([#297](https://github.com/muelley86/zaehler/issues/297)) ([bcec847](https://github.com/muelley86/zaehler/commit/bcec847f35d06af0f48349f70526e808656a1700))
* **security:** Stammdaten-Read (Owner/Supplier/Mieter) admin-only (N-1) ([#295](https://github.com/muelley86/zaehler/issues/295)) ([aeff739](https://github.com/muelley86/zaehler/commit/aeff739960e4028b60147302f500cc859a912682))


### Dokumentation

* **audit:** Voll-Audit 2026-07-04 (v2.67.1) ([#293](https://github.com/muelley86/zaehler/issues/293)) ([d8e9829](https://github.com/muelley86/zaehler/commit/d8e98295ca691a093eb2b43225b9d109195e2887))

## [2.67.1](https://github.com/muelley86/zaehler/compare/v2.67.0...v2.67.1) (2026-06-30)


### Fehlerbehebungen

* **readings:** Platzhalter statt rotem X in der Foto-Vorschau ([#291](https://github.com/muelley86/zaehler/issues/291)) ([3659839](https://github.com/muelley86/zaehler/commit/365983988f770a57179d142075e677afd33b6e5f))

## [2.67.0](https://github.com/muelley86/zaehler/compare/v2.66.0...v2.67.0) (2026-06-15)


### Funktionen

* **messstellen:** Filter in „Zugeordnete Messstellen" + Karte zoombar mit Google-Maps-Link ([#288](https://github.com/muelley86/zaehler/issues/288)) ([a4a4592](https://github.com/muelley86/zaehler/commit/a4a4592e9c4b83ea2cf84a31d5de1cf418d72eee))

## [2.66.0](https://github.com/muelley86/zaehler/compare/v2.65.0...v2.66.0) (2026-06-15)


### Funktionen

* **messstellen:** Zähler-/Hauptstandort-Listen minimalistisch (MasterDataList) ([#286](https://github.com/muelley86/zaehler/issues/286)) ([7331aa6](https://github.com/muelley86/zaehler/commit/7331aa6ac4ec262166c45da56b57be16dc220ce8))

## [2.65.0](https://github.com/muelley86/zaehler/compare/v2.64.0...v2.65.0) (2026-06-15)


### Funktionen

* **messstellen:** Detailseiten für Zähler-/Hauptstandort mit zugeordneten Messstellen ([#284](https://github.com/muelley86/zaehler/issues/284)) ([d6bc410](https://github.com/muelley86/zaehler/commit/d6bc41053481e495edac1c119c53be2b85ae27da))

## [2.64.0](https://github.com/muelley86/zaehler/compare/v2.63.1...v2.64.0) (2026-06-15)


### Funktionen

* **stammdaten:** Detailseite mit zugeordneten Messstellen je Eigentuemer/Lieferant/Mieter ([#282](https://github.com/muelley86/zaehler/issues/282)) ([a90f9a9](https://github.com/muelley86/zaehler/commit/a90f9a94352d6570e902d37469fd9bbb5adbf98d))

## [2.63.1](https://github.com/muelley86/zaehler/compare/v2.63.0...v2.63.1) (2026-06-15)


### Fehlerbehebungen

* **messstellen:** Mieter-Filter aus Stammliste speisen (sichtbar ohne Zuordnung) ([#280](https://github.com/muelley86/zaehler/issues/280)) ([a142e26](https://github.com/muelley86/zaehler/commit/a142e26c654a92ea06f2ab85cb04aa77dcc6f5f9))

## [2.63.0](https://github.com/muelley86/zaehler/compare/v2.62.1...v2.63.0) (2026-06-15)


### Funktionen

* **messstellen:** Mieter-Filter in der Uebersicht ([#278](https://github.com/muelley86/zaehler/issues/278)) ([faaff73](https://github.com/muelley86/zaehler/commit/faaff7345ccb6f2cf0833cd3bdbfd4f2fc857d83))

## [2.62.1](https://github.com/muelley86/zaehler/compare/v2.62.0...v2.62.1) (2026-06-15)


### Refactoring

* **admin:** kompakte Stammdaten-Listen + Suche ([#276](https://github.com/muelley86/zaehler/issues/276)) ([4295312](https://github.com/muelley86/zaehler/commit/42953121eae60911309d9d11e01cdbbb397005e7))

## [2.62.0](https://github.com/muelley86/zaehler/compare/v2.61.0...v2.62.0) (2026-06-15)


### Funktionen

* **mieter:** Vorname/Nachname statt einem Namensfeld ([#273](https://github.com/muelley86/zaehler/issues/273)) ([7cd0f0d](https://github.com/muelley86/zaehler/commit/7cd0f0da40763c3d1c5a689bbdb80418da23210c))

## [2.61.0](https://github.com/muelley86/zaehler/compare/v2.60.1...v2.61.0) (2026-06-15)


### Funktionen

* **mieter:** Mieter-Stammdaten mit optionaler periodisierter MP-Zuordnung ([#271](https://github.com/muelley86/zaehler/issues/271)) ([b93fdcf](https://github.com/muelley86/zaehler/commit/b93fdcf00561354e265fb1c3eab68025e8a23503))

## [2.60.1](https://github.com/muelley86/zaehler/compare/v2.60.0...v2.60.1) (2026-06-12)


### Fehlerbehebungen

* **suppliers:** Handshake-Icon statt Lieferwagen und Lieferant-Filter immer sichtbar ([#269](https://github.com/muelley86/zaehler/issues/269)) ([af728b3](https://github.com/muelley86/zaehler/commit/af728b32184672f79f3a51cc974b64ca49956464))

## [2.60.0](https://github.com/muelley86/zaehler/compare/v2.59.1...v2.60.0) (2026-06-12)


### Funktionen

* **suppliers:** Lieferanten-Stammdaten, periodisierte MP-Zuordnung und neue Messstellen-Filter ([#267](https://github.com/muelley86/zaehler/issues/267)) ([5c709b5](https://github.com/muelley86/zaehler/commit/5c709b5d4e11e04650bd1dc23b876b2c76135585))

## [2.59.1](https://github.com/muelley86/zaehler/compare/v2.59.0...v2.59.1) (2026-06-12)


### Fehlerbehebungen

* **virtual-mps:** Zurueck-Link der Detail-Seite fuehrt zur Verrechnungs-Uebersicht ([#265](https://github.com/muelley86/zaehler/issues/265)) ([3bb35cf](https://github.com/muelley86/zaehler/commit/3bb35cffb60d5cb9c670ba4ac2e4c21a7608ab21))

## [2.59.0](https://github.com/muelley86/zaehler/compare/v2.58.1...v2.59.0) (2026-06-12)


### Funktionen

* **virtual-mps:** Detail-Seite mit Komponenten-Werten und Filter-Badge in den Auswertungen ([#263](https://github.com/muelley86/zaehler/issues/263)) ([04652ff](https://github.com/muelley86/zaehler/commit/04652ff1f3e2e63a4ceeca3a0ef049846363ae56))

## [2.58.1](https://github.com/muelley86/zaehler/compare/v2.58.0...v2.58.1) (2026-06-12)


### Fehlerbehebungen

* **virtual-mps:** Bezug-Label in der Komponenten-Liste und exklusiver Dashboard-Filter ([#261](https://github.com/muelley86/zaehler/issues/261)) ([8a2abc8](https://github.com/muelley86/zaehler/commit/8a2abc820b87124d24b683e3ccae12f69d77f785))

## [2.58.0](https://github.com/muelley86/zaehler/compare/v2.57.0...v2.58.0) (2026-06-11)


### Funktionen

* **virtual-mps:** Admin-UI, Dashboard-Kurve und Auswertungs-Zeilen für verrechnete Messstellen ([#259](https://github.com/muelley86/zaehler/issues/259)) ([5e2db79](https://github.com/muelley86/zaehler/commit/5e2db794ade35e83e710200d68cfd665b60cc9c5))
* **virtual-mps:** Backend für verrechnete Messstellen (+/− Komponenten) ([#258](https://github.com/muelley86/zaehler/issues/258)) ([8f97850](https://github.com/muelley86/zaehler/commit/8f9785067ef8eab97923218e9a0fd933bb182674))

## [2.57.0](https://github.com/muelley86/zaehler/compare/v2.56.1...v2.57.0) (2026-06-11)


### Funktionen

* **owners:** Eigentümer-Historie für Admins editierbar (Perioden anlegen/bearbeiten/löschen) ([#256](https://github.com/muelley86/zaehler/issues/256)) ([062aeb5](https://github.com/muelley86/zaehler/commit/062aeb53a0a5ed0f458e2c2cfb274c86ef14e725))

## [2.56.1](https://github.com/muelley86/zaehler/compare/v2.56.0...v2.56.1) (2026-06-11)


### Fehlerbehebungen

* **reports:** Richtung (Bezug/Einspeisung) bei bidirektionalen Zählern in jeder Zeile anzeigen ([#254](https://github.com/muelley86/zaehler/issues/254)) ([7be6c53](https://github.com/muelley86/zaehler/commit/7be6c53d975990c7b6a8a8bd8188b4f98b25e6c2))

## [2.56.0](https://github.com/muelley86/zaehler/compare/v2.55.2...v2.56.0) (2026-06-11)


### Funktionen

* **backup:** Voll-Backup als ZIP inkl. Fotos + GUI-Restore mit Rollback ([#252](https://github.com/muelley86/zaehler/issues/252)) ([66dcbd8](https://github.com/muelley86/zaehler/commit/66dcbd8bdb597c1e3f2e5e21ca0c5b9813994996))

## [2.55.2](https://github.com/muelley86/zaehler/compare/v2.55.1...v2.55.2) (2026-06-11)


### Fehlerbehebungen

* **reports:** importierte Historien in den Auswertungen sichtbar machen ([#250](https://github.com/muelley86/zaehler/issues/250)) ([f1c8d6d](https://github.com/muelley86/zaehler/commit/f1c8d6dc81f0233072a8125969a47021fce6512c))

## [2.55.1](https://github.com/muelley86/zaehler/compare/v2.55.0...v2.55.1) (2026-06-08)


### Fehlerbehebungen

* **reports:** Periode_von/bis im Gesamt-CSV aus gewähltem Zeitraum füllen ([#248](https://github.com/muelley86/zaehler/issues/248)) ([28f227e](https://github.com/muelley86/zaehler/commit/28f227e3d9605aff4079afb61ff73b08c87038c3))

## [2.55.0](https://github.com/muelley86/zaehler/compare/v2.54.2...v2.55.0) (2026-06-07)


### Funktionen

* **reports:** Messstellen-ID (group_key) in Auswertungen-CSV ([#247](https://github.com/muelley86/zaehler/issues/247)) ([4670554](https://github.com/muelley86/zaehler/commit/4670554e82d5569703fda6272a3021db0d8876b5))


### Dokumentation

* Security-Audit 2026-06-04 + Remediation-Nachtrag ([#245](https://github.com/muelley86/zaehler/issues/245)) ([99e070d](https://github.com/muelley86/zaehler/commit/99e070d57b29c145bb1d70dc1367213c40141722))

## [2.54.2](https://github.com/muelley86/zaehler/compare/v2.54.1...v2.54.2) (2026-06-04)


### Fehlerbehebungen

* **deps:** pnpm-Overrides entfernen, react-router-dom 6.30.4 (LXC-Deploy reparieren) ([#242](https://github.com/muelley86/zaehler/issues/242)) ([6c91a9a](https://github.com/muelley86/zaehler/commit/6c91a9a65bd9399ee8e7e13777fb77f9fc2e376d))

## [2.54.1](https://github.com/muelley86/zaehler/compare/v2.54.0...v2.54.1) (2026-06-04)


### Fehlerbehebungen

* **deps:** patchbare Frontend-CVEs via pnpm-Overrides (5 von 8) ([#241](https://github.com/muelley86/zaehler/issues/241)) ([a0236ee](https://github.com/muelley86/zaehler/commit/a0236eedbb48350e6d5a3c57cbc4f3864887ce94))
* **deps:** starlette 1.0.1 + idna 3.18 (Backend-CVEs) ([#240](https://github.com/muelley86/zaehler/issues/240)) ([a5d8dca](https://github.com/muelley86/zaehler/commit/a5d8dcaa0159754c5be19a495abccf60e7171881))


### Dokumentation

* **deploy:** relabel-register-unit-Aufruf im LXC-Runbook dokumentieren ([#237](https://github.com/muelley86/zaehler/issues/237)) ([6998395](https://github.com/muelley86/zaehler/commit/6998395302f4037656453079812494056f6046a5))

## [2.54.0](https://github.com/muelley86/zaehler/compare/v2.53.4...v2.54.0) (2026-06-04)


### Funktionen

* **dashboard:** Vergleichs-Chart statt Karten je Messstelle ([#235](https://github.com/muelley86/zaehler/issues/235)) ([ebf7b5c](https://github.com/muelley86/zaehler/commit/ebf7b5c147ac50b955ce98256f233f87881ce069))

## [2.53.4](https://github.com/muelley86/zaehler/compare/v2.53.3...v2.53.4) (2026-06-04)


### Fehlerbehebungen

* Messstellen-Detail - Datumsfilter wirkt auf Verbrauchskurve + Register-Zeile öffnet Messungen ([#233](https://github.com/muelley86/zaehler/issues/233)) ([5b4ab2d](https://github.com/muelley86/zaehler/commit/5b4ab2d1604386bd01c55430463d6c1f0dc60732))

## [2.53.3](https://github.com/muelley86/zaehler/compare/v2.53.2...v2.53.3) (2026-06-04)


### Fehlerbehebungen

* **filters:** Filter merken auch für Verwaltung ▸ Standorte & Benutzer ([#231](https://github.com/muelley86/zaehler/issues/231)) ([f5c9872](https://github.com/muelley86/zaehler/commit/f5c9872f4c5b5eda26144cffc4e7eae3c7041119))

## [2.53.2](https://github.com/muelley86/zaehler/compare/v2.53.1...v2.53.2) (2026-06-04)


### Fehlerbehebungen

* **filters:** Typ-Filter auf Verwaltung ▸ Messstellen merken ([#229](https://github.com/muelley86/zaehler/issues/229)) ([693069e](https://github.com/muelley86/zaehler/commit/693069ed416ef262d261978c96746d735fb0d11c))

## [2.53.1](https://github.com/muelley86/zaehler/compare/v2.53.0...v2.53.1) (2026-06-04)


### Fehlerbehebungen

* **filters:** kompakte Datums-Anzeige (immer Daten, YY) + Datum zurücksetzen ([#227](https://github.com/muelley86/zaehler/issues/227)) ([76eaf3a](https://github.com/muelley86/zaehler/commit/76eaf3a13dddaddfa40501fb773653aa7d970ac2))

## [2.53.0](https://github.com/muelley86/zaehler/compare/v2.52.0...v2.53.0) (2026-06-04)


### Funktionen

* **filters:** globaler Datumsbereich in der Navigation + Jahres-Schnellwechsel ([#225](https://github.com/muelley86/zaehler/issues/225)) ([7c38275](https://github.com/muelley86/zaehler/commit/7c3827563ccad31df6ac1645508635667a06e053))

## [2.52.0](https://github.com/muelley86/zaehler/compare/v2.51.0...v2.52.0) (2026-06-04)


### Funktionen

* **filters:** Filter-Memory pro Session + Reset-Button ([#221](https://github.com/muelley86/zaehler/issues/221)) ([ac17ec4](https://github.com/muelley86/zaehler/commit/ac17ec4b91cd0a2e4e6d85f45ad23abc6a3ee20f))
* **reports:** Auswertungs-Filter pro Session merken ([#224](https://github.com/muelley86/zaehler/issues/224)) ([0e60f98](https://github.com/muelley86/zaehler/commit/0e60f98879a158e1f0841d9cf18f34c2fa43edd6))

## [2.51.0](https://github.com/muelley86/zaehler/compare/v2.50.0...v2.51.0) (2026-06-03)


### Funktionen

* **export:** Voll-Backup der SQLite-DB als Download (admin-only) ([#218](https://github.com/muelley86/zaehler/issues/218)) ([6acee78](https://github.com/muelley86/zaehler/commit/6acee7873a1f9634da42e7e81d41dfc3653d3511))


### Performance

* **dashboard:** Sammel-Endpoint statt Per-MP-Fan-out (1 Request statt ~150) ([#220](https://github.com/muelley86/zaehler/issues/220)) ([d7840f9](https://github.com/muelley86/zaehler/commit/d7840f9587899e3a76c73cc3b7169124420d44a9))

## [2.50.0](https://github.com/muelley86/zaehler/compare/v2.49.0...v2.50.0) (2026-06-03)


### Funktionen

* **readings:** Erfassungen serverseitig paginiert/gefiltert über /entries ([#216](https://github.com/muelley86/zaehler/issues/216)) ([802e570](https://github.com/muelley86/zaehler/commit/802e570be152271205d93a61cdee5ef66aea4902))

## [2.49.0](https://github.com/muelley86/zaehler/compare/v2.48.0...v2.49.0) (2026-06-03)


### Funktionen

* **entries:** serverseitiger Entries-Endpoint für Erfassungs-Pagination ([#214](https://github.com/muelley86/zaehler/issues/214)) ([93b0159](https://github.com/muelley86/zaehler/commit/93b01595919b50d726b3ceb1ce17704fb316c1a3))

## [2.48.0](https://github.com/muelley86/zaehler/compare/v2.47.0...v2.48.0) (2026-06-03)


### Funktionen

* **cli:** relabel-register-unit zum Umbenennen der Register-Einheit ([#212](https://github.com/muelley86/zaehler/issues/212)) ([280a421](https://github.com/muelley86/zaehler/commit/280a421fe2d499d35120ef011abb11bf558083de))

## [2.47.0](https://github.com/muelley86/zaehler/compare/v2.46.0...v2.47.0) (2026-06-03)


### Funktionen

* **readings:** Erfassungen standardmäßig auf die letzten 50 begrenzen ([#210](https://github.com/muelley86/zaehler/issues/210)) ([5d4a25c](https://github.com/muelley86/zaehler/commit/5d4a25cae98cdd885aa0c22538c394adf8818da9))

## [2.46.0](https://github.com/muelley86/zaehler/compare/v2.45.0...v2.46.0) (2026-06-03)


### Funktionen

* **reports:** Auswertungen-Filter als einheitliche Dropdowns ([#208](https://github.com/muelley86/zaehler/issues/208)) ([4532ab2](https://github.com/muelley86/zaehler/commit/4532ab2dfeffd7c4eb6fab538289ed4ded7b4052))

## [2.45.0](https://github.com/muelley86/zaehler/compare/v2.44.0...v2.45.0) (2026-06-03)


### Funktionen

* **readings:** suchbare Messstellen-Auswahl beim Erfassen ([#206](https://github.com/muelley86/zaehler/issues/206)) ([6e5c0ee](https://github.com/muelley86/zaehler/commit/6e5c0eef3ef5f6c8d3f2a198eb6448f105d7c4d2))

## [2.44.0](https://github.com/muelley86/zaehler/compare/v2.43.1...v2.44.0) (2026-06-03)


### Funktionen

* **dashboard:** Filter als einheitliche Dropdowns statt Pill-Reihen ([#204](https://github.com/muelley86/zaehler/issues/204)) ([f8a7655](https://github.com/muelley86/zaehler/commit/f8a76556cb7d74d98b4114aec9e9cd476e0be823))

## [2.43.1](https://github.com/muelley86/zaehler/compare/v2.43.0...v2.43.1) (2026-06-03)


### Fehlerbehebungen

* **filters:** Dropdown-Panel per Portal rendern (nicht mehr abgeschnitten) ([#202](https://github.com/muelley86/zaehler/issues/202)) ([ebb4eb2](https://github.com/muelley86/zaehler/commit/ebb4eb2b5a435816a4ecff82af11504e6953942a))

## [2.43.0](https://github.com/muelley86/zaehler/compare/v2.42.0...v2.43.0) (2026-06-03)


### Funktionen

* **filters:** einheitliche, zugeklappte Filter-Dropdowns überall ([#200](https://github.com/muelley86/zaehler/issues/200)) ([8187353](https://github.com/muelley86/zaehler/commit/8187353e83a8873557794657faeb188568ff5295))

## [2.42.0](https://github.com/muelley86/zaehler/compare/v2.41.0...v2.42.0) (2026-06-03)


### Funktionen

* **locations:** Filter nach Hauptstandort in der Zählerstandorte-Liste ([#198](https://github.com/muelley86/zaehler/issues/198)) ([6e079a0](https://github.com/muelley86/zaehler/commit/6e079a0afb5ccce79e651eff0bdece247794de1a))

## [2.41.0](https://github.com/muelley86/zaehler/compare/v2.40.0...v2.41.0) (2026-06-03)


### Funktionen

* **measuring-points:** Filter nach Messstellen-Typ in der Admin-Liste ([#196](https://github.com/muelley86/zaehler/issues/196)) ([08d9682](https://github.com/muelley86/zaehler/commit/08d96826b791c259c01194fd9e12594c2c5eeb66))

## [2.40.0](https://github.com/muelley86/zaehler/compare/v2.39.1...v2.40.0) (2026-06-03)


### Funktionen

* **readings:** Mehrfach-Auswahl zum Sammel-Löschen von Erfassungen ([#195](https://github.com/muelley86/zaehler/issues/195)) ([3b46191](https://github.com/muelley86/zaehler/commit/3b46191ad78eebd071a509aa6cfba196052d920f))


### Dokumentation

* CLAUDE.md um Import, Mehrfach-Fotos, DE-CSV und Metering ergänzen ([#189](https://github.com/muelley86/zaehler/issues/189)) ([650f869](https://github.com/muelley86/zaehler/commit/650f869f8c417dfcedb7d36737af02b1f45e7830))

## [2.39.1](https://github.com/muelley86/zaehler/compare/v2.39.0...v2.39.1) (2026-06-02)


### Fehlerbehebungen

* **cli:** repair-midnight/-legacy-timestamps berechnen monthly_consumption neu ([#191](https://github.com/muelley86/zaehler/issues/191)) ([ff56ab5](https://github.com/muelley86/zaehler/commit/ff56ab5ef2766600c401ebc38121787ffdd5169c))
* **deploy:** monthly_consumption-Backfill in upgrade-app + recompute-monthly-Wrapper ([#192](https://github.com/muelley86/zaehler/issues/192)) ([25a5cd8](https://github.com/muelley86/zaehler/commit/25a5cd8a4c77ffd8774497aaa74b842f11c1dd52))
* **export:** dump.json serialisiert Standort als Name statt ORM-Objekt ([#190](https://github.com/muelley86/zaehler/issues/190)) ([3a209b5](https://github.com/muelley86/zaehler/commit/3a209b5a8882e3f63329efc9b3e9b065c9ae13ac))

## [2.39.0](https://github.com/muelley86/zaehler/compare/v2.38.0...v2.39.0) (2026-06-02)


### Funktionen

* **consumption:** Cache-Invalidierung für monthly_consumption (B2b) ([#186](https://github.com/muelley86/zaehler/issues/186)) ([ac4f12a](https://github.com/muelley86/zaehler/commit/ac4f12a8852383a8301c92a40694f3b1821dc24f))
* **consumption:** Monats-Lese-Pfade auf monthly_consumption umstellen (B2c) ([#188](https://github.com/muelley86/zaehler/issues/188)) ([c28a1fb](https://github.com/muelley86/zaehler/commit/c28a1fb39d26cd4dd0aa5a185f1514763e0132b9))

## [2.38.0](https://github.com/muelley86/zaehler/compare/v2.37.0...v2.38.0) (2026-06-02)


### Funktionen

* **consumption:** materialisierte monthly_consumption-Tabelle + Recompute ([#183](https://github.com/muelley86/zaehler/issues/183)) ([05bc914](https://github.com/muelley86/zaehler/commit/05bc9140be57c56007fc99c105b0b1e2a161067d))


### Fehlerbehebungen

* **readings:** historische Monatswerte auf Monatsende 23:59:59 statt 12:00 ([#184](https://github.com/muelley86/zaehler/issues/184)) ([8de9972](https://github.com/muelley86/zaehler/commit/8de9972a7ea9b88dc860fd6e29eb06ab4ccd37d0))

## [2.37.0](https://github.com/muelley86/zaehler/compare/v2.36.0...v2.37.0) (2026-06-02)


### Funktionen

* **consumption:** Verbrauch über Monatsgrenzen taggenau interpolieren ([#180](https://github.com/muelley86/zaehler/issues/180)) ([b447a40](https://github.com/muelley86/zaehler/commit/b447a40c6061c1e19ecf2c0cdf6ee893e19dda07))
* **readings:** Umschalter "Aktueller Stand" / "Historischer Monatswert" ([#182](https://github.com/muelley86/zaehler/issues/182)) ([f5aaa28](https://github.com/muelley86/zaehler/commit/f5aaa28c46f4c25ab3f378ac265106c9c597c750))

## [2.36.0](https://github.com/muelley86/zaehler/compare/v2.35.1...v2.36.0) (2026-06-02)


### Funktionen

* **import:** Zählerstand-Import aus Excel/CSV (Endpoints + Admin-UI) ([#177](https://github.com/muelley86/zaehler/issues/177)) ([3c03226](https://github.com/muelley86/zaehler/commit/3c03226020ee1789eeb6ee527fea27fd8bf9dc42))
* **readings:** bis zu 6 Fotos je Erfassung ([#179](https://github.com/muelley86/zaehler/issues/179)) ([7da5ab1](https://github.com/muelley86/zaehler/commit/7da5ab1c43c0190dd7ca0fd2ab178ba7a9a577b8))

## [2.35.1](https://github.com/muelley86/zaehler/compare/v2.35.0...v2.35.1) (2026-06-02)


### Fehlerbehebungen

* **measuring-points:** Tankvolumen/Nachfüllen bei Fernwärme ausblenden ([#175](https://github.com/muelley86/zaehler/issues/175)) ([232c4ab](https://github.com/muelley86/zaehler/commit/232c4ab83ce90a1d0203f2e6dd16be45f8c9922b))

## [2.35.0](https://github.com/muelley86/zaehler/compare/v2.34.4...v2.35.0) (2026-06-02)


### Funktionen

* **ui:** Wasser-/Heizung-Badge mit Tropfen- bzw. Thermometer-Icon ([#173](https://github.com/muelley86/zaehler/issues/173)) ([3605178](https://github.com/muelley86/zaehler/commit/36051784e823d9f295c8dd3d770305daa2887969))

## [2.34.4](https://github.com/muelley86/zaehler/compare/v2.34.3...v2.34.4) (2026-06-02)


### Fehlerbehebungen

* **export:** CSV-Formel-Injection in Backend-Exporten verhindern ([#171](https://github.com/muelley86/zaehler/issues/171)) ([cc511e8](https://github.com/muelley86/zaehler/commit/cc511e81706b35d28bb0e024d893e2ead04cb6ac))

## [2.34.3](https://github.com/muelley86/zaehler/compare/v2.34.2...v2.34.3) (2026-06-02)


### Fehlerbehebungen

* **export:** deutsches Excel-CSV (Semikolon, Komma-Dezimal, UTF-8-BOM) ([#169](https://github.com/muelley86/zaehler/issues/169)) ([ced670a](https://github.com/muelley86/zaehler/commit/ced670adebf87c9123a6b7d1170464760f4be5b2))

## [2.34.2](https://github.com/muelley86/zaehler/compare/v2.34.1...v2.34.2) (2026-06-02)


### Fehlerbehebungen

* **reports:** CSV-Export für Dimension "Messstelle" (fehlendes Label) ([#167](https://github.com/muelley86/zaehler/issues/167)) ([3a87158](https://github.com/muelley86/zaehler/commit/3a8715806009f69924b2f1cd8e8451a5b59e36a6))

## [2.34.1](https://github.com/muelley86/zaehler/compare/v2.34.0...v2.34.1) (2026-06-01)


### Fehlerbehebungen

* **deploy:** zaehler-Wrapper für repair-midnight-readings/-legacy-timestamps ([#165](https://github.com/muelley86/zaehler/issues/165)) ([6f26831](https://github.com/muelley86/zaehler/commit/6f26831f818797bfb8a42ed9a17eac4ba820d977))

## [2.34.0](https://github.com/muelley86/zaehler/compare/v2.33.1...v2.34.0) (2026-06-01)


### Funktionen

* **readings:** 00:00-Erfassungen an Periodengrenze auf Vortag 23:59:59 normalisieren ([#163](https://github.com/muelley86/zaehler/issues/163)) ([d23259e](https://github.com/muelley86/zaehler/commit/d23259e5d216fda66a6d141dfe21e6d0ffa0ef6f))

## [2.33.1](https://github.com/muelley86/zaehler/compare/v2.33.0...v2.33.1) (2026-06-01)


### Fehlerbehebungen

* **deploy:** Container-Zeitzone idempotent setzen (upgrade-app self-heal + set-timezone) ([#161](https://github.com/muelley86/zaehler/issues/161)) ([eb12544](https://github.com/muelley86/zaehler/commit/eb12544f1558ecb379e2d32e74ddea477b09cf23))

## [2.33.0](https://github.com/muelley86/zaehler/compare/v2.32.0...v2.33.0) (2026-06-01)


### Funktionen

* **reports:** Dimension "Messstelle" — Verbrauch je Zähler im Zeitraum ([#159](https://github.com/muelley86/zaehler/issues/159)) ([a7636d6](https://github.com/muelley86/zaehler/commit/a7636d69e3d93e384b3881e762a1334d0a29eca1))

## [2.32.0](https://github.com/muelley86/zaehler/compare/v2.31.0...v2.32.0) (2026-06-01)


### Funktionen

* **reports:** Auswertungen-Seite mit Vergleich und CSV-Export ([#156](https://github.com/muelley86/zaehler/issues/156)) ([5228906](https://github.com/muelley86/zaehler/commit/522890699d76e32f53b4e0af3a472ba4077156eb))
* **reports:** geteilte Auswertungs-Konfigurationen persistieren ([#158](https://github.com/muelley86/zaehler/issues/158)) ([8163730](https://github.com/muelley86/zaehler/commit/8163730c71f370e30f8400c3790f8f93c7f6284e))
* **reports:** messstellen-übergreifender Aggregations-Endpoint + CSV ([#154](https://github.com/muelley86/zaehler/issues/154)) ([bd71327](https://github.com/muelley86/zaehler/commit/bd71327e1d1505808992938f7f0b073bf05bc1f3))

## [2.31.0](https://github.com/muelley86/zaehler/compare/v2.30.2...v2.31.0) (2026-06-01)


### Funktionen

* **cli:** repair-legacy-timestamps — Altdaten-Korrektur (Dry-Run-Default) ([#152](https://github.com/muelley86/zaehler/issues/152)) ([a5cca1a](https://github.com/muelley86/zaehler/commit/a5cca1a91a2f0a009574df09ca021973bbd0cdaa))

## [2.30.2](https://github.com/muelley86/zaehler/compare/v2.30.1...v2.30.2) (2026-06-01)


### Fehlerbehebungen

* **timezone:** Datums-Gruppierung lokal in Liste, Charts und Verbrauchsperioden ([#150](https://github.com/muelley86/zaehler/issues/150)) ([5a9e37f](https://github.com/muelley86/zaehler/commit/5a9e37fdc7c3fe2af0f22e8c6de19334a50b1406))

## [2.30.1](https://github.com/muelley86/zaehler/compare/v2.30.0...v2.30.1) (2026-06-01)


### Fehlerbehebungen

* **dashboard:** Bestandskorrektur sendet reading_at als UTC ([#146](https://github.com/muelley86/zaehler/issues/146)) ([6ad0fe4](https://github.com/muelley86/zaehler/commit/6ad0fe40f942faa399348929b927f16706e4e6ab))
* **meters:** Datum-Erfassungen in lokaler Zeitzone speichern ([#148](https://github.com/muelley86/zaehler/issues/148)) ([2a03534](https://github.com/muelley86/zaehler/commit/2a035348273f737cacd769796062d6c142a18a8f))

## [2.30.0](https://github.com/muelley86/zaehler/compare/v2.29.0...v2.30.0) (2026-06-01)


### Funktionen

* **measuring-points:** Stammdatenfeld Kostenstelle (+ Export) ([#143](https://github.com/muelley86/zaehler/issues/143)) ([53c1974](https://github.com/muelley86/zaehler/commit/53c1974a6e1b824213616249665fcbd1febc351c))
* **nav:** Auswertungen-Menuepunkt + Platzhalterseite ([#144](https://github.com/muelley86/zaehler/issues/144)) ([88474b2](https://github.com/muelley86/zaehler/commit/88474b2b83fb73c6362b045f2a0ca1ad8e659088))

## [2.29.0](https://github.com/muelley86/zaehler/compare/v2.28.0...v2.29.0) (2026-06-01)


### Funktionen

* **dashboard:** Verbrauch/Produktion als prominente Kachel, Zaehlerstaende dezenter ([#141](https://github.com/muelley86/zaehler/issues/141)) ([40cdc67](https://github.com/muelley86/zaehler/commit/40cdc67dfd2ae4e1f931e21b6c54b18643689e37))

## [2.28.0](https://github.com/muelley86/zaehler/compare/v2.27.4...v2.28.0) (2026-06-01)


### Funktionen

* **dashboard:** Diagrammtyp-/Granularitaets-Auswahl + Backend-Aggregation ([#138](https://github.com/muelley86/zaehler/issues/138)) ([28de5f0](https://github.com/muelley86/zaehler/commit/28de5f0702a716f1f0b869b64469c99cc17a8f84))

## [2.27.4](https://github.com/muelley86/zaehler/compare/v2.27.3...v2.27.4) (2026-05-29)


### Fehlerbehebungen

* **deploy:** configure als kleine gruppierte Menues ([#136](https://github.com/muelley86/zaehler/issues/136)) ([23fd39a](https://github.com/muelley86/zaehler/commit/23fd39a46c20a6bf28437a8991561f88f2a7756b))

## [2.27.3](https://github.com/muelley86/zaehler/compare/v2.27.2...v2.27.3) (2026-05-29)


### Fehlerbehebungen

* **deploy:** configure-Menue zeigt jetzt die Eintraege (feste Groesse + Marge 12) ([#134](https://github.com/muelley86/zaehler/issues/134)) ([f4169ed](https://github.com/muelley86/zaehler/commit/f4169ed64ae3fb415e85cc15e5f889d6548192a0))

## [2.27.2](https://github.com/muelley86/zaehler/compare/v2.27.1...v2.27.2) (2026-05-29)


### Fehlerbehebungen

* **deploy:** configure-Menue erschien nicht (whiptail-Hoehe zu klein) ([#132](https://github.com/muelley86/zaehler/issues/132)) ([867a1a2](https://github.com/muelley86/zaehler/commit/867a1a26668738dc667ab957733b63c060c7554a))

## [2.27.1](https://github.com/muelley86/zaehler/compare/v2.27.0...v2.27.1) (2026-05-29)


### Fehlerbehebungen

* **deploy:** zaehler configure bricht unter set -euo pipefail still ab ([#130](https://github.com/muelley86/zaehler/issues/130)) ([3d0d30b](https://github.com/muelley86/zaehler/commit/3d0d30bcd1705e39a05dd0c7aa1c944ba0c72542))

## [2.27.0](https://github.com/muelley86/zaehler/compare/v2.26.0...v2.27.0) (2026-05-29)


### Funktionen

* **deploy:** gefuehrter meters.env-Editor (zaehler configure) ([#128](https://github.com/muelley86/zaehler/issues/128)) ([6262fc3](https://github.com/muelley86/zaehler/commit/6262fc3c3df0eb693aafe217f2c9f6a45d3627e7))

## [2.26.0](https://github.com/muelley86/zaehler/compare/v2.25.0...v2.26.0) (2026-05-29)


### Funktionen

* **deploy:** proxy-external-Modus + vollstaendige meters.env-Doku ([#126](https://github.com/muelley86/zaehler/issues/126)) ([5fb593b](https://github.com/muelley86/zaehler/commit/5fb593b612dbb2efdb92b8e740ce85a36624f295))

## [2.25.0](https://github.com/muelley86/zaehler/compare/v2.24.5...v2.25.0) (2026-05-29)


### Funktionen

* **security:** optionale Admin-2FA-Pflicht (METERS_REQUIRE_TOTP_FOR_ADMIN) ([#123](https://github.com/muelley86/zaehler/issues/123)) ([2037111](https://github.com/muelley86/zaehler/commit/20371114e8aee3087f6b01bc0863a85433f30559))
* **security:** Tier-3-Opt-ins — XFF-Pinning, QR-HTTPS-URL, Internet-Doku ([#122](https://github.com/muelley86/zaehler/issues/122)) ([23a2c6b](https://github.com/muelley86/zaehler/commit/23a2c6bbe7ae2b7404ed0025f1cf656ccc67449e))


### Fehlerbehebungen

* **security:** Tier-1-Haertung ohne Funktionseinschraenkung ([#120](https://github.com/muelley86/zaehler/issues/120)) ([a4c3cea](https://github.com/muelley86/zaehler/commit/a4c3cea854f6ea764591d41b3d02f82e560d617a))
* **security:** Tier-2-Haertung — sichere Deploy-Defaults + Online-Boot-Guard ([#121](https://github.com/muelley86/zaehler/issues/121)) ([8690568](https://github.com/muelley86/zaehler/commit/86905689304011393940abfc88ad66a79ed92ef0))


### Dokumentation

* METERS_REQUIRE_TOTP_FOR_ADMIN im Internet-Abschnitt ergaenzen ([#125](https://github.com/muelley86/zaehler/issues/125)) ([f9f0084](https://github.com/muelley86/zaehler/commit/f9f00848515a071610a3ae595993e94f6169f590))

## [2.24.5](https://github.com/muelley86/zaehler/compare/v2.24.4...v2.24.5) (2026-05-29)


### Dokumentation

* **audit:** Status-Nachtrag 2026-05-29 (34/42 Befunde behoben) ([#118](https://github.com/muelley86/zaehler/issues/118)) ([e4190d5](https://github.com/muelley86/zaehler/commit/e4190d57abad10f0c4586ad0e833acd8e51d8c2e))

## [2.24.4](https://github.com/muelley86/zaehler/compare/v2.24.3...v2.24.4) (2026-05-29)


### Performance

* Performance-Audit + Quick-Wins (N+1, mmap, audit-Index, Foto-Kompression) ([#116](https://github.com/muelley86/zaehler/issues/116)) ([0038f0d](https://github.com/muelley86/zaehler/commit/0038f0d82cebb5c90d66c115f13dd66e84a02764))

## [2.24.3](https://github.com/muelley86/zaehler/compare/v2.24.2...v2.24.3) (2026-05-29)


### Fehlerbehebungen

* **security:** Boot-Assertion zu Warning degradieren (Direkt-HTTP weiter moeglich) ([#114](https://github.com/muelley86/zaehler/issues/114)) ([5cc6fa3](https://github.com/muelley86/zaehler/commit/5cc6fa3af2fd43a896e192060c0312123cd00e41))

## [2.24.2](https://github.com/muelley86/zaehler/compare/v2.24.1...v2.24.2) (2026-05-28)


### Fehlerbehebungen

* **time:** TZ-naive Stellen haerten (Substring-Bypass + isoformat) ([#111](https://github.com/muelley86/zaehler/issues/111)) ([7dabc7b](https://github.com/muelley86/zaehler/commit/7dabc7b7e9dc7a6d278497585577aee963c2906a))

## [2.24.1](https://github.com/muelley86/zaehler/compare/v2.24.0...v2.24.1) (2026-05-28)


### Fehlerbehebungen

* **time:** UTC-Suffix in Reading/Delivery/State-Responses; feat(inputs): PLZ/MaLo/VAT/Email-Regex ([#109](https://github.com/muelley86/zaehler/issues/109)) ([a9b422d](https://github.com/muelley86/zaehler/commit/a9b422d134cbb5509834008f2d350881455acf0c))

## [2.24.0](https://github.com/muelley86/zaehler/compare/v2.23.0...v2.24.0) (2026-05-28)


### Funktionen

* **stammdaten:** Standort-Adresse + MP-Einbauort + Suche + CSV ([#107](https://github.com/muelley86/zaehler/issues/107)) ([0b45649](https://github.com/muelley86/zaehler/commit/0b45649c8e01c8d8675249e7f5d8030abf8134e6))

## [2.23.0](https://github.com/muelley86/zaehler/compare/v2.22.0...v2.23.0) (2026-05-28)


### Funktionen

* **owners:** Eigentuemer + periodisierte MP-Zuordnung mit Stichtag ([#105](https://github.com/muelley86/zaehler/issues/105)) ([9c4af9f](https://github.com/muelley86/zaehler/commit/9c4af9f6ea6d421672c4131776a7f15286316812))

## [2.22.0](https://github.com/muelley86/zaehler/compare/v2.21.0...v2.22.0) (2026-05-28)


### Funktionen

* **measuring-points:** Vertragsnummer + Marktlokation + Suche ([#103](https://github.com/muelley86/zaehler/issues/103)) ([71734e1](https://github.com/muelley86/zaehler/commit/71734e15548b3e851fb3f7452835fbcb17c59ee9))

## [2.21.0](https://github.com/muelley86/zaehler/compare/v2.20.0...v2.21.0) (2026-05-28)


### Funktionen

* **search:** globale Suche fuer Messstellen / Zaehlernummern / Standorte / Notizen ([#101](https://github.com/muelley86/zaehler/issues/101)) ([8da83d2](https://github.com/muelley86/zaehler/commit/8da83d2212551bfb0f5d656df63ff64d6ed1b49a))

## [2.20.0](https://github.com/muelley86/zaehler/compare/v2.19.0...v2.20.0) (2026-05-28)


### Funktionen

* **dashboard:** CSV-Export um Hauptstandort-Spalte ergaenzt + Zeitraum im Dateinamen ([#99](https://github.com/muelley86/zaehler/issues/99)) ([1142140](https://github.com/muelley86/zaehler/commit/1142140f6b83020b75bd3d7a9621a3e612e03902))

## [2.19.0](https://github.com/muelley86/zaehler/compare/v2.18.0...v2.19.0) (2026-05-28)


### Funktionen

* **locations:** Hauptstandort-Hierarchie ueber Zaehlerstandorten ([#97](https://github.com/muelley86/zaehler/issues/97)) ([63aa755](https://github.com/muelley86/zaehler/commit/63aa7550de9dd6f80064a122de0429a0754b8564))

## [2.18.0](https://github.com/muelley86/zaehler/compare/v2.17.0...v2.18.0) (2026-05-28)


### Funktionen

* **dashboard:** Standort-Gruppen mit zuklappbaren Akkordeons ([#95](https://github.com/muelley86/zaehler/issues/95)) ([a0ecc30](https://github.com/muelley86/zaehler/commit/a0ecc30d69ac431bf3c47ae9a5c3fa58b66f6c6e))

## [2.17.0](https://github.com/muelley86/zaehler/compare/v2.16.5...v2.17.0) (2026-05-28)


### Funktionen

* **dashboard:** Default-Datumsbereich auf aktuelles Jahr, „Zaehlerstand"-Prefix vor Bezugs-Label ([#93](https://github.com/muelley86/zaehler/issues/93)) ([f3d4e3b](https://github.com/muelley86/zaehler/commit/f3d4e3b9ceee41a9e7e155e5df7b71eef04f7988))

## [2.16.5](https://github.com/muelley86/zaehler/compare/v2.16.4...v2.16.5) (2026-05-28)


### Fehlerbehebungen

* **pwa:** Release-Trigger fuer fehlende Manifest-Icons (v2.16.5) ([9219dd2](https://github.com/muelley86/zaehler/commit/9219dd28505de80e2466ee5cc0c72936b2509fd5))

## [2.16.4](https://github.com/muelley86/zaehler/compare/v2.16.3...v2.16.4) (2026-05-28)


### Fehlerbehebungen

* **scanner:** Zoom 2x wenn unterstuetzt, Capabilities-Log, AF nur bei Support ([#89](https://github.com/muelley86/zaehler/issues/89)) ([d8497b3](https://github.com/muelley86/zaehler/commit/d8497b3ef0af52adf52c488a69922d2124e2e576))

## [2.16.3](https://github.com/muelley86/zaehler/compare/v2.16.2...v2.16.3) (2026-05-28)


### Fehlerbehebungen

* **scanner:** AutoFocus + kleinere qrbox + Diagnose-Log fuer kleine QRs ([#87](https://github.com/muelley86/zaehler/issues/87)) ([519d347](https://github.com/muelley86/zaehler/commit/519d3478232fd3d288cb681185f62e902bef0b01))

## [2.16.2](https://github.com/muelley86/zaehler/compare/v2.16.1...v2.16.2) (2026-05-28)


### Fehlerbehebungen

* **scanner:** width/height aus 1. start-Argument in videoConstraints verschieben ([#85](https://github.com/muelley86/zaehler/issues/85)) ([28c85d4](https://github.com/muelley86/zaehler/commit/28c85d49d077873457e50557c2b2a90440da23ad))

## [2.16.1](https://github.com/muelley86/zaehler/compare/v2.16.0...v2.16.1) (2026-05-28)


### Fehlerbehebungen

* **scanner:** Original-Fehler sichtbar machen, iOS-Constraints aufweichen ([#83](https://github.com/muelley86/zaehler/issues/83)) ([808ce6f](https://github.com/muelley86/zaehler/commit/808ce6f814ac82ad9379e3e31380a782c40d166e))

## [2.16.0](https://github.com/muelley86/zaehler/compare/v2.15.3...v2.16.0) (2026-05-28)


### Funktionen

* **scanner+qr-admin:** HD-Aufloesung, iOS-Chrome-Hinweis, Pagination + 4 Druck-Modi ([#79](https://github.com/muelley86/zaehler/issues/79)) ([d08ddff](https://github.com/muelley86/zaehler/commit/d08ddffff3f2c451560d799093576aede9ad5c40))

## [2.15.3](https://github.com/muelley86/zaehler/compare/v2.15.2...v2.15.3) (2026-05-28)


### Fehlerbehebungen

* **scanner:** fps + qrbox-Konfig fuer iPhone-Erkennung + iOS-Permission-Hinweis ([#77](https://github.com/muelley86/zaehler/issues/77)) ([696b4f3](https://github.com/muelley86/zaehler/commit/696b4f3b1cb9ba5c04ad103295b69ee38bcc340c))

## [2.15.2](https://github.com/muelley86/zaehler/compare/v2.15.1...v2.15.2) (2026-05-28)


### Fehlerbehebungen

* **perf:** Backend-Hang dauerhaft entlasten + Scanner-Diagnose-Toast ([#75](https://github.com/muelley86/zaehler/issues/75)) ([30879c0](https://github.com/muelley86/zaehler/commit/30879c00adc506a6450ebfef219185f96599006e))

## [2.15.1](https://github.com/muelley86/zaehler/compare/v2.15.0...v2.15.1) (2026-05-28)


### Fehlerbehebungen

* **readings:** Concurrency-Limit fuer State-Fetch in der Erfassen-Seite ([#73](https://github.com/muelley86/zaehler/issues/73)) ([c0bd7e1](https://github.com/muelley86/zaehler/commit/c0bd7e1edc4adb711b4d6a3bf073c41b7eab7d37))

## [2.15.0](https://github.com/muelley86/zaehler/compare/v2.14.2...v2.15.0) (2026-05-28)


### Funktionen

* **qr:** Avery L6008-20 als Drucklayout, L4731REV/3320 entfernt ([#71](https://github.com/muelley86/zaehler/issues/71)) ([b5b877e](https://github.com/muelley86/zaehler/commit/b5b877e3a50be9231ef0a1bcd35c35238a0dffd0))

## [2.14.2](https://github.com/muelley86/zaehler/compare/v2.14.1...v2.14.2) (2026-05-28)


### Fehlerbehebungen

* **qr:** Bulk-QR-Druck mit 189 Etiketten zuverlaessig hinbekommen ([#69](https://github.com/muelley86/zaehler/issues/69)) ([242f0e0](https://github.com/muelley86/zaehler/commit/242f0e0e841842bab17bba63029a87c9a1aae860))

## [2.14.1](https://github.com/muelley86/zaehler/compare/v2.14.0...v2.14.1) (2026-05-27)


### Fehlerbehebungen

* **readings:** GPS-Bar der Lightbox im mobilen Hochformat reparieren ([#67](https://github.com/muelley86/zaehler/issues/67)) ([20a079a](https://github.com/muelley86/zaehler/commit/20a079adf3fbecbd7453e4779fc789e5aa8fc509))

## [2.14.0](https://github.com/muelley86/zaehler/compare/v2.13.0...v2.14.0) (2026-05-27)


### Funktionen

* **readings:** Galerie-Upload + Browser-Geolocation als GPS-Fallback ([#64](https://github.com/muelley86/zaehler/issues/64)) ([4e23007](https://github.com/muelley86/zaehler/commit/4e230076062d29dc56a9bb0f70e71eea9a8859a0))
* **ui:** App-Version im Sidebar-Footer ueber dem Profil anzeigen ([#65](https://github.com/muelley86/zaehler/issues/65)) ([922403a](https://github.com/muelley86/zaehler/commit/922403a6d5cd03ff66bffb52763154b01f0ce5e5))

## [2.13.0](https://github.com/muelley86/zaehler/compare/v2.12.1...v2.13.0) (2026-05-27)


### Funktionen

* **readings:** GPS aus Foto-EXIF + Karten-Link in der Lightbox ([#62](https://github.com/muelley86/zaehler/issues/62)) ([dfe3c0e](https://github.com/muelley86/zaehler/commit/dfe3c0e9db97f9ebcc3f926d16c6d1818b4b4fd2))

## [2.12.1](https://github.com/muelley86/zaehler/compare/v2.12.0...v2.12.1) (2026-05-27)


### Fehlerbehebungen

* **readings:** reading_at/delivery_at als UTC-ISO senden ([#60](https://github.com/muelley86/zaehler/issues/60)) ([54d66ad](https://github.com/muelley86/zaehler/commit/54d66adc8f33e40943d1a642e92cb0fcf68eb7eb))

## [2.12.0](https://github.com/muelley86/zaehler/compare/v2.11.3...v2.12.0) (2026-05-27)


### Funktionen

* **users:** Rolle aendern + Benutzer loeschen in der Admin-UI ([#56](https://github.com/muelley86/zaehler/issues/56)) ([4f8b7aa](https://github.com/muelley86/zaehler/commit/4f8b7aaa4bc35e38cbeaa22d315a39ecd0329a3d))


### Fehlerbehebungen

* **readings:** Foto-Upload 422 auf iOS Safari ([#58](https://github.com/muelley86/zaehler/issues/58)) ([0967e9f](https://github.com/muelley86/zaehler/commit/0967e9fee7b5ade76299416850b5e6a99e85063c))

## [2.11.3](https://github.com/muelley86/zaehler/compare/v2.11.2...v2.11.3) (2026-05-15)


### Fehlerbehebungen

* **security:** Timing-Attack, Future-Date, SW-Cache fuer Auth ([#54](https://github.com/muelley86/zaehler/issues/54)) ([28b879b](https://github.com/muelley86/zaehler/commit/28b879b19866792bb87c01891c4bd6ce2a1b6bc8))


### Refactoring

* **frontend:** Zentrale Admin-Verwaltung unter /admin/* ([#50](https://github.com/muelley86/zaehler/issues/50)) ([ed962bd](https://github.com/muelley86/zaehler/commit/ed962bdefde01b07ca7005cde0645c238055bcec))

## [2.11.2](https://github.com/muelley86/zaehler/compare/v2.11.1...v2.11.2) (2026-05-07)


### Performance

* **dashboard:** Atomares Card-Cutover, fixe Card-Hoehe gegen Inner-Shift ([6c831f8](https://github.com/muelley86/zaehler/commit/6c831f805e222809ac3ac6be1df0218317759bc0))
* **frontend:** [@fontsource](https://github.com/fontsource)-CSS-Imports streichen, fonts.css als alleinige Source ([bbd37c1](https://github.com/muelley86/zaehler/commit/bbd37c139b9ca31f66012e8acffc9bebc8f47188))

## [2.11.1](https://github.com/muelley86/zaehler/compare/v2.11.0...v2.11.1) (2026-05-07)


### Fehlerbehebungen

* **qr-druck:** Firefox rendert QR-Codes und loest Drucken-Button aus ([4f05184](https://github.com/muelley86/zaehler/commit/4f05184645e9518e17ff2d295094c6f9b850af60))
* **qr-druck:** Firefox-Kompatibilitaet ueber Inline-SVG-Embedding ([991d12a](https://github.com/muelley86/zaehler/commit/991d12af472127d3136c7f92b05857dea11d42cc))
* **qr-druck:** TS2322 unter noUncheckedIndexedAccess vermeiden ([29c2f1b](https://github.com/muelley86/zaehler/commit/29c2f1b33a0f1f810fe49624474502a76b625dec))
* **vite:** Font-Preload nur fuer woff2, nicht woff-Fallback ([8f4a8d5](https://github.com/muelley86/zaehler/commit/8f4a8d5acc850daf595d435f66c75bc19c7560e3))


### Performance

* **dashboard:** Skeleton statt Lade-Text fuer initialen Load ([168fda2](https://github.com/muelley86/zaehler/commit/168fda2b5345f1bc10e391ede0c0eacdd17071da))
* **frontend:** font-display: optional fuer alle Webfonts ([1fbb0e6](https://github.com/muelley86/zaehler/commit/1fbb0e6e4eb9e94161fb218a3fbe892d51552acf))
* **frontend:** Font-Preload-Plugin fuer Above-the-Fold-Weights ([05fb6fd](https://github.com/muelley86/zaehler/commit/05fb6fd17ca36712f9d1db6d114c21c39e5356fa))

## [2.11.0](https://github.com/muelley86/zaehler/compare/v2.10.0...v2.11.0) (2026-05-06)


### Funktionen

* **qr-druck:** /q/&lt;token&gt;-Shortpath + Druck-Buttons reanimiert ([0f879a4](https://github.com/muelley86/zaehler/commit/0f879a42601010ebced1fdeec1e9b7b0070de8e3))
* **qr-druck:** Avery-Etiketten ohne Beschriftung — nur QR ([4d08051](https://github.com/muelley86/zaehler/commit/4d0805101c5c365be18c3e1c36ef5fc5d0a84e97))
* **qr-druck:** Avery-Layouts + Bugfix weiße Seite beim Bulk-Druck ([b9f33fa](https://github.com/muelley86/zaehler/commit/b9f33fa887fe5a4bfa09f4c2ca58f8935d772d3c))


### Fehlerbehebungen

* **routing:** SPA-Fallback antwortet auf unbekannte /api/-Pfade mit 404 ([dba50e5](https://github.com/muelley86/zaehler/commit/dba50e5b5e324727b256ab22e04eb3a7938f23bf))

## [2.10.0](https://github.com/muelley86/zaehler/compare/v2.9.0...v2.10.0) (2026-05-06)


### Funktionen

* **backend:** Datenmodell für QR-Token-Verheiratung + can_assign-Flag ([332ca86](https://github.com/muelley86/zaehler/commit/332ca868f245098958339aeb6f5bbf368d8e56b7))
* **backend:** QR-Token-Endpoints + can_assign-Flag in User-API ([bfb30c6](https://github.com/muelley86/zaehler/commit/bfb30c6e55f543a8a0beb9956042f79625fe4499))
* **backend:** Service-Layer für QR-Tokens (Crockford-Base32, 8 Zeichen) ([49b14ab](https://github.com/muelley86/zaehler/commit/49b14ab21e1c8d808a87889c09e4883b147bdd02))
* **frontend:** Admin-Page /qr-codes mit Bulk-Create und Bulk-Druck ([4c8b957](https://github.com/muelley86/zaehler/commit/4c8b9573e5314b03fb0d4ecfb8d95124ef5adec3))
* **frontend:** QrCodeCard auf Token-Pfad umgebaut + can_assign-Switch ([cc229cd](https://github.com/muelley86/zaehler/commit/cc229cdb027a7efd5b172ffb9b3f80dfb8eedcd6))
* **frontend:** Scanner unterstützt Token-Pfad zusätzlich zu Legacy-MP ([e30436f](https://github.com/muelley86/zaehler/commit/e30436f9dc7b136a95118ffa1734287fe6836899))


### Fehlerbehebungen

* **migration:** can_assign_qr_tokens ohne batch_alter_table erzeugen ([8658f14](https://github.com/muelley86/zaehler/commit/8658f1439f0d5fd6ac51fa50904332b72c94eb27))


### Dokumentation

* QR-Token-Verheiratung und can_assign-Flag in CLAUDE.md ([2f14c47](https://github.com/muelley86/zaehler/commit/2f14c478ca67ec4e138543d7c42040525098673b))

## [2.9.0](https://github.com/muelley86/zaehler/compare/v2.8.3...v2.9.0) (2026-05-06)


### Funktionen

* **backend:** Datenmodell und Migration für Per-Recorder-MP-Zugriff ([a099796](https://github.com/muelley86/zaehler/commit/a099796a288c6385fd72aaee8bb0943775786567))
* **backend:** Read-Endpoints filtern + dump.json admin-only ([78f79fe](https://github.com/muelley86/zaehler/commit/78f79fec4369495d7ac2ac023e3e8207f74f0d63))
* **backend:** Service-Layer für MP-Zugriff (accessible_mp_ids, restrict_mp_query) ([336836a](https://github.com/muelley86/zaehler/commit/336836a9693209dc77d7643f758d3ba66364a6db))
* **backend:** Verwaltungs-Endpoints für MP-Zugriff ([8e286fc](https://github.com/muelley86/zaehler/commit/8e286fc8852f6abce89afd6cf1a342ef60f3d4af))
* **frontend:** MpAccessCard zeigt User mit MP-Zugriff (read-only) ([f4f81c6](https://github.com/muelley86/zaehler/commit/f4f81c6e0c8a33aa94027057f30b3e879a4afec7))
* **frontend:** UserAccessSheet für MP-Zugriffsverwaltung ([3964585](https://github.com/muelley86/zaehler/commit/396458545274d922cab1a400d58e11b90f6d241e))


### Dokumentation

* Per-Recorder MP-Zugriff in CLAUDE.md beschreiben ([b0cf81e](https://github.com/muelley86/zaehler/commit/b0cf81ef25195088e0bbd90c0309fd9f71737d6c))

## [2.8.3](https://github.com/muelley86/zaehler/compare/v2.8.2...v2.8.3) (2026-05-06)


### Fehlerbehebungen

* **scanner:** Permission-Spam, Scan-Navigation und Stream-Lifecycle ([68421ee](https://github.com/muelley86/zaehler/commit/68421eec8e1a2d846e904c6ade95c627b427f5ee))

## [2.8.2](https://github.com/muelley86/zaehler/compare/v2.8.1...v2.8.2) (2026-05-06)


### Fehlerbehebungen

* **test:** TS-Narrowing im QrScanSheet-Test umgehen ([ab84152](https://github.com/muelley86/zaehler/commit/ab84152bbdf408bbeeca6bedc733386fe1350592))

## [2.8.1](https://github.com/muelley86/zaehler/compare/v2.8.0...v2.8.1) (2026-05-06)


### Fehlerbehebungen

* **frontend:** pnpm-lock.yaml für html5-qrcode aktualisieren ([edd533c](https://github.com/muelley86/zaehler/commit/edd533c4278a40776c5b1b7cd33b0f9db5ba555f))

## [2.8.0](https://github.com/muelley86/zaehler/compare/v2.7.1...v2.8.0) (2026-05-06)


### Funktionen

* **backend:** QR-Code-Endpoint und Service für Messstellen ([217b625](https://github.com/muelley86/zaehler/commit/217b625c37195b27b71c9551c8f52e79f7cab239))
* **frontend:** QR-Code-Karte mit Druck auf Messstellen-Detail ([bab2113](https://github.com/muelley86/zaehler/commit/bab2113b654ce9ff82cb6c98b7bed26046723979))
* **frontend:** QR-Scan-Workflow in Erfassungsmaske ([8d5c16a](https://github.com/muelley86/zaehler/commit/8d5c16a048369946f9947b49c3c35c67945b843b))


### Fehlerbehebungen

* **format:** durchgehend deutsches Datumsformat DD.MM.YYYY ([1e19e86](https://github.com/muelley86/zaehler/commit/1e19e86ab88e7c86ff600f3ad5fbf00972c04423))


### Dokumentation

* optionalen QR-Scan-Workflow in CLAUDE.md beschreiben ([1f90fd7](https://github.com/muelley86/zaehler/commit/1f90fd7e02dcc61ead53c5f62ba1f66d8a8494be))

## [2.7.1](https://github.com/muelley86/zaehler/compare/v2.7.0...v2.7.1) (2026-05-06)


### Performance

* iOS-Layout, Eingabe-Performance, Asset-Compression & -Caching ([2d67d6e](https://github.com/muelley86/zaehler/commit/2d67d6e3bf8b64b713c95cf121ecd040ba28bbf3))
* Memo-Layer, Search-Debounce, Vendor-Chunks, Latin-Fonts, Slow-Query-Log ([797e850](https://github.com/muelley86/zaehler/commit/797e850cde010f92727b15676ad0defb006be46d))

## [2.7.0](https://github.com/muelley86/zaehler/compare/v2.6.3...v2.7.0) (2026-05-06)


### Funktionen

* **measuring-point:** Namen direkt auf der Detail-Seite umbenennen ([1ca1c45](https://github.com/muelley86/zaehler/commit/1ca1c45a30987b46943bd984a2c7d6a6a08fdf91))

## [2.6.3](https://github.com/muelley86/zaehler/compare/v2.6.2...v2.6.3) (2026-05-06)


### Fehlerbehebungen

* **audit:** UTC-Marker für Server-Zeitstempel + Lokalzeit-Anzeige ([9376786](https://github.com/muelley86/zaehler/commit/937678610d05297c6f8956e2aa65d29e3d8d9d18))

## [2.6.2](https://github.com/muelley86/zaehler/compare/v2.6.1...v2.6.2) (2026-05-05)


### Fehlerbehebungen

* **audit-1:** hohe Befunde aus AUDIT.md beheben (5/42) ([#28](https://github.com/muelley86/zaehler/issues/28)) ([65dd710](https://github.com/muelley86/zaehler/commit/65dd710846ea95ce386ed3ea21f8cad15da30f97))
* **audit-2:** mittlere Sicherheitsbefunde aus AUDIT.md beheben ([#30](https://github.com/muelley86/zaehler/issues/30)) ([df62fcf](https://github.com/muelley86/zaehler/commit/df62fcf1edc9f52b0c9d6666711794a61346601e))
* **audit-3:** Datenmodell-Befunde aus AUDIT.md beheben ([#31](https://github.com/muelley86/zaehler/issues/31)) ([d862c26](https://github.com/muelley86/zaehler/commit/d862c26814258cdea2d501b74cd21723f35f8ffb))
* **audit-4:** Performance-Befunde aus AUDIT.md beheben ([#32](https://github.com/muelley86/zaehler/issues/32)) ([e383781](https://github.com/muelley86/zaehler/commit/e38378195a596d7b9db28f52dca12424d7057a6b))
* **audit-5:** Polish-Befunde + Tests-Ausbau aus AUDIT.md ([#33](https://github.com/muelley86/zaehler/issues/33)) ([256dfe3](https://github.com/muelley86/zaehler/commit/256dfe337584e85960710fbc90228cc61194f72d))

## [2.6.1](https://github.com/muelley86/zaehler/compare/v2.6.0...v2.6.1) (2026-05-05)


### Fehlerbehebungen

* **heating:** Migration 0011 hat Uppercase-Werte nicht migriert ([#26](https://github.com/muelley86/zaehler/issues/26)) ([0ff70cb](https://github.com/muelley86/zaehler/commit/0ff70cb557e667265e4cf9291fc165d9834899a9))

## [2.6.0](https://github.com/muelley86/zaehler/compare/v2.5.1...v2.6.0) (2026-05-05)


### Funktionen

* **lxc:** CLI-Symlink + READMEs Anfänger-tauglich machen ([#24](https://github.com/muelley86/zaehler/issues/24)) ([a294608](https://github.com/muelley86/zaehler/commit/a294608bce64a6a4e1b6dfbd7326fa569b5d16a6))

## [2.5.1](https://github.com/muelley86/zaehler/compare/v2.5.0...v2.5.1) (2026-05-05)


### Dokumentation

* **lxc:** Bootstrap-Anleitung für Container vor v2.3.0 ([#22](https://github.com/muelley86/zaehler/issues/22)) ([a1a54ad](https://github.com/muelley86/zaehler/commit/a1a54adb8d2d6f9978fcbc572725beea48467f88))

## [2.5.0](https://github.com/muelley86/zaehler/compare/v2.4.0...v2.5.0) (2026-05-05)


### Funktionen

* **heating:** modulare Wärme-Messstellen mit Energieträger und freier Register-Liste ([#18](https://github.com/muelley86/zaehler/issues/18)) ([e4e1eb3](https://github.com/muelley86/zaehler/commit/e4e1eb3de2fdf8fe9f5fdb7b314a8dbd99de5bd4))
* **heating:** TypePicker-Wizard und Register-Editor für Wärme-Messstellen ([#20](https://github.com/muelley86/zaehler/issues/20)) ([2548c63](https://github.com/muelley86/zaehler/commit/2548c63023cbf7917acba74eff0323e33c208c64))
* **record:** Erfassen-Page MP-zentriert mit allen Registern gleichzeitig ([#21](https://github.com/muelley86/zaehler/issues/21)) ([9fc56d9](https://github.com/muelley86/zaehler/commit/9fc56d97e05c2467d9aca7b2bdf917c0fb86a36f))

## [2.4.0](https://github.com/muelley86/zaehler/compare/v2.3.1...v2.4.0) (2026-05-05)


### Funktionen

* **deliveries:** Zeitstempel statt nur Datum ([#16](https://github.com/muelley86/zaehler/issues/16)) ([7c4c156](https://github.com/muelley86/zaehler/commit/7c4c156dd8af29e2fe96340ef1b8c9949e9ccb8b))

## [2.3.1](https://github.com/muelley86/zaehler/compare/v2.3.0...v2.3.1) (2026-05-04)


### Fehlerbehebungen

* **csp:** Esri-Tile-Server in img-src/connect-src whitelisten ([#14](https://github.com/muelley86/zaehler/issues/14)) ([a33d224](https://github.com/muelley86/zaehler/commit/a33d224a342b90de1d684228a3953f779a158eb5))

## [2.3.0](https://github.com/muelley86/zaehler/compare/v2.2.0...v2.3.0) (2026-05-04)


### Funktionen

* **dashboard:** Wandlerfaktor in MP-Card sichtbar machen ([#10](https://github.com/muelley86/zaehler/issues/10)) ([bc40330](https://github.com/muelley86/zaehler/commit/bc40330f81e185bc8583e7ba22a3d8db0be9026f))
* **locations:** Kartendienst beim Öffnen auswählbar ([#12](https://github.com/muelley86/zaehler/issues/12)) ([8f22e83](https://github.com/muelley86/zaehler/commit/8f22e83c346fd2976e4c91e84bed58f425c60aae))
* **map:** Layer-Switcher Karte / Satellit / Hybrid ([#13](https://github.com/muelley86/zaehler/issues/13)) ([ed9eae8](https://github.com/muelley86/zaehler/commit/ed9eae85d709e7fd02e48e233b42e272eb25b0b2))

## [2.2.0](https://github.com/muelley86/zaehler/compare/v2.1.1...v2.2.0) (2026-05-04)


### Funktionen

* **measuring-points:** Wandlerfaktor für Strom-Messstellen ([04ee377](https://github.com/muelley86/zaehler/commit/04ee3779f4bb923b078aa5f92e49148112099552))
* Wandlerfaktor für Strom-Messstellen + UI-Fixes ([c75238e](https://github.com/muelley86/zaehler/commit/c75238e5f0dfba69de39855a0450a5dacd34e454))

## [2.1.1](https://github.com/muelley86/zaehler/compare/v2.1.0...v2.1.1) (2026-05-04)


### Fehlerbehebungen

* **install:** Node.js 20 statt apt-Default — behebt pnpm-Engine-Warning ([a5a50dc](https://github.com/muelley86/zaehler/commit/a5a50dcabf471f1d77c7d34e07127da267d31b14))
* **install:** Node.js 20 statt apt-Default — behebt pnpm-Engine-Warning ([ebb2807](https://github.com/muelley86/zaehler/commit/ebb2807cafb16ebc01645627c078ce0aa93b02e9))
* **ui:** Einstellungen (inkl. 2FA) auch in Desktop-Sidebar erreichbar ([a313f82](https://github.com/muelley86/zaehler/commit/a313f8220e7e005b8045ec54fbf1fe6eb7b07afc))
* **ui:** Sheet via Portal rendern — behebt 2FA-Modal "kleines graues Fenster" auf iOS ([4ef23eb](https://github.com/muelley86/zaehler/commit/4ef23eb90efe8b808684b67f4b7e96b38ced35c1))

## [2.1.0](https://github.com/muelley86/zaehler/compare/v2.0.0...v2.1.0) (2026-05-04)


### Funktionen

* **locations:** Geo-Koordinaten mit Karten-Picker und Read-Sheet ([1391b7e](https://github.com/muelley86/zaehler/commit/1391b7e6f337716c385c6de1dd095b92c2c1fa88))
* **locations:** MapPicker mit Adress-Suche (Nominatim) + kompakteres Layout ([b86feca](https://github.com/muelley86/zaehler/commit/b86fecadffa61cea066e7f4f1263e66cf20faf32))
* **lxc:** neues 'fix-database'-Kommando für DB-Recovery in einem Schritt ([808aefa](https://github.com/muelley86/zaehler/commit/808aefa81b5538c13f8d0a8ef9551679e9ba74a4))
* **readings:** Plausi-Warnung statt harter Block + selectinload + UI-Fixes ([d968e7e](https://github.com/muelley86/zaehler/commit/d968e7e83ca13ab771d64921d53549b7929806f6))


### Fehlerbehebungen

* **alembic:** DB-URL aus settings.database_url statt alembic.ini ([7b30d77](https://github.com/muelley86/zaehler/commit/7b30d77a9016291a3a741b908b6f6b18b37774fe))
* **auth:** force_password_change erzwingen + Username-Limiter-Reset + resolve_session-Härtung ([bba5504](https://github.com/muelley86/zaehler/commit/bba5504372aa3cea54c5fa36175ddd3ffff347f8))
* **cli:** create-admin verlangt alembic-Migration statt Base.metadata.create_all ([4f61c4c](https://github.com/muelley86/zaehler/commit/4f61c4c186996eabb51074dfccb569dda525114d))
* **lxc:** as_user wechselt ins $HOME, sonst scheitert pnpm self-update ([1cf708f](https://github.com/muelley86/zaehler/commit/1cf708fd9798835db5b9bf70a8c3b37e52569698))
* Suche-Form schloss Sheet, MP-Detail-API fehlte, Standort-Link in Detail ([0f97662](https://github.com/muelley86/zaehler/commit/0f976629ea1c7616a653aa567d5d9a7b0d37e61d))
* **ui:** aria-Labels auf Erfassen-CTA, aria-hidden auf dekorative Icons ([6fb4e09](https://github.com/muelley86/zaehler/commit/6fb4e09d0d4d3c384f6696447f30355caeb19bbb))
* **ui:** MapPicker-Layout — Buttons garantiert sichtbar im iPhone-Sheet ([340c836](https://github.com/muelley86/zaehler/commit/340c8360eddfeac0eabc8dbf9ba8298484adfae9))
* **ui:** Save-Bar über Tab-Bar, MapPicker passt auf iPhone-Sheet ([5f527d8](https://github.com/muelley86/zaehler/commit/5f527d80cd8464201ec352f1c82857902642a6b4))


### Refactoring

* **schemas:** Location.name strip + tank_capacity nur bei type=oil ([d73a479](https://github.com/muelley86/zaehler/commit/d73a479362c69db723af8dd38ff16a4cc48aa5cf))

## [2.0.0](https://github.com/muelley86/zaehler/compare/v1.0.0...v2.0.0) (2026-05-03)


### ⚠ BREAKING CHANGES

* **install:** Bestehende Installs mit METERS_BIND_HOST=127.0.0.1 laufen unverändert (configure-network ist opt-in). Wer das aktuelle Wizard-Verhalten "Proxy automatisch konfigurieren" wollte, ruft jetzt nach 'install' einmal 'configure-network' auf.

### Funktionen

* **install:** Reverse-Proxy-Domain optional im Wizard, IP-Zugriff garantiert ([db36842](https://github.com/muelley86/zaehler/commit/db3684219493ebc75a6c4ce6e4ec641cf311ad73))


### Fehlerbehebungen

* **config:** METERS_ALLOWED_ORIGINS akzeptiert comma-separierte Strings ([ab26bbb](https://github.com/muelley86/zaehler/commit/ab26bbb8a2a2a876eebcc2e8403635fde8a1782f))
* **frontend:** Auth-Hook in eigene Datei + flächige prettier-Formatierung ([de06ef2](https://github.com/muelley86/zaehler/commit/de06ef2dd9789801d9f928e1717e5cdbe4c61f97))
* **install:** UTF-8 erzwingen vor Locale-Setup ([4af2f60](https://github.com/muelley86/zaehler/commit/4af2f607ea47ec8dd030706526ab91db5da70035))
* **install:** Wizard immer LAN-default + neues 'configure-network'-Kommando ([e34d8a7](https://github.com/muelley86/zaehler/commit/e34d8a79e852546ab37714e8c209ab994bfdfaa0))
* **install:** Wizard mit drei Topologien + Repo-URL-Default + NGINX/NPM-Doku ([e8dad47](https://github.com/muelley86/zaehler/commit/e8dad47e3818eb130ba7edc108810d4ac43a8ec9))


### Dokumentation

* Backup-Dokumentation in beiden README-Dateien ausgebaut ([b28c0d5](https://github.com/muelley86/zaehler/commit/b28c0d58ae4294489b3a4f8c7f82235dba7599c5))
* MFA-Querverweise — Wizard-Hinweis, Login-Trouble, Recovery, Backup-Schutz ([91e3fad](https://github.com/muelley86/zaehler/commit/91e3fadfe7ecb0ef890ee7266d63f3ba888c3c69))

## [1.0.0] – 2026-05-03

### Funktionen

- Mehrere Messstellen-Typen (Strom mit HT/NT/bidirektional, Gas, Wasser,
  Ölheizung mit Tank-Fixpunkten, Lieferungen und Bestandskorrektur).
- Mehrere Erfassungen pro Tag, Plausibilitätsprüfung mit Warnung bei
  Rückgang kumulativer Zähler.
- Standorte zentral verwaltbar, Benutzerverwaltung mit `admin`/`recorder`-
  Rollen und erzwungenem Passwortwechsel beim ersten Login.
- Audit-Log über Logins, Änderungen, Zählerwechsel, 2FA-Events,
  Backup-Code-Verwendung.
- Dashboard mit Filtern nach Standort/Zählerart/Messstelle/Zeitraum,
  Verbrauchs- und Stand-Diagrammen, aggregierter Verbrauchs-Übersicht.
- CSV-Export auf Dashboard- und Erfassungs-Seite.
- Liquid-Glass-UI in OKLCH-Farben mit warmem Orange-Akzent;
  Light/Dark-Modus erst- und gleichrangig (System-Setting + manueller
  Toggle), JetBrains Mono mit `tabular-nums` für alle Zahlen,
  responsive (Mobile-Bottom-Tab-Bar / Desktop-Sidebar).
- Zwei-Faktor-Authentisierung pro User (TOTP nach RFC 6238) mit
  10 single-use Backup-Codes; QR-Setup, Self-Service-Aktivierung +
  Deaktivierung in der Mehr-Page.
- Self-hosted Fonts (Inter Tight + JetBrains Mono via @fontsource);
  keine externen CDN-Abhängigkeiten.
- LXC-Bootstrap mit whiptail-Wizard im Stil der Proxmox-Helper-Scripts;
  fragt HTTPS-Reverse-Proxy ab und konfiguriert dann automatisch
  `cookie_secure`, `trust_proxy`, `allowed_origins`, HSTS.

### Sicherheit

- Server-seitige Sessions (HMAC-SHA256-gehasht in der DB), bcrypt-12
  für Passwörter.
- Login-Lockout zweistufig: 5 Fehlversuche/min/IP → 15 min, 10
  Fehlversuche/10 min/Username → 30 min (schützt gegen IP-Hopping).
- CSP, X-Content-Type-Options, Referrer-Policy, X-Frame-Options,
  Permissions-Policy auf jeder Antwort; HSTS bei aktivem
  `cookie_secure`.
- Origin-Check-Middleware auf allen mutating Requests
  (POST/PATCH/PUT/DELETE) — Defense-in-Depth zu `SameSite=strict`.
- `X-Forwarded-For` wird nur mit explizitem `METERS_TRUST_PROXY=True`
  ausgewertet.
- systemd-Hardening mit `MemoryDenyWriteExecute`,
  `SystemCallFilter=@system-service`, `PrivateUsers`,
  `RestrictNamespaces/Realtime/SUIDSGID`, leerem
  `CapabilityBoundingSet`.
- Backup-Verzeichnis unter `0700`; `data/`-Verzeichnis unter `0750`.

### Tooling

- `zaehler.sh` als zentrales Verwaltungsskript mit Subkommandos
  `install`, `upgrade-system/-tools/-app/-all`, `backup`, `restore`,
  `rollback`, `reset-password`, `audit`, `status`, `help`.
- Tägliches automatisches Backup via systemd-Timer (Default 03:30,
  Wizard-konfigurierbar); Retention 30 jüngste Snapshots.

[1.0.0]: https://github.com/muelley86/zaehler/releases/tag/v1.0.0
