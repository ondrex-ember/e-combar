analyze(products: ProductFeedItem[]): FeedHealthReport {
  // 1. Spustíme hloubkové kontroly specifické pro regiony
  const missingAttributes = this.analyzeMissingAttributes(products);
  const qualityIssues = this.analyzeQualityIssues(products);
  
  // 2. Vygenerujeme doporučení na základě "Expert Know-how" pro CZ/SK, PL a DE
  const recommendations = this.generateRecommendations(products, missingAttributes, qualityIssues);
  
  // 3. Výpočet skóre (přidali jsme váhu u kritických chyb jako EAN)
  const overallScore = this.calculateOverallScore(missingAttributes, qualityIssues, products.length);
  
  return {
    overview: {
      totalProducts: products.length,
      validProducts: products.filter(p => this.isValidProduct(p)).length,
      invalidProducts: products.filter(p => !this.isValidProduct(p)).length,
      overallScore,
      lastAnalyzed: new Date(),
    },
    missingAttributes,
    qualityIssues,
    recommendations,
  };
}

// --- POMOCNÉ METODY S MEZINÁRODNÍ LOGIKOU ---

private analyzeMissingAttributes(products: ProductFeedItem[]) {
  const missing = {
    ean: 0,
    brand: 0,
    category: 0,
    description: 0,
    image: 0
  };

  products.forEach(p => {
    if (!p.ean) missing.ean++;
    if (!p.brand) missing.brand++;
    if (!p.category) missing.category++;
    if (!p.description) missing.description++;
    if (!p.image_link) missing.image++;
  });

  return missing;
}

private generateRecommendations(products: ProductFeedItem[], missing: any, quality: any) {
  const recs: any[] = [];
  const total = products.length;

  // 🇵🇱 POLSKO (Ceneo/Allegro) SPECIFIKA
  if (missing.ean > 0) {
    const eanPercent = Math.round((missing.ean / total) * 100);
    recs.push({
      priority: 'CRITICAL',
      market: 'PL',
      text: `Chybějící EAN (GTIN) u ${eanPercent}% produktů.`,
      solution: 'Polské Ceneo vás bez EANu vůbec nespáruje. Konverze budou na nule.',
      impact: 'Vysoký - Ztráta polského trhu'
    });
  }

  // 🇨🇿 / 🇸🇰 ČESKO & SLOVENSKO (Heureka/Shoptet) SPECIFIKA
  if (missing.category > 0) {
    recs.push({
      priority: 'HIGH',
      market: 'CZ/SK',
      text: `Absence CATEGORYTEXT (kategorie) u ${missing.category} položek.`,
      solution: 'Doplňte přesný strom kategorií dle Heureky, jinak produkty skončí v sekci "Ostatní".',
      impact: 'Střední - Špatné zařazení do kategorií'
    });
  }

  // 🇩🇪 NĚMECKO & GLOBAL (Google Ads/Idealo)
  if (missing.brand > 0) {
    recs.push({
      priority: 'HIGH',
      market: 'DE/Global',
      text: `Chybějící Značka (Brand) u ${missing.brand} produktů.`,
      solution: 'Google vyžaduje buď [Značka + EAN] nebo [Značka + MPN]. Bez toho zamítne inzerci.',
      impact: 'Kritický - Zamítnutí v Google Merchant Center'
    });
  }

  // 💡 TIP PRO TITULKY (Obecné)
  if (quality.shortTitles > 0) {
    recs.push({
      priority: 'MEDIUM',
      market: 'ALL',
      text: 'Krátké názvy produktů detekovány.',
      solution: 'Využijte strukturu: [Značka] + [Produkt] + [Parametr]. Zvýšíte CTR o desítky procent.',
      impact: 'Nízký - Zlepšení proklikovosti'
    });
  }

  return recs;
}
