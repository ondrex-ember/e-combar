export function evaluateReviewsWithoutAI(reviews: any[]) {
  if (!reviews || reviews.length === 0) {
    return { score: "0.0", top_pros: [], top_cons: [], reviews_count: 0 };
  }

  // 1. BEZPEČNÝ VÝPOČET SKÓRE
  // Vybereme pouze ty recenze, které mají skutečné číslo (ignorujeme NaN a prázdné)
  const validRatings = reviews.filter(r => typeof r.rating === 'number' && !isNaN(r.rating) && r.rating > 0);
  
  let finalScore = "0.0";
  if (validRatings.length > 0) {
    const totalStars = validRatings.reduce((sum, r) => sum + r.rating, 0);
    const averageStars = totalStars / validRatings.length;
    finalScore = (averageStars * 2).toFixed(1); // Převod z 1-5 na 0-10
  }

  // 2. Extrakce nejlepších a nejhorších textů
  const allPros = reviews.filter(r => r.rating >= 4 && r.pros && r.pros.length > 5).map(r => r.pros);
  const allCons = reviews.filter(r => r.rating <= 3 && r.cons && r.cons.length > 5).map(r => r.cons);

  const pickTopTexts = (textsArray: string[], count: number) => {
    const unique = Array.from(new Set(textsArray));
    return unique.sort((a, b) => b.length - a.length).slice(0, count);
  };

  const finalPros = pickTopTexts(allPros, 10);
  const finalCons = pickTopTexts(allCons, 10);

  if (finalCons.length === 0) finalCons.push("Nebyly zjištěny žádné opakující se problémy.");
  if (finalPros.length === 0) finalPros.push("Zákazníci neuvádějí žádné konkrétní klady.");

  return {
    score: finalScore,
    top_pros: finalPros,
    top_cons: finalCons,
    reviews_count: reviews.length // Necháme původních 500, ať klient vidí objem dat
  };
}
