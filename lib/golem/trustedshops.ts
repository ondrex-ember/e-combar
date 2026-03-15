// lib/golem/trustedshops.ts

export async function fetchTrustedShopsReviews(tsId: string) {
  // Oficiální veřejný endpoint Trusted Shops pro JSON data
  const url = `https://api.trustedshops.com/rest/public/v2/shops/${tsId}/reviews.json`;
  
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error(`Nelze stáhnout data z Trusted Shops API. Zkontrolujte TSID: ${tsId}`);
  }
  
  const json = await response.json();
  const reviews = json?.response?.data?.shop?.reviews;
  
  if (!reviews || !Array.isArray(reviews)) {
    return [];
  }

  // Přeložíme to do našeho univerzálního Golem formátu (stejného jako má Heureka)
  return reviews.map((r: any) => ({
    original_id: r.UID || Math.random().toString(), // Unikátní ID recenze
    author: 'Ověřený zákazník (TS)', // TS ve veřejném API jména často maskuje
    rating: parseFloat(r.mark), // Převod např. "5.00" na 5.0
    pros: r.comment || '', // TS nemá oddělené klady/zápory, vše je v komentáři
    cons: '', 
    summary: r.comment || '',
    date: r.creationDate
  }));
}
