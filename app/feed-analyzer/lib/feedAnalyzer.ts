import { 
  ProductFeedItem, 
  FeedHealthReport, 
  ProductDistribution, 
  TitleAnalysis 
} from './feedTypes';

export class FeedAnalyzer {
  /**
   * Hlavní analýza zdraví feedu
   */
  analyze(products: ProductFeedItem[]): FeedHealthReport {
    const missingAttributes = this.analyzeMissingAttributes(products);
    const qualityIssues = this.analyzeQualityIssues(products);
    const recommendations = this.generateRecommendations(products, missingAttributes, qualityIssues);
    
    // Výpočet celkového skóre (0-100)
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

  /**
   * Analýza distribuce produktů (pro grafy)
   */
  analyzeDistribution(products: ProductFeedItem[]): ProductDistribution {
    const categories: Record<string, number> = {};
    const brands: Record<string, number> = {};

    products.forEach(p => {
      const cat = p.category || 'Uncategorized';
      categories[cat] = (categories[cat] || 0) + 1;

      const brand = p.brand || 'Unknown Brand';
      brands[brand] = (brands[brand] || 0) + 1;
    });

    return { categories, brands };
  }

  /**
   * Analýza kvality titulků
   */
  analyzeTitles(products: ProductFeedItem[]): TitleAnalysis {
    let shortTitles = 0;
    let longTitles = 0;
    const commonWords: Record<string, number> = {};

    products.forEach(p => {
      if (p.title.length < 20) shortTitles++;
      if (p.title.length > 120) longTitles++;
    });

    return { shortTitles, longTitles, commonWords };
  }

  // --- PRIVÁTNÍ POMOCNÉ METODY ---

  private analyzeMissingAttributes(products: ProductFeedItem[]) {
    const missing = { ean: 0, brand: 0, category: 0, description: 0, image: 0 };
    products.forEach(p => {
      if (!p.ean) missing.ean++;
      if (!p.brand) missing.brand++;
      if (!p.category) missing.category++;
      if (!p.description) missing.description++;
      if (!p.image_link) missing.image++;
    });
    return missing;
  }

  private analyzeQualityIssues(products: ProductFeedItem[]) {
    return {
      shortTitles: products.filter(p => p.title.length < 25).length,
      missingDescriptions: products.filter(p => !p.description || p.description.length < 50).length,
      duplicateIds: 0 // Zde by mohla být logika pro kontrolu duplicit
    };
  }

  private generateRecommendations(products: ProductFeedItem[], missing: any, quality: any) {
    const recs: any[] = [];
    const total = products.length;

    if (missing.ean > 0) {
      recs.push({
        priority: 'CRITICAL',
        market: 'PL',
        text: `Chybějící EAN (GTIN) u ${Math.round((missing.ean / total) * 100)}% produktů.`,
        solution: 'Polské Ceneo vás bez EANu nespáruje. Doplňte jej pro expanzi do PL.',
        impact: 'Kritický - Ztráta polského trhu'
      });
    }

    if (missing.category > 0) {
      recs.push({
        priority: 'HIGH',
        market: 'CZ/SK',
        text: `Absence kategorií u ${missing.category} položek.`,
        solution: 'Doplňte CATEGORYTEXT dle specifikace Heureky pro správné zařazení.',
        impact: 'Střední - Špatné párování kategorií'
      });
    }

    if (quality.shortTitles > 0) {
      recs.push({
        priority: 'MEDIUM',
        market: 'ALL',
        text: 'Detekovány příliš krátké názvy produktů.',
        solution: 'Použijte strukturu: [Výrobce] + [Produktová řada] + [Parametry].',
        impact: 'Nízký - Nižší CTR'
      });
    }

    return recs;
  }

  private calculateOverallScore(missing: any, quality: any, total: number): number {
    if (total === 0) return 0;
    let penalty = 0;
    penalty += (missing.ean / total) * 40; // EAN má velkou váhu
    penalty += (missing.category / total) * 20;
    penalty += (quality.shortTitles / total) * 10;
    
    return Math.max(0, Math.min(100, 100 - penalty));
  }

  private isValidProduct(p: ProductFeedItem): boolean {
    return !!(p.id && p.title && p.link && p.price);
  }
}
