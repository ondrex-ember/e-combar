export const dictionaries = {
  cs: {
    title: "Barometr E-shopů",
    subtitle: "Vědecky podložené sentiment skóre agregované z nezávislých evropských i lokálních zdrojů.",
    rank: "Pořadí",
    subject: "Subjekt & Identita",
    score: "Global Skóre",
    pros: "Klíčová Pozitiva",
    cons: "Klíčová Negativa",
    missing: "Data chybí",
    empty: "Kartotéka je momentálně prázdná. Musíme zahájit sběr dat.",
    footer: "Projekt Bouvard & Pécuchet • Systém Ember v1.2",
    dash_welcome: "Vítejte, pane řediteli",
    dash_my_shop: "Můj hlavní E-shop",
    dash_tracked: "Vlastní nástěnky & Analýza konkurence",
    dash_add_competitor: "+ Přidat sledovaný subjekt",
    dash_no_competitors: "Zatím nesledujete žádnou konkurenci.",
    dash_pro_badge: "Prémiová funkce",
    sources: (c: number) => c === 1 ? 'zdroj' : (c >= 2 && c <= 4) ? 'zdroje' : 'zdrojů'
  },
  en: {
    title: "E-shop Barometer",
    subtitle: "Scientifically backed sentiment score aggregated from independent European and local sources.",
    rank: "Rank",
    subject: "Subject & Identity",
    score: "Global Score",
    pros: "Key Positives",
    cons: "Key Negatives",
    missing: "No data",
    empty: "The index is currently empty. Data collection must be initiated.",
    footer: "Bouvard & Pécuchet Project • Ember System v1.2",
    dash_welcome: "Welcome, Director",
    dash_my_shop: "My Main E-shop",
    dash_tracked: "Custom Boards & Competitor Analysis",
    dash_add_competitor: "+ Add Tracked Subject",
    dash_no_competitors: "You are not tracking any competitors yet.",
    dash_pro_badge: "Premium Feature",
    sources: (c: number) => c === 1 ? 'source' : 'sources'
  },
de: {
    title: "E-Shop Barometer",
    subtitle: "Wissenschaftlich fundierter Sentiment-Score, aggregiert aus unabhängigen europäischen und lokalen Quellen.",
    rank: "Rang",
    subject: "Subjekt & Identität",
    score: "Globaler Score",
    pros: "Wichtige Positiva",
    cons: "Wichtige Negativa",
    missing: "Keine Daten",
    empty: "Der Index ist derzeit leer. Die Datenerfassung muss gestartet werden.",
    footer: "Projekt Bouvard & Pécuchet • System Ember v1.2",
    sources: (c: number) => c === 1 ? 'Quelle' : 'Quellen',
    // Dashboard překlady
    dash_welcome: "Willkommen, Direktor",
    dash_my_shop: "Mein Haupt-E-Shop",
    dash_tracked: "Benutzerdefinierte Boards & Konkurrenzanalyse",
    dash_add_competitor: "+ Konkurrenten hinzufügen",
    dash_no_competitors: "Sie beobachten noch keine Konkurrenten.",
    dash_pro_badge: "Premium-Funktion"
  },
  fr: {
    title: "Baromètre des E-boutiques",
    subtitle: "Score de sentiment scientifiquement étayé, agrégé à partir de sources européennes et locales indépendantes.",
    rank: "Rang",
    subject: "Sujet & Identité",
    score: "Score Global",
    pros: "Points Positifs",
    cons: "Points Négatifs",
    missing: "Aucune donnée",
    empty: "L'index est actuellement vide. La collecte de données doit être initiée.",
    footer: "Projet Bouvard & Pécuchet • Système Ember v1.2",
    sources: (c: number) => c === 1 ? 'source' : 'sources',
    // Dashboard překlady
    dash_welcome: "Bienvenue, Directeur",
    dash_my_shop: "Ma boutique principale",
    dash_tracked: "Tableaux personnalisés & Analyse de la concurrence",
    dash_add_competitor: "+ Ajouter un concurrent",
    dash_no_competitors: "Vous ne suivez encore aucun concurrent.",
    dash_pro_badge: "Fonctionnalité Premium"
  },
  es: { 
    title: "Barómetro de E-shops", subtitle: "Puntuación de sentimiento científicamente respaldada y agregada de fuentes independientes.", rank: "Rango", subject: "Sujeto e Identidad", score: "Puntuación Global", pros: "Positivos Clave", cons: "Negativos Clave", missing: "Sin datos", empty: "El índice está vacío actualmente.", footer: "Proyecto Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'fuente' : 'fuentes',
    dash_welcome: "Bienvenido, Director", dash_my_shop: "Mi E-shop principal", dash_tracked: "Paneles personalizados y Análisis de la competencia", dash_add_competitor: "+ Añadir competidor", dash_no_competitors: "Aún no sigues a ninguna competencia.", dash_pro_badge: "Función Premium"
  },
  it: { 
    title: "Barometro degli E-commerce", subtitle: "Punteggio di sentiment supportato scientificamente da fonti indipendenti.", rank: "Rango", subject: "Soggetto e Identità", score: "Punteggio Globale", pros: "Punti Positivi", cons: "Punti Negativi", missing: "Nessun dato", empty: "L'indice è attualmente vuoto.", footer: "Progetto Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'fonte' : 'fonti',
    dash_welcome: "Benvenuto, Direttore", dash_my_shop: "Il mio E-commerce principale", dash_tracked: "Bacheche personalizzate e Analisi dei competitor", dash_add_competitor: "+ Aggiungi competitor", dash_no_competitors: "Non stai ancora seguendo alcun competitor.", dash_pro_badge: "Funzione Premium"
  },
  sk: { 
    title: "Barometer E-shopov", subtitle: "Vedecky podložené sentiment skóre agregované z nezávislých zdrojov.", rank: "Poradie", subject: "Subjekt & Identita", score: "Global Skóre", pros: "Kľúčové Pozitíva", cons: "Kľúčové Negatíva", missing: "Dáta chýbajú", empty: "Kartotéka je momentálne prázdna.", footer: "Projekt Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'zdroj' : (c >= 2 && c <= 4) ? 'zdroje' : 'zdrojov',
    dash_welcome: "Vitajte, pán riaditeľ", dash_my_shop: "Môj hlavný E-shop", dash_tracked: "Vlastné nástenky & Analýza konkurencie", dash_add_competitor: "+ Pridať sledovaný subjekt", dash_no_competitors: "Zatiaľ nesledujete žiadnu konkurenciu.", dash_pro_badge: "Prémiová funkcia"
  },
  pl: { 
    title: "Barometr E-sklepów", subtitle: "Naukowo poparty wynik sentymentu agregowany z niezależnych źródeł.", rank: "Ranga", subject: "Podmiot i Tożsamość", score: "Wynik Globalny", pros: "Kluczowe Pozytywy", cons: "Kluczowe Negatywy", missing: "Brak danych", empty: "Indeks jest obecnie pusty.", footer: "Projekt Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'źródło' : 'źródła',
    dash_welcome: "Witamy, Dyrektorze", dash_my_shop: "Mój główny E-sklep", dash_tracked: "Własne tablice i Analiza konkurencji", dash_add_competitor: "+ Dodaj obserwowany podmiot", dash_no_competitors: "Nie obserwujesz jeszcze żadnej konkurencji.", dash_pro_badge: "Funkcja Premium"
  },
  hu: { 
    title: "Webáruház Barométer", subtitle: "Független forrásokból összesített, tudományosan megalapozott hangulatpontszám.", rank: "Helyezés", subject: "Tárgy és Identitás", score: "Globális Pontszám", pros: "Fő Pozitívumok", cons: "Fő Negatívumok", missing: "Nincs adat", empty: "Az index jelenleg üres.", footer: "Bouvard & Pécuchet Projekt • Ember v1.2", sources: (c: number) => 'forrás',
    dash_welcome: "Üdvözlöm, Igazgató Úr", dash_my_shop: "Fő Webáruházam", dash_tracked: "Egyéni táblák és Versenytárs elemzés", dash_add_competitor: "+ Megfigyelt alany hozzáadása", dash_no_competitors: "Még nem követ egyetlen versenytársat sem.", dash_pro_badge: "Prémium funkció"
  },
  sv: { 
    title: "E-handelsbarometer", subtitle: "Vetenskapligt underbyggt sentimentsbetyg från oberoende källor.", rank: "Rang", subject: "Subjekt & Identitet", score: "Globalt Betyg", pros: "Viktiga Positiva", cons: "Viktiga Negativa", missing: "Ingen data", empty: "Indexet är för närvarande tomt.", footer: "Projekt Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'källa' : 'källor',
    dash_welcome: "Välkommen, Direktör", dash_my_shop: "Min huvudsakliga E-handel", dash_tracked: "Anpassade paneler & Konkurrentanalys", dash_add_competitor: "+ Lägg till konkurrent", dash_no_competitors: "Du följer inte några konkurrenter ännu.", dash_pro_badge: "Premiumfunktion"
  },
  fi: { 
    title: "Verkkokauppabarometri", subtitle: "Tieteellisesti perusteltu tunneluokitus riippumattomista lähteistä.", rank: "Sija", subject: "Kohde ja Identiteetti", score: "Globaali Pisteet", pros: "Keskeiset Positiiviset", cons: "Keskeiset Negatiiviset", missing: "Ei tietoja", empty: "Indeksi on tällä hetkellä tyhjä.", footer: "Projekti Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'lähde' : 'lähteitä',
    dash_welcome: "Tervetuloa, Johtaja", dash_my_shop: "Pääverkkokauppani", dash_tracked: "Omat taulut & Kilpailija-analyysi", dash_add_competitor: "+ Lisää kilpailija", dash_no_competitors: "Et seuraa vielä yhtään kilpailijaa.", dash_pro_badge: "Premium-ominaisuus"
  },
  no: { 
    title: "E-handelsbarometer", subtitle: "Vitenskapelig underbygget sentiment-score fra uavhengige kilder.", rank: "Rangering", subject: "Subjekt & Identitet", score: "Global Score", pros: "Viktige Positive", cons: "Viktige Negative", missing: "Ingen data", empty: "Indeksen er for øyeblikket tom.", footer: "Prosjekt Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'kilde' : 'kilder',
    dash_welcome: "Velkommen, Direktør", dash_my_shop: "Min nettbutikk", dash_tracked: "Egendefinerte tavler og Konkurrentanalyse", dash_add_competitor: "+ Legg til konkurrent", dash_no_competitors: "Du følger ingen konkurrenter ennå.", dash_pro_badge: "Premium-funksjon"
  },
  da: { 
    title: "E-handelsbarometer", subtitle: "Videnskabeligt underbygget sentimentscore fra uafhængige kilder.", rank: "Rang", subject: "Subjekt & Identitet", score: "Global Score", pros: "Vigtige Positive", cons: "Vigtige Negative", missing: "Ingen data", empty: "Indekset er i øjeblikket tomt.", footer: "Projekt Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'kilde' : 'kilder',
    dash_welcome: "Velkommen, Direktør", dash_my_shop: "Min primære E-shop", dash_tracked: "Brugerdefinerede tavler & Konkurrentanalyse", dash_add_competitor: "+ Tilføj konkurrent", dash_no_competitors: "Du følger endnu ikke nogen konkurrenter.", dash_pro_badge: "Premium-funktion"
  },
  nl: { 
    title: "E-commerce Barometer", subtitle: "Wetenschappelijk onderbouwde sentimentscore uit onafhankelijke bronnen.", rank: "Rang", subject: "Subject & Identiteit", score: "Globale Score", pros: "Belangrijkste Positieve", cons: "Belangrijkste Negatieve", missing: "Geen gegevens", empty: "De index is momenteel leeg.", footer: "Project Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'bron' : 'bronnen',
    dash_welcome: "Welkom, Directeur", dash_my_shop: "Mijn hoofd E-commerce", dash_tracked: "Aangepaste borden & Concurrentieanalyse", dash_add_competitor: "+ Concurrent toevoegen", dash_no_competitors: "U volgt nog geen concurrenten.", dash_pro_badge: "Premium functie"
  },
  ro: { 
    title: "Barometrul Magazinelor Online", subtitle: "Scor de sentiment susținut științific, agregat din surse independente.", rank: "Rang", subject: "Subiect & Identitate", score: "Scor Global", pros: "Pozitive Cheie", cons: "Negative Cheie", missing: "Fără date", empty: "Indexul este momentan gol.", footer: "Proiect Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'sursă' : 'surse',
    dash_welcome: "Bun venit, Director", dash_my_shop: "Magazinul meu principal", dash_tracked: "Panouri personalizate și Analiza concurenței", dash_add_competitor: "+ Adaugă concurent", dash_no_competitors: "Încă nu urmăriți niciun concurent.", dash_pro_badge: "Funcție Premium"
  },
  hr: { 
    title: "Barometar E-trgovina", subtitle: "Znanstveno utemeljena ocjena sentimenta iz neovisnih izvora.", rank: "Rang", subject: "Subjekt i Identitet", score: "Globalna Ocjena", pros: "Ključne Pozitivne", cons: "Ključne Negativne", missing: "Nema podataka", empty: "Indeks je trenutno prazan.", footer: "Projekt Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'izvor' : 'izvora',
    dash_welcome: "Dobrodošli, Direktore", dash_my_shop: "Moja glavna E-trgovina", dash_tracked: "Prilagođene ploče i Analiza konkurencije", dash_add_competitor: "+ Dodaj konkurenta", dash_no_competitors: "Još ne pratite nijednog konkurenta.", dash_pro_badge: "Premium značajka"
  },
  sl: { 
    title: "Barometer Spletnih Trgovin", subtitle: "Znanstveno utemeljena ocena razpoloženja iz neodvisnih virov.", rank: "Rang", subject: "Subjekt in Identiteta", score: "Globalna Ocena", pros: "Ključne Pozitivne", cons: "Ključne Negativne", missing: "Ni podatkov", empty: "Indeks je trenutno prazen.", footer: "Projekt Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'vir' : 'virov',
    dash_welcome: "Dobrodošli, Direktor", dash_my_shop: "Moja glavna Spletna trgovina", dash_tracked: "Nadzorne plošče in Analiza konkurence", dash_add_competitor: "+ Dodaj konkurenta", dash_no_competitors: "Trenutno ne spremljate nobenih konkurentov.", dash_pro_badge: "Premium funkcija"
  },
  pt: { 
    title: "Barómetro de Lojas Online", subtitle: "Pontuação de sentimento cientificamente apoiada por fontes independentes.", rank: "Posição", subject: "Sujeito e Identidade", score: "Pontuação Global", pros: "Positivos Principais", cons: "Negativos Principais", missing: "Sem dados", empty: "O índice está atualmente vazio.", footer: "Projeto Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'fonte' : 'fontes',
    dash_welcome: "Bem-vindo, Diretor", dash_my_shop: "Minha Loja Principal", dash_tracked: "Painéis Personalizados e Análise de Concorrência", dash_add_competitor: "+ Adicionar Concorrente", dash_no_competitors: "Você ainda não segue nenhum concorrente.", dash_pro_badge: "Recurso Premium"
  },
  ga: { 
    title: "Baraiméadar Ríomhshiopaí", subtitle: "Scór meoin atá tacaithe go heolaíoch ó fhoinsí neamhspleácha.", rank: "Rang", subject: "Ábhar & Féiniúlacht", score: "Scór Domhanda", pros: "Príomhdhearfacha", cons: "Príomhdhiúltacha", missing: "Gan sonraí", empty: "Tá an t-innéacs folamh faoi láthair.", footer: "Tionscadal Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'foinse' : 'foinsí',
    dash_welcome: "Fáilte, a Stiúrthóir", dash_my_shop: "Mo Phríomh-Ríomhshiopa", dash_tracked: "Cláir Shaincheaptha & Anailís Iomaíochta", dash_add_competitor: "+ Cuir Iomaitheoir Leis", dash_no_competitors: "Níl tú ag leanúint aon iomaitheoirí go fóill.", dash_pro_badge: "Gné Phréimhe"
  },
  bg: { 
    title: "Барометър на Е-магазините", subtitle: "Научно обоснован рейтинг на настроенията от независими източници.", rank: "Ранг", subject: "Обект и Идентичност", score: "Глобален Резултат", pros: "Ключови Позитиви", cons: "Ключови Негативи", missing: "Няма данни", empty: "В момента индексът е празен.", footer: "Проект Bouvard & Pécuchet • Ember v1.2", sources: (c: number) => c === 1 ? 'източник' : 'източника',
    dash_welcome: "Добре дошли, Директоре", dash_my_shop: "Моят основен Е-магазин", dash_tracked: "Персонализирани табла и Анализ на конкуренцията", dash_add_competitor: "+ Добави конкурент", dash_no_competitors: "Все още не следвате конкуренти.", dash_pro_badge: "Премиум функция"
  }
};

export type LanguageCode = keyof typeof dictionaries;