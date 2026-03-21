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

  private analyzeMissingAttributes(products: ProductFeedItem[]) {
    return {
      critical: {
        missingGTIN: products.filter(p => !p.ean).length,
        missingBrand: products.filter(p => !p.brand).length,
        missingMPN: 0,
        missingImages: products.filter(p => !p.image_link).length,
        missingIdentifiers: products.filter(p => !p.id).length,
      },
      recommended: {
        missingDescriptions: products.filter(p => !p.description).length,
        missingCategories: products.filter(p => !p.category).length,
        missingColors: 0,
        missingSizes: 0,
      }
    };
  }

  private analyzeQualityIssues(products: ProductFeedItem[]) {
    // 🎯 Tady je ta oprava pro Vercel - struktura přesně podle tvého rozhraní
    return {
      titleIssues: {
        tooShort: products.filter(p => p.title.length < 25).length,
        tooLong: products.filter(p => p.title.length > 150).length,
        missingBrand: products.filter(p => p.brand && !p.title.includes(p.brand)).length,
      },
      descriptionIssues: {
        tooShort: products.filter(p => p.description && p.description.length < 50).length,
        missing: products.filter(p => !p.description).length,
      },
      imageIssues: {
        missing: products.filter(p => !p.image_link).length,
        potentiallyBroken: 0, // Placeholder
      },
      priceIssues: {
        invalid: products.filter(p => isNaN(parseFloat(p.price))).length,
        zero: products.filter(p => parseFloat(p.price) === 0).length,
      }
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
        solution: 'Doplňte čárové kódy pro správné párování.',
        impact: 'Vysoký'
      });
    }
    return recs;
  }

  private calculateOverallScore(missing: any, quality: any, total: number): number {
    if (total === 0) return 0;
    let penalty = 0;
    penalty += (missing.critical.missingGTIN / total) * 40;
    penalty += (quality.titleIssues.tooShort / total) * 10;
    return Math.max(0, Math.min(100, 100 - penalty));
  }

  private isValidProduct(p: ProductFeedItem): boolean {
    return !!(p.id && p.title && p.link && p.price);
  }
}
