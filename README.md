# No Limits Rally

Pieni 3D-rallipeli: valitse rata ja auto valikosta ja aja pätkä
mäkien ja metsien keskellä mahdollisimman nopeasti.

## Käynnistys

Tarvitset Node.js:n. Asenna riippuvuudet kerran projektikansiossa:

```
npm install
```

Kehitys (lähdekoodi suoraan selaimeen, kirjastot CDN:stä):

```
npm run dev
```

Avaa sitten selaimessa http://localhost:3000.

## Rakennus palvelimelle (dist)

```
npm run build     kertarakennus
npm run watch     rakentaa, käynnistää kehityspalvelimen ja rakentaa uudelleen aina
                  kun tiedosto muuttuu (sama kuin start-js.bat); karttaeditori /editor
npm run preview   kokeile valmista dist-kansiota osoitteessa http://localhost:3000
```

`build.mjs` ajaa esbuildin, joka lähtee `js/main.js`:stä ja seuraa import-lauseita.
Kaikki pelin tiedostot sekä Three.js ja Rapier (node_modules-kansiosta) päätyvät
yhteen minifioituun tiedostoon. Tulos:

- `dist/index.html` (ilman importmapia)
- `dist/style.css`
- `dist/images/` (latausruudun kuvat ja ikonit, kopioidaan `images/`-kansiosta)
- `dist/manifest.webmanifest` (kotivalikkoon lisäys puhelimella)
- `dist/tracks/*.height.bin` (ratojen maastot, peli lataa valitun radan maaston)
- `dist/main.min.js` ja `main.min.js.map` (lähdekartta selaimen debuggausta varten,
  palvelimelle ei ole pakko viedä)

Seurantatilassa peli aukeaa osoitteesta http://localhost:3000 (tai seuraavasta
vapaasta portista, jos 3000 on jo käytössä) ja sivu päivittyy itsestään, kun
js-koodi muuttuu. css- ja html-muutosten jälkeen päivitä sivu itse.

Palvelimelle kopioidaan dist-kansion sisältö. Kirjastojen versiot ovat
`package.json`:ssa; jos vaihdat versiota, vaihda se myös `index.html`:n importmapiin.

## Ohjaus

Pelin tekstit ovat englanniksi. Ohjeet näkyvät myös päävalikon alareunassa.

| Näppäin | Toiminto |
|---|---|
| W / ↑ | Kaasu |
| S / ↓ | Jarru, pysähtyneenä peruutus |
| A / D tai ← / → | Ohjaus (ilmassa: auton kääntö) |
| Välilyönti | Käsijarru |
| R | Nosta auto pystyyn |
| T | Takaisin tielle (lähimpään kohtaan) |
| M | Kartta (näyttää reitin ja reittipisteiden numerot) |
| Enter | Uusi yritys (auto lähtöviivalle, ajanotto nollaan) |
| Esc | Taukovalikko (ajo pysähtyy, Esc uudelleen jatkaa) |
| V | Äänet päälle/pois (myös valikon Sound-napista; valinta muistetaan) |

### Äänet

Kaikki äänet syntetisoidaan Web Audio API:lla (`js/audio.js`), äänitiedostoja ei ole.
Selain sallii äänet vasta ensimmäisen painalluksen tai kosketuksen jälkeen, ja valikossa
on hiljaista.

- **Moottori:** näennäinen vaihteisto laskee kierrokset nopeudesta (vaihtaa ylös ja alas,
  rajoitin, kierrokset karkaavat ilmassa ja lähdössä). Ääni on sylinterien sytytystahdin
  mukainen aaltomuoto, särö ja kuorman mukaan aukeava suodatin. Jokaisella autolla on oma
  profiili `cars.js`:n kohdassa `sound` (`idle`, `redline`, `tone` = kirkkaus, `rough` =
  epätasaisuus, `turbo` = vihellys ja puhallus, `pops` = pamahdukset kaasua nostettaessa).
- **Alusta:** soran rapina vauhdin mukaan, sivuluisu ja käsijarru, maaston kahina, hiekan
  suhina (Egypti ja Bahama) ja vauhdin tuuli. Ilmassa rengasäänet hiljenevät, ja
  alastulosta kuuluu tömähdys.
- **Valikkomusiikki** (`js/music.js`): oma retrokappale (chiptune/synthwave, a-molli,
  150 BPM, 32 tahtia): intro, melodiaosa, nouseva väliosa ja melodia uudelleen. Soittimina
  pumppaava oktaavibasso, pulssiaaltoarpeggio, sahalaitamatto, kaikuva melodia ja rummut.
  Soi valikossa ja ajon aikana (voimakkuus valikossa `MENU_VOLUME` ja ajossa `DRIVE_MUSIC` audio.js:ssä), hiljenee
  radan latauksen ajaksi. Valikon Music-nappi sammuttaa
  pelkän musiikin, Sound-nappi (V) kaikki äänet. Melodiat ja soinnut ovat tiedoston alussa
  (`SONG`, `MELODY_B`, `MELODY_C`), tempo `BPM` ja voimakkuus `VOLUME`.
- **Törmäykset:** Rapier ilmoittaa auton iskuista (kynnys `IMPACT_THRESHOLD` tiedostossa
  `car.js`). Materiaali päätellään törmäysmuodosta: puut ja tolpat (sylinterit) = puu,
  kivet ja pyramidit (kuperat muodot) = kivi, rakennukset (laatikot) = rakennus,
  lähtö- ja maaliportti = metalli, maasto = korin osuma maahan. Mereen ajaminen roiskahtaa.

### Puhelin ja tabletti

Kosketusohjaimet (`js/touchControls.js`) tulevat näkyviin ensimmäisestä kosketuksesta,
pelkillä kosketuslaitteilla heti. Ne kirjoittavat samaan ohjaustilaan kuin näppäimistö.

- **Vasen alakulma:** ohjaus. Oletuksena vasen/oikea-napit, jotka toimivat kuten
  A/D-näppäimet (sormen voi liu'uttaa napilta toiselle). Tiedoston alussa
  `STEER_MODE = 'slider'` vaihtaa tilalle liukuohjauksen: peukalon vaakasiirtymä
  kosketuskohdasta on analoginen ohjauskulma (säädöt `DEAD_ZONE`, `FULL_LOCK`, `STEER_CURVE`).
- **Oikea alakulma:** kaasu, jarru/peruutus ja käsijarru. Sormen voi liu'uttaa polkimelta
  toiselle, ja käsijarrua voi painaa toisella sormella samaan aikaan.
- **Yläreuna:** Reset (R), Road (T), Map (M), Retry (Enter) ja Menu (taukovalikko).
- **Valikko:** napauta etappia tai autoa, ja napauta valittua uudelleen jatkaaksesi.
  Matalalla näytöllä valikko tiivistyy.
- Pystyasennossa puhelin pyytää kääntämään laitteen vaakatasoon.
- Androidilla peli siirtyy koko näytölle ensimmäisestä kosketuksesta. Kotivalikkoon
  lisättynä (`manifest.webmanifest`, ikonit `images/icon-*.png`) peli aukeaa ilman
  selaimen palkkeja myös iPhonella.

Puhelimella testaaminen: `npm run watch` tulostaa myös koneen lähiverkko-osoitteen
(esim. `http://192.168.1.20:3000`), jonka voi avata samassa wifissä olevalla puhelimella.
Windowsin palomuuri voi kysyä lupaa Node.js:lle ensimmäisellä kerralla.

## Valikko, radat ja autot

Valikko on kaksiosainen: ensin valitaan auto (←/→) ja sitten etappi. Etappivaiheessa maa
valitaan välilehdeltä (Q/E, Tab tai ↑/↓), ja sen alla ovat maan etapit (←/→). Enter siirtyy
seuraavaan vaiheeseen ja etappivaiheessa käynnistää ajon. Esc palaa etappivalinnasta
autovalintaan. Pelin alussa valikko aukeaa autovalintaan, ajosta palattaessa suoraan
etappivalintaan (auto pysyy valittuna). Autokortissa näkyy ominaisuuspalkit ja
monellako etapilla autolla on aika; etappivaiheessa yläreunassa valittu auto, välilehdellä
monellako maan etapilla valitulla autolla on aika ja etappikortissa reittikartta, pituus,
alusta ja paras aika valitulla autolla.

Ajon aikana Esc avaa taukovalikon (`js/pauseMenu.js`): Resume, Restart ja Main Menu.
↑/↓ valitsee, Enter vahvistaa ja Esc jatkaa ajoa. Tauon aikana fysiikka ja ajanotto seisovat.

Maaliin tulon jälkeen ohjaimet poistuvat käytöstä ja auto jarruttaa pysähdyksiin
(`FINISHED` session.js:ssä). Hetken päästä (`RESULTS_DELAY` main.js:ssä) aukeaa
tulosikkuna: etappi, auto, aika ja ennätys (uusi ennätys tai ero parhaaseen) sekä
valinnat Retry ja Main Menu (Esc = Main Menu).

Mittaristo (`js/gauges.js`) on ajon aikana vasemmassa alakulmassa (kosketuslaitteilla
pienempänä vasemmassa yläkulmassa): nopeusmittari ja kierroslukumittari. Nopeusmittarin
asteikko mitoitetaan auton huippunopeudesta (`SPEED_HEADROOM`), kierroslukumittarin
punainen alue alkaa auton ääniprofiilin `redline`-kierroksista. Kierrosluku ja vaihde
tulevat moottoriäänen näennäisestä vaihteistosta (audio.js), joten mittari ja ääni
kulkevat samassa tahdissa (kierrosluku lasketaan myös äänet mykistettynä).

Latausruutuna on `images/loading-screen.webp`, ja Italian etapeilla
`loading-screen2.webp` (muilla mailla kuvat vuorottelevat). Latausruudun vinkit
ovat `js/main.js`:n `TIPS`-listassa.

**Finland** (teema `forest`)
1. **Harju** (2,0 km): mäkinen metsäpätkä isoine nousuineen; noin 520 m kohdalla
   pihapiiri (kaksi vanhaa puutaloa, koivut ja maitolaituri tien vieressä)
2. **Päijälä** (1,8 km): tiheä metsä, lyhyet jyrkät mäet, tiukat mutkat ja hakkuuaukeat
3. **Ouninpohja** (3,8 km): pisin pätkä; metsää, nopeita suoria, tiukkoja mutkia
   ja peltoaukeita punaisine taloineen ja paaleineen. Maasto on muita suurempi
   (960 m, korkeuskartan koko), joten rata on muita raskaampi piirtää

**Italy** (teema `tuscany`)
1. **Torrevecchia** (1,7 km): pitkä nousu kukkuloiden halki, viinitarhat, maatalot ja
   vanha torni maalissa
2. **Tricarico** (1,8 km): kapea vuoristotie harjanteen yli ja alas läntistä rinnettä,
   viinitarhat rinteillä
3. **Durazzano** (1,6 km): kukkulakylä, jonka läpi kulkee kapea mutkainen
   mukulakivikuja ja kellotorni, sitten itäisten viinitarhojen halki

**Egypt** (teema `desert`)
1. **Bawiti** (1,6 km): dyynit, kaktukset ja kolme keidasta; lähtö etelästä
2. **Giza** (1,6 km): jyrkät rinteet ja isot dyynit, lopuksi pitkä lenkki
   Gizan pyramidien ohi
3. **Ghamrin** (1,6 km): Niilin suiston pellot, kanavat, taatelipalmut ja
   egyptiläiset talot, välillä hiekkadyyneillä

**USA** (teema `arizona`: punaruskea hiekka, kerroksittaiset kalliot, pensaat,
paljon kiviä ja kalliomuodostelmia)
1. **Flagstaff** (1,7 km): mäntymetsän mutkat ja mäet, kaksi amerikkalaista
   omakotitaloa, sitten karumpaan aavikkomaastoon
2. **Bull Mountain** (1,6 km): karua kivistä vuoristoa, jyrkkiä nousuja ja laskuja,
   puusilta kanjonin yli
3. **Beaver Valley** (1,7 km): alkuosa kanjonin pohjaa vanhan rautatiesillan ali,
   puolivälissä nousu kanjonista ja loppu tiheää mäntymetsää

**Bahamas** (teema `tropical`: saaret, hiekkarannat, palmut ja turkoosi meri)
1. **Long Cay** (1,7 km): pitkä kapea saari, tie kulkee saaren päästä päähän ja
   takaisin rantojen ja keskiosan mutkissa, olkikattoisia majoja
2. **Bullet Hill** (1,6 km): rannalta saaren keskellä olevan vuoren huipulle (53 m)
   ja alas toiselle rannalle, rinteillä kalkkikivimuodostelmia
3. **Treasure Cay** (1,6 km): viidakkoa, rantahietikkoa ja mäkiä, tie kulkee
   bahamalaisen kylän läpi

**Scotland** (teema `highlands`: aurinkoinen sininen pilvetön taivas, loivat nummet, kanerva,
ruohotupsut, vaivaiskoivut, paljon kiviä ja kivikasoja, osittain sortuneet kiviaidat,
lammastarhat, tien varren koivut ja yksittäiset mökit (crofts), lampaita laitumilla)
1. **Loch Ness** (1,7 km): tie kiemurtelee nummilla pitkän kapean järven rannalla,
   niemellä linnan rauniot (tornilinna, muurit ja portin tornit), rannalla kivimökkejä.
   Rannoilla tiheä metsä (isot koivut, kotimännyt, vaivaiskoivut), puulaitureita
   soutuveneineen, ja järvessä ui Nessie
2. **Fort William** (1,6 km): kapea sola korkeiden kukkuloiden välissä, lopussa tie
   nousee solasta ylängölle, jossa kasvillisuus harvenee ja kalliota on enemmän.
   Solan yli kulkee kaarisilta, jolla seisoo höyryjuna (Glenfinnanin tapaan); rinteillä
   kotimäntyjä, ylämaankarjaa ja punahirviä, ylängöllä pieni autiotupa
3. **Skelwick** (1,6 km): puuton, tuulinen pohjoisrannikko, kalliopintaa ja kivikkoa,
   puolivälissä pieni kylä kivi- ja puutaloineen (turvepinot, punainen puhelinkoppi),
   niemen kärjessä majakka, kukkulalla pystykivikehä ja rannalla kalastusveneitä

Jos auton ajaa syvään veteen (meri tai Loch Nessin järvi), se hyytyy: ajanotto
pysähtyy ja vain Enter (uusi yritys) auttaa. Matalassa rantavedessä voi ajaa, ja renkaista roiskuu vettä.

Radat on lueteltu tiedostossa `js/tracks.js` (teema, maisema, tunnelma, vesi) ja autot
tiedostossa `js/cars.js` (vetotapa, teho, pito, massa ja ulkonäkö). Jokaisella autolla
on oma täydellinen ajosäätö `config`-kohdassa.

Autot: FWD Hatchback, Retro RWD ja WRC AWD.

Teemat (`js/themes.js`) määräävät tunnelman (`atmosphere`), maaston värit, tien
pinnan, pölyn värit, tienvarren pikkuyksityiskohdat (`roadside`) ja maisemaelementit.

## Sivuluisun apu

Rapierin raycast-ajoneuvon rengasmalli on lähes kaksitilainen: rengas pitää täysin, kunnes
raja ylittyy, ja kun luisu hidastuu, pito palaa kerralla (nykäys). Sivukitka myös syö
luisussa nopeutta. `js/car.js` (`SLIDE_DEFAULTS`) pehmentää tätä:

1. **Pehmeä pito**: sivukitkan jäykkyys riippuu renkaan luistokulmasta (täysi pito
   `slipStart`-kulmaan asti, `slideGrip` kulmasta `slipFull` alkaen) ja palautuu luisun
   jälkeen sulavasti (`gripRecovery`).
2. **Nopeuden suuntaus**: luisussa nopeusvektori kääntyy kohti keulaa (`slideAlign`
   rad/s, kaasulla enemmän `slideAlignThrottle`) lähes nopeutta menettämättä
   (`slideSpeedKeep`), joten luisusta ajetaan ulos eikä auto pysähdy.
3. **Pyörähdyssuoja**: jos auto kiertyy nopeammin kuin ohjaus ja vauhti selittävät
   (polkupyörämalli, rajattuna renkaiden pitoon) yli `yawTolerance`-varan, ylimenevää
   kiertymistä vaimennetaan (`yawDamping`). Suoja vain hillitsee kiertymistä, ei koskaan
   lisää sitä. Takarenkaiden pito heikkenee luisussa vähemmän (`slideGripRear`), koska
   takapään pidon menetys ruokkii pyörähdystä.

Arvoja voi muuttaa autokohtaisesti: `config.slide = { slideGrip: 0.6, … }` cars.js:ssä.
Kehittäjän paneelissa (E) **Slide assist** (8) kytkee avun pois ja **Spin guard** (9)
pelkän pyörähdyssuojan vertailua varten, ja
paneeli näyttää luistokulman ja renkaiden sivupidon.

## Tunnelma ja grafiikka

Kaikki on proseduraalista (ei kuvia eikä ladattavia malleja).

- **Tunnelma-asetukset** (`js/atmosphere.js`, `ATMOSPHERES`): yksi selkeä asetusolio
  per tunnelma, ja teema valitsee omansa (`atmosphere: 'finnishEvening'` themes.js:ssä):
  - `finnishEvening` (Suomi): kesäilta, matala lämmin aurinko, vaaleanpunertava horisontti
  - `tuscanGoldenHour` (Italia): golden hour, kultainen valo ja lämmin utu
  - `desertHaze` (Egypti): kuuma iltapäivä, vaalea pölyinen utu
  - `arizonaAfternoon` (Arizona): myöhäinen iltapäivä, syvänsininen taivas ja kumpupilvet
  - `bahamasNoon` (Bahama): kirkas keskipäivä, korkea aurinko, lähes pilvetöntä
  - `highlandSunny` (Skotlanti): kirkas kesäpäivä, sininen pilvetön taivas ja raikas valo

  Jokaisessa: aurinko (väri, voimakkuus, korkeus ja suunta → varjojen pituus),
  täyttövalo (`HemisphereLight`: taivas- ja maaväri), taivaan liukuväri (lakipiste →
  horisontti), auringon hehku, pilvet (peittävyys, pehmeys, värit, tuuli), utu
  (näkyvyys metreinä), ACES-valotus, bloom, vinjetti ja värisävy. Rata voi muuttaa
  yksittäisiä arvoja: `env.atmosphere = { sun: { elevation: 10 } }` tracks.js:ssä
  (vanhat `env.sky` = horisontin väri ja `env.fog` = näkyvyys toimivat edelleen).
- **Taivas**: iso taivaskupu (`SphereGeometry`, `BackSide`) omalla shaderilla:
  liukuväri, auringon kiekko ja hehku sekä fBm-kohinasta lasketut, hitaasti liikkuvat
  pilvet.
- **Utu**: `FogExp2`, jonka väri on täsmälleen taivaan horisonttiväri. Three.js:n
  sumupalaa on laajennettu niin, että utu saa auringon suunnassa saman hehkun kuin
  taivas, joten kaukaiset vuoret sulautuvat taivaaseen saumatta (`applyFogGlow`).
- **Jälkikäsittely** (`js/postfx.js`): MSAA-puskuri → `UnrealBloomPass` (korkea kynnys:
  vain aurinko ja takavalot hehkuvat) → värisävy ja vinjetti → ACES-sävytys
  (`OutputPass`). Osoitteella `?fx=0` jälkikäsittely on pois (vertailuun tai heikoille
  laitteille). Puhelimilla bloom lasketaan pienemmällä tarkkuudella.
- **Tienvarsi** (`js/roadside.js`): ruohotupsut, saniaiset, kanerva, kuiva heinä,
  pensaat ja pikkukivet ojanpenkoilla, `InstancedMesh`-joukkoina (muutama kolmio per
  kappale). Tyypit, määrät ja värit teemoittain (`roadside` themes.js:ssä).
- **Pöly** (`js/dust.js`): pienempi alkukoko, laajenee nopeasti ja haalistuu
  pehmeästi (oma läpinäkyvyys per hiukkanen); värit tienpinnan mukaan teemoittain.
- **Kamera** (`js/camera.js`, `CAMERA_FX`): näkökenttä levenee vauhdissa (+11°
  huippunopeudessa) ja soralla kamera tärisee hienovaraisesti (maastossa enemmän).
  `speedLag` säätää, kuinka paljon kamera jää vauhdissa jälkeen (0 = ei lainkaan,
  1 = noin nopeus / `follow` metriä), `follow` kameran jäykkyyttä. Etäisyys, korkeus
  ja katsekorkeus ovat autokohtaisia (`camera` cars.js:ssä).
  Alamäessä kamera nousee hieman (`downhillLift`, 0 = pois … 1 = täysi rinteen
  korkeusero, enintään `downhillMax` metriä).

## Grafiikan oletusasetukset

`js/settings.js` (`GRAPHICS`): jälkikäsittely pois, varjot pois, tarkkuus 1×,
piirtoetäisyys 200 m ja udun näkyvyys 220 m kaikilla radoilla (hyvä suorituskyky).
Kun `drawDistance` tai `fogVisibility` on `null`, käytetään tunnelman omia arvoja
(atmosphere.js). Jälkikäsittelyn saa päälle osoitteella `?fx=1`.

## Suorituskykymittarit (kehitykseen)

**E** avaa ja sulkee mittarit oikeaan yläkulmaan (`js/perfHud.js`). Puhelimella ne saa
näkyviin osoitteella `?perf` (esim. `http://192.168.1.10:3000/?perf`).

- FPS, ruutuaika (keskiarvo ja pahin) ja ruutuaikakäyrä (vihreä < 17,5 ms, keltainen
  < 33 ms, punainen hitaampi; viivat 60 ja 30 fps kohdalla)
- CPU-aika osittain: päivitys (efektit, kamera, HUD), fysiikka (ja askelten määrä
  ruudussa) sekä piirron valmistelu
- GPU-aika, jos selain tukee ajastinkyselyitä (Chrome työpöydällä)
- Piirtokutsut ja kolmiot: näkymä, varjokartta ja kaikki yhteensä (myös jälkikäsittely)
- Muisti: geometriat, tekstuurit, shaderit ja JS-keko (Chrome)
- Pölyhiukkaset, fysiikan kappaleet ja törmäysmuodot, tarkkuus ja pikselisuhde

Paneelin alaosan valintaruuduilla (tai numeronäppäimillä mittarien ollessa auki) voi
kokeilla, mikä maksaa: **1** jälkikäsittely, **2** bloom, **3** varjot, **4** tarkkuus
(pikselisuhde 0,5 → 2), **5** kaikki puut, **6** törmäysmuodot maiseman päällä ja
**7** vain törmäysmuodot. Valinnat säilyvät radan vaihtuessa.

Liukusäätimillä voi kokeilla piirtoetäisyyttä (kameran kaukotaso) ja udun
näkyvyyttä lennossa; paneeli näyttää, kuinka peittävää utu on piirtoalueen
takareunassa (≥ 98 % piilottaa reunan). Pysyvästi nämä säädetään tunnelma-asetuksista:
`fog.visibility` atmosphere.js:ssä (piirtoetäisyys on 1,25 × näkyvyys) tai radalle
`env.fog` / `env.atmosphere` tracks.js:ssä.
Pilvet eivät oletuksena kuulsaa kaukaisten vuorten läpi, vaan rajautuvat vuoren reunaan.
Jos haluat ne läpi (vanha tyyli), lisää teeman asetuksiin `fog: { visibility: 430, cloudsThrough: true }`.

Puut (**5**) poistetaan radalta kokonaan: grafiikka (InstanceBatch, jolla on
`tag: 'tree'`) ja runkojen törmäyssylinterit puiden kohdalta. Takaisin ne tulevat,
kun täppä laitetaan päälle ja ajo käynnistetään valikosta (rata rakennetaan alusta).

Törmäysmuodot (`js/colliderView.js`) piirretään Rapierin `debugRender`-viivoista:
staattiset (vihreä: maaston kolmioverkko, puut, kivet, rakennukset) rakennetaan
kerran, auton muodot (oranssi) ja renkaiden säteet (punainen) joka ruudussa.

## Suorituskyky

- Maasto on jaettu 32 m paloihin, joiden tarkkuus riippuu etäisyydestä tiehen
  (`LOD_LEVELS` heightmap.js:ssä): tien lähellä 1,6 m ruudut, kauempana 3,2 m ja
  6,4 m. Saumat liitetään toisiinsa, joten rakoja ei synny, ja auto ajaa samalla
  pinnalla kuin näkyy.
- Maasto piirretään 64 m paloina ja puut, kivet ja muut toistuvat kappaleet 160 m
  ruutuina (tienvarren ruohot 240 m), joten näkymän ulkopuolisia paloja ei piirretä.
- Monesta palasta kootut staattiset kappaleet (talot, aidat, portit, sillat) ja auton
  kori yhdistetään radan rakennuksen lopuksi materiaaleittain yhdeksi geometriaksi
  160 m ruuduittain (`js/staticBatch.js`). Tämä puolitti piirtokutsut.
- Jälkikäsittelyssä on vain kaksi koko ruudun vaihetta: bloom ja lopputulos (värisävy,
  vinjetti ja ACES samassa shaderissa).
- Maasto ei heitä varjoja (vain autot, puut ja rakennukset), näkymä päättyy sumun
  loppuun ja tarkkuus on enintään 1,5 × näytön pikseleistä (`main.js`).

## Sillat ja kanjonit

- Tien voi viedä sillalla kanjonin yli: reittitiedostoon `bridges: [{ from, to }]`
  (metreinä tien alusta). Sillan kohdalla tie on suora kansi, maastoa ei täytetä sen
  alta ja teema rakentaa puusillan pukkitukineen (Bull Mountain).
- Kanjonit, kallioterassit, saaret, järvet ja vuoret ovat osa radan korkeuskarttaa
  (katso "Maasto (korkeuskartta)"). Vesi on vedenpinta `env.sea`-asetuksella
  (`js/tracks.js`: taso, värit ja nimi, joka näkyy viestissä "stalled in the loch") tai
  teeman `sea`-asetuksella; vettä on siellä, missä maasto on vedenpinnan alapuolella.

## Ajanotto

Ajanotto käynnistyy, kun auto ylittää lähtöviivan, ja pysähtyy maaliviivalla.
Paras aika tallentuu selaimeen rata- ja autokohtaisesti: jos reittiä
muutetaan, ennätys alkaa alusta. Mutkia ei voi oikaista maaston kautta, sillä eteneminen
lasketaan vain, kun auto pysyy tien lähellä (`NEAR_ROAD` 6 m) eikä hyppää kerralla
yli `MAX_SKIP` (25 m) eteenpäin (`js/stage.js`). Jos auto oikaisee, ruudun yläreunassa
vilkkuu "Missed the route!" ja matka takaisin, kunnes auto palaa kohtaan, josta reitti
jäi kesken (`MISSED_DELAY` = viive ennen varoitusta).

## Tien reitin muokkaus

Ratojen reitit ovat JSON-tiedostoissa `tracks/<ID>.json`, esim. `tracks/FIN1.json`
(ID = maatunnus + radan numero, katso tiedostolista alla). Peli lukee ne import-lauseella
(`js/tracks.js`), joten `npm run build` niputtaa ne pelin mukaan. Maaston muoto on
korkeuskartassa `tracks/<ID>.height.bin`, maisema, tunnelma ja vesi `js/tracks.js`:ssä.

| Mitä | Missä |
|---|---|
| Maaston muoto | `tracks/<ID>.height.bin` |
| Tien reitti ja tien asetukset | `tracks/<ID>.json` |
| Maisema, tunnelma, vesi, värit | `js/tracks.js` |

```
{
  "id": "FIN1",              tiedoston nimi ilman .json-päätettä
  "name": "Harju",           radan nimi (pelaaja näkee nimen tracks.js:stä)
  "about": "…",              vapaa kuvaus (valinnainen)
  "closed": false,           false = pätkä alusta loppuun, true = lenkki
  "startAt": 15,             lähtöviiva (m tien alusta)
  "finishAt": -50,           maaliviiva (m tien lopusta, negatiivinen: jarrutustilaa)
  "width": 6,                tien leveys (m)
  "shoulder": 1.5,           tasainen piennar tien molemmin puolin (m)
  "blend": 7,                luiskan leveys, jolla tie liittyy maastoon (m)
  "smoothing": 3,            pituuskaltevuuden tasoitus (m): suurempi = tasaisempi tie
  "maxGrade": 0.35,          suurin nousu tai lasku (0.35 = 35 %)
  "spacing": 1,              näytteiden väli käyrällä (m)
  "points": [[x, z], …],     reittipisteet metreinä
  "notes": { "0": "…" }      pisteiden muistiinpanot (pisteen numero: teksti)
}
```

Tie kulkee pehmeänä käyränä pisteiden kautta ensimmäisestä viimeiseen. Maasto muotoutuu
tien mukaan automaattisesti (leikkaukset ja penkereet), ja puut väistävät tietä.

- +x on itään (oikealle kartalla), +z etelään (alas kartalla). Alue on yleensä
  -320…320 m, mutta reunavuoret alkavat noin ±256 m kohdalla, joten pidä pisteet
  välillä ±240 (isommilla alueilla, kuten FIN3, laajemmin).
- Pidä tien eri osuudet vähintään ~30 m päässä toisistaan, muuten niiden luiskat
  sotkeutuvat keskenään.
- Tiukat mutkat syntyvät, kun kolme peräkkäistä pistettä muodostaa terävän kulman.
  Liian terävä kulma tekee mutkasta mahdottoman.
- Paina pelissä **M** nähdäksesi kartan, jossa pisteiden numerot näkyvät.
- Reitin muuttaminen aloittaa radan ennätykset alusta (ennätys on sidottu reitin muotoon).

### Karttaeditori

`npm run watch` ja selaimella **http://localhost:3000/editor** (vain kehityspalvelimella;
`npm run build` ei tee editoria distiin). Editori näyttää radan maaston ja tien samalla
koodilla kuin peli ja tallentaa reitin tiedostoon `tracks/<ID>.json` ja maaston
tiedostoon `tracks/<ID>.height.bin` (vain muuttuneet).

Työkalut (näppäimet 1–5): **Road** (reitin muokkaus) sekä maaston siveltimet **Raise**
(nosta), **Lower** (laske), **Smooth** (tasoita) ja **Flatten** (tasaa vedon
aloituskohdan korkeuteen). Siveltimellä vasen nappi maalaa niin kauan kuin sitä pitää
pohjassa; säde (Q pienentää, W kasvattaa) ja voimakkuus ovat paneelissa. Maalatessa näkyy muutos heti,
ja kun vedon päästää irti, tie ja maasto muotoillaan uudelleen (tie kulkee nostetun tai
lasketun maaston mukana). Jokainen veto kumoutuu erikseen (Ctrl+Z).

| Toiminto | Ohje |
|---|---|
| Siirrä pistettä | raahaa numeroitua pistettä |
| Lisää piste tielle | tuplaklikkaa tietä (piste lisätään siihen kohtaan) |
| Jatka tietä | Shift + klikkaus maastossa (loppuun; alkuun, jos piste 0 on valittu) |
| Poista piste | Delete (vähintään 3 pistettä) |
| Lähtö / maali | raahaa merkkiä S tai F tietä pitkin |
| Näkymä | V = ylhäältä / 3D, F = koko alue |
| Ylhäältä | oikea tai keskinappi = siirrä, rulla = zoom |
| 3D (oletus) | keskinappi (rullan painallus) = kierrä, oikea = siirrä, rulla = zoom |
| Työkalu | 1 = tie, 2 = nosta, 3 = laske, 4 = tasoita, 5 = tasaa, Q / W = siveltimen koko |
| Kumoa / tee uudelleen | Ctrl+Z / Ctrl+Y |
| Tallenna | Ctrl+S tai Save |

Paneelissa ovat valitun pisteen koordinaatit ja muistiinpano (`notes`), tien asetukset
(leveys, luiskat, tasoitus, jyrkkyys, lähtö ja maali, lenkki) sekä tilastot (pituus,
jyrkin kohta, tiukin mutka). Punareunainen piste on liian lähellä alueen reunaa. Tie
päivittyy raahatessa, maasto muotoillaan uuteen tiehen, kun pisteen päästää irti.
**Test drive** avaa pelin suoraan radalle (`/?track=FIN1`, tallennettu versio).
Editori: `editor.html`, `editor.css`, `js/editor/`.

### Maasto (korkeuskartta)

Jokaisen radan luonnollinen maasto on korkeuskarttana `tracks/<ID>.height.bin`: korkeus
jokaiselle maastoruudukon pisteelle (1,6 m välein, sama ruudukko kuin maastomeshissä;
640 m radalla 401 × 401 pistettä, noin 310 kt). Kartassa on maasto **ilman tietä**: peli
muotoilee tien siihen latauksessa (leikkaukset, penkereet, pihojen tasanteet), joten reittiä
voi muuttaa ilman, että vanhat leikkaukset jäävät maastoon. Peli lataa vain valitun radan
kartan latausruudun aikana (`js/terrainData.js`).

Tiedostomuoto: 16 tavun otsake (`NLRH`, versio, pisteitä sivulla, pisteväli) ja korkeudet
16-bittisinä kokonaislukuina senttimetreinä.

Korkeuskartta on radan maaston **ainoa lähde**: alueen koko ja kaikki muodot (mäet,
kanjonit, järvet, saaret) tulevat siitä, ja maastoa muokataan siinä (karttaeditori). Jos
kartta puuttuu, rata ei lataudu. Kartat luotiin aikanaan kohinasta; generaattori on
tallessa tiedostossa `tools/terrainGenerator.mjs` (peli ei käytä sitä) tulevaa
karttaeditorin "Generate random terrain" -toimintoa varten.

Huom. SCO2:n ja USA3:n kanjoni seuraa tien nykyistä reittiä: jos reittiä siirtää,
kanjoni ei seuraa perässä (sitä muokataan maastona).

### Tallennus kehityspalvelimen kautta

`npm run watch` käynnistää kehityspalvelimen (`tools/devServer.mjs`), joka välittää pelin
esbuildilta ja tarjoaa lisäksi ratojen tallennuksen (karttaeditoria varten):

```
GET  /api/tracks         radat: [{ id, name }]
GET  /api/tracks/FIN1    tracks/FIN1.json
PUT  /api/tracks/FIN1    tallentaa radan (JSON-runko)
GET  /api/tracks/FIN1/height   tracks/FIN1.height.bin
PUT  /api/tracks/FIN1/height   tallentaa korkeuskartan (application/octet-stream)
```

Tallennus tarkistaa datan (`tools/trackJson.mjs`), muotoilee tiedoston siistiksi (yksi piste
riviä kohden) ja kirjoittaa vain olemassa olevien ratojen tiedostoihin. Se toimii
vain tältä koneelta (localhost) ja vain palvelimen omilta sivuilta. Tallennuksen jälkeen
peli rakentuu uudelleen ja sivu päivittyy itsestään. dist-versiossa tallennusta ei ole.

## Tiedostot

- `index.html`: sivu ja kirjastojen importmap
- `package.json`, `build.mjs`: npm-skriptit ja rakennus dist-kansioon
- `style.css`: HUD, valikko ja latausruutu
- `js/main.js`: käynnistys, pelisilmukka, valikon ja ajon vaihto
- `js/session.js`: yksi ajokerta (näkymä, fysiikka, rata, auto), rakennus ja purku
- `js/menu.js`: kaksiosainen päävalikko (auto, sitten maavälilehdet ja etappi)
- `js/pauseMenu.js`: taukovalikko (Resume, Restart, Main Menu) ja tulosikkuna maalissa (Retry, Main Menu)
- `js/gauges.js`: nopeus- ja kierroslukumittari (SVG-viisarimittarit)
- `js/modelHatch.js`: FWD Hatchbackin 3D-malli (kolmiovinen hot hatch, vain ulkonäkö)
- `js/modelRetro.js`: Retro RWD:n 3D-malli (70-luvun kaksiovinen ralli-sedan teippauksineen)
- `js/modelWrc.js`: WRC AWD:n 3D-malli (Rally1-tyylinen kilpa-auto isolla siivellä)
- `js/audio.js`: syntetisoidut äänet (moottori, alusta, törmäykset)
- `js/music.js`: valikkomusiikki (syntetisoitu retrokappale)
- `js/scenerySCO.js`: Skotlannin nummet, kiviaidat, mökit, kylä ja linnan rauniot sekä
  ratojen erikoisuudet (kaarisilta ja höyryjuna, majakka, kivikehä, Nessie, laiturit, veneet, eläimet)
- `js/touchControls.js`: kosketusohjaimet (ohjausnapit tai liukuohjaus, polkimet, yläreunan napit)
- `js/carPreview.js`: renderöi valikon autokuvat pelin omista automalleista etuviistosta
- `js/tracks.js`, `js/cars.js`: valikon radat ja autot
- **Ratojen reitit (muokattavat):** `tracks/<ID>.json`, ID = maatunnus + radan numero
  (katso "Tien reitin muokkaus"):
  - FIN1 Harju, FIN2 Päijälä, FIN3 Ouninpohja
  - ITA1 Torrevecchia, ITA2 Tricarico, ITA3 Durazzano
  - EGY1 Bawiti, EGY2 Giza, EGY3 Ghamrin
  - USA1 Flagstaff, USA2 Bull Mountain, USA3 Beaver Valley
  - BAH1 Long Cay, BAH2 Bullet Hill, BAH3 Treasure Cay
  - SCO1 Loch Ness, SCO2 Fort William, SCO3 Skelwick
- `tools/devServer.mjs`: kehityspalvelin (`npm run watch`): peli, karttaeditori ja ratojen tallennus
- `editor.html`, `editor.css`, `js/editor/editor.js`, `js/editor/editorView.js`: karttaeditori (`/editor`)
- `tools/trackJson.mjs`: ratatiedostojen tarkistus ja muotoilu
- `tools/terrainGenerator.mjs`: kohinamaaston generaattori (ei pelissä; tuleva editorin "Generate random terrain")
- `js/terrainData.js`: korkeuskarttojen luku, kirjoitus ja interpolointi
- `tracks/<ID>.height.bin`: ratojen maastot (korkeuskartat)
- `js/road.js`: tien keskilinja (spline) ja korkeusprofiili
- `js/heightmap.js`: tien muotoilu maastoon (korkeuskartan päälle), etäisyyskenttä
- `js/terrain.js`: maaston grafiikka ja törmäysmuoto
- `js/roadMesh.js`: soratien pinta
- `js/themes.js`: ratojen teemat (tunnelma, värit, tienvarsi, maisema)
- `js/atmosphere.js`: tunnelma-asetukset, taivaskupu ja pilvet, hehkuva utu
- `js/postfx.js`: jälkikäsittely (bloom, värisävy, vinjetti, ACES)
- `js/settings.js`: grafiikan oletusasetukset
- `js/perfHud.js`: suorituskykymittarit (E-näppäin tai `?perf`)
- `js/colliderView.js`: törmäysmuotojen näyttö kehittäjän paneelista
- `js/staticBatch.js`: staattisten kappaleiden yhdistäminen (vähemmän piirtokutsuja)
- `js/roadside.js`: tien reunan ruohotupsut, kanerva ja pikkukivet
- `js/scenery.js`: metsäteeman puut ja kivet
- `js/sceneryFIN.js`: hakkuuaukeat, pellot, paalit ja punaiset talot
- `js/sceneryITA.js`: Italian maisema (pellot, viinitarhat, talot, torni, puut, kylä)
- `js/sceneryEGY.js`: aavikko (keitaat, palmut, majat, kaktukset, pyramidit, suiston pellot ja talot)
- `js/sceneryUSA.js`: Arizona (kalliot, pensaat, männyt, talot, puusillat)
- `js/sceneryBAH.js`: Bahama (palmut, viidakko, majat, kalkkikivet, kylä)
- `js/sceneryKit.js`: maisemien yhteiset apufunktiot
- `js/car.js`: auton malli, jousitus ja ajologiikka; autojen säädöt ovat `cars.js`:ssä
- `js/dust.js`: pöly ja roiskeet renkaista; säädöt `DUST_CONFIG`-oliossa
- `js/stage.js`: lähtö- ja maaliportit, ajanotto ja ennätys
- `js/camera.js`: perässä seuraava kamera (vauhdin mukaan levenevä näkökenttä, tärinä)
- `js/mapView.js`: karttanäkymä
- `js/input.js`: näppäimistö
- `js/noise.js`: kohinafunktiot
