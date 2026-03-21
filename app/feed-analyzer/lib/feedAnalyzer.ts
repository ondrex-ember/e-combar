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
        validProducts: products.filter(p => this.isValid(p)).length,
        invalidProducts: products.filter(p => !this.isValid(p)).length,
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
    const catMap: Record<string, { count: number; price: number }> = {};
    const brandMap: Record<string, number> = {};
    const availMap = { 'in stock': 0, 'out of stock': 0, 'preorder': 0, 'backorder': 0, 'unknown': 0 };

    products.forEach(p => {
      const c = p.google_product_category || 'Uncategorized';
      if (!catMap[c]) catMap[c] = { count: 0, price: 0 };
      catMap[c].count++;
      catMap[c].price += parseFloat(p.price) || 0;

      const b = p.brand || 'Unknown';
      brandMap[b] = (brandMap[b] || 0) + 1;

      const a = p.availability || 'unknown';
      if (a in availMap) availMap[a as keyof typeof availMap]++;
      else availMap.unknown++;
    });

    return {
      byCategory: Object.entries(catMap).map(([name, d]) => ({
        name, count: d.count, percentage: (d.count / total) * 100, avgPrice: d.price / d.count
      })),
      byBrand: Object.entries(brandMap).map(([name, count]) => ({
        name, count, percentage: (count / total) * 100
      })),
      byPriceRange: [],
      byAvailability: availMap
    };
  }

  analyzeTitles(products: ProductFeedItem[]): TitleAnalysis {
    const total = products.length;
    let len = 0;
    const pat = { withBrand: 0, withColor: 0, withSize: 0, withPrice: 0 };

    products.forEach(p => {
      len += p.title.length;
      if (p.brand && p.title.includes(p.brand)) pat.withBrand++;
      if (p.color && p.title.includes(p.color)) pat.withColor++;
    });

    return { averageLength: total > 0 ? len / total : 0, lengthDistribution: [], patterns: pat, suggestions: [] };
  }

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
        missingBrand: products.filter(p => p.brand && !p.title.includes(p.brand)).length,
      },
      descriptionIssues: { tooShort: products.filter(p => p.description && p.description.length < 100).length, missing: products.filter(p => !p.description).length },
      imageIssues: { missing: products.filter(p => !p.image_link).length, potentiallyBroken: 0 },
      priceIssues: { invalidFormat: products.filter(p => isNaN(parseFloat(p.price))).length, zeroPrices: products.filter(p => parseFloat(p.price) === 0).length, missing: products.filter(p => !p.price).length }
    };
  }

  private generateRecommendations(products: ProductFeedItem[], m: any, q: any): RecommendationItem[] {
    const recs: RecommendationItem[] = [];
    if (m.critical.missingGTIN > 0) {
      recs.push({ priority: 'critical', category: 'attributes', issue: 'Chybějící GTIN', affectedProducts: m.critical.missingGTIN, impact: 'Vysoký', action: 'Doplňte EAN.' });
    }
    return recs;
  }

  private calculateOverallScore(m: any, q: any, total: number) {
    if (total === 0) return 0;
    let p = (m.critical.missingGTIN / total) * 50 + (q.titleIssues.tooShort / total) * 10;
    return Math.max(0, 100 - p);
  }

  private isValid(p: ProductFeedItem) { return !!(p.id && p.title && p.link && p.price); }
}
