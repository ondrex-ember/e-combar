// lib/golem/trustedshops.ts

export async function fetchTrustedShopsReviews(tsId: string) {
  let allReviews: any[] = [];
  let page = 1;
  const MAX_PAGES = 20; // 20 stránek = cca 200 nejnovějších recenzí

  while (page <= MAX_PAGES) {
    // URL nyní obsahuje dynamický parametr stránky (?page=...)
    const url = `https://api.trustedshops.com/rest/public/v2/shops/${tsId}/reviews.json?page=${page}`;
    
    const response = await fetch(url);
    if (!response.ok) {
      // Pokud spadne hned první stránka, je špatné ID. Pokud spadne 15. stránka, prostě jen už nejsou data.
      if (page === 1) throw new Error(`Nelze stáhnout data. Zkontrolujte TSID: ${tsId}`);
      break; 
    }
    
    const json = await response.json();
    const reviews = json?.response?.data?.shop?.reviews;
    
    // Pokud nám API vrátí prázdnou stránku, e-shop už nemá další recenze -> končíme těžení
    if (!reviews || !Array.isArray(reviews) || reviews.length === 0) {
      break; 
    }

    const formatted = reviews.map((r: any) => ({
      original_id: r.UID || Math.random().toString(),
      author: 'Ověřený zákazník (TS)', 
      rating: parseFloat(r.mark), 
      pros: r.comment || '', 
      cons: '', 
      summary: r.comment || '',
      date: r.creationDate
    }));
    
    allReviews = [...allReviews, ...formatted];
    page++;
  }

  return allReviews;
}
