import { 
  ProductFeedItem, 
  FeedHealthReport, 
  ProductDistribution, 
  TitleAnalysis,
  RecommendationItem
} from './feedTypes';

export class FeedAnalyzer {
  analyze(products: ProductFeedItem[]): FeedHealthReport {
    const missingAttributes = this.analyzeMissingAttributes(products);
    const qualityIssues = this.analyzeQualityIssues(products);
    const recommendations = this.generateRecommendations(products, missingAttributes, qualityIssues);
    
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
    const total = products.length;
    const catMap: Record<string, { count: number; totalBasePrice: number }> = {};
    const brandMap: Record<string, number> = {};
    const availabilityMap = {
      'in stock': 0,
      'out of stock': 0,
      'preorder': 0,
      'backorder': 0,
      'unknown': 0
    };

    products.forEach(p => {
      // Kategorie
      const cat = p.google_product_category || 'Uncategorized';
      if (!catMap[cat]) catMap[cat] = { count: 0, totalBasePrice: 0 };
      catMap[cat].count++;
      catMap[cat].totalBasePrice += parseFloat(p.price) || 0;

      // Značky
      const brand = p.brand || 'Unknown';
      brandMap[brand] = (brandMap[brand] || 0) + 1;

      // Dostupnost
      if (p.availability === 'in stock') availabilityMap['in stock']++;
      else if (p.availability === 'out of stock') availabilityMap['out of stock']++;
      else if (p.availability === 'preorder') availabilityMap['preorder']++;
      else if (p.availability === 'backorder') availabilityMap['backorder']++;
      else availabilityMap['unknown']++;
    });

    return {
      byCategory: Object.entries(catMap).map(([name, data]) => ({
        name,
        count: data.count,
        percentage: total > 0 ? (data.count / total) * 100 : 0,
        avgPrice: data.count > 0 ? data.totalBasePrice / data.count : 0
      })),
      byBrand: Object.entries(brandMap).map(([name, count]) => ({
        name,
        count,
        percentage: total > 0 ? (count / total) * 100 : 0
      })),
      byPriceRange: [], // Implementace dle potřeby
      byAvailability: availabilityMap
    };
  }

  analyzeTitles(products: ProductFeedItem[]): TitleAnalysis {
    const total = products.length;
    let totalLength = 0;
    const patterns = { withBrand: 0, withColor: 0, withSize: 0, withPrice: 0 };

    products.forEach(p => {
      totalLength += p.title.length;
      if (p.brand && p.title.toLowerCase().includes(p.brand.toLowerCase())) patterns.withBrand++;
      if (p.color && p.title.toLowerCase().includes(p.color.toLowerCase())) patterns.withColor++;
      if (p.size && p.title.toLowerCase().includes(p.size.toLowerCase())) patterns.withSize++;
    });

    return {
      averageLength: total > 0 ? totalLength / total : 0,
      lengthDistribution: [],
      patterns,
      suggestions: []
    };
  }

  // --- PRIVÁTNÍ METODY STRICKTNĚ DLE feedTypes.ts ---

  private analyzeMissingAttributes(products: ProductFeedItem[]) {
    return {
      critical: {
        missingGTIN: products.filter(p => !p.gtin).length,
        missingBrand: products.filter(p => !p.brand).length,
        missingMPN: products.filter(p => !p.mpn).length,
        missingImages: products.filter(p => !p.image_link).length,
        missingIdentifiers: products.filter(p => !p.gtin && !p.mpn && !p.brand).length,
      },
      recommended: {
        missingDescriptions: products.filter(p => !p.description).length,
        missingCategories: products.filter(p => !p.google_product_category).length,
        missingColors: products.filter(p => !p.color).length,
        missingSizes: products.filter(p => !p.size).length,
      }
    };
  }

  private analyzeQualityIssues(products: ProductFeedItem[]) {
    return {
      titleIssues: {
        tooShort: products.filter(p => p.title.length < 25).length,
        tooLong: products.filter(p => p.title.length > 150).length,
        missingBrand: products.filter(p => p.brand && !p.title.toLowerCase().includes(p.brand.toLowerCase())).length,
      },
      descriptionIssues: {
        tooShort: products.filter(p => p.description && p.description.length < 100).length,
        missing: products.filter(p => !p.description).length,
      },
      imageIssues: {
        missing: products.filter(p => !p.image_link).length,
        potentiallyBroken: 0,
      },
      priceIssues: {
        invalidFormat: products.filter(p => isNaN(parseFloat(p.price))).length,
        zeroPrices: products.filter(p => parseFloat(p.price) === 0).length,
        missing: products.filter(p => !p.price).length,
      }
    };
  }

  private generateRecommendations(products: ProductFeedItem[], missing: any, quality: any): RecommendationItem[] {
    const recs: RecommendationItem[] = [];
    const total = products.length;

    if (missing.critical.missingGTIN > 0) {
      recs.push({
        priority: 'critical',
        category: 'attributes',
        issue: 'Chybějící GTIN (EAN)',
        affectedProducts: missing.critical.missingGTIN,
        impact: 'Zásadní omezení viditelnosti v Google Shopping',
        action: 'Doplňte EAN kódy od výrobců.'
      });
    }

    return recs;
  }

  private calculateOverallScore(missing: any, quality: any, total: number): number {
    if (total === 0) return 0;
    let penalty = 0;
    penalty += (missing.critical.missingGTIN / total) * 50;
    penalty += (quality.titleIssues.tooShort / total) * 10;
    return Math.max(0, Math.min(100, 100 - penalty));
  }

  private isValidProduct(p: ProductFeedItem): boolean {
    return !!(p.id && p.title && p.link && p.price);
  }
}
