import { XMLParser } from 'fast-xml-parser';

export async function fetchHeurekaReviews(feedUrl: string) {
  try {
    // 1. Golem stáhne surové XML od Heureky
    const response = await fetch(feedUrl);
    if (!response.ok) throw new Error(`Chyba stahování: ${response.status}`);
    const xmlData = await response.text();

    // 2. Nastavení překladače (ignorujeme zbytečnosti, zajímá nás text)
    const parser = new XMLParser({
      ignoreAttributes: true,
      parseTagValue: true, // Automaticky vyčistí CDATA tagy
    });

    // 3. Překlad XML -> JSON
    const parsedObj = parser.parse(xmlData);

    // Heureka balí data do <reviews><review>...</review></reviews>
    // Pozor: Pokud je recenze jen jedna, parser vrátí objekt. My chceme vždy pole (Array).
    const rawReviews = parsedObj.reviews?.review || [];
    const reviewsArray = Array.isArray(rawReviews) ? rawReviews : [rawReviews];

    // 4. NORMALIZACE: Překlad do "E-comBar" jazyka
    const normalizedReviews = reviewsArray.map((r: any) => {
      // Očištění textů od mezer navíc
      const pros = r.pros ? String(r.pros).trim() : null;
      const cons = r.cons ? String(r.cons).trim() : null;
      const summary = r.summary ? String(r.summary).trim() : null;

      // Spojíme vše do jednoho textu pro naši AI (pokud je summary, dáme ho, jinak spojíme klady a zápory)
      let combinedText = summary || "";
      if (!combinedText && (pros || cons)) {
        combinedText = `Klady: ${pros || '-'}. Zápory: ${cons || '-'}`;
      }

      return {
        original_id: String(r.rating_id), // ID recenze pro kontrolu duplicit
        author: "Ověřený zákazník", // Heureka XML často neposílá jména
        date: new Date(r.unix_timestamp * 1000).toISOString(), // Převod Unix času na klasické datum
        rating: parseFloat(r.total_rating), // Skóre 1 až 5
        is_recommended: r.recommends === 1,
        pros: pros,
        cons: cons,
        text: combinedText, // Plný text pro AI analýzu
      };
    });

    return normalizedReviews;

  } catch (error) {
    console.error("❌ Heureka Adapter selhal:", error);
    return [];
  }
}
