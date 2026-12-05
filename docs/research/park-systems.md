<img src="../assets/banner-research.svg" alt="Research: what we found, and where it came from." width="100%" />

<!-- @purpose National park systems of the world and the open data behind them, country by country. -->
<!-- @why Open research: every outside claim links to where it was read; written December 2026 by Internet Adventurer's research agents. -->

# OpenStreetMap and Wikidata must anchor open parks

The most complete protected-area dataset in the world cannot sit under an open parks archive or API. The World Database on Protected and Conserved Areas (WDPCA), run by UNEP-WCMC and IUCN, held **497,487 sites in its November 2026 release**, but its terms forbid redistribution through web services and downloadable maps, and forbid sub-licensing inside derivative works. Those bars apply even to a free, non-commercial app. The most complete dataset the app can legally republish is therefore a composite. **OpenStreetMap** (ODbL, share-alike) supplies global geometry. **Wikidata** (CC0) is the identity and crosswalk layer. On top sit authoritative attribution-only national layers: US (PAD-US, NPS), Canada federal parks, the EU/EEA (NatDA, Natura 2000), the UK, Australia, New Zealand, Korea, Taiwan and Japan's Ministry of the Environment. **Ramsar RSIS** (CC BY 4.0) is the only global designation list cleared for republication. Everything else goes in a link-out tier that stores only an id, a designation flag and a URL: WDPCA, World Heritage text, Key Biodiversity Areas, Biosphere Reserves, Geoparks, the IUCN Green List, DarkSky, South Africa's SAPAD, the Trans Canada Trail, French GR routes and the unlicensed Latin American registries. The ids for these sources should come from Wikidata or OSM, not from the restricted sources. Then each source's display and archive use can be withdrawn by flipping one per-source flag while every link out keeps working. Three things remain unknown: how much of WDPCA's coverage OSM actually matches, the data licences of four UNESCO/IUCN/DarkSky lists, and almost all official open data for South and Southeast Asia, most of Africa and the Middle East.

## WDPCA counts 497,487 sites yet blocks every open republication path

UNEP-WCMC merged its two flagship products, the WDPA and WD-OECM, on **1 November 2025**, and API v4 reflects the change ([Protected Planet API](https://api.protectedplanet.net/)). The November 2026 release counts **488,647 protected areas in 244 countries and territories plus 8,840 OECMs in 25**, stored as 491,891 polygons and 7,126 points ([Protected Planet Nov 2026 release](https://www.protectedplanet.net/en/monthly-release-news/november-2026-update-of-the-wdpca-and-gd-pame)). The total is volatile. It was 315,348 in January 2026, jumped to 513,999 in October when one country reported 193,384 areas at once, and fell by 16,512 in November ([Update tracker](https://www.protectedplanet.net/en/monthly-release-news); [Oct 2026 release](https://www.protectedplanet.net/en/monthly-release-news/october-2026)). The November swing came largely from the EEA's NatDA refresh: more than 150,000 European sites were replaced, for a net loss of 19,074 protected areas. Angola, DRC, India, Indonesia, the Philippines, Thailand and Viet Nam are among the countries with data still in preparation ([Nov 2026 release](https://www.protectedplanet.net/en/monthly-release-news/november-2026-update-of-the-wdpca-and-gd-pame)). The October release also filed 11 Biosphere Reserves and 75 Ramsar sites as OECMs ([Oct 2026 release](https://www.protectedplanet.net/en/monthly-release-news/october-2026)). An international designation can therefore appear in WDPCA under either record type, so cross-references must key on the international id, never on WDPCA's record class. Each feature carries a SITE_ID that is created when a site is added and deleted when it is removed. Any mirror has to diff by SITE_ID every month.

The legal terms close off the open archive from three directions at once ([Protected Planet legal](https://www.protectedplanet.net/en/legal)):

- **Commercial use.** "Commercial Use" includes "use by any individual or non-profit entity for the purposes of revenue generation", and UNEP-WCMC "reserves the right to determine whether a particular use" is commercial.
- **Redistribution.** "You may not redistribute the WDPCA and GD-PAME Data", including "through interactive web maps (including mobile applications) that grant users download access" and "through web services". The data "may not be sub-licensed in whole or in part including within Derivative Works".
- **Online publishing.** Publishing online is allowed only if the data "are not downloadable". Publishers must link to the original, must use "the most recently available version", and owe UNEP-WCMC two free copies of published materials.

The API is "not available for commercial use", and its definition reaches commercial entities "whether revenue-generating or not" ([Protected Planet API](https://api.protectedplanet.net/)). The required citation is "UNEP-WCMC and IUCN (2026), Protected Planet: The World Database on Protected and Conserved Areas (WDPCA) [Online], November 2026, Cambridge, UK: UNEP-WCMC and IUCN. Available at: www.protectedplanet.net." ([Nov 2026 release](https://www.protectedplanet.net/en/monthly-release-news/november-2026-update-of-the-wdpca-and-gd-pame)).

A free app run by an individual with no revenue fits the non-commercial definition. Ads, paid tiers and possibly donations tied to the app would expose it to the "revenue generation" clause, which UNEP-WCMC alone interprets. Under these terms the app may do four things: use WDPCA internally to quality-check matches, store the WDPA id as a foreign key, link to protectedplanet.net, and render WDPCA polygons in a view users cannot download, carrying the full citation and kept on the latest release. One caveat is my own reading, not a cited opinion. Vector tiles ship raw geometry to the browser and are arguably "downloadable"; server-rendered raster tiles are the safer form for any WDPCA display layer.

Key Biodiversity Areas are stricter still. KBA Terms v3.0 (July 2026) bar reposting or redistributing KBA data "in whole, or in part, by any means", explicitly naming "internet postings, web downloads, through web services". The terms cover derived products, and commercial access is routed through IBAT ([KBA Terms of Service](https://www.keybiodiversityareas.org/terms-service)). GIS data comes only through a request form ([KBA data request](https://www.keybiodiversityareas.org/kba-data/request)). KBA is link-out only, even as a map overlay.

OpenStreetMap is the open alternative. OSM data "is distributed under the Open Database License", and any derivative database must carry attribution and either the ODbL text or a link to it ([OSMF Attribution Guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)). If you distribute OSM data onwards, "you must do so under the ODbL license", while a Produced Work such as rendered tiles may carry any terms ([OSMF Licence FAQ](https://osmfoundation.org/wiki/Licence/Licence_and_Legal_FAQ)). Protected areas are tagged in three main ways. `boundary=protected_area` takes a `protect_class` value, where 1a–6 map to IUCN categories Ia–VI and the other values are OSM inventions. `boundary=national_park` is more common than `protect_class=2`. `leisure=nature_reserve` covers reserves ([OSM Key:protect_class](https://wiki.openstreetmap.org/wiki/Key:protect_class)). Many features also carry `ref:WDPA` ([Wikidata P809](https://www.wikidata.org/wiki/Property:P809)).

Two other open sources add little. Overture's base theme brings no licence advantage: it is ODbL "because it includes OpenStreetMap data", and its land use is a translation of OSM's landuse tag ([Overture Base Guide](https://docs.overturemaps.org/guides/base)). Natural Earth's "Parks and Protected Lands" layer holds only 398 US national parks, with additions from around 2011–12 ([Natural Earth](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/parks-and-protected-lands/)). It is public domain according to secondary sources ([UN SEEA guidance](https://seea.un.org/sites/default/files/publications/guidancebiomodelling_v36_30032022_web.pdf)).

Wikidata "declares itself CC0", with one caveat: some of its location data was copied from Google Maps, OSM and other sources ([OSM wiki ODbL compatibility](https://wiki.openstreetmap.org/wiki/Import/ODbL_Compatibility)). The app should therefore treat Wikidata identifiers as clean and its coordinates as lower-confidence.

The single most important unknown is the share of WDPCA sites with an OSM match or a `ref:WDPA` tag. Nobody measured it, and it decides how much completeness the OSM-backbone choice gives up.

## Seven international designations, one clean licence

The international lists are small and well bounded, but only Ramsar publishes its data under an open licence. World Heritage has **1,273 sites in 173 countries** after the 2026 session, which added 19 cultural, 5 natural and 1 mixed site ([UNESCO](https://www.unesco.org/en/articles/unesco-world-heritage-25-new-sites-inscribed)). Before the session the list held 235 natural and 41 mixed sites ([unesco.nl 2025–26 map](https://unesco.nl/sites/default/files/2026-07/world_heritage_map_2025-2026.pdf)). Assuming no delistings, that gives about **240 natural and 42 mixed, roughly 282 nature-relevant sites**. Wanderlust reports six new natural sites rather than five ([Wanderlust](https://www.wanderlustmagazine.com/news/unesco-announce-its-25-new-world-heritage-sites-for-20226/)), so the WHC XML feed should settle the figure.

The World Heritage Centre syndicates XML, RSS, KML, XLS(X) and GeoRSS feeds in six languages. The content is "All rights reserved": no modification is allowed, every use must link back, and every use must carry "Copyright © 1992 - [current year] UNESCO/World Heritage Centre. All rights reserved." ([WHC syndication](https://whc.unesco.org/en/syndication)). The id, the natural/mixed flag, the name and the coordinates should come from Wikidata, with WHC descriptions never republished.

The Man and the Biosphere network reached **797 reserves in 145 countries** on 5 June 2026 ([UNESCO](https://www.unesco.org/en/articles/unesco-designates-14-new-biosphere-reserves-world-environment-day)). UNESCO lists **241 Global Geoparks in 51 countries**, updated 24 July 2026 ([UNESCO IGGP](https://www.unesco.org/en/iggp/geoparks)). The IUCN Green List counts "112 listings covering 240 sites in 23 countries" as of October 2026 ([IUCN](https://iucn.org/press-release/202610/new-iucn-green-list-sites-revealed-25-protected-and-conserved-areas-honoured)). DarkSky International shows "270+" certified places ([darksky.org](https://darksky.org/what-we-do/international-dark-sky-places/)), and a third-party Zenodo compilation lists 277 ([Zenodo](https://zenodo.org/records/23625002)). No machine-readable feed or data licence was found for any of these four. They belong in the link-out tier, as Wikidata-sourced flags with a link to the official page.

Ramsar is the exception. RSIS data "displayed in the RSIS and included in downloads or exports" is CC BY 4.0. Photos attached to Ramsar Information Sheets are CC BY-NC 4.0, and an attached document's own terms prevail where they differ ([Ramsar licence information](https://www.ramsar.org/licence-information)). Ramsar's own count is "over 2,500 Ramsar Sites" across 172 Contracting Parties ([ramsar.org](https://www.ramsar.org/our-work/wetlands-international-importance/ramsar-list)). An Indian government document cites "over 2,536" in October 2026 ([PIB](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/oct/doc_10255_20261025_09460901.pdf)). The Ramsar id, name, area, designation date and boundaries can go into the open archive with credit and a change note, but RIS photos cannot.

The Wikidata identifier landscape is more mature than the notes first suggested. A Wikidata database report lists **P2525 "Ramsar Sites Information Service ID"** (1,522 values) and **P14333 "Key Biodiversity Areas factsheet ID"** (289 values), alongside P809 WDPA ID (121,967), P814 IUCN category (100,191) and P757 World Heritage Site ID (6,439) ([Wikidata properties report](https://www.wikidata.org/wiki/Wikidata:Database_reports/List_of_properties/all)). This report came through a third-party scrape. One researcher guessed P10343 for the KBA property and saw a separate figure of about 16,356 uses ([External identifier completeness](https://www.wikidata.org/wiki/Wikidata:Database_reports/External_identifier_completeness)). Verify P14333 against wikidata.org before relying on it.

Three gaps remain. No Wikidata property for MAB reserves or DarkSky places was found. The "Global Geoparks Network ID" property is marked as a former scheme. The IUCN Green List has **P9516** ([Property:P9516](https://www.wikidata.org/wiki/Property:P9516)).

| Designation | Units (as of) | Official source | Licence of list data | Open archive/API? | Wikidata id | Attribution | Tier |
|---|---|---|---|---|---|---|---|
| WDPCA (protected areas + OECMs) | 497,487 (Nov 2026) | [protectedplanet.net/en/data/wdpca](https://www.protectedplanet.net/en/data/wdpca); API v4 (keyed) | Custom; no redistribution, no sub-licensing, NC | **No** (non-downloadable display only) | P809 | Full UNEP-WCMC/IUCN citation with month/year | Link-out (+ optional raster display) |
| UNESCO World Heritage (natural + mixed) | ~240 + 42 of 1,273 (Jul 2026) | [whc.unesco.org XML/KML feeds](https://whc.unesco.org/en/syndication) | All rights reserved | **No** (ids/facts only) | P757; P4171 tentative; P1435=Q9259 | "Copyright © 1992 - [year] UNESCO/World Heritage Centre. All rights reserved." + link | Link-out |
| Ramsar wetlands | >2,500 (2026) | [rsis.ramsar.org](https://rsis.ramsar.org) exports | CC BY 4.0 (photos BY-NC) | **Yes**, with credit and change note | P2525 (P2516 Australia) | Ramsar Convention Secretariat / RSIS, CC BY 4.0 | Cross-reference |
| UNESCO Biosphere Reserves | 797 in 145 countries (Jun 2026) | UNESCO MAB pages | Not found | Flag + link only | Not found | Link to UNESCO | Link-out |
| UNESCO Global Geoparks | 241 in 51 countries (Jul 2026) | [unesco.org/en/iggp/geoparks](https://www.unesco.org/en/iggp/geoparks) | Not found | Flag + link only | GGN ID (former scheme) | Link to UNESCO | Link-out |
| IUCN Green List | 240 sites, 112 listings (Oct 2026) | iucngreenlist.org | Not found | Flag + link only | P9516 | Link to IUCN | Link-out |
| DarkSky places | 270+ (2026) | [darksky.org](https://darksky.org/what-we-do/international-dark-sky-places/) | Not found | Flag + link only | Not found | Link to DarkSky | Link-out |
| Key Biodiversity Areas | Not retrieved | Request form | Custom; no redistribution "by any means" | **No** | P14333 (verify) | "BirdLife International ([year]). The World Database of Key Biodiversity Areas…" | Link-out |

## National systems: open in the North, dark across much of the South

### North America has public-domain backbones

The US National Park System has **434 units across 20 designation headings** (page updated 26 October 2026), including 64 national parks, 86 national monuments and 75 national historic sites. The widely repeated "433" is stale ([NPS](https://nps.gov/aboutus/national-park-system.htm)). The NPS Data API takes a free key in the Authorization header and reloads every two hours ([NPS API FAQs](https://www.nps.gov/subjects/developer/faqs.htm)). Its pages state no licence, caching or redistribution terms ([NPS Get Started](https://www.nps.gov/subjects/developer/get-started.htm)).

The NPS boundary geodatabase (modified 9 October 2026) carries the US public-domain label ([data.gov](https://catalog.data.gov/dataset/administrative-boundaries-of-national-park-system-units-national-geospatial-data-asset-ngd)). NPS's 4-letter park codes are mostly stable, but some have been reassigned (CACA→CAVE, JNEM→JEFF) and at least one was used twice (CAHA), so the app needs an alias table ([NPS historic park codes](https://www.nps.gov/articles/000/historic-listing-of-nps-park-codes.htm)). Wikidata has **P8649 "National Park Service place ID"**, but no confirmed property for the 4-letter unit code.

**PAD-US 4.1** is the most complete US layer. It merges fee lands, designations, easements, military lands and tribal areas across federal, state, local and NGO owners ([USGS data catalog](https://data.usgs.gov/datacatalog/data/USGS:652d4ebbd34e44db0e2ee458)). It is public domain, with the citation "U.S. Geological Survey (USGS) Gap Analysis Project (GAP), 2024, Protected Areas Database of the United States (PAD-US) 4.1: U.S. Geological Survey data release, https://doi.org/10.5066/P96WBCHS" ([USGS PAD-US](https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-download)). PAD-US covers what NPS does not:

- the USFWS refuge system, with "more than 570" refuges ([USFWS](https://www.fws.gov/program/national-wildlife-refuge-system/about-us));
- BLM's **937 National Conservation Lands units** as of August 2026 ([BLM NLCS](https://www.blm.gov/programs/national-conservation-lands/about/maps-data-and-resources/NLCS-Summary));
- USFS, state parks and Army Corps lands. No counts for these were retrieved.

In Canada, Parks Canada's 2026–27 plan counts **48 national parks** (including 11 reserves and one urban park), **171 national historic sites** and **5 national marine conservation areas** ([Parks Canada DP 2026–27](https://parks.canada.ca/agence-agency/bib-lib/plans/dp/plan-ministeriel-2026-2027-departmental-plan)). NRCan's legislative boundaries for national parks are published as SHP, WMS and REST under the **Open Government Licence – Canada** ([open.canada.ca](https://open.canada.ca/data/en/dataset/9e1507cd-f25c-4c64-995b-6563bf9d65bd)). CPCAD, the national roll-up of all jurisdictions, is a December 2025 geodatabase with a REST service ([ECCC CPCAD](https://www.canada.ca/en/environment-climate-change/services/national-wildlife-areas/protected-conserved-areas-database.html)). Its licence is unconfirmed, because the download terms are not reproduced and the geo.ca record leaves "Use Limitations" empty ([geo.ca](https://app.geo.ca/en-ca/map-browser/record/6c343726-1e92-451a-876a-76e17d398a1c)). Until ECCC confirms OGL-Canada, CPCAD should stay display-only.

### Latin America publishes shapefiles without licences

Latin American counts mix agency-only systems with full national registries, so the app must model the managing system separately from the registry:

- **Colombia.** RUNAP registers **1,882 areas** (22 June 2026): 61 in the national park system, 332 regional and 1,427 private reserves ([RUNAP report](https://www.parquesnacionales.gov.co/wp-content/uploads/2026/06/RUNAP-2026.06.23.pdf)).
- **Peru.** **260 areas**: 78 national, 36 regional and 146 private ([ProActivo](https://proactivo.com.pe/peru-conmemora-el-dia-de-las-areas-naturales-protegidas/)).
- **Chile.** SNASPE has **110 units**: 46 national parks, 45 reserves and 19 monuments ([Terram](https://www.terram.cl/descargar/Balance-Ambiental-2025-Areas-Protegidas.pdf)).
- **Argentina.** APN administers **39 national parks** ([La Voz de San Justo](https://www.lavozdesanjusto.com.ar/dia-mundial-de-los-parques-nacionales-que-areas-protegidas-tiene-argentina)).
- **Mexico.** 2026 press reports 232 federal areas, while CONANP's 2022 metadata lists 185 ([Grupo Animal](https://grupoanimal.mx/sociedad/cop-17-biodiversidad-mexico-compromiso-proteccion-areas-naturales); [SNIEG](https://www.snieg.mx/Documentos/IIN/Acuerdo_14_III_2022/inf_geoespacial_areas_naturales-protegidas.pdf)).
- **Costa Rica and Ecuador.** Only stale or press counts were found (152 SINAC areas; Ecuador's 79th area in 2025).

Several countries publish boundaries. Brazil's CNUC offers SHP and semester CSVs (latest CNUC_2026_07) on dados.mma.gov.br, labelled **CC BY** ([dados.mma.gov.br](https://dados.mma.gov.br/de/dataset/unidadesdeconservacao/resource/6ba9a557-87e8-4882-acb7-b3e0f0ea192d)). That conflicts with the gov.br portal's site-wide CC BY-ND 3.0 ([gov.br](https://www.gov.br/pt-br/servicos/obter-informacoes-sobre-as-unidades-de-conservacao-ambiental-nacionais)), and an ND licence would forbid derived geometry. Mexico's `SHAPE_ANPS.zip` has blank use and distribution fields but defines `ID_07` as "the official identifier" ([SNIEG](https://www.snieg.mx/Documentos/IIN/Acuerdo_14_III_2022/inf_geoespacial_areas_naturales-protegidas.pdf)). Peru's SERNANP geoviewer is reachable through the `geoidep` R package ([rdrr.io](https://rdrr.io/cran/geoidep/man/get_sernanp_data.html)). No licence was found for SERNANP, RUNAP, SINAC, APN, Chile or Ecuador. Those countries are link-out plus OSM geometry until each agency's terms are confirmed.

### Europe is almost uniformly attribution-only

Europe is the cleanest region. The EEA's **NatDA v24** (published 10 July 2026; reference period to 15 April 2026) covers 38 Eionet countries plus Kosovo under CC BY 4.0, in GPKG, GDB, CSV and ArcGIS REST ([EEA SDI NatDA](https://sdi.eea.europa.eu/catalogue/srv/api/records/028003e7-7585-4d69-92fc-7f81e0cc2340?language=all)). It is also the official European feed into WDPA, so the app gets the European half of WDPCA's content under an open licence by going to the source. The one carve-out is that the EEA "does not have permission to distribute some or all sites reported by Estonia, Ireland and Türkiye". **Natura 2000** had **27,173 sites** at end-2024. The vector release is CC BY 4.0, published 1 December 2025, DOI 10.2909/91357f39-7866-41ce-b447-43905c364ec8 ([EEA SDI Natura 2000](https://sdi.eea.europa.eu/catalogue/srv/api/records/91357f39-7866-41ce-b447-43905c364ec8); [EEA indicator](https://www.eea.europa.eu/en/analysis/indicators/natura-2000-sites-designated-under)).

The pan-European keys are the Natura 2000 site code (**P3425**), which EU law says "should be stable over time", and the CDDA id (**P4762**), whose values mix numeric and Natura-like codes ([P3425](https://www.wikidata.org/wiki/Property:P3425); [P4762](https://www.wikidata.org/wiki/Property:P4762)). Italy has **P4800** (EUAP) and Baden-Württemberg **P6659** ([P4800](https://www.wikidata.org/wiki/p:P4800); [P6659](https://www.wikidata.org/wiki/Property:P6659)).

National layers fill the gaps, nearly all under attribution-only licences. The UK is outside the EU27 Natura release and needs its own agencies. It has **15 national parks**, **46 National Landscapes** and **226 NNRs in England** ([New Forest NPA](https://www.newforestnpa.gov.uk/about-us/who-we-are/uk-national-parks/); [National Landscapes Association](https://national-landscapes.org.uk/national-landscapes); [GOV.UK](https://www.gov.uk/government/collections/national-nature-reserves-in-england)). Natural England, NRW and NatureScot all publish under OGL v3. Natural England requires "© Natural England copyright. Contains Ordnance Survey data © Crown copyright and database right [year]." ([data.gov.uk](https://www.data.gov.uk/dataset/334e1b27-e193-4ef5-b14e-696b58bb7e95/national-parks-england); [NatureScot FAQ](https://opendata.nature.scot/pages/guidance-and-faqs)).

The national licences elsewhere are:

- **France:** INPN, Licence Ouverte 2.0 ([data.gouv.fr](https://www.data.gouv.fr/datasets/espaces-naturels-proteges)).
- **Germany:** BfN, dl-de/by-2-0 ([Monitoringzentrum](https://www.monitoringzentrum.de/monitoringprogramme-einflussgroessen/schutzgebiete-deutschland-geodaten)).
- **Switzerland:** "Open use. Must provide the source." ([opendata.swiss](https://opendata.swiss/en/dataset/schweizerischer-nationalpark-und-parke-von-nationaler-bedeutung-perimeter/resource/fcf11ecf-4808-474c-b251-3634055b81ca)).
- **Norway:** NLOD ([Miljødirektoratet](https://kartkatalog.miljodirektoratet.no/dataset/Details/0)).
- **Ireland:** NPWS, CC BY 4.0 ([NPWS](https://www.npws.ie/maps-and-data/open-data-policy)).
- **Portugal:** RNAP, CC BY 4.0 ([dados.gov.pt](https://dados.gov.pt/datasets/rede-nacional-de-areas-protegidas-rnap)).

Unit counts by country:

- France: 11 national parks and 59 regional nature parks ([SDES](https://www.statistiques.developpement-durable.gouv.fr/infographies/8480)).
- Germany: 104 Naturparke ([BfN](https://www.bfn.de/naturparke)).
- Spain: 16 national parks ([OAPN](https://sigred.oapn.es/VisorRedPPNN/visorparques/public/html/initiatives/RedParques_es.html)).
- Switzerland: 20 parks of national importance ([parks.swiss](https://www.parks.swiss/de/die-schweizer-paerke)).
- Austria: 6 national parks and 52 Naturparks ([Umweltbundesamt](https://www.umweltbundesamt.at/umweltthemen/naturschutz/schutzgebiete)).
- Norway: 48 national parks in 2024 ([Miljødirektoratet](https://www.miljodirektoratet.no/ansvarsomrader/vernet-natur/norges-verneomrader/)).
- Sweden: 31 national parks ([Naturvårdsverket](https://www.naturvardsverket.se/amnesomraden/skyddad-natur/)).
- Finland: 41 national parks ([Metsähallitus](https://www.metsa.fi/en/lands-and-waters/protected-areas/national-parks/)).
- Denmark: 5 national parks ([Miljøministeriet](https://mim.dk/miljoe/natur-og-biodiversitet/nationalparker)).

Several figures conflict: the Netherlands (21 vs 20), Ireland (7 vs 8), Croatia, Iceland and Italy (25 in 2019, plus Matese in 2025). Licences were not confirmed for Spain, Italy, the Netherlands, Denmark, Austria, Poland, Croatia, Greece or Iceland. France's INPN has a temporary problem: a "severe cyber-attack" took it offline, and protected-area pages are not due back until the end of 2026 ([PatriNat](https://www.patrinat.fr/fr/page-temporaire-de-telechargement-des-referentiels-de-donnees-lies-linpn-7353)).

### Asia-Pacific splits between open Anglosphere layers and silence

Australia's **CAPAD 2024** counts **14,575 terrestrial protected areas** (22.57% of land) plus **319 marine areas and 11 Sea Country IPAs** as at 30 June 2024. CAPAD 2026 is still in preparation ([DCCEEW CAPAD 2024](https://www.dcceew.gov.au/environment/land/nrs/science/capad/2024)). DCCEEW describes a "CC-BY licence model", but data.gov.au lists the licence as "Not Specified" and the FED hub as "Custom License" ([data.gov.au](https://data.gov.au/data/dataset/6f980342-3a58-4a47-adb2-a178cd6748c2); [FED](https://fed.dcceew.gov.au/maps/erin::collaborative-australian-protected-areas-database-capad-2024-1)), so treat it as provisional backbone. Victoria's PARKRES, updated 10 November 2026, is unambiguous CC BY 4.0 ([DataVic](https://discover.data.vic.gov.au/dataset/parks-and-conservation-reserves-parkres)).

New Zealand's **LINZ Protected Areas layer** has **18,047 features** (6 September 2026) under CC BY 4.0. The DOC conservation-land layer it replaces is marked superseded ([LINZ](https://data.linz.govt.nz/layer/53564-protected-areas/); [DOC Hub](https://doc-deptconservation.opendata.arcgis.com/datasets/72354ba9bf7a4706af3fdfe60f86eea1_0/about)). DOC asks for "Source: Department of Conservation (NZ)" outside New Zealand ([DOC copyright](https://www.doc.govt.nz/footer-links/copyright/)).

Japan has **35 national parks** since June 2024 ([MOE](https://www.env.go.jp/press/111250.html)). The MOE Biodiversity Center's park-area GIS data is under PDL1.0, except content built on GSI base maps ([biodic terms](https://www.biodic.go.jp/copyright/terms_of_service.html)). The MLIT KSJ A10 layer, which also covers prefectural parks, extracted as "非商用" (non-commercial), which needs manual verification ([KSJ A10](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-A10-v3_1.html)). Korea's KNPS boundaries (SHP/GeoJSON) carry "제한 없음", no restriction ([data.go.kr](https://www.data.go.kr/data/15017313/fileData.do)). Taiwan's NPS grants a free, sublicensable, irrevocable licence requiring only citation ([Taiwan NPS](https://www.nps.gov.tw/ch/sglarticle/opendata)).

Beyond those countries the open trail goes cold:

- **China** has **5 formal national parks** covering 230,000 km² ([gov.cn](https://english.www.gov.cn/news/202610/12/content_WS6acceafac6d00ca5f9a0da16.html)).
- **India** counts 106 national parks and 54 tiger reserves in an official release ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2107821)), while secondary sources count 58 tiger reserves. India publishes only PDF lists.
- **Southeast Asia and Nepal** have only secondary, undated counts.

No official open boundary dataset was found for China, India or any Southeast Asian system. In those countries the app has to use OSM geometry and Wikidata ids.

### Africa and the Middle East need OSM almost everywhere

South Africa has the best-maintained register in the region. SAPAD, SACAD and SAMPAZ are released quarterly, most recently on 30 September 2026 ([DFFE EGIS](https://www.dffe.gov.za/egis)). The terms say "the user shall not sell or license the spatial data", and users must credit "Source: Department of Forestry, Fisheries, and the Environment" ([SACAD metadata](https://screening.environment.gov.za/ScreeningDownloads/DevelopmentZones/SACAD_OR_2026_Q1_Metadata.pdf)). That allows attributed display but blocks re-licensing in an open archive. SAPAD does carry a `WDPAID` field, which makes P809 the join key. SANParks lists 19 parks, and Grassland NP (October 2025) brings the total to 20 ([SANParks](https://www.sanparks.org/parks/kruger); [Wikipedia](https://en.wikipedia.org/wiki/South_African_National_Parks)).

Elsewhere only agency counts exist:

- Tanzania's TANAPA reports 21 national parks ([TANAPA](https://www.tanzaniaparks.go.tz/uploads/publications/en-1730810409-QUICKREFERENCEGUIDEFINAL.pdf)).
- Uganda's UWA manages 10 national parks and 12 wildlife reserves ([UWA](https://ugandawildlife.org/)).
- Israel's INPA has a Wikidata property, **P10392**, with 111 values ([Wikidata report](https://www.wikidata.org/wiki/Wikidata:Database_reports/List_of_properties/all)), but no open dataset was found.

Official counts and open data were not found for Kenya, Botswana, Namibia, Zambia, Zimbabwe, Madagascar, Morocco, Egypt or any Gulf state. That reflects the search, not proof that none exist.

### Antarctica is an uncovered gap

The only Antarctic artefact in the notes is Wikidata **P14833 "Antarctic Protected Areas database ID"**, with just 4 values ([Wikidata report](https://www.wikidata.org/wiki/Wikidata:Database_reports/List_of_properties/all)). The Antarctic Treaty's specially protected and managed areas were not researched, so Antarctica gets OSM geometry and link-outs until its data source is checked.

## Trails resolve through OSM relation ids, except where owners object

Long-distance trails mirror the park problem. A few governments publish clean geometry, and everything else lives in OSM route relations. The US National Trails System comprises 11 National Scenic Trails, 21 National Historic Trails and more than 1,300 National Recreation Trails, over 91,000 mi in total ([Wikipedia NTS](https://en.wikipedia.org/wiki/National_Trails_System)). NPS confirms the 21 NHTs and publishes their alignments through IRMA as "authoritative datasets… available for public download and use" ([NPS GIS](https://www.nps.gov/orgs/1453/gis-data.htm)). USFS serves forest trails from its EDW MapServer ([EDW](https://apps.fs.usda.gov/ArcX/rest/services/EDW/EDW_TrailNFSPublishWithDataStatus_01/MapServer/layers)). RIDB says its data is "available for free to anyone" and asks for "Data Source: Recreation.gov". RIDB models trails as facilities, so it is a POI source rather than a geometry source ([Recreation.gov](https://recreation.gov/use-our-data); [RIDB docs](https://ridb.recreation.gov/docs)). The 184 America's Byways have no GIS release at all ([FHWA](https://www.fhwa.dot.gov/hep/scenic_byways/designations)).

England's **15 National Trails** (about 4,000 km including Wales) come under OGL v3 as an OGC API, GeoJSON and GPKG, updated 15 May 2026 ([data.gov.uk](https://www.data.gov.uk/dataset/national-trails-england3)). Spain's IGN publishes the Camino de Santiago as 2,231 KML/GPX/SHP files under "CC-BY 4.0 FEAACS". Derived works must carry "Obra derivada de Rutas de Caminos de Santiago 2020-2026 CC-BY 4.0 FEAACS" ([CNIG](https://centrodedescargas.cnig.es/CentroDescargas/camino-santiago)). NZ's DOC track layers are CC BY 4.0, but they are currently deprecated pending a replacement ([DOC portal](https://doc-deptconservation.opendata.arcgis.com/search?tags=tracks)). NZ has **11 Great Walks** ([DOC](https://www.doc.govt.nz/parks-and-recreation/things-to-do/walking-and-tramping/great-walks/compare-great-walks/)).

Three operators restrict reuse outright:

- **Western Australia.** The Bibbulmun, Munda Biddi and Cape to Cape long trails are **CC BY-NC 4.0** ([data.wa.gov.au](https://catalogue.data.wa.gov.au/dataset/long-trails)).
- **Trans Canada Trail** (29,000 km). Its site terms forbid copying, distributing or creating derivative works ([TCT terms](https://tctrail.ca/terms-conditions/)).
- **FFRandonnée.** Its GR® and GR® de Pays marks are registered trademarks ([FFRandonnée](https://www.ffrandonnee.fr/randonner/sentiers/le-balisage-des-itineraires-de-randonnee)). The French OSM community also records that courts treat the routes as "œuvres de l'esprit", and concludes that FFRP-claimed GR tracés "doivent donc être absents d'OSM" ([OSM wiki France GR](https://wiki.openstreetmap.org/wiki/France/Itin%C3%A9raires_p%C3%A9destres_GR%E2%84%A2_et_GRP%E2%84%A2)).

French GR routes are the highest-risk trail data even when they come through OSM. Pending legal review, relations matching `ref~"^GR"` in France should be excluded from the archive, and the GR trademark and its red-and-white symbology should not be used.

ERA's 12 E-paths, Via Alpina, Te Araroa, the Japanese routes, Nepal's Great Himalaya Trail and Patagonia's Route of Parks have no stated data licence. ERA itself sends users to Waymarked Trails ([ERA](https://era-ewv-ferp.org/e-paths/)). The universal join key is the OSM relation id, which Wikidata stores as **P402**: 571,408 statements against 14.4 million OSM relations as of June 2026 ([Wikidata:OpenStreetMap](https://www.wikidata.org/wiki/Wikidata:OpenStreetMap)). The OSM wiki publishes the E-path relation ids, for example E1 = 371743 and E4 = 371740 ([OSM wiki](https://wiki.openstreetmap.org/wiki/Europe/Long-distance_paths)). A trail's designation, such as "is a Great Walk" or "is an E-path", is a fact that can be stored with a source URL even where the operator's geometry is restricted. Copyright and licence restrictions apply to the geometry, not to the designation.

## Three tiers and a per-source kill switch

The layering follows from the licences. **Tier 1 (backbone)** is republished geometry and attributes. Globally that means OSM (`boundary=protected_area` with `protect_class`, `boundary=national_park`, `leisure=nature_reserve`, and hiking route relations) plus Wikidata QIDs, labels and the id crosswalk. Locally, authoritative open layers take precedence wherever their licence is public domain or attribution-only: PAD-US and NPS, NRCan, NatDA and Natura 2000, the UK agencies, INPN, BfN, Swiss, Norwegian, Irish and Portuguese data, LINZ, PARKRES, KNPS, Taiwan NPS and Japan biodic. CAPAD and CNUC join this tier provisionally while their licence conflicts are resolved.

**Tier 2 (cross-reference)** is republished data that annotates backbone features: Ramsar RSIS (CC BY), RIDB POIs, England National Trails and the Camino. **Tier 3 (link-out only)** stores just a Wikidata-sourced id, a designation flag and a URL. It covers WDPCA, World Heritage, KBA, MAB, Geoparks, the Green List, DarkSky, SAPAD, CPCAD (until confirmed), CONANP, SERNANP, RUNAP, SINAC, APN, Chile, Ecuador, KSJ A10, WA DBCA, TCT and FFRandonnée. Some Tier 3 sources can also feed a display-only view behind its own switch.

Three design rules make "switch off instantly, keep the links" work:

1. **Source ids from the open layer, never from the restricted one.** Take the WDPA id from Wikidata P809 or OSM `ref:WDPA`, the WHS id from P757, the KBA id from P14333 and the Green List id from P9516. Then withdrawing WDPCA or WHC content never deletes the link that points to it.
2. **Store a source, licence and attribution triple on every feature, and publish the archive as per-licence layers.** The OSM-derived layer is ODbL. Each CC BY, OGL or public-domain layer keeps its own licence. ODbL share-alike then attaches only to OSM-derived material, and any one source can be dropped from a build without touching the others. Combining CC BY or OGL data into an ODbL output is generally permitted with attribution, but that is analysis, not a cited legal opinion.
3. **Enforce four independent use modes per source:** `internal` (matching and QA), `display` (non-downloadable rendering), `archive` (open dump and API) and `link` (always on). The API and the archive builder must read `archive`, and the tile server must read `display`.

```yaml
# illustrative per-source policy; flipping a flag withdraws that use on the next build or tile refresh
wdpca:      {internal: true,  display: raster_only, archive: false, link: "https://protectedplanet.net/{P809}", must_refresh: monthly}
whc:        {internal: false, display: ids_only,    archive: ids_only, link: "https://whc.unesco.org/en/list/{P757}"}
kba:        {internal: false, display: false,       archive: false, link: factsheet:{P14333}}
sapad:      {internal: true,  display: true,        archive: false, link: dffe_egis}
wa_dbca:    {internal: true,  display: true,        archive: nc_layer_only}
fr_gr_osm:  {internal: true,  display: osm_style_no_trademark, archive: false}
ramsar:     {internal: true,  display: true,        archive: true, exclude: [ris_photos]}
osm:        {internal: true,  display: true,        archive: odbl_layer}
```

The `must_refresh` field matters because WDPCA requires "the most recently available version". A WDPCA display layer that falls behind the monthly release should switch itself off. Four triggers should flip `display` or `archive` off for a source: a licence change, a takedown request, the app acquiring any revenue stream (WDPCA's "revenue generation" clause), or an unresolved licence conflict (CNUC, CAPAD, CPCAD).

## Source register for the global and local parks view

The table below is the build list. "Archive" means the source may appear in the open dump and API; "Display" means the source may be rendered in the app. Where a strict string was published it is quoted. Otherwise the cell names the required credit and licence.

| Layer | Scope | Units (as of) | Tier | Archive | Display | Licence | Native id → Wikidata | Attribution |
|---|---|---|---|---|---|---|---|---|
| OpenStreetMap protected areas and routes | Global | Not measured | Backbone | Yes (ODbL layer) | Yes | ODbL 1.0 | osm relation/way → P402, P10689 | "© OpenStreetMap contributors", ODbL link |
| Wikidata | Global ids, labels, points | P809: 121,967 values | Backbone | Yes | Yes | CC0 (coords of mixed provenance) | QID | Courtesy credit |
| WDPCA | Global | 497,487 (Nov 2026) | Link-out | No | Raster only, latest release | Custom NC, no redistribution | SITE_ID → P809 | Full UNEP-WCMC/IUCN citation + link |
| Ramsar RSIS | Global | >2,500 (2026) | Cross-ref | Yes | Yes | CC BY 4.0 (photos BY-NC) | Ramsar id → P2525 | Ramsar/RSIS, CC BY 4.0, changes noted |
| World Heritage (natural/mixed) | Global | ~282 of 1,273 (2026) | Link-out | Ids only | Ids + link | All rights reserved | WHS id → P757, P4171 | WHC copyright notice if any text shown |
| Biosphere Reserves / Geoparks / Green List / DarkSky | Global | 797 / 241 / 240 / 270+ | Link-out | Flags only | Flags + link | Not found | — / GGN (former) / P9516 / — | Link to official page |
| KBA | Global | n/a | Link-out | No | No | Custom, no redistribution | P14333 (verify) | BirdLife citation if referenced |
| NPS units + boundaries | US | 434 (Oct 2026) | Backbone | Yes | Yes | Public domain (API terms unstated) | parkCode → P8649 (place id) | "U.S. National Park Service" (courtesy) |
| PAD-US 4.1 | US all owners | Not stated | Backbone | Yes | Yes | Public domain | — | USGS GAP 2024 PAD-US 4.1, doi:10.5066/P96WBCHS |
| NRCan national park boundaries | Canada federal | 48 NPs (FY26–27) | Backbone | Yes | Yes | OGL-Canada | — | "Contains information licensed under the Open Government Licence – Canada" (standard wording, unverified) |
| CPCAD | Canada all | Dec 2025 | Link-out until confirmed | Pending | Yes | Unconfirmed | — | ECCC |
| CNUC | Brazil all | Not found | Provisional backbone | Pending CC BY vs BY-ND | Yes | CC BY (conflict) | CNUC id | MMA/CNUC, CC BY |
| CONANP, SERNANP, RUNAP, SINAC, APN, Chile, Ecuador | Latin America | 185–232 / 260 / 1,882 / 152 / 39 / 110 / 79 | Link-out | No | Via OSM | Not stated | ID_07 (MX) / — | Agency name + link |
| NatDA v24 | 38 Eionet + Kosovo | Not stated (v24, Jul 2026) | Backbone | Yes, except EE/IE/TR | Yes | CC BY 4.0 | cddaId → P4762 | EEA, CC BY 4.0 |
| Natura 2000 end-2024 | EU27 | 27,173 | Backbone | Yes | Yes | CC BY 4.0 | SITECODE → P3425 | DG ENV/EEA, CC BY 4.0, DOI |
| Natural England / NRW / NatureScot | UK | 15 NPs, 46 NLs | Backbone | Yes | Yes | OGL v3 | — | "© Natural England copyright. Contains Ordnance Survey data © Crown copyright and database right [year]." |
| INPN / BfN / Swiss / Norway / NPWS / ICNF | FR / DE / CH / NO / IE / PT | Various | Backbone | Yes | Yes | LO 2.0 / dl-de-by-2.0 / open-use / NLOD / CC BY / CC BY | P4800 (IT), P6659 (BW) | Provider + licence + date |
| CAPAD 2024 | Australia | 14,575 + 319 + 11 (Jun 2024) | Provisional backbone | Pending licence check | Yes | CC BY model (conflict) | PA_ID (OSM ref:capad:pa_id) | DCCEEW, CC BY |
| LINZ Protected Areas / PARKRES | NZ / Victoria | 18,047 (Sep 2026) / — | Backbone | Yes | Yes | CC BY 4.0 | napalis_id | "Source: Department of Conservation (NZ)"; DataVic CC BY |
| MOE biodic / KNPS / Taiwan NPS | JP / KR / TW | 35 / 23 / 9+1 | Backbone | Yes | Yes | PDL1.0 / no restriction / free sublicensable | — | MOE biodic credit line; agency + source |
| KSJ A10 | Japan all natural parks | n/a | Link-out | No (NC?) | Verify | Possibly non-commercial | — | MLIT |
| SAPAD / SACAD | South Africa | Q2 2026 | Link-out + display | No | Yes | "Shall not sell or license" | WDPAID → P809 | "Source: Department of Forestry, Fisheries, and the Environment." |
| China, India, SE Asia, rest of Africa, Middle East | Regional | Secondary counts | OSM backbone | Via OSM | Via OSM | n/a | P809, P10392 (Israel) | OSM |
| NPS NHT / USFS trails / RIDB | US trails and POIs | 21 NHT; 11 NST | Backbone / cross-ref | Yes | Yes | US government works | IRMA ref / trail CN / FacilityID | "Data Source: Recreation.gov"; NPS/USFS |
| England National Trails / Camino (CNIG) | England / Iberia | 15 / 2,231 files | Cross-ref | Yes | Yes | OGL v3 / CC BY 4.0 FEAACS | objectid / file | NE string; "Obra derivada de … CC-BY 4.0 FEAACS" |
| WA long trails / TCT / FFRandonnée GR | AU / CA / FR | 3 / 29,000 km / 115,000 km | Link-out | No (NC / terms / trademark) | WA yes; TCT and GR via OSM only | BY-NC / custom / trademark | OSM relation | Link to operator |

## Conclusion

The open-data question changes the map of the world's park systems. Ranked by redistributable data rather than by acreage, the strongest systems are the US (public domain), the EU/EEA and UK (attribution-only, with NatDA quietly supplying the European half of WDPCA under CC BY), and Australia, New Zealand and East Asia. The weakest are Latin America, Africa and South and Southeast Asia, where agencies publish counts and sometimes shapefiles but no licence. In those regions an open app's completeness depends almost entirely on OSM mappers. The cheapest way to raise completeness is therefore not legal negotiation with UNEP-WCMC. It is measuring OSM-versus-WDPCA coverage country by country, writing to the five or six Latin American agencies whose shapefiles already exist to ask for a licence, and proposing Wikidata properties for CAPAD PA_ID, NZ napalis_id and NPS unit codes so their ids become CC0 facts.

The second insight is architectural. Licence risk lives in content, while ids and links are facts that can be sourced from CC0 Wikidata. An app that keeps those two things apart, with ids taken from Wikidata or OSM, content in per-licence layers and four use modes per source, can show the richest possible view today and withdraw any restricted source in one config change without breaking a single outbound link. A written-permission request to UNEP-WCMC is still worth sending, but nothing in this design depends on the answer.
