import { 
  ProductFeedItem, 
  FeedHealthReport, 
  ProductDistribution, 
  TitleAnalysis 
} from './feedTypes';

export class FeedAnalyzer {
  analyze(products: ProductFeedItem[]): FeedHealthReport {
    const missingAttributes = this.analyzeMissingAttributes(products);
    const qualityIssues = this.analyzeQualityIssues(products);
    const recommendations = this.generateRecommendations(products, missingAttributes, qualityIssues);
    
    // Výpočet skóre na základě kritických chyb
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

  analyzeTitles(products: ProductFeedItem[]): TitleAnalysis {
    let shortTitles = 0;
    let longTitles = 0;
    products.forEach(p => {
      if (p.title.length < 20) shortTitles++;
      if (p.title.length > 120) longTitles++;
    });
    return { shortTitles, longTitles, commonWords: {} };
  }

  // --- PRIVÁTNÍ METODY UPRAVENÉ DLE TVÉHO INTERFACE ---

  private analyzeMissingAttributes(products: ProductFeedItem[]) {
    const stats = {
      critical: {
        missingGTIN: 0,
        missingBrand: 0,
        missingMPN: 0,
        missingImages: 0,
        missingIdentifiers: 0,
      },
      recommended: {
        missingDescriptions: 0,
        missingCategories: 0,
        missingColors: 0,
        missingSizes: 0,
      }
    };

    products.forEach(p => {
      // Kritické (podle tvého interface)
      if (!p.ean) stats.critical.missingGTIN++;
      if (!p.brand) stats.critical.missingBrand++;
      if (!p.image_link) stats.critical.missingImages++;
      if (!p.id) stats.critical.missingIdentifiers++;
      // MPN (Manufacturer Part Number) - pokud ho nemáme v parseru, necháme 0 nebo mapujeme
      
      // Doporučené
      if (!p.description) stats.recommended.missingDescriptions++;
      if (!p.category) stats.recommended.missingCategories++;
    });

    return stats;
  }

  private analyzeQualityIssues(products: ProductFeedItem[]) {
    // Tady předpokládám strukturu dle tvého dashboardu, 
    // pokud by to házelo chybu, musíme upravit i toto.
    return {
      shortTitles: products.filter(p => p.title.length < 25).length,
      missingDescriptions: products.filter(p => !p.description || p.description.length < 50).length,
      duplicateIds: 0 
    };
  }

  private generateRecommendations(products: ProductFeedItem[], missing: any, quality: any) {
    const recs: any[] = [];
    const total = products.length;
    if (total === 0) return [];

    if (missing.critical.missingGTIN > 0) {
      recs.push({
        priority: 'CRITICAL',
        text: `Chybějící EAN (GTIN) u ${Math.round((missing.critical.missingGTIN / total) * 100)}% produktů.`,
        solution: 'Doplňte čárové kódy, bez nich vás srovnávače nebudou párovat.',
        impact: 'Vysoký'
      });
    }

    if (missing.recommended.missingCategories > 0) {
      recs.push({
        priority: 'MEDIUM',
        text: `Kategorie chybí u ${missing.recommended.missingCategories} položek.`,
        solution: 'Nastavte správný CATEGORYTEXT pro lepší dohledatelnost.',
        impact: 'Střední'
      });
    }

    return recs;
  }

  private calculateOverallScore(missing: any, quality: any, total: number): number {
    if (total === 0) return 0;
    let penalty = 0;
    // Kritické chyby mají velkou váhu
    penalty += (missing.critical.missingGTIN / total) * 50;
    penalty += (missing.critical.missingBrand / total) * 20;
    penalty += (quality.shortTitles / total) * 10;
    
    return Math.max(0, Math.min(100, 100 - penalty));
  }

  private isValidProduct(p: ProductFeedItem): boolean {
    return !!(p.id && p.title && p.link && p.price);
  }
}
