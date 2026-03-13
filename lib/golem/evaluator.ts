// lib/golem/evaluator.ts

export function evaluateReviewsWithoutAI(reviews: any[]) {
  if (!reviews || reviews.length === 0) {
    return { score: "0.0", top_pros: [], top_cons: [], reviews_count: 0 };
  }

  // 1. Výpočet skóre (Průměr hvězdiček 1-5 vynásobíme 2 pro škálu 0-10)
  const totalStars = reviews.reduce((sum, r) => sum + r.rating, 0);
  const averageStars = totalStars / reviews.length;
  const finalScore = (averageStars * 2).toFixed(1);

  // 2. Extrakce nejlepších a nejhorších textů
  const allPros = reviews.filter(r => r.rating >= 4 && r.pros && r.pros.length > 5).map(r => r.pros);
  const allCons = reviews.filter(r => r.rating <= 3 && r.cons && r.cons.length > 5).map(r => r.cons);

  // Vybere 2 nejdelší unikátní texty
  const pickTopTexts = (textsArray: string[], count: number) => {
    const unique = Array.from(new Set(textsArray));
    return unique.sort((a, b) => b.length - a.length).slice(0, count);
  };

  const finalPros = pickTopTexts(allPros, 2);
  const finalCons = pickTopTexts(allCons, 2);

  if (finalCons.length === 0) finalCons.push("Nebyly zjištěny žádné opakující se problémy.");
  if (finalPros.length === 0) finalPros.push("Zákazníci neuvádějí žádné konkrétní klady.");

  return {
    score: finalScore,
    top_pros: finalPros,
    top_cons: finalCons,
    reviews_count: reviews.length
  };
}
